#!/usr/bin/env python3
"""
Cron runner for python_auto_email.py with status logging.
Writes status to status.json for the status server to read.
"""
import subprocess
import time
import json
import os
import sys
from datetime import datetime

SCRIPT_DIR = os.path.dirname(os.path.abspath(__file__))
STATUS_FILE = os.path.join(SCRIPT_DIR, 'status.json')
EMAIL_SCRIPT = os.path.join(SCRIPT_DIR, 'python_auto_email.py')


def write_status(running: bool, last_run: str = None, last_result: str = None, 
                 emails_sent: int = 0, errors: list = None):
    """Write current status to JSON file."""
    status = {
        'running': running,
        'last_run': last_run or datetime.now().isoformat(),
        'last_result': last_result,
        'emails_sent': emails_sent,
        'errors': errors or [],
        'pid': os.getpid()
    }
    try:
        with open(STATUS_FILE, 'w') as f:
            json.dump(status, f, indent=2)
    except Exception:
        pass


def clear_status():
    """Clear status file on exit."""
    try:
        if os.path.exists(STATUS_FILE):
            os.remove(STATUS_FILE)
    except Exception:
        pass


def main():
    write_status(running=True, last_result='starting')
    
    try:
        while True:
            write_status(running=True, last_result='running')
            try:
                result = subprocess.run(
                    [sys.executable, EMAIL_SCRIPT],
                    capture_output=True,
                    text=True,
                    cwd=SCRIPT_DIR
                )
                
                # Parse output for email count and errors
                emails_sent = 0
                errors = []
                if result.stdout:
                    for line in result.stdout.strip().split('\n'):
                        if 'Email sent to' in line:
                            emails_sent += 1
                        elif 'Error' in line or 'error' in line.lower():
                            errors.append(line.strip())
                
                last_result = 'success' if result.returncode == 0 else 'error'
                if result.stderr:
                    errors.append(result.stderr.strip())
                    last_result = 'error'
                
                write_status(
                    running=True,
                    last_run=datetime.now().isoformat(),
                    last_result=last_result,
                    emails_sent=emails_sent,
                    errors=errors
                )
                
                if result.returncode != 0:
                    print(f"[{datetime.now()}] Error: {result.stderr}")
                else:
                    print(f"[{datetime.now()}] Completed. Emails sent: {emails_sent}")
                
            except Exception as e:
                write_status(running=True, last_result='error', errors=[str(e)])
                print(f"[{datetime.now()}] Exception: {e}")
            
            time.sleep(60 * 5)  # wait 5 minutes
            
    except KeyboardInterrupt:
        print("stopping")
    finally:
        clear_status()


if __name__ == '__main__':
    main()
