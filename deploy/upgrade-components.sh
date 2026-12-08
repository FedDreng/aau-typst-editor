#!/usr/bin/env bash
# Upgrades Node.js and Caddy to the newest version of their current release line, and restarts the editor if Node changed.
set -euo pipefail
export DEBIAN_FRONTEND=noninteractive
APT=(apt-get -o DPkg::Lock::Timeout=600 -y -qq)
ver() { dpkg-query -W -f='${Version}' "$1" 2>/dev/null || echo none; }
before_node="$(ver nodejs)"; before_caddy="$(ver caddy)"
"${APT[@]}" update
"${APT[@]}" install --only-upgrade nodejs caddy 2>/dev/null || "${APT[@]}" install --only-upgrade nodejs || true
after_node="$(ver nodejs)"; after_caddy="$(ver caddy)"
if [ "$before_node" != "$after_node" ]; then echo "Node.js $before_node -> $after_node: restarting the editor"; systemctl restart aau-typst; fi
if [ "$before_caddy" != "$after_caddy" ]; then echo "Caddy $before_caddy -> $after_caddy"; systemctl try-restart caddy || true; fi
echo "Node.js $after_node, Caddy $after_caddy"
