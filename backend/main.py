"""FlowDesk API. Run from the repository root with uvicorn backend.main:app."""

from __future__ import annotations

import asyncio
import io
import logging
import os
import secrets
import time
from contextlib import asynccontextmanager, suppress
from pathlib import Path
from typing import Annotated
from urllib.parse import urlsplit

from fastapi import (
    Depends,
    FastAPI,
    File,
    HTTPException,
    Request,
    Response,
    UploadFile,
    WebSocket,
)
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from fastapi.staticfiles import StaticFiles
from pypdf import PdfReader
from starlette.concurrency import run_in_threadpool

if __package__:
    from . import actions, customer
    from . import contracts as api
    from .live import Live
    from .storage import LIFETIME, ROOT, Database, digest, enabled
else:
    import actions
    import contracts as api
    import customer
    from live import Live
    from storage import LIFETIME, ROOT, Database, digest, enabled

COOKIE = "flowdesk_session"
MAX_UPLOAD = 5 * 1024 * 1024
log = logging.getLogger("flowdesk.api")
bearer = HTTPBearer(auto_error=False)


def authorize_hook(workspace_id: str, auth: Annotated[HTTPAuthorizationCredentials | None, Depends(bearer)]):
    secret = os.getenv("WEBHOOK_SECRET", "")
    if not secret or workspace_id != os.getenv("WEBHOOK_WORKSPACE", "nova"):
        raise HTTPException(404, "Bu entegrasyon etkin değil.")
    if not auth or not secrets.compare_digest(auth.credentials.encode(), secret.encode()):
        raise HTTPException(401, "Entegrasyon anahtarı geçersiz.")


def same_site(request: Request | WebSocket):
    origin = request.headers.get("origin")
    if origin:
        base = urlsplit(origin)
        if (
            base.scheme not in ("http", "https")
            or base.netloc.lower() != request.headers.get("host", "").lower()
        ):
            return False
    return request.headers.get("sec-fetch-site") not in ("cross-site", "same-site")


def extract(upload: UploadFile) -> api.Article:
    name = Path(upload.filename or "")
    extension = name.suffix.lower()
    if extension not in {".pdf", ".txt", ".md"}:
        raise HTTPException(415, "PDF, TXT veya MD dosyası seçin.")
    data = upload.file.read(MAX_UPLOAD + 1)
    if len(data) > MAX_UPLOAD:
        raise HTTPException(413, "Belge en fazla 5 MB olabilir.")
    try:
        if extension == ".pdf":
            reader = PdfReader(io.BytesIO(data))
            if reader.is_encrypted or len(reader.pages) > 60:
                raise HTTPException(422, "Şifresiz ve en fazla 60 sayfalık bir PDF seçin.")
            text = "\n\n".join(page.extract_text() or "" for page in reader.pages)
        else:
            text = data.decode("utf-8-sig")
    except HTTPException:
        raise
    except Exception as exc:
        raise HTTPException(422, "Belge açılamadı. Metin tabanlı PDF veya UTF-8 dosyası seçin.") from exc
    if not text.strip() or "\x00" in text:
        raise HTTPException(422, "Belgede okunabilir metin bulunamadı. Taranmış PDF için önce OCR uygulayın.")
    if len(text) > 100_000:
        raise HTTPException(413, "Belge en fazla 100.000 karakter olabilir.")
    return api.Article(type="article", title=name.stem.strip()[:250] or "Belge", body=text)


def reminders(db):
    with db.transaction() as tx:
        ids = [r[0] for r in tx.sql("SELECT id FROM workspaces")]
    changed = []
    for workspace in ids:
        with db.transaction(write=True) as tx:
            state = tx.load(workspace, lock=True)
            if actions.run_reminders(state):
                tx.save(state)
                changed.append(workspace)
    return changed


def create_app():
    db = Database()
    live = Live(db)
    customer_chat = enabled("CUSTOMER_CHAT_ENABLED", "true" if db.demo else "false")
    customer_workspace = os.getenv("CUSTOMER_CHAT_WORKSPACE", "nova")

    def public(state):
        # The state is loaded afresh for this request and already persisted.
        state["customerChat"] = customer_chat and state["workspace"]["id"] == customer_workspace
        for ticket in state["tickets"]:
            ticket.pop("_reminders", None)
        return state

    failures: dict[str, list[float]] = {}

    async def schedule():
        while True:
            try:
                for workspace in await run_in_threadpool(reminders, db):
                    await live.updated(workspace)
            except Exception:
                log.exception("Reminder sweep failed")
            await asyncio.sleep(60)

    @asynccontextmanager
    async def lifespan(app):
        await run_in_threadpool(db.initialize)
        async with live.start():
            job = asyncio.create_task(schedule())
            try:
                yield
            finally:
                job.cancel()
                with suppress(asyncio.CancelledError):
                    await job

    app = FastAPI(title="FlowDesk AI", version="1.0.0", lifespan=lifespan)
    app.state.db = db

    @app.middleware("http")
    async def protect(request: Request, call_next):
        if request.method not in {"GET", "HEAD", "OPTIONS"}:
            if not same_site(request):
                return JSONResponse({"detail": "Kaynak doğrulanamadı."}, 403)
            size = request.headers.get("content-length", "0")
            limit = MAX_UPLOAD + 65536 if request.url.path == "/api/upload" else 1_000_000
            if not size.isdecimal() or len(size) > 12 or int(size) > limit:
                return JSONResponse({"detail": "İstek boyutu sınırı aşıldı."}, 413)
        response = await call_next(request)
        if request.url.path.startswith("/api/"):
            response.headers["Cache-Control"] = "no-store"
        response.headers["X-Content-Type-Options"] = "nosniff"
        response.headers["Referrer-Policy"] = "same-origin"
        response.headers["X-Frame-Options"] = "DENY"
        return response

    @app.exception_handler(RequestValidationError)
    async def invalid(_request, exc):
        # Do not echo request bodies or passwords in validation errors.
        return JSONResponse(
            {"detail": "Zorunlu alanları, metin uzunluklarını ve değerleri kontrol edin."}, 422
        )

    @app.get("/api/health")
    def health():
        with db.transaction() as tx:
            tx.one("SELECT 1")
        return {
            "ok": True,
            "demo": db.demo,
            "mode": db.mode,
            "database": "postgresql" if db.url else "sqlite",
        }

    def authenticate(email: str, password: str | None, response: Response):
        with db.transaction(write=True) as tx:
            token = tx.sign_in(email, password)
            state = tx.authorized(token)
        response.set_cookie(
            COOKIE,
            token,
            max_age=LIFETIME,
            httponly=True,
            secure=enabled("COOKIE_SECURE"),
            samesite="strict",
            path="/api",
        )
        return public(state)

    @app.post("/api/login")
    async def login(form: api.Credentials, request: Request, response: Response):
        key = request.client.host if request.client else "local"
        now = time.monotonic()
        attempts = [t for t in failures.get(key, ()) if t > now - 60]
        if len(attempts) >= 10:
            raise HTTPException(429, "Çok fazla deneme. Bir dakika bekleyin.")
        failures[key] = attempts + [now]
        account = await run_in_threadpool(
            authenticate, form.email.lower(), form.password.get_secret_value(), response
        )
        failures.pop(key, None)
        return account

    @app.post("/api/demo")
    def demo(response: Response):
        if not db.demo:
            raise HTTPException(403, "Demo erişimi kapalı.")
        return authenticate("demo@flowdesk.local", None, response)

    @app.post("/api/logout")
    def logout(request: Request, response: Response):
        with db.transaction(write=True) as tx:
            tx.sql("DELETE FROM sessions WHERE digest=?", (digest(request.cookies.get(COOKIE, "")),))
        response.delete_cookie(COOKIE, path="/api")
        return {"ok": True}

    @app.get("/api/state")
    def state(request: Request):
        with db.transaction() as tx:
            return public(tx.authorized(request.cookies.get(COOKIE, "")))

    @app.websocket("/api/live")
    async def socket(ws: WebSocket):
        if not same_site(ws):
            await ws.close(code=4403)
            return
        await live.observe(ws, ws.cookies.get(COOKIE, ""))

    def mutate(token, cmd):
        with db.transaction(write=True) as tx:
            if isinstance(cmd, api.Switch):
                tx.switch(token, cmd.id)
                return tx.authorized(token)
            result = tx.authorized(token, lock=True)
            actions.apply(tx, token, result, cmd)
            tx.save(result)
            return result

    @app.post("/api/action")
    async def action(command: api.Command, request: Request):
        data = await run_in_threadpool(mutate, request.cookies.get(COOKIE, ""), command)
        if not isinstance(command, api.Switch):
            await live.updated(data["workspace"]["id"])
        return public(data)

    def import_file(token, file):
        with db.transaction() as tx:
            actions.require_admin(tx.authorized(token))
        return mutate(token, extract(file))

    @app.post("/api/upload")
    async def upload(request: Request, file: Annotated[UploadFile, File()]):
        data = await run_in_threadpool(import_file, request.cookies.get(COOKIE, ""), file)
        await live.updated(data["workspace"]["id"])
        return public(data)

    def ingest(workspace, event):
        with db.transaction(write=True) as tx:
            data = tx.load(workspace, lock=True)
            previous = tx.one(
                "SELECT ticket FROM inbound WHERE workspace=? AND external_id=?", (workspace, event.eventId)
            )
            if previous:
                return {"ticketId": previous[0], "duplicate": True}
            if isinstance(event, api.WebhookReply):
                ticket = actions.lookup(data["tickets"], event.ticketId)
                actions.receive(data, ticket, event.body)
                data["tickets"].remove(ticket)
                data["tickets"].insert(0, ticket)
            else:
                ticket = actions.create_ticket(data, event)
            tx.sql("INSERT INTO inbound VALUES (?,?,?)", (workspace, event.eventId, ticket["id"]))
            tx.save(data)
            return {"ticketId": ticket["id"], "duplicate": False}

    @app.post("/api/webhooks/{workspace_id}", dependencies=[Depends(authorize_hook)])
    async def ingest_message(workspace_id: str, event: api.WebhookNew | api.WebhookReply):
        """Accept a signed-in connector's new ticket or follow-up, deduplicated by eventId."""
        result = await run_in_threadpool(ingest, workspace_id, event)
        if not result["duplicate"]:
            await live.updated(workspace_id)
        return result

    @app.get("/api/webhooks/{workspace_id}/{ticket_id}", dependencies=[Depends(authorize_hook)])
    def connector_messages(workspace_id: str, ticket_id: str):
        """Read public conversation messages. Internal notes and AI drafts stay private."""
        with db.transaction() as tx:
            ticket = actions.lookup(tx.load(workspace_id)["tickets"], ticket_id)
            return {
                "ticketId": ticket_id,
                "status": ticket["status"],
                "messages": [m for m in ticket["messages"] if m["from"] != "note"],
            }

    if customer_chat:
        customer.mount(app, db, live, same_site)

    frontend = Path(os.getenv("WEB_DIR") or ROOT.parent / "web" / "out")
    if frontend.is_dir():
        app.mount("/", StaticFiles(directory=frontend, html=True), name="web")
    return app


app = create_app()
