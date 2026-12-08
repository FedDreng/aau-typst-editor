#!/usr/bin/env bash
# Sets up the email that sends the 6-digit codes (confirming new accounts, "Forgot your password?").
#
#   sudo bash /opt/aau-typst-editor/deploy/setup-mail.sh
#
# It asks a few questions, sends YOU a test email with the login you typed, and only when that works does it save the settings
# and restart the editor. When the test fails nothing is changed, so you can simply try again.
#
# Without questions (for experts): give SMTP_HOST, SMTP_USER and SMTP_PASS (and optionally SMTP_PORT, MAIL_FROM, TEST_TO) as
# environment variables:   sudo SMTP_HOST=... SMTP_USER=... SMTP_PASS=... bash setup-mail.sh
set -euo pipefail
ENV_FILE="${ENV_FILE:-/etc/aau-typst/aau-typst.env}"
PORT="${PORT:-8001}"
die()  { echo "[x] $*" >&2; exit 1; }
note() { echo "    $*"; }

[ "$(id -u)" -eq 0 ] || die "Run this as root:  sudo bash $0"
[ -f "$ENV_FILE" ] || die "The settings file $ENV_FILE does not exist yet. Run deploy/install-ubuntu.sh first."
command -v curl >/dev/null || die "curl is missing (apt-get install curl)."
INTERACTIVE=1; if [ -n "${SMTP_HOST:-}" ] && [ -n "${SMTP_USER:-}" ] && [ -n "${SMTP_PASS:-}" ]; then INTERACTIVE=0; fi
if [ "$INTERACTIVE" = 1 ] && [ ! -r /dev/tty ]; then die "This script asks questions, so it has to run in a terminal."; fi
if grep -Eq '^SMTP_URL=' "$ENV_FILE"; then die "$ENV_FILE has a SMTP_URL line, which overrides what this script writes. Delete that line (or put a # in front of it) and run this again."; fi

ask()   { local ans=""; read -r -p "    $2${3:+ [$3]}: " ans </dev/tty || true; printf -v "$1" '%s' "${ans:-${3:-}}"; }
askpw() { local ans=""; read -r -s -p "    $2: " ans </dev/tty || true; echo >&2; printf -v "$1" '%s' "$ans"; }
envv()  { grep -E "^$1=" "$ENV_FILE" | tail -n1 | cut -d= -f2- || true; }
# value as it must be written in the settings file: plain when it is simple, otherwise in single quotes (systemd keeps those literally)
fmt()   { case "$1" in *[!A-Za-z0-9@._:/+=,-]*) printf "'%s'" "$1" ;; *) printf '%s' "$1" ;; esac; }
setenv() { # setenv KEY VALUE : replaces KEY=..., turns a commented "#KEY=" line on, or adds the line
  local tmp; tmp="$(mktemp)"
  K="$1" V="$(fmt "$2")" awk 'BEGIN{k=ENVIRON["K"];v=ENVIRON["V"];d=0}
    { if(!d && ($0 ~ ("^" k "=") || $0 ~ ("^#" k "="))){print k "=" v; d=1} else print }
    END{ if(!d) print k "=" v }' "$ENV_FILE" > "$tmp"
  cat "$tmp" > "$ENV_FILE"; rm -f "$tmp"
}
mail_ok() { [[ "$1" =~ ^[^@[:space:],\<\>\"]+@[^@[:space:],\<\>\"]+\.[^@[:space:],\<\>\"]+$ ]]; }

HOST="${SMTP_HOST:-}"; SPORT="${SMTP_PORT:-587}"; SUSER="${SMTP_USER:-}"; SPASS="${SMTP_PASS:-}"; FROM="${MAIL_FROM:-}"; TO="${TEST_TO:-}"
if [ "$INTERACTIVE" = 1 ]; then
  cat <<'TXT'

Which email service will send the codes?

  1) Gmail            Easiest. Needs a Google account with 2-step verification and an "app password" (5 minutes).
  2) Brevo            Free for 300 emails a day. Needs a free account and a sender address you have verified there.
  3) Something else   You know the SMTP host, port, login and password of your email service.

TXT
  ask CHOICE "Type 1, 2 or 3" "1"
  case "$CHOICE" in
    1) HOST=smtp.gmail.com; SPORT=587
       echo; note "First make the app password (Google shows it only once):"
       note "myaccount.google.com -> Security -> 2-Step Verification (turn it on) -> App passwords -> name it \"AAU Typst\" -> Create."
       note "Google shows 16 letters. Spaces do not matter."
       echo; ask SUSER "Your Gmail address" ""
       askpw SPASS "The 16-letter app password (it stays hidden while you type)"
       SPASS="${SPASS// /}"; FROM="AAU Typst Editor <$SUSER>" ;;
    2) HOST=smtp-relay.brevo.com; SPORT=587
       echo; note "In Brevo: the menu at the top right -> SMTP & API -> SMTP -> \"Generate a new SMTP key\"."
       note "The login to use is the one shown on that page (it looks like a1b2c3@smtp-brevo.com), not your own email address."
       echo; ask SUSER "SMTP login" ""
       askpw SPASS "SMTP key (it stays hidden while you type)"
       note "The sender address must be one you verified in Brevo (Senders, domains & dedicated IPs -> Senders)."
       ask FROMADDR "Sender address" ""
       FROM="AAU Typst Editor <$FROMADDR>" ;;
    3) echo; ask HOST "SMTP host (for example smtp.example.com)" ""
       ask SPORT "Port (587 for STARTTLS, 465 for SSL/TLS)" "587"
       ask SUSER "Login" ""
       askpw SPASS "Password (it stays hidden while you type)"
       ask FROMADDR "Sender address" "$SUSER"
       FROM="AAU Typst Editor <$FROMADDR>" ;;
    *) die "Please type 1, 2 or 3." ;;
  esac
  DEF_TO="$(envv ADMIN_EMAILS | cut -d, -f1)"
  echo; ask TO "Send the test email to which address? (your own)" "$DEF_TO"
fi

# ---- check what was typed
[[ "$HOST" =~ ^[A-Za-z0-9]([A-Za-z0-9.-]*[A-Za-z0-9])?$ ]] || die "\"$HOST\" is not a valid host name."
[[ "$SPORT" =~ ^[0-9]{1,5}$ ]] && [ "$SPORT" -ge 1 ] && [ "$SPORT" -le 65535 ] || die "\"$SPORT\" is not a valid port."
[ -n "$SUSER" ] && [ -n "$SPASS" ] || die "The login and the password cannot be empty."
for v in "$SUSER" "$SPASS" "$FROM" "$HOST"; do
  case "$v" in *\'*|*$'\n'*|*$'\r'*) die "The login, password and sender cannot contain a single quote (') or a line break. Make a new password without one." ;; esac
done
if [ -z "$FROM" ]; then FROM="AAU Typst Editor <$SUSER>"; fi
FROMADDR="$(printf '%s' "$FROM" | sed -n 's/.*<\([^>]*\)>.*/\1/p')"; [ -n "$FROMADDR" ] || FROMADDR="$FROM"
mail_ok "$FROMADDR" || die "\"$FROMADDR\" is not an email address, so it cannot be the sender. Give the sender address (MAIL_FROM=... when you run this without questions)."
[ -n "$TO" ] || TO="$(envv ADMIN_EMAILS | cut -d, -f1)"
mail_ok "${TO:-}" || die "I need an email address to send the test message to (your own)."

# ---- send a real test message with exactly these settings; the password goes to curl through a pipe, not on the command line
echo; echo "==> Sending a test email to $TO with these settings"
if [ "$SPORT" = 465 ]; then URL="smtps://$HOST:$SPORT"; else URL="smtp://$HOST:$SPORT"; fi
msg="$(mktemp)"; trap 'rm -f "$msg"' EXIT
{
  printf 'From: %s\r\nTo: %s\r\nSubject: AAU Typst Editor - test email\r\nDate: %s\r\nMessage-ID: <%s.%s@aau-typst>\r\n' "$FROM" "$TO" "$(date -R)" "$(date +%s)" "$RANDOM"
  printf 'Content-Type: text/plain; charset=utf-8\r\n\r\n'
  printf 'This is a test from your AAU Typst Editor server.\r\nIf you can read it, the codes for new accounts and password resets will arrive as well.\r\n'
} > "$msg"
cq() { local s="$1"; s="${s//\\/\\\\}"; s="${s//\"/\\\"}"; printf '%s' "$s"; }
ssl=(--ssl-reqd); [ "$SPORT" = 465 ] && ssl=()
rc=0
out="$(printf 'user = "%s:%s"\n' "$(cq "$SUSER")" "$(cq "$SPASS")" | curl -sS --max-time 45 "${ssl[@]}" -K - --mail-from "$FROMADDR" --mail-rcpt "$TO" -T "$msg" "$URL" 2>&1)" || rc=$?
if [ "$rc" -ne 0 ]; then
  echo "[x] The email service did not accept the test message (curl error $rc):" >&2
  printf '    %s\n' "$out" | cut -c1-300 >&2
  case "$rc" in
    67) note "The login was refused. Gmail: it must be an APP password (not your normal password) and 2-step verification must be on. Brevo: use the SMTP key and the SMTP login from the SMTP page." >&2 ;;
    6)  note "That host name does not exist. Check the spelling." >&2 ;;
    7|28) note "Could not connect to $HOST on port $SPORT. Check host and port; 587 and 465 are the usual ones." >&2 ;;
    35|51|58|59|60|77|83|90) note "The secure connection failed. Check the host name and port (587 starts with STARTTLS, 465 is encrypted from the start)." >&2 ;;
    *)  note "If the message mentions the sender or the From address: use an address your email service has verified." >&2 ;;
  esac
  note "Nothing was changed. Run this script again when you have fixed it." >&2
  exit 1
fi
echo "    The email service accepted the message. Look in the inbox of $TO (and in the spam folder)."

# ---- save and restart (the old settings file is kept; it goes back if the editor does not come up)
keep="$ENV_FILE.before-mail"; cp -a "$ENV_FILE" "$keep"
setenv SMTP_HOST "$HOST"; setenv SMTP_PORT "$SPORT"; setenv SMTP_USER "$SUSER"; setenv SMTP_PASS "$SPASS"; setenv MAIL_FROM "$FROM"
if [ "$SPORT" = 465 ]; then setenv SMTP_SECURE 1; elif grep -Eq '^SMTP_SECURE=' "$ENV_FILE"; then setenv SMTP_SECURE ""; fi
echo "==> Restarting the editor"
systemctl restart aau-typst
ok=0; for _ in $(seq 1 40); do if curl -fsS --max-time 3 "http://127.0.0.1:$PORT/healthz" >/dev/null 2>&1; then ok=1; break; fi; sleep 1; done
if [ "$ok" != 1 ]; then
  cp -a "$keep" "$ENV_FILE"; systemctl restart aau-typst || true
  die "The editor did not start with the new settings; the old settings were put back. Look at:  journalctl -u aau-typst -n 50"
fi
state="$(journalctl -u aau-typst -n 60 --no-pager 2>/dev/null | grep -E 'Email verification is' | tail -n1 | sed 's/^.*Email verification/Email verification/' || true)"
echo "    ${state:-(the editor is running)}"
rm -f "$keep"
cat <<TXT

Done. New accounts now have to type a 6-digit code that is sent to their student email, and "Forgot your password?" works.
Try it: open the editor in a private browser window and create an account with another @student.aau.dk address of yours.

Good to know: accounts that were created BEFORE this step stay as they are. If somebody registered your address before you did
("Account already exists"), use "Forgot your password?" - the code goes to the real owner of the address.
TXT
