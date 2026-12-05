#!/usr/bin/env python3
"""
Status server for cron.py monitoring.
Serves a webpage and JSON API showing whether cron.py is running,
recent activity, emails sent, and errors.
"""
import os
import subprocess
import sys
import json
import threading
import time
from http.server import HTTPServer, BaseHTTPRequestHandler
from urllib.parse import urlparse
from datetime import datetime

SCRIPT_DIR = os.path.dirname(os.path.abspath(__file__))
STATUS_FILE = os.path.join(SCRIPT_DIR, 'status.json')
CRON_SCRIPT = os.path.join(SCRIPT_DIR, 'cron.py')
HOST = '0.0.0.0'
PORT = 8765


def read_status_file():
    """Read status from JSON file written by cron.py."""
    if not os.path.exists(STATUS_FILE):
        return None
    try:
        with open(STATUS_FILE, 'r') as f:
            return json.load(f)
    except Exception:
        return None


def is_cron_running():
    """Check if cron.py is currently running via process list."""
    try:
        result = subprocess.run(
            ['pgrep', '-f', 'python.*cron\\.py'],
            capture_output=True,
            text=True
        )
        pids = result.stdout.strip().split('\n') if result.stdout.strip() else []
        current_pid = str(os.getpid())
        pids = [pid for pid in pids if pid != current_pid]
        return len(pids) > 0, pids
    except Exception:
        return False, []


def get_full_status():
    """Get combined status from file and process check."""
    file_status = read_status_file()
    process_running, pids = is_cron_running()
    
    if file_status:
        # Use file status but verify process is actually running
        status = file_status.copy()
        status['process_running'] = process_running
        status['pids'] = pids
        status['checked_at'] = datetime.now().strftime('%Y-%m-%d %H:%M:%S')
        
        # If file says running but process isn't, mark as stale
        if status.get('running') and not process_running:
            status['status'] = 'stale (process not found)'
            status['running'] = False
        else:
            status['status'] = 'running' if (status.get('running') and process_running) else 'not running'
    else:
        # Fallback to process check only
        status = {
            'running': process_running,
            'status': 'running' if process_running else 'not running',
            'pids': pids,
            'checked_at': datetime.now().strftime('%Y-%m-%d %H:%M:%S'),
            'last_run': None,
            'last_result': None,
            'emails_sent': 0,
            'errors': [],
            'process_running': process_running
        }
    
    return status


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
        status = get_full_status()
        self.send_response(200)
        self.send_header('Content-Type', 'application/json')
        self.send_header('Access-Control-Allow-Origin', '*')
        self.end_headers()
        self.wfile.write(json.dumps(status, indent=2).encode())

    def send_html(self):
        status = get_full_status()
        running = status.get('running', False)
        status_text = 'RUNNING' if running else 'NOT RUNNING'
        status_class = 'running' if running else 'not-running'
        pid_text = f' (PIDs: {", ".join(status.get("pids", []))})' if status.get('pids') else ''
        
        last_run = status.get('last_run')
        if last_run:
            try:
                dt = datetime.fromisoformat(last_run)
                last_run_str = dt.strftime('%Y-%m-%d %H:%M:%S')
            except Exception:
                last_run_str = last_run
        else:
            last_run_str = 'Never'
        
        last_result = status.get('last_result', 'unknown')
        result_class = 'running' if last_result == 'success' else 'not-running' if last_result == 'error' else ''
        
        emails_sent = status.get('emails_sent', 0)
        errors = status.get('errors', [])
        
        error_html = ''
        if errors:
            error_html = '<div class="errors"><h3>Recent Errors</h3><ul>' + ''.join(f'<li>{e}</li>' for e in errors[-5:]) + '</ul></div>'

        html = f"""<!DOCTYPE html>
<html lang="en">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <title>cron.py Status</title>
    <style>
        body {{
            font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif;
            max-width: 800px;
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
            text-align: left;
        }}
        h1 {{
            margin: 0 0 1rem;
            color: #333;
            font-size: 1.5rem;
            text-align: center;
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
        .detail-row {{
            display: flex;
            justify-content: space-between;
            padding: 0.5rem 0;
            border-bottom: 1px solid #f0f0f0;
        }}
        .detail-label {{
            color: #888;
        }}
        .detail-value {{
            font-weight: 500;
            color: #333;
        }}
        .detail-value.success {{ color: #155724; }}
        .detail-value.error {{ color: #721c24; }}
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
        .errors {{
            margin-top: 1.5rem;
            padding-top: 1.5rem;
            border-top: 1px solid #eee;
        }}
        .errors h3 {{
            color: #721c24;
            font-size: 1rem;
        }}
        .errors ul {{
            list-style: none;
            padding: 0;
            margin: 0;
        }}
        .errors li {{
            background: #f8d7da;
            color: #721c24;
            padding: 0.5rem;
            border-radius: 4px;
            margin: 0.25rem 0;
            font-size: 0.85rem;
            text-align: left;
            word-break: break-word;
        }}
        .activity {{
            margin-top: 1.5rem;
            padding-top: 1.5rem;
            border-top: 1px solid #eee;
        }}
        .activity h3 {{
            font-size: 1rem;
            color: #333;
        }}
        .activity-item {{
            display: flex;
            justify-content: space-between;
            padding: 0.5rem 0;
            border-bottom: 1px solid #f0f0f0;
        }}
        .emails-sent {{
            font-size: 1.5rem;
            font-weight: 700;
            color: #007bff;
        }}
    </style>
</head>
<body>
    <div class="card">
        <h1>cron.py Status Monitor</h1>
        <div class="status {status_class}">{status_text}{pid_text}</div>
        
        <div class="details">
            <div class="detail-row">
                <span class="detail-label">Last checked</span>
                <span class="detail-value">{status.get('checked_at', 'N/A')}</span>
            </div>
            <div class="detail-row">
                <span class="detail-label">Last run</span>
                <span class="detail-value">{last_run_str}</span>
            </div>
            <div class="detail-row">
                <span class="detail-label">Last result</span>
                <span class="detail-value {result_class}">{last_result}</span>
            </div>
            <div class="detail-row">
                <span class="detail-label">Emails sent (last run)</span>
                <span class="detail-value emails-sent">{emails_sent}</span>
            </div>
        </div>
        
        {error_html}
        
        <div class="activity">
            <h3>Activity</h3>
            <div class="activity-item">
                <span>Monitoring:</span>
                <span>{CRON_SCRIPT}</span>
            </div>
            <div class="activity-item">
                <span>Status file:</span>
                <span>{'Found' if os.path.exists(STATUS_FILE) else 'Not found'}</span>
            </div>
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
    print(f"Reading status from: {STATUS_FILE}")
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        print("\nShutting down...")
        server.shutdown()


if __name__ == '__main__':
    run_server()