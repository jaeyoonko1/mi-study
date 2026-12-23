import asyncio
import errno
import http.client
import json
import os
import re
import socket
import subprocess
import sys
import threading
import time
import uuid
from concurrent.futures import CancelledError
from contextlib import closing, contextmanager
from pathlib import Path
from unittest.mock import patch

import pytest

from engine.mi_lab import server

ROOT = Path(__file__).resolve().parents[1]
ADDRESS = ("127.0.0.1", 8931)
HOST = "127.0.0.1:8931"
ORIGIN = "http://" + HOST
CAPS = "/api/capabilities"
RUN = "/api/run"
CANCEL = "/api/cancel"
PARAMS = dict(mode="BF", wl=436, na=0.6, px=160, expo=6000, gain=1, size=200, k=5)


def request(**overrides):
    return {**dict(job=str(uuid.uuid4()), id="o_cnr", version=1, params=PARAMS, seed=7),
            **overrides}


def connect(path, body=None, *, token=None, headers=None, chunked=False):
    conn = http.client.HTTPConnection(*ADDRESS, timeout=15)
    conn.putrequest("GET" if body is None else "POST", path, skip_host=True)
    fields = {"Host": HOST}
    if token:
        fields.update({"Origin": ORIGIN, "Authorization": "Bearer " + token,
                       "Content-Type": "application/json"})
    if body is not None:
        if not isinstance(body, bytes):
            body = json.dumps(body).encode()
        if chunked:
            fields["Transfer-Encoding"] = "chunked"
            body = [body[:8192], body[8192:]]
        else:
            fields["Content-Length"] = str(len(body))
    fields.update(headers or {})
    for key, values in fields.items():
        for value in values if isinstance(values, list) else [values]:
            conn.putheader(key, value)
    conn.endheaders(body, encode_chunked=chunked)
    return conn, conn.getresponse()


def fetch(*args, **kwargs):
    conn, response = connect(*args, **kwargs)
    with closing(conn), response:
        return response.status, response.headers, response.read()


def wait_until(predicate):
    deadline = time.monotonic() + 8
    while not predicate():
        assert time.monotonic() < deadline, "timed out waiting for server state"
        time.sleep(0.01)


@pytest.fixture(scope="module")
def html():
    if server.INDEX.is_file():
        return server.INDEX.read_text(encoding="utf-8")
    # The G worker can test before A has built dist. Reuse the actual JS control schema.
    schemas = subprocess.check_output(["node", "--input-type=module", "-e", """
      import {labSchema} from './web/src/contract.js';
      const schemas = [];
      for (const id of ['o_cnr', 'r_reference', 'l_basics']) {
        const {register} = await import('./web/src/labs/' + id + '.js');
        schemas.push(labSchema(register({})));
      }
      console.log(JSON.stringify(schemas));
    """], cwd=ROOT).decode()
    return (
        """<meta http-equiv="Content-Security-Policy" content="default-src 'none'; """
        """script-src 'sha256-abc'; worker-src blob:; connect-src 'none'">"""
        '<meta name="mi-token" content="">'
        f'<script type="application/json" id="mi-schema">{schemas}</script>'
    )


@contextmanager
def running(html):
    sock = server.bind(0)
    address = sock.getsockname()
    host = f"127.0.0.1:{address[1]}"
    with sock, patch.multiple(sys.modules[__name__], ADDRESS=address, HOST=host, ORIGIN="http://" + host):
        app = server.create_app(html, port=address[1])
        service = server.make_server(app, port=address[1])
        thread = threading.Thread(target=service.run, kwargs={"sockets": [sock]}, daemon=True)
        thread.start()
        try:
            wait_until(lambda: service.started)
            status, headers, page = fetch("/")
            assert status == 200 and headers["Cache-Control"] == "no-store"
            token = re.search(rb'<meta name="mi-token" content="([\w-]+)">', page)[1].decode()
            yield app, token
        finally:
            service.should_exit = True
            thread.join(10)
            assert not thread.is_alive()


@pytest.fixture(scope="module")
def live(html):
    with running(html) as instance:
        yield instance


def test_restart_rotates_token(html):
    with running(html) as (_, previous):
        assert fetch(CAPS, {}, token=previous)[0] == 200
    with running(html) as (_, current):
        assert current != previous
        assert fetch(CAPS, {}, token=previous)[0] == 401


def test_busy_port_preserves_listener(live):
    _, token = live
    with pytest.raises(OSError) as occupied:
        server.bind(ADDRESS[1])
    assert occupied.value.errno == errno.EADDRINUSE
    result = subprocess.run(
        [sys.executable, "-B", "-m", "engine.mi_lab.server", "--port", str(ADDRESS[1])], cwd=ROOT,
        env={**os.environ, "PYTHONUTF8": "1"}, capture_output=True, timeout=15, encoding="utf-8"
    )
    assert result.returncode == 1
    assert f"{HOST} 포트가 이미 사용 중입니다. 실행 중인 MI 엔진을 확인한 뒤 다시 시도하세요." in result.stderr
    with pytest.raises(OSError) as still_occupied:
        server.bind(ADDRESS[1])
    assert still_occupied.value.errno == errno.EADDRINUSE
    assert fetch(CAPS, {}, token=token)[0] == 200


def test_index_serves_same_script_and_server_csp(live, html):
    _, token = live
    status, headers, page = fetch("/index.html", headers={"Origin": ORIGIN})
    assert status == 200 and headers["Cache-Control"] == "no-store"
    assert b'http-equiv="Content-Security-Policy"' not in page
    csp = headers["Content-Security-Policy"]
    assert "connect-src 'self'" in csp and "frame-ancestors 'none'" in csp
    assert "connect-src 'none'" not in csp
    assert re.search("sha256-[^']+", html)[0] in csp
    assert page.decode().replace(token, "") == re.sub(
        r'<meta http-equiv="Content-Security-Policy" content="[^"]+">', "", html, count=1
    )
    assert not headers.get("Access-Control-Allow-Origin")
    assert fetch("/", headers={"Origin": "null"})[0] == 403
    assert fetch("/", headers={"Host": "localhost:8931"})[0] == 403
    assert fetch(CAPS)[0] != 200
    for path in ("/docs", "/redoc", "/openapi.json"):
        assert fetch(path)[0] != 200


def test_headers_and_log_privacy(live, caplog, capsys):
    _, token = live
    for name, invalid, status in [
        ("Authorization", ["", "Bearer bad", "null"], 401),
        ("Origin", ["null", "http://localhost:8931", ORIGIN + "/"], 403),
        ("Host", ["localhost:8931", "127.0.0.1:8764"], 403),
        ("Content-Type", ["text/plain", "application/jsonp"], 415),
    ]:
        valid = {"Origin": ORIGIN, "Authorization": "Bearer " + token,
                 "Host": HOST, "Content-Type": "application/json"}[name]
        for value in [[], [valid, valid], *invalid]:
            code = fetch(CAPS, {}, token=token, headers={name: value})[0]
            # h11 rejects malformed HTTP/1.1 Host cardinality before ASGI.
            if name == "Host" and isinstance(value, list):
                assert code in (400, 403)
            else:
                assert code == status
    marker = "private_body_and_header_517"
    assert fetch(RUN, {"path": marker}, token=token, headers={"X-Private": marker})[0] == 422
    output = caplog.text + "".join(capsys.readouterr())
    assert token not in output and marker not in output


def test_asgi_rejects_missing_or_repeated_host(live):
    app, _ = live

    async def check(headers):
        events = []

        async def send(message):
            events.append(message)

        scope = {"type": "http", "method": "GET", "path": "/", "headers": headers}
        await app(scope, None, send)
        assert events[0]["status"] == 403

    asyncio.run(check([]))
    asyncio.run(check([(b"host", HOST.encode())] * 2))


def test_limits_schema_and_capabilities(live):
    _, token = live
    for chunked in [False, True]:
        for length, expected in [(16384, 200), (16385, 413)]:
            body = b"{}" + b" " * (length - 2)
            assert fetch(CAPS, body, token=token, chunked=chunked)[0] == expected
    assert fetch(CAPS, {"extra": 1}, token=token)[0] == 422
    assert fetch(CANCEL, {"job": "invalid"}, token=token)[0] == 422
    for payload in [
        b"{", b"\xff", b'{"id":1,"id":2}', [], None, request(job="x"),
        request(id="../train"), request(version=True), request(version=2), request(seed=-1),
        request(seed=2**32), request(seed=False), request(seed=1.5), request(code="x"),
        request(params={}), request(params={**PARAMS, "extra": 1}),
        *(request(params={**PARAMS, k: v}) for k, v in [
            ("mode", "bad"), ("mode", 1), ("wl", "436"), ("wl", 0), ("na", 0.605),
            ("gain", True), ("gain", float("nan")), ("gain", float("inf")), ("gain", 10**400)
        ]),
    ]:
        assert fetch(RUN, b"null" if payload is None else payload, token=token)[0] == 422
    status, _, body = fetch(CAPS, {}, token=token)
    caps = json.loads(body)
    assert status == 200 and set(caps["labs"]) >= {"o_cnr", "r_reference"}
    assert caps["torch"] == ("l_basics" in caps["labs"])
    assert caps["device"] in (["cuda", "cpu"] if caps["torch"] else [None])
    if not caps["torch"]:
        p = dict(opt="sgd", lr=-2.5, bs=5, ep=40, hid=12, wd=0, n=300, t=0.5)
        assert fetch(RUN, request(id="l_basics", params=p), token=token)[0] == 503


@pytest.mark.parametrize("lab,params", [
    ("o_cnr", PARAMS),
    ("r_reference", dict(dx=0, dy=0, cd=0, br=0, ns=3, th=24, ar=3)),
])
def test_real_ndjson(live, lab, params):
    app, token = live
    req = request(id=lab, params=params, seed=2**32 - 1)
    status, headers, body = fetch(RUN, req, token=token)
    assert status == 200 and headers["Content-Type"].startswith("application/x-ndjson")
    messages = [json.loads(line) for line in body.splitlines()]
    assert all(m["job"] == req["job"] for m in messages)
    fractions = [m["fraction"] for m in messages[:-1]]
    assert fractions == sorted(set(fractions)) and fractions[0] == 0 and fractions[-1] == 1
    assert messages[-1]["type"] == "result"
    result = messages[-1]["result"]
    assert result["p"] == params
    if lab == "o_cnr":
        assert len(result["cur"]) == 48
    else:
        assert len(result["D"]) == 132 * 92 and result["m"]["tp"] == 3
    wait_until(lambda: not app.state.jobs)


def test_worker_error_does_not_echo_input(live, monkeypatch, caplog):
    app, token = live
    marker = "private_error_684"

    def fail(params, seed, report, cancelled):
        raise ValueError(marker)

    monkeypatch.setitem(server.RUNNERS, "o_cnr", fail)
    status, _, body = fetch(RUN, request(), token=token)
    assert status == 200
    assert [json.loads(line)["type"] for line in body.splitlines()] == ["progress", "error"]
    assert marker not in caplog.text and marker.encode() not in body
    wait_until(lambda: not app.state.jobs)


@pytest.mark.parametrize("disconnect", [False, True])
def test_duplicate_cancel_disconnect_and_cleanup(live, monkeypatch, disconnect):
    app, token = live
    stopped = threading.Event()

    def slow(params, seed, report, cancelled):
        report(0.25)
        wait_until(cancelled)
        stopped.set()
        raise CancelledError

    monkeypatch.setitem(server.RUNNERS, "o_cnr", slow)
    req = request()
    conn, response = connect(RUN, req, token=token)
    with closing(conn), response:
        assert json.loads(response.readline())["fraction"] == 0
        assert json.loads(response.readline())["fraction"] == 0.25
        assert fetch(RUN, req, token=token)[0] == 409
        if not disconnect:
            assert fetch(CANCEL, {"job": req["job"]}, token=token)[0] == 204
            assert json.loads(response.read())["type"] == "error"
    assert stopped.wait(5)
    wait_until(lambda: not app.state.jobs)
    assert fetch(CANCEL, {"job": req["job"]}, token=token)[0] == 204


def test_default_and_custom_port(html):
    assert server.ADDRESS == ("127.0.0.1", 8931)
    with patch.object(server, "bind", side_effect=PermissionError(errno.EACCES, "in use")) as bind:
        assert server.main([]) == 1
        bind.assert_called_once_with(8931)
    with patch.object(server, "bind", return_value=socket.socket()) as bind:
        with patch.object(server, "make_server"):
            assert server.main(["--port", "9321"]) == 0
        bind.assert_called_once_with(9321)
    with running(html) as (_, token):
        assert fetch(CAPS, {}, token=token)[0] == 200
        assert fetch("/", headers={"Host": "127.0.0.1:8931"})[0] == 403
        assert fetch(CAPS, {}, token=token, headers={"Origin": "http://127.0.0.1:8931"})[0] == 403


@pytest.mark.parametrize("port", ["0", "-1", "65536", "abc"])
def test_invalid_cli_port(port):
    with pytest.raises(SystemExit) as error:
        server.main(["--port", port])
    assert error.value.code == 2


def test_web_adapter_on_live_custom_port(live):
    # Node fetch needs an absolute URL and the Origin normally supplied by the browser.
    script = r"""
        import assert from 'node:assert/strict';
        import { createPython } from './web/src/engine/python.js';
        import { createExecutor } from './web/src/engine/browser.js';
        import { defaults } from './web/src/contract.js';
        globalThis.location = new URL(process.argv[1]);
        const http = globalThis.fetch;
        const html = await (await http(location)).text();
        const token = html.match(/<meta name="mi-token" content="([^"]+)">/)[1];
        globalThis.fetch = (path, opts) => http(new URL(path, location), {
          ...opts, headers: { ...opts.headers, Origin: location.origin }
        });
        const client = createPython(token);
        const caps = await client.capabilities();
        for (const id of ['o_cnr', 'r_reference']) {
          assert.ok(caps.labs.includes(id));
          const { register } = await import('./web/src/labs/' + id + '.js');
          const lab = register({});
          const execute = createExecutor(new Map([[id, lab]]), '', client, assert.fail);
          const p = defaults(lab);
          const r = await execute('python', id, p, 7, new AbortController().signal, () => {});
          assert.deepEqual(r.p, p);
          assert.ok(Number.isInteger(r.m.fp));
        }
    """
    subprocess.run(["node", "--input-type=module", "-e", script, ORIGIN],
                   cwd=ROOT, check=True, timeout=30)
