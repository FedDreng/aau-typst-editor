#!/usr/bin/env bash
# A health report you can read (or paste into a message when you ask for help):   sudo bash /opt/aau-typst-editor/deploy/status.sh
APP_DIR="${APP_DIR:-/opt/aau-typst-editor}"; DATA_DIR="${DATA_DIR:-/var/lib/aau-typst}"; ENV_FILE="${ENV_FILE:-/etc/aau-typst/aau-typst.env}"; PORT="${PORT:-8001}"
h() { printf '\n== %s\n' "$*"; }
envv() { [ -r "$ENV_FILE" ] && grep -E "^$1=" "$ENV_FILE" | tail -n1 | cut -d= -f2- || true; }
PUB="$(envv PUBLIC_URL)"
h "Version";        echo "release of $(date -r "$APP_DIR/server.js" +%F 2>/dev/null || echo '?')"; echo "node $(node -v 2>/dev/null)  caddy $(caddy version 2>/dev/null | awk '{print $1}')"
h "Editor service"; systemctl is-active aau-typst; systemctl show aau-typst -p ActiveEnterTimestamp -p MemoryCurrent -p NRestarts 2>/dev/null
h "Health check";   curl -sS --max-time 5 "http://127.0.0.1:$PORT/healthz" || echo "no answer from the editor on port $PORT"
if [ -n "$PUB" ] && [ "${PUB#https://}" != "$PUB" ]; then
  echo; echo "public: $(curl -sS -o /dev/null -w '%{http_code}' --max-time 10 "$PUB/healthz" 2>&1) ($PUB)"
  host="${PUB#https://}"; host="${host%%/*}"
  echo "certificate: $(echo | timeout 8 openssl s_client -servername "$host" -connect "$host:443" 2>/dev/null | openssl x509 -noout -enddate 2>/dev/null || echo 'could not be read')"
fi
h "Settings";       echo "PUBLIC_URL=$PUB"; echo "ADMIN_EMAILS=$(envv ADMIN_EMAILS)"; echo "email: $( [ -n "$(envv SMTP_HOST)$(envv SMTP_URL)$(envv RESEND_API_KEY)" ] && echo 'set up' || echo 'NOT set up - sign-ups are not verified and admin tools are off')"; echo "GitHub: $( [ -n "$(envv GITHUB_CLIENT_ID)" ] && echo 'set up' || echo 'not set up (optional)')"
h "Web server";     systemctl is-active caddy
h "Disk and memory"; df -h / "$DATA_DIR" 2>/dev/null | awk '!seen[$0]++'; du -sh "$DATA_DIR" 2>/dev/null; free -h | head -n2
h "Backups";        ls -1t /var/backups/aau-typst/*.tar.gz 2>/dev/null | head -n3; ls -1 "$DATA_DIR/backups" 2>/dev/null | tail -n3 | sed 's#^#inside data: #'
h "Security";       echo "firewall: $(ufw status 2>/dev/null | head -n1)"; echo "fail2ban: $(systemctl is-active fail2ban)"; [ -f /var/run/reboot-required ] && echo "A reboot is waiting (it happens at 04:30 by itself, or run: sudo reboot)"; echo "updates waiting: $(apt list --upgradable 2>/dev/null | grep -c upgradable)"
h "Last warnings and errors in the log"; journalctl -u aau-typst -p warning -n 15 --no-pager 2>/dev/null | tail -n 15
