"""Loopback-only court viewer. No inference until an explicit start request."""

import argparse
import asyncio
import json
import secrets
import socket
import sqlite3
import threading
import time
import webbrowser
from contextlib import asynccontextmanager, closing
from pathlib import Path
from types import SimpleNamespace
from typing import Literal

import uvicorn
from fastapi import FastAPI, HTTPException, Request
from fastapi.responses import FileResponse, HTMLResponse
from pydantic import BaseModel, ConfigDict, Field

from .day import Resident, meter, play
from .store import compact


class Launch(BaseModel):
    model_config = ConfigDict(extra="forbid", strict=True)
    residents: list[Resident] = Field(min_length=1, max_length=5)
    mode: Literal["rehearsal", "subscription"]
    seconds: int = Field(ge=10, le=180)
    limit: int = Field(ge=8, le=400)
    interval: int = Field(ge=2, le=12)
    setting: dict | None = None


class Show:
    def __init__(self, spec, root):
        self.spec = spec
        self.id = time.strftime("%Y%m%d-%H%M%S-") + secrets.token_hex(3)
        self.directory = root / self.id
        self.directory.mkdir(parents=True)
        self.stopped = threading.Event()
        self.events = []
        self.status = "starting"
        self.message = ""
        self.usage = {}
        self.file = self.directory / "day.json"

    def publish(self, frame, turn):
        self.events.append({"frame": frame, "turn": turn})
        self.status = "running"

    def run(self):
        try:
            self.perform()
        except Exception as exc:  # noqa: BLE001 - isolate failures on the background thread
            # Keep provider errors and personal content out of HTTP responses.
            self.message = "Session stopped. Check the launcher terminal and local receipts."
            print(
                "Session stopped:",
                type(exc).__name__,
                str(exc)[:240] if isinstance(exc, RuntimeError) else "",
                flush=True,
            )
            self.status = "error"

    def perform(self):
        cast = self.directory / "court.json"
        cast.write_text(compact([p.model_dump(exclude_none=True) for p in self.spec.residents]))
        layout = None
        if self.spec.setting is not None:
            layout = self.directory / "setting.json"
            layout.write_text(compact(self.spec.setting))
        live = self.spec.mode == "subscription"
        args = SimpleNamespace(
            cast=cast,
            setting=layout,
            people=len(self.spec.residents),
            seconds=self.spec.seconds,
            speed=0.75,
            interval=self.spec.interval,
            turns=100,
            limit=self.spec.limit,
            out=self.directory,
            live=live,
            replay=False,
        )
        reason = asyncio.run(play(args, self.publish, self.stopped))
        if reason:
            self.message = reason
            self.status = "finished"
        else:
            self.message = "Stopped before the first decision"
            self.status = "stopped"

    def progress(self, after):
        path = self.directory / "run.sqlite3"
        if path.is_file():
            try:
                with closing(
                    sqlite3.connect(path.as_uri() + "?mode=ro", uri=True, timeout=0.1)
                ) as db:
                    db.row_factory = sqlite3.Row
                    calls = [
                        dict(row) | {"usage": json.loads(row["usage"] or "null")}
                        for row in db.execute(
                            "SELECT retry,images,ms,usage,model FROM attempts ORDER BY id"
                        )
                    ]
                    self.usage = meter(calls)
            except sqlite3.OperationalError:
                pass
        return {
            "id": self.id,
            "status": self.status,
            "message": self.message,
            "usage": self.usage,
            "events": self.events[after : after + 60],
            "total": len(self.events),
            "spec": self.spec.model_dump(exclude_none=True),
        }


def application(origin, token, root):
    @asynccontextmanager
    async def lifespan(app):
        yield
        if current:
            current.stopped.set()

    app = FastAPI(openapi_url=None, docs_url=None, redoc_url=None, lifespan=lifespan)
    html = (
        Path("dist/Court.html")
        .read_text()
        .replace("<head>", '<head><meta name="local-court" content="1">', 1)
    )
    current = None
    base = "/" + token + "/"

    @app.middleware("http")
    async def local_only(request: Request, call_next):
        if (
            "http://" + request.headers.get("host", "") != origin
            or not request.url.path.startswith(base)
            or request.headers.get("origin", origin) != origin
            or (
                request.method == "POST"
                and (
                    request.headers.get("origin") != origin
                    or request.headers.get("content-type") != "application/json"
                    or not request.headers.get("content-length", "").isdigit()
                    or int(request.headers["content-length"]) > 64000
                )
            )
        ):
            return HTMLResponse("Invalid session", status_code=403)
        response = await call_next(request)
        response.headers["Cache-Control"] = "no-store"
        response.headers["Referrer-Policy"] = "no-referrer"
        response.headers["X-Frame-Options"] = "DENY"
        return response

    @app.get(base)
    async def home():
        return HTMLResponse(html)

    @app.post(base + "start")
    async def start(spec: Launch):
        nonlocal current
        if current and current.status in ("starting", "running"):
            raise HTTPException(409, "Already running")
        current = Show(spec, root)
        threading.Thread(target=current.run).start()
        return {"id": current.id}

    @app.post(base + "stop")
    async def stop(target: dict[str, str]):
        if not current or target.get("id") != current.id:
            raise HTTPException(404)
        current.stopped.set()
        return {"ok": True}

    @app.get(base + "progress")
    def progress(after: int = 0):
        return current.progress(max(after, 0)) if current else {"status": "idle"}

    @app.get(base + "recording")
    async def recording(id: str):
        if not current or id != current.id or current.status != "finished":
            raise HTTPException(404)
        return FileResponse(current.file, filename="day.json")

    return app


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--no-open", action="store_true")
    args = parser.parse_args()
    with socket.socket() as sock:
        sock.bind(("127.0.0.1", 0))
        origin = f"http://127.0.0.1:{sock.getsockname()[1]}"
        token = secrets.token_urlsafe(24)
        url = f"{origin}/{token}/"
        app = application(origin, token, Path("test-results/day").resolve())
        print(url, flush=True)
        if not args.no_open:
            threading.Timer(0.6, webbrowser.open, args=[url]).start()
        uvicorn.Server(
            uvicorn.Config(app, access_log=False, log_level="warning", proxy_headers=False)
        ).run(sockets=[sock])
