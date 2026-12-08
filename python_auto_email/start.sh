#!/usr/bin/env bash
set -euo pipefail

cd "$(dirname "$0")"
python="$PWD/.venv/bin/python"

echo "Starting cron.py pane..."
cron_pane=$(zellij action new-pane --no-focus --direction right -- "$python" "$PWD/cron.py")
echo "cron.py pane: $cron_pane"

echo "Starting status_server.py pane..."
status_pane=$(zellij action new-pane --no-focus --direction down -- "$python" "$PWD/status_server.py")
echo "status_server.py pane: $status_pane"

echo "Starting Funnel in this pane..."
sudo tailscale funnel 8765

# this script is meant for the server, to quickly start the cron job, status server, and expose via tailscale
# required: tailscale, zellij
# and python
# will split panes so can monitor; tailscale needs password
# after running this, detach with <ctrl>+<o> then <d>
