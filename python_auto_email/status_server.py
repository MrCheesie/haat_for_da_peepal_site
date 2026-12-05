#!/usr/bin/env python3
"""
Status server for cron.py monitoring.
Serves a webpage and JSON API showing whether cron.py is running.
"""
import os
import subprocess
import sys
import json
import threading
import time
from http.server import HTTPServer, BaseHTTPRequestHandler
from urllib.parse import urlparse

SCRIPT_DIR = os.path.dirname(os.path.abspath(__file__))
CRON_SCRIPT = os.path.join(SCRIPT_DIR, 'cron.py')
HOST = '0.0.0.0'
PORT = 8765


def is_cron_running():
    """Check if cron.py is currently running."""
    try:
        # Find processes running cron.py
        result = subprocess.run(
            ['pgrep', '-f', 'python.*cron\\.py'],
            capture_output=True,
            text=True
        )
        pids = result.stdout.strip().split('\n') if result.stdout.strip() else []
        # Filter out this status server's own PID if it matches
        current_pid = str(os.getpid())
        pids = [pid for pid in pids if pid != current_pid]
        return len(pids) > 0, pids
    except Exception:
        return False, []


class StatusHandler(BaseHTTPRequestHandler):
    def do_GET(self):
        parsed = urlparse(self.path)
        path = parsed.path

        if path == '/api':
            self.send_json()
        elif path == '/' or path == '/status':
            self.send_html()
        else:
            self.send_error(404)

    def send_json(self):
        running, pids = is_cron_running()
        response = {
            'status': 'running' if running else 'not running',
            'script': 'cron.py',
            'pids': pids,
            'checked_at': time.strftime('%Y-%m-%d %H:%M:%S')
        }
        self.send_response(200)
        self.send_header('Content-Type', 'application/json')
        self.send_header('Access-Control-Allow-Origin', '*')
        self.end_headers()
        self.wfile.write(json.dumps(response, indent=2).encode())

    def send_html(self):
        running, pids = is_cron_running()
        status_text = 'RUNNING' if running else 'NOT RUNNING'
        status_class = 'running' if running else 'not-running'
        pid_text = f' (PIDs: {", ".join(pids)})' if pids else ''

        html = f"""<!DOCTYPE html>
<html lang="en">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <title>cron.py Status</title>
    <style>
        body {{
            font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif;
            max-width: 600px;
            margin: 4rem auto;
            padding: 2rem;
            text-align: center;
            background: #f5f5f5;
        }}
        .card {{
            background: white;
            border-radius: 12px;
            padding: 3rem 2rem;
            box-shadow: 0 2px 12px rgba(0,0,0,0.08);
        }}
        h1 {{
            margin: 0 0 1rem;
            color: #333;
            font-size: 1.5rem;
        }}
        .status {{
            display: inline-block;
            padding: 1rem 2rem;
            border-radius: 8px;
            font-size: 2rem;
            font-weight: 700;
            margin: 1rem 0;
        }}
        .running {{
            background: #d4edda;
            color: #155724;
        }}
        .not-running {{
            background: #f8d7da;
            color: #721c24;
        }}
        .details {{
            margin-top: 1.5rem;
            padding-top: 1.5rem;
            border-top: 1px solid #eee;
            font-size: 0.9rem;
            color: #666;
        }}
        .details p {{
            margin: 0.5rem 0;
        }}
        .api-link {{
            display: inline-block;
            margin-top: 1rem;
            padding: 0.5rem 1rem;
            background: #007bff;
            color: white;
            text-decoration: none;
            border-radius: 6px;
            font-size: 0.9rem;
        }}
        .api-link:hover {{
            background: #0056b3;
        }}
        .refresh {{
            margin-top: 1rem;
            padding: 0.5rem 1rem;
            background: #6c757d;
            color: white;
            border: none;
            border-radius: 6px;
            cursor: pointer;
            font-size: 0.9rem;
        }}
    </style>
</head>
<body>
    <div class="card">
        <h1>cron.py Status</h1>
        <div class="status {status_class}">{status_text}{pid_text}</div>
        <div class="details">
            <p>Checked at: {time.strftime('%Y-%m-%d %H:%M:%S')}</p>
            <p>Script: {CRON_SCRIPT}</p>
        </div>
        <a href="/api" class="api-link">View JSON API</a>
        <button class="refresh" onclick="location.reload()">Refresh</button>
    </div>
    <script>
        // Auto-refresh every 10 seconds
        setTimeout(() => location.reload(), 10000);
    </script>
</body>
</html>"""
        self.send_response(200)
        self.send_header('Content-Type', 'text/html')
        self.end_headers()
        self.wfile.write(html.encode())

    def log_message(self, format, *args):
        # Suppress default log messages
        pass


def run_server():
    server = HTTPServer((HOST, PORT), StatusHandler)
    print(f"Status server running on http://{HOST}:{PORT}")
    print(f"  Web UI: http://localhost:{PORT}/")
    print(f"  JSON API: http://localhost:{PORT}/api")
    print(f"Checking for: {CRON_SCRIPT}")
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        print("\nShutting down...")
        server.shutdown()


if __name__ == '__main__':
    run_server()