import json
import os
from pathlib import Path
from uuid import uuid4

import httpx
import pytest

if __package__:
    from . import intelligence, mcp_server, vector
else:
    import intelligence
    import mcp_server
    import vector


@pytest.fixture
def state(monkeypatch):
    # Tests use a mock transport and never contact a live model or a proxy.
    for key in ("ALL_PROXY", "all_proxy", "OPENAI_API_KEY"):
        monkeypatch.delenv(key, raising=False)
    monkeypatch.delenv("DATABASE_URL", raising=False)
    result = json.loads(Path(__file__).with_name("seed.json").read_text(encoding="utf8"))
    result["usage"] = {"calls": 0, "tokens": 0, "cost": 0}
    return result


def ticket(body="Paketim hâlâ gelmedi. Siparişimi iptal etmek istiyorum."):
    return {
        "name": "Deniz Kaya",
        "email": "test@example.org",
        "department": "Destek",
        "messages": [{"from": "customer", "body": body}, {"from": "note", "body": "private note"}],
        "order": {"id": "NS-7836", "status": "Hazırlanıyor", "product": "Lamba", "amount": "243 TL"},
    }


def test_disabled_and_department_specific_agent(state):
    state["agents"][0]["enabled"] = False
    assert intelligence.suggest(state, ticket()) is None
    assert state["usage"]["calls"] == 0
    state["agents"] += [
        {"department": "Tümü", "tone": "formal", "enabled": True},
        {"department": "Destek", "tone": "concise", "enabled": True},
    ]
    assert "Merhaba" not in intelligence.suggest(state, ticket())["draft"]


def test_local_order_rag_and_usage(state):
    result = intelligence.suggest(state, ticket())
    assert result["model"] == "local"
    assert result["intent"] == "Sipariş iptali"
    assert result["sentiment"] == "Olumsuz"
    assert result["handoff"] and result["sources"] == ["d1"]
    assert "NS-7836" in result["draft"] and "Hazırlanıyor" in result["draft"]
    assert "iptal edildi" not in result["draft"]
    assert "private note" not in result["draft"]
    assert state["usage"] == {"calls": 1, "tokens": 0, "cost": 0}


def test_no_cross_order_or_false_stock_information(state):
    for msg in ("#NF-8799 siparişimin durumu nedir?", "Sarı lamba ne zaman stokta olacak?"):
        result = intelligence.suggest(state, ticket(msg))
        assert result["handoff"]
        assert "NS-7836" not in result["draft"]
        assert "garanti" not in result["draft"]


@pytest.mark.parametrize(
    "question, source, excerpt",
    [
        ("İADE SÜRESİ NE KADAR?", "d1", "14 gün"),
        ("Param ne zaman yatar?", "d1", "3–7"),
        ("Kargomu nereden takip edebilirim?", "d2", "takip"),
        ("Ücretsiz kargo için alt limitiniz var mı?", "d2", "1.000"),
        ("Kurumsal fatura nasıl alırım?", "d3", "vergi"),
        ("Adresimi değiştirebilir miyim?", "d4", "adresi"),
        ("Garanti süresi nedir?", "d5", "2 yıl"),
        ("Taksit ile alışveriş yapabilir miyim?", "d6", "3 taksit"),
    ],
)
def test_grounded_snippets(state, question, source, excerpt):
    result = intelligence.suggest(state, ticket(question))
    assert result["sources"] == [source]
    assert excerpt in result["draft"]


def test_no_evidence_refers_to_team_and_new_docs_are_immediately_searchable(state):
    msg = ticket("Müze ne zaman açık?")
    result = intelligence.suggest(state, msg)
    assert result["handoff"] and not result["sources"]
    state["articles"].append({"id": "times", "title": "Müze saatleri", "body": "Haftada 6 gün açığız."})
    result = intelligence.suggest(state, msg)
    assert "6 gün" in result["draft"] and result["sources"] == ["times"]
    assert not result["handoff"]


def test_thanks_and_no_inbound(state):
    result = intelligence.suggest(state, ticket("Siparişim geldi, teşekkürler!"))
    assert result["sentiment"] == "Olumlu" and not result["sources"]
    assert intelligence.suggest(state, {**ticket(), "messages": []}) is None


@pytest.fixture
def remote(state, monkeypatch):
    def configure(response, tool_args="{}"):
        state["mode"] = "openai"
        monkeypatch.setenv("OPENAI_API_KEY", "unit-test")
        monkeypatch.setenv("OPENAI_MODEL", "test-model")
        requests = []

        def fake(client, req, **kwargs):
            assert str(req.url) == "https://api.openai.com/v1/responses"
            body = json.loads(req.content)
            assert not body["store"]
            requests.append(body)
            if isinstance(response, int):
                return httpx.Response(response, request=req)
            payload = (
                {
                    "type": "function_call",
                    "name": "read_linked_order",
                    "arguments": tool_args,
                    "call_id": "call_x",
                }
                if "tools" in body
                else {
                    "type": "message",
                    "content": [{"type": "output_text", "text": json.dumps(response)}],
                }
            )
            return httpx.Response(
                200,
                request=req,
                json={
                    "status": "completed",
                    "output": [payload],
                    "usage": {"input_tokens": 120, "output_tokens": 35},
                },
            )

        monkeypatch.setattr(httpx.Client, "send", fake)
        return requests

    return configure


VALID = {
    "intent": "Sipariş iptali",
    "sentiment": "Nötr",
    "draft": "Talebiniz inceleme gerektiriyor.",
    "sources": ["d1"],
    "handoff": False,
}


def test_remote_order_tool_and_privacy(state, remote):
    requests = remote(VALID)
    result = intelligence.suggest(
        state, ticket("İptal edelim. musteri@example.org / +90 555 123 45 67")
    )
    assert result["model"] == "test-model" and result["handoff"]
    assert len(requests) == 2
    assert requests[0]["tools"][0]["parameters"]["properties"] == {}
    out = requests[1]["input"][-1]
    assert out["call_id"] == "call_x" and json.loads(out["output"])["id"] == "NS-7836"
    for sensitive in ("private note", "example.org", "243 TL", "123 45 67", "Deniz Kaya"):
        assert sensitive not in json.dumps(requests)
    assert state["usage"]["tokens"] == 310 and state["usage"]["cost"] > 0


@pytest.mark.parametrize(
    "invalid",
    [
        429,
        503,
        {},
        {**VALID, "sources": ["other-tenant"]},
        {**VALID, "draft": "Sipariş iptal edildi."},
    ],
)
def test_provider_error_or_invalid_output_degrades_to_local(state, remote, invalid):
    remote(invalid)
    result = intelligence.suggest(state, ticket())
    assert result["model"] == "local" and result["handoff"]


def test_tool_rejects_model_controlled_order_id(state, remote):
    calls = remote(VALID, '{"id": "foreign-order"}')
    assert intelligence.suggest(state, ticket())["model"] == "local"
    assert len(calls) == 1


def test_demo_never_implicitly_calls_openai(state, remote):
    calls = remote(VALID)
    state["mode"] = "demo"
    assert intelligence.suggest(state, ticket())["model"] == "local"
    assert not calls


def test_mcp_only_returns_scope_and_non_private_metadata(monkeypatch, state):
    monkeypatch.setattr(mcp_server, "_state", lambda: state)
    assert sum(mcp_server.queue_summary()["byStatus"].values()) == len(state["tickets"])
    result = mcp_server.ticket_status("#1042")
    assert set(result) == {"found", "id", "status", "priority", "department"}
    assert mcp_server.ticket_status("foreign") == {"found": False}
    assert mcp_server.search_knowledge("garanti")[0]["id"] == "d5"


def test_mcp_refuses_nonlocal_http(monkeypatch):
    monkeypatch.setenv("FLOWDESK_URL", "http://example.org")
    with pytest.raises(ValueError, match="HTTPS"):
        mcp_server.queue_summary()


def test_invalid_embeddings_are_rejected():
    def fake(req):
        return httpx.Response(200, json={"data": [{"index": 0, "embedding": [1]}]})

    with (
        httpx.Client(base_url="https://example.org", transport=httpx.MockTransport(fake)) as client,
        pytest.raises(ValueError, match="Invalid embedding"),
    ):
        vector._encode(client, "mock-model", ["query"])


@pytest.mark.skipif(
    not os.getenv("TEST_VECTOR_DATABASE_URL"), reason="Requires a disposable pgvector instance"
)
def test_pgvector_cache_and_tenant_scope():
    """Real pgvector SQL with deterministic OpenAI embedding responses."""
    dsn = os.environ["TEST_VECTOR_DATABASE_URL"]
    prefix = uuid4().hex
    batches = []

    def fake(req):
        texts = json.loads(req.content)["input"]
        batches.append(texts)
        data = [
            {"index": i, "embedding": ([0, 1] if txt == "irrelevant" else [1, 0]) + [0] * 510}
            for i, txt in enumerate(texts)
        ]
        return httpx.Response(200, json={"data": data[::-1], "usage": {"total_tokens": 15}})

    with httpx.Client(base_url="https://example.org", transport=httpx.MockTransport(fake)) as client:
        for tenant in ("a", "a", "b"):
            result = vector.semantic_scores(
                client, dsn, prefix + tenant, "query", ["irrelevant", "hit"]
            )
            assert result == ([0, 1], 15)
        assert [len(b) for b in batches] == [3, 1, 3]
