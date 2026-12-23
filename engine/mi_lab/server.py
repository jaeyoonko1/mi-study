"""Loopback-only MI engine serving the offline build and per-job NDJSON."""

import argparse
import asyncio
import errno
import json
import logging
import math
import re
import secrets
import socket
import sys
from concurrent.futures import CancelledError
from pathlib import Path
from threading import Event

import uvicorn
from fastapi import FastAPI, HTTPException, Request, Response
from fastapi.responses import HTMLResponse, StreamingResponse
from starlette.requests import ClientDisconnect
from starlette.types import ASGIApp, Receive, Scope, Send

from . import optics, samples, train

ADDRESS = ("127.0.0.1", 8931)
INDEX = Path(__file__).resolve().parents[2] / "dist" / "index.html"
RUNNERS = {"o_cnr": optics.run, "r_reference": samples.run, "l_basics": train.run}
LIMIT = 16 * 1024
UUID4 = re.compile(r"[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}", re.I)
TOKEN_META = '<meta name="mi-token" content="">'
LOG = logging.getLogger(__name__)


def _page(html: str, token: str) -> tuple[str, str, dict]:
    csp = re.search(r'<meta http-equiv="Content-Security-Policy" content="([^"]+)">', html)
    schema = re.search(r'<script type="application/json" id="mi-schema">(.*?)</script>', html, re.S)
    if not csp or "connect-src 'none'" not in csp[1] or not schema or html.count(TOKEN_META) != 1:
        raise ValueError("dist/index.html 형식이 잘못되었습니다. 다시 빌드하세요.")
    policy = csp[1].replace("connect-src 'none'", "connect-src 'self'") + "; frame-ancestors 'none'"
    page = html.replace(csp[0], "", 1).replace(TOKEN_META, f'<meta name="mi-token" content="{token}">')
    return page, policy, {s["id"]: s for s in json.loads(schema[1])}


class _Guard:
    def __init__(self, app: ASGIApp, token: str, port: int):
        self.host = ADDRESS[0] if port == 80 else f"{ADDRESS[0]}:{port}"
        self.origin = "http://" + self.host
        self.app = app
        self.authorization = ("Bearer " + token).encode("ascii")

    def _reject(self, req: Request) -> int | None:
        if req.headers.getlist("host") != [self.host]:
            return 403
        origins = req.headers.getlist("origin")
        if req.method == "GET" and req.url.path in ("/", "/index.html"):
            return None if not origins or origins == [self.origin] else 403
        if origins != [self.origin]:
            return 403
        auth = req.headers.getlist("authorization")
        if len(auth) != 1 or not secrets.compare_digest(auth[0].encode("latin-1"), self.authorization):
            return 401
        return None

    async def __call__(self, scope: Scope, receive: Receive, send: Send) -> None:
        if scope["type"] == "http":
            status = self._reject(Request(scope))
            if status:
                await Response(status_code=status)(scope, receive, send)
                return
        await self.app(scope, receive, send)


def _unique(pairs: list) -> dict:
    obj = dict(pairs)
    if len(obj) != len(pairs):
        raise ValueError("duplicate key")
    return obj


async def _body(req: Request, keys: set[str]) -> dict:
    types = req.headers.getlist("content-type")
    if len(types) != 1 or types[0].split(";", 1)[0].strip().lower() != "application/json":
        raise HTTPException(415)
    lengths = req.headers.getlist("content-length")
    if lengths:
        if len(lengths) != 1 or not re.fullmatch(r"[0-9]+", lengths[0]):
            raise HTTPException(400)
        if len(lengths[0].lstrip("0")) > 5 or int(lengths[0].lstrip("0") or "0") > LIMIT:
            raise HTTPException(413)
    data = bytearray()
    try:
        async for chunk in req.stream():
            if len(data) + len(chunk) > LIMIT:
                raise HTTPException(413)
            data.extend(chunk)
        value = json.loads(data.decode("utf-8"), object_pairs_hook=_unique)
    except (ValueError, RecursionError, ClientDisconnect) as exc:
        raise HTTPException(422) from exc
    if not isinstance(value, dict) or value.keys() != keys:
        raise HTTPException(422)
    if "job" in keys and (not isinstance(value["job"], str) or not UUID4.fullmatch(value["job"])):
        raise HTTPException(422)
    return value


def _validate(payload: dict, schemas: dict) -> None:
    lab = payload["id"]
    if not isinstance(lab, str) or lab not in schemas or lab not in RUNNERS:
        raise HTTPException(422)
    schema = schemas[lab]
    version, seed, params = payload["version"], payload["seed"], payload["params"]
    if type(version) is not int or version != schema["version"]:
        raise HTTPException(422)
    if type(seed) is not int or not 0 <= seed <= 0xFFFFFFFF:
        raise HTTPException(422)
    controls = schema["controls"]
    if not isinstance(params, dict) or params.keys() != {c["k"] for c in controls}:
        raise HTTPException(422)
    for c in controls:
        v = params[c["k"]]
        if "seg" in c:
            if not isinstance(v, str) or v not in c["seg"]:
                raise HTTPException(422)
        else:
            if type(v) not in (int, float) or not c["min"] <= v <= c["max"] or not math.isfinite(v):
                raise HTTPException(422)
            ticks = (v - c["min"]) / c["step"]
            if abs(ticks - round(ticks)) > 1e-9:
                raise HTTPException(422)
    if "python" not in schema["engine"]:
        raise HTTPException(503)


class _JobResponse(StreamingResponse):
    """Keep the id reserved until both the stream and its worker finish."""

    def __init__(self, payload: dict, jobs: dict[str, Event]):
        self.payload = payload
        self.jobs = jobs
        self.stop = Event()
        self.loop = asyncio.get_running_loop()
        self.queue = asyncio.Queue()
        self.jobs[payload["job"]] = self.stop
        super().__init__(self._stream(), media_type="application/x-ndjson")

    def _emit(self, kind: str, **fields) -> None:
        line = json.dumps({"job": self.payload["job"], "type": kind, **fields},
                          allow_nan=False, separators=(",", ":")) + "\n"
        self.loop.call_soon_threadsafe(self.queue.put_nowait, line)

    def _compute(self) -> None:
        previous = -1.0

        def report(fraction: float) -> None:
            nonlocal previous
            if self.stop.is_set():
                raise CancelledError
            if not previous <= fraction <= 1 or fraction < 0:
                raise ValueError("invalid progress")
            if fraction != previous:
                self._emit("progress", fraction=fraction)
                previous = fraction

        lab = self.payload["id"]
        try:
            report(0)
            result = RUNNERS[lab](self.payload["params"], self.payload["seed"], report, self.stop.is_set)
            report(1)
            self._emit("result", result=result)
        except CancelledError:
            self._emit("error", message="계산이 취소되었습니다.")
        except Exception as exc:
            # Never send or log exception text: native libraries may echo input.
            LOG.error("MI computation failed (%s, %s)", lab, type(exc).__name__)
            self._emit("error", message="실험 계산에 실패했습니다.")
        finally:
            self.loop.call_soon_threadsafe(self.queue.put_nowait, None)

    async def _stream(self):
        while (line := await self.queue.get()) is not None:
            yield line

    async def __call__(self, scope: Scope, receive: Receive, send: Send) -> None:
        worker = self.loop.run_in_executor(None, self._compute)
        try:
            await super().__call__(scope, receive, send)
        finally:
            self.stop.set()
            worker.add_done_callback(lambda _: self.jobs.pop(self.payload["job"], None))


def create_app(html: str | None = None, *, port: int = ADDRESS[1]) -> FastAPI:
    token = secrets.token_urlsafe(32)
    page, policy, schemas = _page(INDEX.read_text(encoding="utf-8") if html is None else html, token)
    app = FastAPI(docs_url=None, redoc_url=None, openapi_url=None, redirect_slashes=False)
    app.add_middleware(_Guard, token=token, port=port)
    jobs: dict[str, Event] = {}
    app.state.jobs = jobs

    @app.get("/")
    @app.get("/index.html")
    async def index() -> Response:
        return HTMLResponse(page, headers={"Cache-Control": "no-store", "Content-Security-Policy": policy})

    @app.post("/api/capabilities")
    async def capabilities(req: Request) -> dict:
        await _body(req, set())
        device = await asyncio.to_thread(train.device)
        labs = [k for k, s in schemas.items() if k in RUNNERS and "python" in s["engine"]
                and (k != "l_basics" or device)]
        return {"labs": labs, "torch": device is not None, "device": device}

    @app.post("/api/run")
    async def run(req: Request) -> Response:
        data = await _body(req, {"job", "id", "version", "params", "seed"})
        _validate(data, schemas)
        if data["id"] == "l_basics" and await asyncio.to_thread(train.device) is None:
            raise HTTPException(503)
        if data["job"] in jobs:
            raise HTTPException(409)
        return _JobResponse(data, jobs)

    @app.post("/api/cancel")
    async def cancel(req: Request) -> Response:
        data = await _body(req, {"job"})
        event = jobs.get(data["job"])
        if event:
            event.set()
        return Response(status_code=204)

    return app


def bind(port: int = ADDRESS[1]) -> socket.socket:
    sock = socket.socket(socket.AF_INET, socket.SOCK_STREAM)
    try:
        if sys.platform != "win32":
            sock.setsockopt(socket.SOL_SOCKET, socket.SO_REUSEADDR, 1)
        sock.bind((ADDRESS[0], port))
        return sock
    except OSError:
        sock.close()
        raise


def make_server(app: FastAPI, *, port: int = ADDRESS[1]) -> uvicorn.Server:
    return uvicorn.Server(uvicorn.Config(
        app, host=ADDRESS[0], port=port, workers=1, proxy_headers=False,
        access_log=False, ws="none", log_level="warning",
    ))


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="MI 검사 실습 로컬 엔진")
    parser.add_argument("--port", type=int, default=ADDRESS[1], help="로컬 포트 (기본값 %(default)s)")
    port = parser.parse_args(argv).port
    if not 1 <= port <= 65535:
        parser.error("--port 범위는 1~65535입니다.")
    try:
        sock = bind(port)
    except OSError as exc:
        if exc.errno == errno.EADDRINUSE or getattr(exc, "winerror", None) == 10048:
            reason = "포트가 이미 사용 중입니다. 실행 중인 MI 엔진을 확인한 뒤 다시 시도하세요."
        elif exc.errno == errno.EACCES:
            reason = "포트를 열 수 없습니다. 다른 프로그램의 점유 여부와 사용 권한을 확인하세요."
        else:
            raise
        print(f"{ADDRESS[0]}:{port} {reason} --port 옵션으로 다른 포트를 지정할 수 있습니다.",
              file=sys.stderr)
        return 1
    with sock:
        if not INDEX.is_file():
            print("dist/index.html이 없습니다. node web/build.mjs로 먼저 빌드하세요.", file=sys.stderr)
            return 1
        print(f"MI 검사 실습 http://{ADDRESS[0]}:{port}/", flush=True)
        make_server(create_app(port=port), port=port).run(sockets=[sock])
    return 0


if __name__ == "__main__":
    sys.exit(main())
