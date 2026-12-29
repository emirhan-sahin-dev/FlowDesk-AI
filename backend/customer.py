"""Anonymous visitors may read and reply to their own conversation for 24 hours."""

from __future__ import annotations

import os
import secrets
import time

from fastapi import FastAPI, HTTPException, Request, Response, WebSocket
from fastapi.responses import FileResponse
from pydantic import BaseModel, ConfigDict
from starlette.concurrency import run_in_threadpool

if __package__:
    from . import actions
    from .contracts import Address, Body, Incoming, Name, Title
    from .storage import ROOT, digest, enabled
else:
    import actions
    from contracts import Address, Body, Incoming, Name, Title
    from storage import ROOT, digest, enabled

COOKIE = "fd_visitor"
PREFIX = "/api/customer"
TTL = 24 * 3600


class Reply(BaseModel):
    model_config = ConfigDict(extra="forbid")
    body: Body


class Start(Reply):
    name: Name
    email: Address
    subject: Title


def throttle(tx, request: Request, *, new: bool):
    """Fixed windows stored in the database, shared by all app workers."""
    limit, seconds = (6, 600) if new else (20, 60)
    now = int(time.time())
    end = (now // seconds + 1) * seconds
    peer = request.client.host if request.client else "unknown"
    key = digest(f"{peer}/{seconds}/{end}")
    tx.sql("DELETE FROM quotas WHERE expires<=?", (now,))
    tx.sql(
        "INSERT INTO quotas VALUES (?,1,?) ON CONFLICT(id) DO UPDATE SET hits=quotas.hits+1",
        (key, end),
    )
    if tx.one("SELECT hits FROM quotas WHERE id=?", (key,))[0] > limit:
        raise HTTPException(
            429, "Çok fazla istek. Lütfen daha sonra tekrar deneyin.", headers={"Retry-After": str(end - now)}
        )


def read(tx, workspace, token, *, write=False):
    row = tx.one(
        "SELECT ticket FROM visitors WHERE digest=? AND workspace=? AND expires>?",
        (digest(token), workspace, int(time.time())),
    )
    if not row:
        raise HTTPException(401, "Görüşme oturumu sona erdi.")
    data = tx.load(workspace, lock=write)
    return data, actions.lookup(data["tickets"], row[0])


def visible(ticket):
    fields = ("from", "at", "body")
    return {
        "id": ticket["id"],
        "subject": ticket["subject"],
        "status": ticket["status"],
        "messages": [
            {k: m[k] for k in fields} for m in ticket["messages"] if m["from"] in ("customer", "agent")
        ],
    }


def mount(app: FastAPI, db, live, same_site):
    workspace = os.getenv("CUSTOMER_CHAT_WORKSPACE", "nova")

    @app.get("/customer", include_in_schema=False)
    def page():
        return FileResponse(ROOT / "customer.html", headers={"Cache-Control": "no-cache"})

    @app.get(PREFIX)
    def conversation(request: Request):
        with db.transaction() as tx:
            token = request.cookies.get(COOKIE)
            if token:
                try:
                    data, ticket = read(tx, workspace, token)
                    return {"company": data["workspace"]["name"], "ticket": visible(ticket), "demo": db.demo}
                except HTTPException as exc:
                    if exc.status_code != 401:
                        raise
            return {"company": tx.load(workspace)["workspace"]["name"], "ticket": None, "demo": db.demo}

    def write(request, form):
        new = isinstance(form, Start)
        token = request.cookies.get(COOKIE, "")
        with db.transaction(write=True) as tx:
            throttle(tx, request, new=new)
            if new:
                tx.sql("DELETE FROM visitors WHERE expires<=? OR digest=?", (int(time.time()), digest(token)))
                data = tx.load(workspace, lock=True)
                # Anonymous activity can never spend the workspace's provider budget.
                data["mode"] = "demo"
                ticket = actions.create_ticket(data, Incoming(**form.model_dump()))
                token = secrets.token_urlsafe(32)
                tx.sql(
                    "INSERT INTO visitors VALUES (?,?,?,?)",
                    (digest(token), workspace, ticket["id"], int(time.time()) + TTL),
                )
            else:
                data, ticket = read(tx, workspace, token, write=True)
                data["mode"] = "demo"
                actions.receive(data, ticket, form.body)
                data["tickets"].remove(ticket)
                data["tickets"].insert(0, ticket)
            tx.save(data)
            return visible(ticket), token

    @app.post(PREFIX + "/start")
    async def start(form: Start, request: Request, response: Response):
        result, token = await run_in_threadpool(write, request, form)
        response.set_cookie(
            COOKIE,
            token,
            max_age=TTL,
            httponly=True,
            path=PREFIX,
            secure=enabled("COOKIE_SECURE"),
            samesite="strict",
        )
        await live.updated(workspace)
        return result

    @app.post(PREFIX + "/reply")
    async def reply(form: Reply, request: Request):
        result, _ = await run_in_threadpool(write, request, form)
        await live.updated(workspace)
        return result

    @app.post(PREFIX + "/end")
    def end(request: Request, response: Response):
        with db.transaction(write=True) as tx:
            tx.sql("DELETE FROM visitors WHERE digest=?", (digest(request.cookies.get(COOKIE, "")),))
        response.delete_cookie(COOKIE, path=PREFIX)
        return {"ok": True}

    def visitor_version(token):
        with db.transaction() as tx:
            _, ticket = read(tx, workspace, token)
            last = next(m["id"] for m in reversed(ticket["messages"]) if m["from"] != "note")
            return workspace, digest(last + ticket["status"])

    @app.websocket(PREFIX + "/live")
    async def changes(ws: WebSocket):
        if not same_site(ws):
            await ws.close(code=4403)
            return
        await live.observe(ws, ws.cookies.get(COOKIE, ""), visitor_version)
