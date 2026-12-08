#!/usr/bin/env bash
# Updates the editor from a new download. Your data and settings are kept.
#
#   sudo bash /opt/aau-typst-editor/deploy/update.sh ~/aau-typst-editor.zip      (or the path of an unpacked folder)
#
# It takes a copy of the data first, replaces the program, restarts it, and goes back to the old version by itself if the new
# one does not come up.
set -euo pipefail
APP_DIR="${APP_DIR:-/opt/aau-typst-editor}"
PREV="${PREV:-/opt/aau-typst-editor.previous}"
PORT="${PORT:-8001}"
die()  { echo "[x] $*" >&2; exit 1; }
note() { echo "    $*"; }
[ "$(id -u)" -eq 0 ] || die "Run this as root:  sudo bash $0 <zip or folder>"
src="${1:-}"; [ -n "$src" ] || die "Usage: sudo bash $0 <aau-typst-editor.zip or unpacked folder>"
[ -e "$src" ] || die "$src does not exist."
command -v rsync >/dev/null || die "rsync is missing (apt-get install rsync)."
work="$(mktemp -d)"; trap 'rm -rf "$work"' EXIT

if [ -d "$src" ]; then rel="$src"
else
  command -v unzip >/dev/null || die "unzip is missing (apt-get install unzip)."
  unzip -q "$src" -d "$work/x" || die "$src is not a readable zip file."
  rel="$(dirname "$(find "$work/x" -maxdepth 3 -name server.js -not -path '*/node_modules/*' | head -n1)")"
fi
[ -f "$rel/server.js" ] || die "No server.js found in $src - is this the right download?"
[ -f "$rel/page/index.html" ] || die "The editor page (page/index.html) is missing from $src."
for f in "$rel"/server.js "$rel"/server/*.js "$rel"/server/api/*.js; do
  [ -f "$f" ] || continue
  node --check "$f" || die "The new ${f#"$rel"/} cannot be run by this Node.js version ($(node -v))."
done
# the page is put together from page/ when it is served; check now that every file it includes is there
node -e 'const p = require("path").resolve; require(p(process.argv[1])).buildPage(p(process.argv[2]), p(process.argv[3]))' \
  "$rel/server/page-build.js" "$rel/page/index.html" "$rel" \
  || die "The editor page in $src is incomplete (see the error above)."
echo "==> Updating $APP_DIR"

echo "==> Saving a copy of the data first"
bash "$APP_DIR/deploy/backup.sh" || die "The safety copy of the data failed, so nothing was changed."

echo "==> Replacing the program"
rm -rf "$PREV"; cp -a "$APP_DIR" "$PREV"
rsync -a --delete --exclude '__MACOSX' --exclude '.DS_Store' "$rel"/ "$APP_DIR"/
chown -R root:root "$APP_DIR"; find "$APP_DIR" -type d -exec chmod 755 {} +; find "$APP_DIR" -type f -exec chmod 644 {} +
find "$APP_DIR/deploy" -name '*.sh' -exec chmod 755 {} + 2>/dev/null || true; chmod 755 "$APP_DIR/start.sh" 2>/dev/null || true

# newer service files come along with an update
changed=0
for u in aau-typst.service aau-typst-backup.service aau-typst-backup.timer aau-typst-upgrade.service aau-typst-upgrade.timer; do
  if [ -f "$APP_DIR/deploy/$u" ] && [ -f "/etc/systemd/system/$u" ] && ! cmp -s "$APP_DIR/deploy/$u" "/etc/systemd/system/$u"; then
    install -m 0644 "$APP_DIR/deploy/$u" "/etc/systemd/system/$u"; changed=1; note "updated /etc/systemd/system/$u"
  fi
done
[ "$changed" = 1 ] && systemctl daemon-reload

echo "==> Restarting"
systemctl restart aau-typst
ok=0
for _ in $(seq 1 40); do
  # up, and serving the editor page
  if curl -fsS --max-time 3 "http://127.0.0.1:$PORT/healthz" >/dev/null 2>&1 && curl -fsS --max-time 5 -o /dev/null "http://127.0.0.1:$PORT/" 2>/dev/null; then ok=1; break; fi; sleep 1
done
if [ "$ok" != 1 ]; then
  echo "[x] The new version did not start. Last log lines:" >&2; journalctl -u aau-typst -n 25 --no-pager >&2 || true
  echo "==> Going back to the old version" >&2
  rsync -a --delete "$PREV"/ "$APP_DIR"/; systemctl restart aau-typst
  for _ in $(seq 1 30); do curl -fsS --max-time 3 "http://127.0.0.1:$PORT/healthz" >/dev/null 2>&1 && { echo "The old version is running again. Your data was not changed by this attempt." >&2; exit 1; }; sleep 1; done
  die "The old version did not come back either. Look at:  journalctl -u aau-typst -n 100"
fi
echo "==> Done: the new version is running. The previous version is kept in $PREV in case you need to go back:"
echo "    sudo rsync -a --delete $PREV/ $APP_DIR/ && sudo systemctl restart aau-typst"
