#!/usr/bin/env python3
"""Optional single-user HTTPS-proxied runner. No code runs in the web process."""
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
import hmac
import json
import os
import threading
from jobs import execute

TOKEN = os.environ.get('TECH_RUNNER_TOKEN', '')
ORIGIN = os.environ.get('TECH_RUNNER_ORIGIN', 'https://mikkk-0.github.io')
GATE = threading.BoundedSemaphore(1)


class Handler(BaseHTTPRequestHandler):
    server_version = 'TechRunner/1'

    def log_message(self, fmt, *args):
        # Never log request bodies, code or credentials.
        pass

    def reply(self, status, value):
        body = json.dumps(value, ensure_ascii=False).encode()
        self.send_response(status)
        self.send_header('Content-Type', 'application/json; charset=utf-8')
        self.send_header('Content-Length', str(len(body)))
        self.send_header('Cache-Control', 'no-store')
        self.send_header('Vary', 'Origin')
        if self.headers.get('Origin') == ORIGIN:
            self.send_header('Access-Control-Allow-Origin', ORIGIN)
            self.send_header('Access-Control-Allow-Headers', 'Authorization, Content-Type')
            self.send_header('Access-Control-Allow-Methods', 'GET, POST, OPTIONS')
        self.end_headers()
        self.wfile.write(body)

    def authorized(self):
        return bool(TOKEN) and hmac.compare_digest(self.headers.get('Authorization', ''), 'Bearer ' + TOKEN) and self.headers.get('Origin', ORIGIN) == ORIGIN

    def do_OPTIONS(self):
        self.reply(204 if self.headers.get('Origin') == ORIGIN else 403, {})

    def do_GET(self):
        if not self.authorized():
            return self.reply(401, {'error': 'Требуется авторизация'})
        self.reply(200, {'status': 'ok'}) if self.path == '/health' else self.reply(404, {'error': 'Not found'})

    def do_POST(self):
        if not self.authorized():
            return self.reply(401, {'error': 'Требуется авторизация'})
        if self.path != '/execute':
            return self.reply(404, {'error': 'Not found'})
        try:
            size = int(self.headers.get('Content-Length', '0'))
            if size <= 0 or size > 200000:
                return self.reply(413, {'error': 'Размер запроса должен быть до 200 КБ'})
            request = json.loads(self.rfile.read(size))
        except (ValueError, UnicodeError):
            return self.reply(400, {'error': 'Неверный JSON'})
        if not GATE.acquire(blocking=False):
            return self.reply(429, {'error': 'Предыдущий запуск ещё выполняется'})
        try:
            self.reply(200, execute(request))
        except ValueError as exc:
            self.reply(400, {'error': str(exc)})
        finally:
            GATE.release()


if __name__ == '__main__':
    if len(TOKEN) < 24:
        raise SystemExit('TECH_RUNNER_TOKEN must contain at least 24 characters')
    ThreadingHTTPServer(('127.0.0.1', int(os.environ.get('PORT', '8090'))), Handler).serve_forever()
