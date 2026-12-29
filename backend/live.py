"""Workspace invalidations. Redis relays updates across processes without ticket data."""

import asyncio
import logging
import os
from collections import defaultdict
from contextlib import asynccontextmanager, suppress

from anyio import CancelScope
from fastapi import HTTPException, WebSocket, WebSocketDisconnect
from redis.asyncio import Redis
from redis.exceptions import RedisError
from starlette.concurrency import run_in_threadpool

log = logging.getLogger("flowdesk.live")


class Live:
    def __init__(self, db):
        self.db = db
        self.watchers: dict[str, set[asyncio.Event]] = defaultdict(set)
        self.redis = None
        url = os.getenv("REDIS_URL")
        if url:
            self.redis = Redis.from_url(
                url, decode_responses=True, socket_connect_timeout=1, socket_timeout=2
            )

    def wake(self, workspace: str):
        for event in self.watchers.get(workspace, ()):
            event.set()

    async def updated(self, workspace: str):
        self.wake(workspace)
        if self.redis:
            try:
                await self.redis.publish("flowdesk.revisions", workspace)
            except RedisError:
                # Durable revision checks still catch up after Redis outages.
                log.warning("Invalidation relay unavailable")

    async def subscriber(self):
        while True:
            try:
                async with self.redis.pubsub() as feed:
                    await feed.subscribe("flowdesk.revisions")
                    async for event in feed.listen():
                        if event["type"] == "message":
                            self.wake(event["data"])
            except RedisError:
                log.warning("Retrying invalidation subscription")
                await asyncio.sleep(5)

    @asynccontextmanager
    async def start(self):
        task = asyncio.create_task(self.subscriber()) if self.redis else None
        try:
            yield
        finally:
            if task:
                task.cancel()
                with suppress(asyncio.CancelledError):
                    await task
                await self.redis.aclose()

    def session(self, token):
        with self.db.transaction() as tx:
            uid, _, _, revision = tx.session(token)
            return uid, revision

    async def observe(self, ws: WebSocket, token: str, lookup=None):
        lookup = lookup or self.session
        try:
            workspace, revision = await run_in_threadpool(lookup, token)
        except HTTPException:
            await ws.close(code=4401)
            return
        event = asyncio.Event()
        self.watchers[workspace].add(event)
        await ws.accept()
        event.set()

        async def send_changes():
            nonlocal revision
            while True:
                with suppress(TimeoutError):
                    await asyncio.wait_for(event.wait(), timeout=8)
                event.clear()
                try:
                    active, latest = await run_in_threadpool(lookup, token)
                except HTTPException:
                    await ws.close(code=4401)
                    return
                if active != workspace:
                    await ws.close(code=4403)
                    return
                if latest != revision:
                    await ws.send_json({"type": "refresh", "revision": latest})
                    revision = latest

        async def read_disconnect():
            while (await ws.receive())["type"] != "websocket.disconnect":
                pass

        tasks = [asyncio.create_task(fn()) for fn in (send_changes, read_disconnect)]
        try:
            done, _ = await asyncio.wait(tasks, return_when=asyncio.FIRST_COMPLETED)
            for task in done:
                with suppress(WebSocketDisconnect):
                    task.result()
        finally:
            self.watchers[workspace].discard(event)
            for task in tasks:
                task.cancel()
            # A simultaneous tab disconnect must not interrupt child-task cleanup.
            with CancelScope(shield=True):
                await asyncio.gather(*tasks, return_exceptions=True)
