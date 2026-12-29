"""Optional semantic re-ranking of the current tenant's support documents.

Only the digest and embedding of a passage are cached, never its body or the
customer query. Retrieval is restricted to the candidate digests in the
current request, even if an older snapshot left embeddings in the cache.
"""

import json
import math
import os
from hashlib import sha256

import httpx
import psycopg

DIMENSIONS = 512
SCHEMA = """
    CREATE TABLE IF NOT EXISTS flowdesk_embeddings (
        tenant text NOT NULL,
        model text NOT NULL,
        digest text NOT NULL,
        embedding vector(512) NOT NULL,
        PRIMARY KEY (tenant, model, digest)
    )
"""


def _encode(client: httpx.Client, model: str, texts: list[str]) -> tuple[list[str], int]:
    response = client.post(
        "embeddings",
        json={
            "input": texts,
            "model": model,
            "dimensions": DIMENSIONS,
            "encoding_format": "float",
        },
    )
    response.raise_for_status()
    data = response.json()
    items = sorted(data["data"], key=lambda x: x["index"])
    if [row["index"] for row in items] != list(range(len(texts))):
        raise ValueError("Incomplete embedding batch")
    values = []
    for row in items:
        v = row["embedding"]
        if len(v) != DIMENSIONS or not all(math.isfinite(x) for x in v) or not any(v):
            raise ValueError("Invalid embedding")
        values.append(json.dumps(v, separators=(",", ":")))
    return values, int(data["usage"]["total_tokens"])


def semantic_scores(
    client: httpx.Client,
    dsn: str,
    tenant: str,
    query: str,
    passages: list[str],
) -> tuple[list[float], int]:
    """Return cosine similarities in original order and billable token count."""
    if not tenant or not passages or len(passages) > 32:
        raise ValueError("Missing tenant or invalid candidate count")
    model = os.getenv("OPENAI_EMBEDDING_MODEL") or "text-embedding-3-small"
    digests = [sha256(t.encode()).hexdigest() for t in passages]
    corpus = dict(zip(digests, passages))
    with psycopg.connect(dsn, connect_timeout=3, autocommit=True) as conn:
        conn.execute("SET statement_timeout = '5s'")
        conn.execute("CREATE EXTENSION IF NOT EXISTS vector")
        conn.execute(SCHEMA)
        rows = conn.execute(
            "SELECT digest FROM flowdesk_embeddings "
            "WHERE tenant = %s AND model = %s AND digest = ANY(%s)",
            (tenant, model, digests),
        )
        cached = {row[0] for row in rows}
        missing = [digest for digest in corpus if digest not in cached]
        vectors, tokens = _encode(client, model, [query, *(corpus[h] for h in missing)])
        with conn.transaction():
            with conn.cursor() as cur:
                cur.executemany(
                    "INSERT INTO flowdesk_embeddings VALUES (%s, %s, %s, %s::vector) "
                    "ON CONFLICT DO NOTHING",
                    [(tenant, model, h, v) for h, v in zip(missing, vectors[1:])],
                )
            rows = conn.execute(
                "SELECT digest, 1 - (embedding <=> %s::vector) FROM flowdesk_embeddings "
                "WHERE tenant = %s AND model = %s AND digest = ANY(%s)",
                (vectors[0], tenant, model, digests),
            )
            scores = dict(rows)
        return [scores[h] for h in digests], tokens
