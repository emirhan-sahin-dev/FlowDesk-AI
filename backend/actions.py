"""Ticket transitions, automation triggers, team management and authorization rules."""

from __future__ import annotations

from datetime import UTC, datetime, timedelta
from secrets import token_hex

from fastapi import HTTPException

if __package__:
    from . import contracts as api
    from .intelligence import suggest
    from .storage import Transaction, digest, password_hash, stamp
else:
    import contracts as api
    from intelligence import suggest
    from storage import Transaction, digest, password_hash, stamp


def uid() -> str:
    return token_hex(8)


def lookup(items: list, key: str) -> dict:
    for item in items:
        if item["id"] == key:
            return item
    raise HTTPException(404, "Kayıt bulunamadı.")


def require_admin(state: dict) -> None:
    if state["me"]["role"] != "admin":
        raise HTTPException(403, "Bu işlem için yönetici yetkisi gerekir.")


def check_department(state, department):
    if department not in state["departments"]:
        raise HTTPException(422, "Geçersiz departman.")


def add_task(ticket: dict, title: str):
    ticket["tasks"].append({"id": uid(), "title": title, "done": False})


def apply_rule(ticket, rule):
    action, value = rule["action"], rule["value"]
    if action == "priority":
        # A general high-priority rule must not downgrade an urgent request.
        if ticket["priority"] != "urgent":
            ticket["priority"] = value
    elif action == "assign":
        ticket["department"] = value
    elif not any(t["title"] == value and not t["done"] for t in ticket["tasks"]):
        add_task(ticket, value)


def run_rules(state, ticket, trigger):
    for rule in state["rules"]:
        if rule["enabled"] and rule["trigger"] == trigger:
            apply_rule(ticket, rule)


def run_reminders(state: dict, *, now: datetime | None = None) -> bool:
    """One reminder per rule per unanswered customer message, even after restarts."""
    rules = [r for r in state["rules"] if r["enabled"] and r["trigger"] == "idle"]
    cutoff = (now or datetime.now(UTC)) - timedelta(hours=24)
    changed = False
    for ticket in state["tickets"]:
        if ticket["status"] == "resolved" or not rules:
            continue
        latest = next((m for m in reversed(ticket["messages"]) if m["from"] != "note"), None)
        if not latest or latest["from"] != "customer" or datetime.fromisoformat(latest["at"]) > cutoff:
            continue
        for rule in rules:
            delivered = ticket.setdefault("_reminders", {})
            if delivered.get(rule["id"]) != latest["id"]:
                apply_rule(ticket, rule)
                delivered[rule["id"]] = latest["id"]
                changed = True
    return changed


def analyze(state, ticket):
    result = suggest(state, ticket)
    if result is None:
        ticket.pop("ai", None)
    else:
        ticket["ai"] = result


def receive(state, ticket, body: str, *, new=False):
    ticket["messages"].append({"id": uid(), "from": "customer", "at": stamp(), "body": body})
    ticket.update(status="open", unread=True)
    if new:
        run_rules(state, ticket, "new")
    if ticket["priority"] == "urgent":
        run_rules(state, ticket, "urgent")
    analyze(state, ticket)
    if ticket.get("ai", {}).get("sentiment") == "Olumsuz":
        run_rules(state, ticket, "negative")
    if ticket["priority"] == "urgent":
        run_rules(state, ticket, "urgent")


def create_ticket(state: dict, form: api.Incoming):
    last_id = max((int(t["id"]) for t in state["tickets"] if t["id"].isdigit()), default=1000)
    ticket = {
        "id": str(last_id + 1),
        "name": form.name,
        "email": form.email,
        "subject": form.subject,
        "channel": form.channel,
        "status": "open",
        "priority": "normal",
        "department": state["departments"][0],
        "assignee": "",
        "unread": True,
        "messages": [],
        "tasks": [],
    }
    if isinstance(form, api.WebhookNew) and form.order:
        ticket["order"] = form.order.model_dump()
    state["tickets"].insert(0, ticket)
    receive(state, ticket, form.body, new=True)
    return ticket


def edit_ticket(state, command):
    ticket = lookup(state["tickets"], command.id)
    if isinstance(command, api.Message):
        if command.sender == "customer":
            receive(state, ticket, command.body)
        else:
            ticket["messages"].append(
                {
                    "id": uid(),
                    "from": command.sender,
                    "body": command.body,
                    "at": stamp(),
                    "author": state["me"]["name"],
                }
            )
            if command.sender == "agent":
                ticket.pop("ai", None)
                ticket.update(unread=False, status="pending")
        state["tickets"].remove(ticket)
        state["tickets"].insert(0, ticket)
    elif isinstance(command, api.Analyze):
        analyze(state, ticket)
        if "ai" not in ticket:
            raise HTTPException(409, "Bu departman için etkin bir asistan yok.")
    elif isinstance(command, api.Update):
        if command.assignee:
            lookup(state["members"], command.assignee)
        if command.department:
            check_department(state, command.department)
        changed = command.priority == "urgent" and ticket["priority"] != "urgent"
        ticket.update(command.model_dump(exclude={"id", "type"}, exclude_none=True))
        if changed:
            run_rules(state, ticket, "urgent")
    elif isinstance(command, api.Task):
        add_task(ticket, command.title)
    elif isinstance(command, api.Toggle):
        task = lookup(ticket["tasks"], command.taskId)
        task["done"] = not task["done"]


def save_member(tx: Transaction, token: str, state, cmd: api.Member, key: str):
    check_department(state, cmd.department)
    old = lookup(state["members"], key) if cmd.id else None
    password = cmd.password.get_secret_value() if cmd.password else ""
    if (password or not old) and len(password) < 8:
        raise HTTPException(422, "Parola en az 8 karakter olmalı.")
    if old:
        if key == state["me"]["id"] and (cmd.role != old["role"] or cmd.email != old["email"]):
            raise HTTPException(403, "Kendi rolünüzü veya e-postanızı değiştiremezsiniz.")
        if key == "m1" and (key != state["me"]["id"] or cmd.role != "admin"):
            raise HTTPException(403, "Çalışma alanı sahibi korunuyor.")
    if not old or old["email"] != cmd.email:
        if tx.one("SELECT 1 FROM accounts WHERE email=?", (cmd.email,)):
            raise HTTPException(409, "Bu e-posta kullanılıyor.")
        if old:
            tx.sql("DELETE FROM sessions WHERE email=?", (old["email"],))
            tx.sql("UPDATE accounts SET email=? WHERE email=?", (cmd.email, old["email"]))
        else:
            tx.sql("INSERT INTO accounts VALUES (?,?)", (cmd.email, password_hash(password)))
            tx.sql("INSERT INTO memberships VALUES (?,?,?)", (cmd.email, state["workspace"]["id"], key))
    if password and old:
        tx.sql("UPDATE accounts SET password=? WHERE email=?", (password_hash(password), cmd.email))
        tx.sql("DELETE FROM sessions WHERE email=? AND digest<>?", (cmd.email, digest(token)))


def invalidate_drafts(state, article_id):
    for ticket in state["tickets"]:
        if article_id in ticket.get("ai", {}).get("sources", []):
            ticket.pop("ai", None)


def remove(tx, state, cmd):
    collection = {
        "removeArticle": "articles",
        "removeAgent": "agents",
        "removeMember": "members",
        "removeRule": "rules",
    }[cmd.type]
    record = lookup(state[collection], cmd.id)
    if collection == "members":
        if cmd.id in {"m1", state["me"]["id"]}:
            raise HTTPException(403, "Hesap sahibi veya kendi hesabınız silinemez.")
        tx.sql("DELETE FROM accounts WHERE email=?", (record["email"],))
        for ticket in state["tickets"]:
            if ticket["assignee"] == cmd.id:
                ticket["assignee"] = ""
    elif collection == "articles":
        invalidate_drafts(state, cmd.id)
    state[collection].remove(record)


def apply(tx: Transaction, token: str, state: dict, cmd: api.Command):
    if isinstance(cmd, api.New):
        create_ticket(state, cmd)
        return
    if isinstance(cmd, (api.Message, api.Analyze, api.Update, api.Task, api.Toggle)):
        edit_ticket(state, cmd)
        return
    require_admin(state)
    if isinstance(cmd, api.Remove):
        remove(tx, state, cmd)
        return
    if isinstance(cmd, api.Department):
        name = cmd.name.strip()
        if not name or name.casefold() in {d.casefold() for d in [*state["departments"], "Tümü"]}:
            raise HTTPException(409, "Geçerli ve benzersiz bir departman adı girin.")
        state["departments"].append(name)
        return

    key = cmd.id or uid()
    values = cmd.model_dump(exclude={"type", "id"})
    if isinstance(cmd, api.Agent):
        if cmd.department != "Tümü":
            check_department(state, cmd.department)
        if cmd.enabled and any(
            a["id"] != key and a["department"] == cmd.department and a["enabled"] for a in state["agents"]
        ):
            raise HTTPException(409, "Bu departmanda zaten etkin bir asistan var.")
    elif isinstance(cmd, api.Rule):
        if cmd.action == "assign":
            check_department(state, cmd.value)
        elif cmd.action == "priority" and cmd.value not in ("high", "urgent"):
            raise HTTPException(422, "Öncelik yüksek veya acil olmalı.")
    elif isinstance(cmd, api.Member):
        save_member(tx, token, state, cmd, key)
    elif isinstance(cmd, api.Article):
        values["updatedAt"] = stamp()
        invalidate_drafts(state, key)

    items = state[cmd.type + "s"]
    if cmd.id:
        lookup(items, key).update(values)
    else:
        items.insert(0, {"id": key, **values})
