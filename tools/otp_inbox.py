"""Loopback-only signed SMS and email receiver for the disposable Playwright API."""

import hmac
import json
import secrets
from contextlib import contextmanager
from http.server import BaseHTTPRequestHandler, HTTPServer
from threading import Thread


@contextmanager
def test_inbox():
    key = secrets.token_urlsafe(48)
    path = "/" + secrets.token_urlsafe(24)
    inbox = {}

    class Inbox(BaseHTTPRequestHandler):
        def log_message(self, *_):
            pass

        def do_POST(self):
            raw = self.rfile.read(int(self.headers["Content-Length"]))
            signature = hmac.digest(key.encode(), raw, "sha256").hex()
            if self.path != path or not hmac.compare_digest(
                signature, self.headers.get("X-SwachchhoHat-Signature", "")
            ):
                return self.send_error(403)
            body = json.loads(raw)
            prefix = "email-" if body.get("email") == "otp@example.test" else ""
            if not prefix and body.get("phone") != "+8801712345678":
                return self.send_error(400)
            if body["request_id"] != self.headers["Idempotency-Key"]:
                return self.send_error(400)
            inbox[prefix + body["purpose"]] = body["code"]
            self.send_response(204)
            self.end_headers()

        def do_GET(self):
            code = inbox.pop(self.path[len(path) + 1 :], None) if self.path.startswith(path + "/") else None
            if code is None:
                return self.send_error(404)
            self.send_response(200)
            self.end_headers()
            self.wfile.write(code.encode())

    with HTTPServer(("127.0.0.1", 0), Inbox) as server:
        thread = Thread(target=server.serve_forever, daemon=True)
        thread.start()
        try:
            yield f"http://127.0.0.1:{server.server_port}{path}", key
        finally:
            server.shutdown()
            thread.join()
