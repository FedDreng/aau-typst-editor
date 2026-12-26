#!/usr/bin/env bash
# Saves one compressed copy of all the editor's data in /var/backups/aau-typst (the newest 14 are kept).
# A timer runs this every night; you can also run it by hand:   sudo bash /opt/aau-typst-editor/deploy/backup.sh
# To keep a copy away from this server, download the newest file (scp / rsync from your own computer) - see DEPLOY.md, "Backups".
set -euo pipefail
DATA_DIR="${DATA_DIR:-/var/lib/aau-typst}"
BACKUP_DIR="${BACKUP_DIR:-/var/backups/aau-typst}"
KEEP="${KEEP:-14}"
umask 077
[ -d "$DATA_DIR" ] || { echo "There is no data folder at $DATA_DIR" >&2; exit 1; }
[ -f "$DATA_DIR/data.json" ] || { echo "Nothing to back up yet (no data.json)."; exit 0; }
install -d -m 0700 "$BACKUP_DIR"
rm -f "$BACKUP_DIR"/*.partial
out="$BACKUP_DIR/aau-typst-$(date +%Y-%m-%d-%H%M).tar.gz"
tmp="$out.partial"
rc=0
# Left out: cache/ and pkgcache/ (rebuilt by themselves) backups/ (the editor's own daily copies) and versions/ (the automatic versions), which would only make this file bigger.
# Everything else is data. Every file the editor writes is replaced atomically, so each file in the archive is whole.
tar -czf "$tmp" -C "$DATA_DIR" --exclude=./cache --exclude=./pkgcache --exclude=./backups --exclude=./versions . || rc=$?
if [ "$rc" -ge 2 ]; then rm -f "$tmp"; echo "The backup failed (tar exit code $rc)." >&2; exit 1; fi
# (no "grep -q" here: it would close the pipe early and, with pipefail, make a good archive look broken)
tar -tzf "$tmp" | grep -x './data.json' >/dev/null || { rm -f "$tmp"; echo "The backup is incomplete (no data.json inside)." >&2; exit 1; }
mv -f "$tmp" "$out"
# remove the oldest files beyond KEEP
# shellcheck disable=SC2012
ls -1t "$BACKUP_DIR"/aau-typst-*.tar.gz 2>/dev/null | tail -n +"$((KEEP + 1))" | while read -r f; do rm -f -- "$f"; done
echo "Saved $out ($(du -h "$out" | cut -f1)); keeping the newest $KEEP."
