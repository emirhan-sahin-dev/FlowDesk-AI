"""Black-box API checks with a fresh SQLite database per test and optional network services."""

import io
import os
from concurrent.futures import ThreadPoolExecutor
from datetime import UTC, datetime, timedelta
from uuid import uuid4

import psycopg
import pytest
from fastapi.testclient import TestClient
from pypdf import PdfWriter
from pypdf.generic import DecodedStreamObject, DictionaryObject, NameObject
from starlette.websockets import WebSocketDisconnect

if __package__:
    from . import actions, main, storage
else:
    import actions
    import main
    import storage

DEMO = {"email": "demo@flowdesk.local", "password": "Flowdesk!2026"}
HOOK = "/api/webhooks/nova"
TOKEN = {"Authorization": "Bearer secret-for-tests"}
NEW = {
    "name": "Deniz Kaya",
    "email": "deniz@example.test",
    "subject": "Teslimat gecikti",
    "body": "Kargom hâlâ gelmedi. Siparişimi iptal etmek istiyorum.",
    "channel": "Web",
}


@pytest.fixture
def configured(tmp_path, monkeypatch):
    # Never touch the application's database, model provider or Redis during ordinary tests.
    for variable in (
        "DATABASE_URL",
        "REDIS_URL",
        "OPENAI_API_KEY",
        "ENABLE_DEMO_OPENAI",
        "DEMO_PASSWORD",
        "COOKIE_SECURE",
        "WEBHOOK_WORKSPACE",
    ):
        monkeypatch.delenv(variable, raising=False)
    monkeypatch.setenv("SQLITE_PATH", str(tmp_path / "test.sqlite"))
    monkeypatch.setenv("DEMO_MODE", "true")
    monkeypatch.setenv("WEBHOOK_SECRET", "secret-for-tests")
    return tmp_path


@pytest.fixture
def client(configured):
    with TestClient(main.create_app()) as client:
        yield client


@pytest.fixture
def admin(client):
    assert client.post("/api/demo").status_code == 200
    return client


def act(client, kind, code=200, **fields):
    response = client.post("/api/action", json={"type": kind, **fields})
    assert response.status_code == code, response.text[:250]
    return response.json()


def test_login_cookie_expiry_and_logout(client):
    assert client.get("/api/state").status_code == 401
    assert client.post("/api/login", json={**DEMO, "password": "invalid"}).status_code == 401
    response = client.post("/api/login", json=DEMO)
    assert response.status_code == 200 and response.json()["me"]["role"] == "admin"
    assert "httponly" in response.headers["set-cookie"].lower()
    assert "samesite=strict" in response.headers["set-cookie"].lower()
    assert response.headers["cache-control"] == "no-store"
    token = client.cookies[main.COOKIE]
    with client.app.state.db.transaction(write=True) as tx:
        assert tx.one("SELECT digest FROM sessions")[0] != token
        assert tx.one("SELECT password FROM accounts WHERE email=?", (DEMO["email"],))[0] != DEMO["password"]
        tx.sql("UPDATE sessions SET expires=0")
    assert client.get("/api/state").status_code == 401
    client.post("/api/demo")
    assert client.post("/api/logout").status_code == 200
    assert client.get("/api/state").status_code == 401


def test_no_cross_origin_or_anonymous_writes_and_no_password_echo(client):
    assert client.post("/api/demo", headers={"origin": "https://foreign.example.test"}).status_code == 403
    assert client.post("/api/demo", headers={"sec-fetch-site": "cross-site"}).status_code == 403
    with pytest.raises(WebSocketDisconnect), client.websocket_connect("/api/live"):
        pass
    response = client.post("/api/login", json={"email": "wrong", "password": "never-reflect-this"})
    assert response.status_code == 422 and "never-reflect-this" not in response.text
    act(client, "new", 401, **NEW)
    assert client.post("/api/upload", files={"file": ("help.txt", b"answer")}).status_code == 401


def test_inbound_review_task_and_follow_up(admin):
    state = act(admin, "new", **NEW)
    ticket = state["tickets"][0]
    key = ticket["id"]
    assert ticket["unread"] and ticket["ai"]["sentiment"] == "Olumsuz"
    assert ticket["ai"]["sources"] == ["d1"] and ticket["priority"] == "high"
    assert ticket["ai"]["handoff"] and len(ticket["messages"]) == 1
    state = act(
        admin, "update", id=key, unread=False, assignee="m2", priority="urgent", department="Operasyon"
    )
    assert state["tickets"][0]["assignee"] == "m2"
    task = act(admin, "task", id=key, title="Kargo ekibine sor")["tickets"][0]["tasks"][0]
    assert act(admin, "toggle", id=key, taskId=task["id"])["tickets"][0]["tasks"][0]["done"]
    act(admin, "message", id=key, body="Yalnızca ekip", **{"from": "note"})
    sent = act(admin, "message", id=key, body="İnceliyoruz.", **{"from": "agent"})["tickets"][0]
    assert "ai" not in sent and sent["status"] == "pending"
    act(admin, "update", id=key, status="resolved")
    incoming = act(admin, "message", id=key, body="Garanti süresi nedir?", **{"from": "customer"})
    assert incoming["tickets"][0]["status"] == "open"
    assert incoming["tickets"][0]["ai"]["sources"] == ["d5"]
    assert act(admin, "analyze", id=key)["usage"]["calls"] == state["usage"]["calls"] + 2


def test_workspace_isolation_and_member_permissions(admin):
    owner = admin.get("/api/state").json()["me"]
    act(admin, "member", 403, **{**owner, "role": "agent"})
    act(admin, "removeMember", 403, id=owner["id"])
    atlas = act(admin, "switch", id="atlas")
    assert not atlas["tickets"] and not atlas["customerChat"]
    act(admin, "update", 404, id="1042", status="resolved")
    act(admin, "article", title="Atlas only", body="Atlas documentation")
    act(admin, "new", **NEW)
    state = act(admin, "switch", id="nova")
    assert not any(article["title"] == "Atlas only" for article in state["articles"])
    member = next(m for m in state["members"] if m["id"] == "m2")
    updated = act(admin, "member", **member, password="agent-pw")
    assert not any("password" in m for m in updated["members"])
    with TestClient(main.create_app()) as staff:
        login = staff.post("/api/login", json={"email": member["email"], "password": "agent-pw"})
        assert [w["id"] for w in login.json()["workspaces"]] == ["nova"]
        act(staff, "switch", 403, id="atlas")
        act(staff, "department", 403, name="VIP")
        act(staff, "removeArticle", 403, id="d1")
        assert staff.post("/api/upload", files={"file": ("q.txt", b"Test")}).status_code == 403
        act(staff, "update", id="1042", assignee="m2")
        state = act(admin, "removeMember", id="m2")
        assert not any(t["assignee"] == "m2" for t in state["tickets"])
        assert staff.get("/api/state").status_code == 401


def test_creating_and_editing_members(admin):
    state = act(admin, "department", name="VIP")
    assert "VIP" in state["departments"]
    form = {"email": "vip@example.test", "name": "Selin", "department": "VIP", "role": "agent"}
    act(admin, "member", 422, **form)
    first = act(admin, "member", **form, password="valid-pass")["members"][0]
    act(admin, "member", 409, **form, password="valid-pass")
    next_email = "changed@example.test"
    act(admin, "member", **{**first, "email": next_email})
    assert admin.post("/api/login", json={"email": next_email, "password": "valid-pass"}).status_code == 200


def test_agent_and_automation_lifecycle(admin):
    agent = {
        "name": "Seda",
        "department": "Operasyon",
        "tone": "concise",
        "instructions": "Kısa yaz.",
        "enabled": True,
    }
    created = act(admin, "agent", **agent)["agents"][0]
    act(admin, "agent", 409, **agent)
    rule = {"name": "Yönlendir", "trigger": "new", "action": "assign", "value": "Operasyon", "enabled": True}
    created_rule = act(admin, "rule", **rule)["rules"][0]
    ticket = act(admin, "new", **NEW)["tickets"][0]
    assert ticket["department"] == "Operasyon"
    assert "Merhaba" not in ticket["ai"]["draft"]
    act(admin, "rule", **{**created_rule, "enabled": False})
    assert act(admin, "new", **NEW)["tickets"][0]["department"] == "Destek"
    act(admin, "removeRule", id=created_rule["id"])
    act(admin, "removeAgent", id=created["id"])
    fallback = admin.get("/api/state").json()["agents"][0]
    act(admin, "agent", **{**fallback, "enabled": False})
    assert "ai" not in act(admin, "new", **NEW)["tickets"][0]
    act(admin, "analyze", 409, id=ticket["id"])


def test_idle_rules_consider_only_customer_wait_time():
    instant = datetime.now(UTC)
    old = (instant - timedelta(hours=24)).isoformat()
    ticket = {
        "messages": [
            {"id": "in", "from": "customer", "at": old},
            {"id": "n", "from": "note", "at": instant.isoformat()},
        ],
        "tasks": [],
        "status": "open",
    }
    data = {
        "tickets": [ticket],
        "rules": [{"id": "r", "trigger": "idle", "action": "task", "value": "Takip et", "enabled": True}],
    }
    assert not actions.run_reminders(data, now=instant - timedelta(seconds=1))
    assert actions.run_reminders(data, now=instant)
    ticket["tasks"][0]["done"] = True
    assert not actions.run_reminders(data, now=instant)
    ticket["messages"].append({"id": "out", "from": "agent", "at": old})
    assert not actions.run_reminders(data, now=instant)
    assert len(ticket["tasks"]) == 1


def test_idempotent_authenticated_webhook_and_private_notes(admin):
    event = {
        **NEW,
        "eventId": "external-001",
        "order": {
            "id": "NS-1001",
            "product": "Lamba",
            "status": "Hazırlanıyor",
            "amount": "500 TL",
        },
    }
    assert admin.post(HOOK, json=event).status_code == 401
    assert admin.post("/api/webhooks/atlas", headers=TOKEN, json=event).status_code == 404
    with ThreadPoolExecutor(max_workers=4) as pool:
        responses = list(pool.map(lambda _: admin.post(HOOK, json=event, headers=TOKEN).json(), range(4)))
    assert len({r["ticketId"] for r in responses}) == 1
    assert sum(r["duplicate"] for r in responses) == 3
    key = responses[0]["ticketId"]
    ticket = admin.get("/api/state").json()["tickets"][0]
    assert ticket["order"] == event["order"]
    act(admin, "message", id=key, **{"from": "note"}, body="Private note")
    act(admin, "message", id=key, **{"from": "agent"}, body="Kontrol ediyorum.")
    public = admin.get(f"{HOOK}/{key}", headers=TOKEN)
    assert "Private note" not in public.text and "ai" not in public.json()
    assert [m["from"] for m in public.json()["messages"]] == ["customer", "agent"]
    followup = {"eventId": "external-002", "ticketId": key, "body": "Teşekkürler"}
    assert not admin.post(HOOK, headers=TOKEN, json=followup).json()["duplicate"]
    assert admin.get("/api/state").json()["tickets"][0]["messages"][-1]["body"] == "Teşekkürler"


def text_pdf():
    writer = PdfWriter()
    page = writer.add_blank_page(width=120, height=120)
    font = DictionaryObject(
        {
            NameObject(k): NameObject(v)
            for k, v in {"/Type": "/Font", "/Subtype": "/Type1", "/BaseFont": "/Helvetica"}.items()
        }
    )
    page[NameObject("/Resources")] = DictionaryObject(
        {NameObject("/Font"): DictionaryObject({NameObject("/F1"): font})}
    )
    content = DecodedStreamObject()
    content.set_data(b"BT /F1 10 Tf 10 10 Td (Test manual) Tj ET")
    page[NameObject("/Contents")] = writer._add_object(content)
    buffer = io.BytesIO()
    writer.write(buffer)
    return buffer.getvalue()


def test_document_uploads_and_source_invalidation(admin):
    def upload(name, content):
        return admin.post("/api/upload", files={"file": (name, content)})

    assert upload("manual.pdf", text_pdf()).json()["articles"][0]["body"] == "Test manual"
    assert upload("invalid.pdf", b"bad").status_code == 422
    assert upload("bad.txt", b"hidden\x00content").status_code == 422
    assert upload("index.html", b"<p>html</p>").status_code == 415
    assert upload("huge.txt", b"x" * 100001).status_code == 413
    created = upload("Müze saatleri.md", "Haftada 6 gün açığız.".encode()).json()["articles"][0]
    ticket = act(admin, "new", **{**NEW, "body": "Müze ne zaman açık?"})["tickets"][0]
    assert ticket["ai"]["sources"] == [created["id"]]
    assert "ai" not in act(admin, "removeArticle", id=created["id"])["tickets"][0]


def test_websocket_refresh_and_transactional_rollback(admin):
    with admin.websocket_connect("/api/live") as ws:
        act(admin, "update", 404, id="1042", assignee="unknown", unread=True)
        act(admin, "update", 422, id="1042", status="invalid")
        act(admin, "task", id="1042", title="Ekip kontrolü")
        assert ws.receive_json()["type"] == "refresh"
    ticket = next(t for t in admin.get("/api/state").json()["tickets"] if t["id"] == "1042")
    assert not ticket["unread"]


def test_fresh_non_demo_mode_and_separate_databases(configured, monkeypatch):
    monkeypatch.setenv("DEMO_MODE", "false")
    monkeypatch.setenv("ADMIN_EMAIL", "admin@example.test")
    monkeypatch.setenv("ADMIN_PASSWORD", "non-demo-secret")
    monkeypatch.setenv("WORKSPACE_NAME", "Acme")
    with TestClient(main.create_app()) as client:
        assert client.post("/api/demo").status_code == 403
        assert client.post("/api/login", json=DEMO).status_code == 401
        data = client.post(
            "/api/login", json={"email": "admin@example.test", "password": "non-demo-secret"}
        ).json()
        assert data["workspace"]["name"] == "Acme"
        assert not data["tickets"] and not data["articles"] and not data["members"][1:]
        act(client, "new", **NEW)
    with TestClient(main.create_app()) as client:
        data = client.post(
            "/api/login", json={"email": "admin@example.test", "password": "non-demo-secret"}
        ).json()
        assert len(data["tickets"]) == 1
    monkeypatch.setenv("DEMO_MODE", "true")
    with pytest.raises(RuntimeError, match="separate database"):
        storage.Database().initialize()


@pytest.mark.skipif(
    not (os.getenv("TEST_DATABASE_URL") and os.getenv("TEST_REDIS_URL")),
    reason="Set TEST_DATABASE_URL and TEST_REDIS_URL to exercise network services",
)
def test_postgres_and_cross_process_redis(configured, monkeypatch):
    """Exercise two app instances using one disposable PostgreSQL schema and Redis pub/sub."""
    schema = "test_" + uuid4().hex
    dsn = os.environ["TEST_DATABASE_URL"]
    with psycopg.connect(dsn, autocommit=True) as connection:
        connection.execute(f"CREATE SCHEMA {schema}")
        try:
            monkeypatch.setenv(
                "DATABASE_URL", psycopg.conninfo.make_conninfo(dsn, options=f"-c search_path={schema}")
            )
            monkeypatch.setenv("REDIS_URL", os.environ["TEST_REDIS_URL"])
            with TestClient(main.create_app()) as one, TestClient(main.create_app()) as two:
                assert one.get("/api/health").json()["database"] == "postgresql"
                one.post("/api/demo")
                two.post("/api/demo")
                with one.websocket_connect("/api/live") as ws:
                    key = act(two, "new", **NEW)["tickets"][0]["id"]
                    assert ws.receive_json()["type"] == "refresh"
                    assert one.get("/api/state").json()["tickets"][0]["id"] == key
        finally:
            connection.execute(f"DROP SCHEMA {schema} CASCADE")


def test_public_chat_isolation_no_paid_calls_and_guest_expiry(client, monkeypatch):
    chat = "/api/customer"
    form = {k: v for k, v in NEW.items() if k != "channel"}
    assert client.get("/customer").status_code == 200
    assert client.get(chat).json()["ticket"] is None
    assert client.post(chat + "/reply", json={"body": "test"}).status_code == 401
    assert client.post(chat + "/start", json={**form, "channel": "Instagram"}).status_code == 422
    # Simulate a provider-enabled workspace. Public messages still use local drafting.
    monkeypatch.setattr(client.app.state.db, "mode", "openai")
    monkeypatch.setenv("OPENAI_API_KEY", "test-credential")
    modes = []
    real = actions.suggest

    def guarded(state, ticket):
        modes.append(state["mode"])
        assert state["mode"] == "demo"
        return real(state, ticket)

    monkeypatch.setattr(actions, "suggest", guarded)
    ticket = client.post(chat + "/start", json=form).json()
    assert set(ticket) == {"id", "messages", "subject", "status"}
    assert client.get("/api/state").status_code == 401
    with TestClient(main.create_app()) as other:
        assert other.get(chat).json()["ticket"] is None
    desk = client
    state = desk.post("/api/demo").json()
    assert state["customerChat"]
    assert state["tickets"][0]["ai"]["model"] == "local"
    key = ticket["id"]
    with client.websocket_connect(chat + "/live") as ws:
        act(desk, "message", id=key, body="private note", **{"from": "note"})
        act(desk, "message", id=key, body="Merhaba", **{"from": "agent"})
        assert ws.receive_json()["type"] == "refresh"
    reply = client.get(chat).json()["ticket"]
    assert [m["body"] for m in reply["messages"]] == [form["body"], "Merhaba"]
    assert client.post(chat + "/reply", json={"body": "İade ne kadar sürer?"}).status_code == 200
    assert len(desk.get("/api/state").json()["tickets"][0]["messages"]) == 4
    assert modes == ["demo", "demo"]
    assert client.post(chat + "/end").status_code == 200
    assert client.get(chat).json()["ticket"] is None
    assert client.post(chat + "/reply", json={"body": "test"}).status_code == 401
    assert desk.get("/api/state").json()["tickets"][0]["id"] == key


def test_customer_disabled_and_start_limits(configured, monkeypatch):
    monkeypatch.setenv("CUSTOMER_CHAT_ENABLED", "false")
    with TestClient(main.create_app()) as client:
        assert client.get("/customer").status_code == 404
        assert client.get("/api/customer").status_code == 404
        assert not client.post("/api/demo").json()["customerChat"]
    monkeypatch.setenv("CUSTOMER_CHAT_ENABLED", "true")
    with TestClient(main.create_app()) as client:
        form = {k: v for k, v in NEW.items() if k != "channel"}
        for _ in range(6):
            assert client.post("/api/customer/start", json=form).status_code == 200
        limited = client.post("/api/customer/start", json=form)
        assert limited.status_code == 429 and int(limited.headers["retry-after"]) > 0
