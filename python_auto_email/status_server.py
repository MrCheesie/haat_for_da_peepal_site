#!/usr/bin/env python3
"""
Status server for cron.py monitoring.
Serves a webpage and JSON API showing whether cron.py is running,
recent activity, emails sent, and errors.
Also provides /health and /health/api endpoints for system monitoring.
"""
import os
import subprocess
import sys
import json
import threading
import time
import platform
from http.server import HTTPServer, BaseHTTPRequestHandler
from urllib.parse import urlparse
from datetime import datetime

try:
    import psutil
    HAS_PSUTIL = True
except ImportError:
    HAS_PSUTIL = False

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


def get_system_health():
    """Get system health metrics (RAM, CPU, disk, uptime)."""
    health = {
        'timestamp': datetime.now().isoformat(),
        'platform': platform.system(),
        'platform_version': platform.version(),
        'python_version': platform.python_version(),
    }
    
    if HAS_PSUTIL:
        # CPU
        health['cpu'] = {
            'percent': psutil.cpu_percent(interval=0.1),
            'count_logical': psutil.cpu_count(logical=True),
            'count_physical': psutil.cpu_count(logical=False),
            'load_avg': os.getloadavg() if hasattr(os, 'getloadavg') else None,
        }
        
        # Memory
        mem = psutil.virtual_memory()
        health['memory'] = {
            'total_bytes': mem.total,
            'available_bytes': mem.available,
            'used_bytes': mem.used,
            'percent': mem.percent,
            'total_gb': round(mem.total / (1024**3), 2),
            'available_gb': round(mem.available / (1024**3), 2),
            'used_gb': round(mem.used / (1024**3), 2),
        }
        
        # Disk (for the script directory)
        disk = psutil.disk_usage(SCRIPT_DIR)
        health['disk'] = {
            'total_bytes': disk.total,
            'used_bytes': disk.used,
            'free_bytes': disk.free,
            'percent': round((disk.used / disk.total) * 100, 1),
            'total_gb': round(disk.total / (1024**3), 2),
            'free_gb': round(disk.free / (1024**3), 2),
        }
        
        # Process info for this server
        try:
            proc = psutil.Process(os.getpid())
            health['this_process'] = {
                'pid': os.getpid(),
                'memory_mb': round(proc.memory_info().rss / (1024**2), 1),
                'cpu_percent': proc.cpu_percent(),
                'threads': proc.num_threads(),
                'create_time': datetime.fromtimestamp(proc.create_time()).isoformat(),
            }
        except Exception:
            pass
        
        # Cron process info if running
        cron_running, cron_pids = is_cron_running()
        if cron_running and cron_pids:
            cron_procs = []
            for pid_str in cron_pids:
                try:
                    pid = int(pid_str)
                    proc = psutil.Process(pid)
                    cron_procs.append({
                        'pid': pid,
                        'memory_mb': round(proc.memory_info().rss / (1024**2), 1),
                        'cpu_percent': proc.cpu_percent(),
                        'status': proc.status(),
                        'create_time': datetime.fromtimestamp(proc.create_time()).isoformat(),
                    })
                except Exception:
                    pass
            health['cron_processes'] = cron_procs
    else:
        # Fallback without psutil
        health['cpu'] = {'percent': None, 'note': 'psutil not installed'}
        health['memory'] = {'percent': None, 'note': 'psutil not installed'}
        health['disk'] = {'percent': None, 'note': 'psutil not installed'}
    
    return health


def get_full_status():
    """Get combined status from file and process check."""
    file_status = read_status_file()
    process_running, pids = is_cron_running()
    
    if file_status:
        status = file_status.copy()
        status['process_running'] = process_running
        status['pids'] = pids
        status['checked_at'] = datetime.now().strftime('%Y-%m-%d %H:%M:%S')
        
        if status.get('running') and not process_running:
            status['status'] = 'stale (process not found)'
            status['running'] = False
        else:
            status['status'] = 'running' if (status.get('running') and process_running) else 'not running'
    else:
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
        elif path == '/health/api':
            self.send_health_json()
        elif path == '/health':
            self.send_health_html()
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

    def send_health_json(self):
        health = get_system_health()
        self.send_response(200)
        self.send_header('Content-Type', 'application/json')
        self.send_header('Access-Control-Allow-Origin', '*')
        self.end_headers()
        self.wfile.write(json.dumps(health, indent=2).encode())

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
            margin: 0.5rem;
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
        .links {{
            text-align: center;
            margin-top: 1.5rem;
            padding-top: 1.5rem;
            border-top: 1px solid #eee;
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
                <span class="detail-label">Total emails sent</span>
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
        
        <div class="links">
            <a href="/api" class="api-link">JSON API</a>
            <a href="/health" class="api-link">System Health</a>
            <button class="refresh" onclick="location.reload()">Refresh</button>
        </div>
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

    def send_health_html(self):
        health = get_system_health()
        
        def fmt_bytes(b):
            if b is None:
                return 'N/A'
            for unit in ['B', 'KB', 'MB', 'GB', 'TB']:
                if b < 1024:
                    return f'{b:.1f} {unit}'
                b /= 1024
            return f'{b:.1f} PB'
        
        def fmt_pct(p):
            if p is None:
                return 'N/A'
            return f'{p:.1f}%'
        
        cpu = health.get('cpu', {})
        mem = health.get('memory', {})
        disk = health.get('disk', {})
        proc = health.get('this_process', {})
        cron_procs = health.get('cron_processes', [])
        
        html = f"""<!DOCTYPE html>
<html lang="en">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <title>System Health</title>
    <style>
        body {{
            font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif;
            max-width: 900px;
            margin: 4rem auto;
            padding: 2rem;
            background: #f5f5f5;
        }}
        .card {{
            background: white;
            border-radius: 12px;
            padding: 2rem;
            box-shadow: 0 2px 12px rgba(0,0,0,0.08);
            margin-bottom: 1.5rem;
        }}
        h1 {{ text-align: center; margin: 0 0 0.5rem; color: #333; }}
        h2 {{ font-size: 1.1rem; color: #555; margin-top: 0; }}
        h3 {{ font-size: 1rem; color: #666; border-bottom: 1px solid #eee; padding-bottom: 0.5rem; }}
        .grid {{ display: grid; grid-template-columns: repeat(auto-fit, minmax(200px, 1fr)); gap: 1rem; }}
        .metric {{ background: #f8f9fa; padding: 1rem; border-radius: 8px; }}
        .metric-label {{ color: #888; font-size: 0.85rem; margin-bottom: 0.25rem; }}
        .metric-value {{ font-size: 1.5rem; font-weight: 700; color: #333; }}
        .metric-value.warn {{ color: #fd7e14; }}
        .metric-value.crit {{ color: #dc3545; }}
        .metric-value.ok {{ color: #28a745; }}
        .links {{ text-align: center; margin-top: 1rem; }}
        .api-link {{
            display: inline-block;
            margin: 0.5rem;
            padding: 0.5rem 1rem;
            background: #007bff;
            color: white;
            text-decoration: none;
            border-radius: 6px;
            font-size: 0.9rem;
        }}
        table {{ width: 100%; border-collapse: collapse; font-size: 0.9rem; }}
        th, td {{ padding: 0.5rem; text-align: left; border-bottom: 1px solid #eee; }}
        th {{ color: #888; font-weight: 600; }}
        .refresh {{ padding: 0.5rem 1rem; background: #6c757d; color: white; border: none; border-radius: 6px; cursor: pointer; }}
    </style>
</head>
<body>
    <div class="card">
        <h1>System Health</h1>
        <h2>Checked at {health.get('timestamp', 'N/A')}</h2>
    </div>
    
    <div class="card">
        <h3>CPU</h3>
        <div class="grid">
            <div class="metric">
                <div class="metric-label">Usage</div>
                <div class="metric-value {'crit' if cpu.get('percent', 0) > 80 else 'warn' if cpu.get('percent', 0) > 50 else 'ok'}">{fmt_pct(cpu.get('percent'))}</div>
            </div>
            <div class="metric">
                <div class="metric-label">Cores (Logical / Physical)</div>
                <div class="metric-value">{cpu.get('count_logical', 'N/A')} / {cpu.get('count_physical', 'N/A')}</div>
            </div>
            <div class="metric">
                <div class="metric-label">Load Average (1/5/15m)</div>
                <div class="metric-value">{', '.join(f'{x:.2f}' for x in cpu.get('load_avg', [])) if cpu.get('load_avg') else 'N/A'}</div>
            </div>
        </div>
    </div>
    
    <div class="card">
        <h3>Memory</h3>
        <div class="grid">
            <div class="metric">
                <div class="metric-label">Usage</div>
                <div class="metric-value {'crit' if mem.get('percent', 0) > 85 else 'warn' if mem.get('percent', 0) > 70 else 'ok'}">{fmt_pct(mem.get('percent'))}</div>
            </div>
            <div class="metric">
                <div class="metric-label">Used / Total</div>
                <div class="metric-value">{fmt_bytes(mem.get('used_bytes'))} / {fmt_bytes(mem.get('total_bytes'))}</div>
            </div>
            <div class="metric">
                <div class="metric-label">Available</div>
                <div class="metric-value">{fmt_bytes(mem.get('available_bytes'))}</div>
            </div>
        </div>
    </div>
    
    <div class="card">
        <h3>Disk ({SCRIPT_DIR})</h3>
        <div class="grid">
            <div class="metric">
                <div class="metric-label">Usage</div>
                <div class="metric-value {'crit' if disk.get('percent', 0) > 90 else 'warn' if disk.get('percent', 0) > 75 else 'ok'}">{fmt_pct(disk.get('percent'))}</div>
            </div>
            <div class="metric">
                <div class="metric-label">Used / Total</div>
                <div class="metric-value">{fmt_bytes(disk.get('used_bytes'))} / {fmt_bytes(disk.get('total_bytes'))}</div>
            </div>
            <div class="metric">
                <div class="metric-label">Free</div>
                <div class="metric-value">{fmt_bytes(disk.get('free_bytes'))}</div>
            </div>
        </div>
    </div>
    
    <div class="card">
        <h3>This Process</h3>
        <div class="grid">
            <div class="metric">
                <div class="metric-label">PID</div>
                <div class="metric-value">{proc.get('pid', 'N/A')}</div>
            </div>
            <div class="metric">
                <div class="metric-label">Memory</div>
                <div class="metric-value">{proc.get('memory_mb', 'N/A')} MB</div>
            </div>
            <div class="metric">
                <div class="metric-label">CPU</div>
                <div class="metric-value">{proc.get('cpu_percent', 'N/A')}%</div>
            </div>
            <div class="metric">
                <div class="metric-label">Threads</div>
                <div class="metric-value">{proc.get('threads', 'N/A')}</div>
            </div>
            <div class="metric">
                <div class="metric-label">Started</div>
                <div class="metric-value">{proc.get('create_time', 'N/A')}</div>
            </div>
        </div>
    </div>
    
    {f'''<div class="card">
        <h3>Cron Processes</h3>
        <table>
            <thead><tr><th>PID</th><th>Memory</th><th>CPU</th><th>Status</th><th>Started</th></tr></thead>
            <tbody>
                {''.join(f"<tr><td>{p['pid']}</td><td>{p['memory_mb']} MB</td><td>{p['cpu_percent']}%</td><td>{p['status']}</td><td>{p['create_time']}</td></tr>" for p in cron_procs)}
            </tbody>
        </table>
    </div>''' if cron_procs else '<div class="card"><h3>Cron Processes</h3><p>No cron.py processes found</p></div>'}
    
    <div class="links">
        <a href="/health/api" class="api-link">JSON API</a>
        <a href="/" class="api-link">Back to Status</a>
        <button class="refresh" onclick="location.reload()">Refresh</button>
    </div>
    <script>
        setTimeout(() => location.reload(), 15000);
    </script>
</body>
</html>"""
        self.send_response(200)
        self.send_header('Content-Type', 'text/html')
        self.end_headers()
        self.wfile.write(html.encode())

    def log_message(self, format, *args):
        pass


def run_server():
    server = HTTPServer((HOST, PORT), StatusHandler)
    print(f"Status server running on http://{HOST}:{PORT}")
    print(f"  Status UI:      http://localhost:{PORT}/")
    print(f"  Status API:     http://localhost:{PORT}/api")
    print(f"  Health UI:      http://localhost:{PORT}/health")
    print(f"  Health API:     http://localhost:{PORT}/health/api")
    print(f"Reading status from: {STATUS_FILE}")
    if not HAS_PSUTIL:
        print("Note: psutil not installed - health metrics limited. Run: pip install psutil")
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        print("\nShutting down...")
        server.shutdown()


if __name__ == '__main__':
    run_server()