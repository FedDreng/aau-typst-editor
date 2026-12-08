#!/usr/bin/env bash
#
# AAU Typst Editor - installer for Ubuntu Server 24.04 LTS (22.04 and Debian 12 work too)
#
#   sudo bash deploy/install-ubuntu.sh
#
# Run it from the unpacked release folder. It installs Node.js and the Caddy web server (automatic HTTPS), puts the program in
# /opt/aau-typst-editor, keeps your data in /var/lib/aau-typst, starts everything with systemd, turns on a firewall, brute-force
# protection and automatic security updates. It is safe to run again: it only updates the program and leaves your data and
# settings alone.
#
# Options:  --yes             do not ask questions (give DOMAIN and ADMIN_EMAILS as environment variables)
#           --no-firewall     do not touch the firewall (ufw)
#           --no-upgrades     do not set up automatic updates / reboots
#           --reconfigure     ask for the address and admin email again
#
set -Eeuo pipefail

APP_DIR="${APP_DIR:-/opt/aau-typst-editor}"
CONF_DIR="${CONF_DIR:-/etc/aau-typst}"
DATA_DIR="${DATA_DIR:-/var/lib/aau-typst}"
BACKUP_DIR="${BACKUP_DIR:-/var/backups/aau-typst}"
ENV_FILE="$CONF_DIR/aau-typst.env"
RUN_USER=aau
PORT=8001
NODE_MAJOR=22
ROOT_PREFIX="${ROOT_PREFIX:-}"           # testing only: write every file below this folder and do not touch the system
DRY="${DRY:-0}"; [ -n "$ROOT_PREFIX" ] && DRY=1
SRC="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"

YES=0; FIREWALL=1; UPGRADES=1; RECONF=0
for a in "$@"; do
  case "$a" in
    --yes|-y) YES=1 ;;
    --no-firewall) FIREWALL=0 ;;
    --no-upgrades) UPGRADES=0 ;;
    --reconfigure) RECONF=1 ;;
    -h|--help) sed -n '2,20p' "${BASH_SOURCE[0]}" | sed 's/^# \{0,1\}//'; exit 0 ;;
    *) echo "Unknown option: $a (try --help)" >&2; exit 2 ;;
  esac
done

if [ -t 1 ]; then B=$'\033[1m'; Y=$'\033[33m'; R=$'\033[31m'; G=$'\033[32m'; N=$'\033[0m'; else B=; Y=; R=; G=; N=; fi
say()  { printf '\n%s==> %s%s\n' "$B" "$*" "$N"; }
note() { printf '    %s\n' "$*"; }
good() { printf '    %s[ok]%s %s\n' "$G" "$N" "$*"; }
warn() { printf '%s[!] %s%s\n' "$Y" "$*" "$N" >&2; }
die()  { printf '%s[x] %s%s\n' "$R" "$*" "$N" >&2; exit 1; }
trap 'die "Something went wrong on line $LINENO. Nothing is half-installed that running this script again will not fix. The text above says what failed."' ERR

P() { printf '%s%s' "$ROOT_PREFIX" "$1"; }                      # path inside the (test) root
run() { if [ "$DRY" = 1 ]; then printf '    (dry run) %s\n' "$*"; else "$@"; fi; }
# write_file PATH MODE OWNER:GROUP   (content on stdin)
write_file() {
  local f; f="$(P "$1")"; mkdir -p "$(dirname "$f")"
  cat > "$f.tmp.$$"; chmod "$2" "$f.tmp.$$"
  [ "$DRY" = 1 ] || chown "$3" "$f.tmp.$$"
  mv -f "$f.tmp.$$" "$f"
}

ask() { # ask VAR "question" "default"   (a value already in VAR is used as the default)
  local var="$1" q="$2" def="${3:-}" cur="${!1:-}" ans=""
  [ -n "$cur" ] && def="$cur"
  if [ "$YES" = 1 ] || [ ! -r /dev/tty ]; then printf -v "$var" '%s' "$def"; return 0; fi
  read -r -p "    $q${def:+ [$def]}: " ans </dev/tty || true
  printf -v "$var" '%s' "${ans:-$def}"
}

getenvv() { [ -f "$(P "$ENV_FILE")" ] && grep -E "^$1=" "$(P "$ENV_FILE")" | tail -n1 | cut -d= -f2- || true; }
setenv() { # setenv KEY VALUE : replaces KEY=..., turns a commented "#KEY=" line on, or adds the line
  local f tmp; f="$(P "$ENV_FILE")"; tmp="$(mktemp)"
  K="$1" V="$2" awk 'BEGIN{k=ENVIRON["K"];v=ENVIRON["V"];d=0}
    { if(!d && ($0 ~ ("^" k "=") || $0 ~ ("^#" k "="))){print k "=" v; d=1} else print }
    END{ if(!d) print k "=" v }' "$f" > "$tmp"
  cat "$tmp" > "$f"; rm -f "$tmp"
}

is_ip()      { [[ "$1" =~ ^[0-9]{1,3}(\.[0-9]{1,3}){3}$ ]]; }
valid_host() { [[ "$1" =~ ^([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,}$ ]]; }
valid_mail() { [[ "$1" =~ ^[^@[:space:],]+@[^@[:space:],]+\.[^@[:space:],]+$ ]]; }

# --------------------------------------------------------------------------------------------------------------------------
say "Checking this computer"
if [ "$DRY" != 1 ]; then
  [ "$(id -u)" -eq 0 ] || die "Please run this as root:  sudo bash deploy/install-ubuntu.sh"
  [ -d /run/systemd/system ] || die "This computer does not run systemd, which the installer needs."
fi
[ -f "$SRC/server.js" ] || die "server.js is not next to the deploy folder. Run the script from the unpacked release folder."
ls "$SRC"/aau-typst-editor-v*.html >/dev/null 2>&1 || die "The editor page (aau-typst-editor-v*.html) is missing from $SRC."
OS_ID=unknown; OS_NAME=unknown
if [ -r /etc/os-release ]; then OS_ID="$(. /etc/os-release; echo "${ID:-unknown}")"; OS_NAME="$(. /etc/os-release; echo "${PRETTY_NAME:-unknown}")"; fi
case "$OS_ID" in ubuntu|debian) good "$OS_NAME" ;; *) warn "This script is written for Ubuntu/Debian; you have $OS_NAME. Continuing, but expect to fix things by hand." ;; esac
SSH_PORT=22
if [ "$DRY" != 1 ] && command -v sshd >/dev/null 2>&1; then SSH_PORT="$(sshd -T 2>/dev/null | awk '$1=="port"{print $2; exit}')"; SSH_PORT="${SSH_PORT:-22}"; fi

# --------------------------------------------------------------------------------------------------------------------------
say "A few questions"
PUB_OLD="$(getenvv PUBLIC_URL)"; ADMIN_OLD="$(getenvv ADMIN_EMAILS)"
case "$PUB_OLD" in ''|*typst.example.com*) PUB_OLD="" ;; esac
case "$ADMIN_OLD" in ''|*you@student.aau.dk*) ADMIN_OLD="" ;; esac
if [ -n "$PUB_OLD" ] && [ "$RECONF" = 0 ] && [ -z "${DOMAIN:-}" ]; then
  DOMAIN="${PUB_OLD#http://}"; DOMAIN="${DOMAIN#https://}"; DOMAIN="${DOMAIN%%/*}"; note "Keeping the address from the last install: $DOMAIN (use --reconfigure to change it)"
fi
if [ -n "$ADMIN_OLD" ] && [ "$RECONF" = 0 ] && [ -z "${ADMIN_EMAILS:-}" ]; then ADMIN_EMAILS="$ADMIN_OLD"; note "Keeping the admin email(s): $ADMIN_EMAILS"; fi
DOMAIN="${DOMAIN:-}"; ADMIN_EMAILS="${ADMIN_EMAILS:-}"
if [ -z "$DOMAIN" ] || [ "$RECONF" = 1 ]; then
  note "What web address will people use? A domain you own (typst.example.com) or a free one (yourname.duckdns.org)."
  note "It must already point at this server. Leave it empty only to try the editor over plain http by IP address (not safe for real use)."
  ask DOMAIN "Web address (no https://)" ""
fi
DOMAIN="${DOMAIN,,}"; DOMAIN="${DOMAIN#http://}"; DOMAIN="${DOMAIN#https://}"; DOMAIN="${DOMAIN%%/*}"
HTTP_ONLY=0
if [ -z "$DOMAIN" ]; then HTTP_ONLY=1
elif is_ip "$DOMAIN"; then HTTP_ONLY=1; warn "An IP address cannot get a certificate, so the editor will use plain http."
elif ! valid_host "$DOMAIN"; then die "\"$DOMAIN\" does not look like a web address. Example: typst.example.com"; fi
if [ -z "$ADMIN_EMAILS" ] || [ "$RECONF" = 1 ]; then
  note "Which email address(es) should be administrators? Use your own @student.aau.dk address. Separate several with commas."
  ask ADMIN_EMAILS "Admin email(s)" ""
fi
ADMIN_EMAILS="$(printf '%s' "$ADMIN_EMAILS" | tr -s ' ;' ',,' | tr 'A-Z' 'a-z' | sed 's/^,*//; s/,*$//')"
if [ -n "$ADMIN_EMAILS" ]; then
  IFS=',' read -r -a _mails <<< "$ADMIN_EMAILS"
  for m in "${_mails[@]}"; do valid_mail "$m" || die "\"$m\" is not an email address."; done
fi

if [ "$HTTP_ONLY" = 0 ] && [ "$DRY" != 1 ]; then
  MYIP="$(curl -4fsS --max-time 6 https://api.ipify.org 2>/dev/null || curl -4fsS --max-time 6 https://ifconfig.me/ip 2>/dev/null || true)"
  DNSIP="$(getent ahostsv4 "$DOMAIN" 2>/dev/null | awk '{print $1}' | sort -u | tr '\n' ' ' || true)"
  if [ -z "$DNSIP" ]; then
    warn "$DOMAIN does not point anywhere yet. Create a DNS \"A\" record for it with this server's address${MYIP:+ ($MYIP)}."
    warn "Until it does, the certificate cannot be issued and the site will not open over https. You can finish the install now and it will start working once DNS has caught up."
  elif [ -n "$MYIP" ] && ! printf '%s' "$DNSIP" | grep -qw "$MYIP"; then
    warn "$DOMAIN points to ${DNSIP}but this server's public address looks like $MYIP. The certificate cannot be issued until they match."
  else
    good "$DOMAIN points to this server (${MYIP:-$DNSIP})"
  fi
  if [ "$YES" != 1 ] && [ -r /dev/tty ] && [ -z "$DNSIP" ]; then
    ans=""; read -r -p "    Continue anyway? [Y/n]: " ans </dev/tty || true; case "$ans" in n|N) die "Stopped. Run the script again when DNS is ready." ;; esac
  fi
fi
if [ "$HTTP_ONLY" = 1 ]; then
  PUBIP="$(curl -4fsS --max-time 6 https://api.ipify.org 2>/dev/null || true)"; [ "$DRY" = 1 ] && PUBIP=203.0.113.7
  [ -n "$DOMAIN" ] && is_ip "$DOMAIN" && PUBIP="$DOMAIN"
  PUBLIC_URL="http://${PUBIP:-localhost}"
else PUBLIC_URL="https://$DOMAIN"; fi
note "The editor will be reachable at: $PUBLIC_URL"

# --------------------------------------------------------------------------------------------------------------------------
say "Installing system packages"
export DEBIAN_FRONTEND=noninteractive
APT=(apt-get -o DPkg::Lock::Timeout=300 -y -qq)
run "${APT[@]}" update
run "${APT[@]}" install --no-install-recommends ca-certificates curl gnupg rsync unzip tar openssl
[ "$FIREWALL" = 1 ] && run "${APT[@]}" install --no-install-recommends ufw
run "${APT[@]}" install --no-install-recommends fail2ban python3-systemd
[ "$UPGRADES" = 1 ] && run "${APT[@]}" install --no-install-recommends unattended-upgrades

install_node() {
  local have=0
  if command -v node >/dev/null 2>&1; then have="$(node -p 'process.versions.node.split(".")[0]')"; fi
  if [ "$have" -ge 20 ]; then good "Node.js $(node -v) is already installed"; return 0; fi
  note "Installing Node.js $NODE_MAJOR (LTS) from NodeSource"
  install -d -m 0755 /etc/apt/keyrings
  if curl -fsSL --max-time 40 https://deb.nodesource.com/gpgkey/nodesource-repo.gpg.key | gpg --dearmor --yes -o /etc/apt/keyrings/nodesource.gpg \
     && printf 'deb [signed-by=/etc/apt/keyrings/nodesource.gpg] https://deb.nodesource.com/node_%s.x nodistro main\n' "$NODE_MAJOR" > /etc/apt/sources.list.d/nodesource.list \
     && "${APT[@]}" update && "${APT[@]}" install nodejs; then :
  else
    warn "Could not use NodeSource; trying Ubuntu's own nodejs package."
    rm -f /etc/apt/sources.list.d/nodesource.list; "${APT[@]}" update || true; "${APT[@]}" install nodejs || true
  fi
  have=0; command -v node >/dev/null 2>&1 && have="$(node -p 'process.versions.node.split(".")[0]')"
  [ "$have" -ge 20 ] || die "Node.js 20 or newer is needed, but this computer has $(node -v 2>/dev/null || echo none). See DEPLOY.md, \"If something fails\"."
  good "Node.js $(node -v)"
}
install_caddy() {
  if command -v caddy >/dev/null 2>&1; then good "Caddy is already installed ($(caddy version | awk '{print $1}'))"; return 0; fi
  note "Installing the Caddy web server (it gets and renews the https certificate by itself)"
  if curl -fsSL --max-time 40 https://dl.cloudsmith.io/public/caddy/stable/gpg.key | gpg --dearmor --yes -o /usr/share/keyrings/caddy-stable-archive-keyring.gpg \
     && curl -fsSL --max-time 40 https://dl.cloudsmith.io/public/caddy/stable/debian.deb.txt -o /etc/apt/sources.list.d/caddy-stable.list \
     && "${APT[@]}" update && "${APT[@]}" install caddy; then :
  else
    warn "Could not use the official Caddy repository; trying Ubuntu's own package."
    rm -f /etc/apt/sources.list.d/caddy-stable.list; "${APT[@]}" update || true; "${APT[@]}" install caddy
  fi
  command -v caddy >/dev/null 2>&1 || die "Caddy could not be installed."
  good "Caddy $(caddy version | awk '{print $1}')"
}
if [ "$DRY" = 1 ]; then note "(dry run) would install Node.js $NODE_MAJOR and Caddy"; else install_node; install_caddy; fi

# --------------------------------------------------------------------------------------------------------------------------
say "Putting the program in place"
id "$RUN_USER" >/dev/null 2>&1 || run useradd --system --user-group --home-dir "$DATA_DIR" --shell /usr/sbin/nologin "$RUN_USER"
run install -d -m 0755 "$(P "$APP_DIR")"
run install -d -m 0750 -o root -g "$RUN_USER" "$(P "$CONF_DIR")"
run install -d -m 0700 -o "$RUN_USER" -g "$RUN_USER" "$(P "$DATA_DIR")"
run install -d -m 0700 "$(P "$BACKUP_DIR")"
if [ "$DRY" = 1 ]; then mkdir -p "$(P "$APP_DIR")" "$(P "$CONF_DIR")" "$(P "$DATA_DIR")" "$(P "$BACKUP_DIR")"; fi
# a safety copy of existing data before anything changes
if [ -d "$(P "$DATA_DIR")" ] && [ -f "$(P "$DATA_DIR")/data.json" ]; then
  snap="$(P "$BACKUP_DIR")/before-install-$(date +%Y%m%d-%H%M%S).tar.gz"
  tar -czf "$snap" -C "$(P "$DATA_DIR")" --exclude=./cache --exclude=./pkgcache . && chmod 600 "$snap" && good "Copied your existing data to $snap"
fi
rsync -a --delete --exclude '__MACOSX' --exclude '.DS_Store' "$SRC"/ "$(P "$APP_DIR")"/
if [ "$DRY" != 1 ]; then
  chown -R root:root "$APP_DIR"; find "$APP_DIR" -type d -exec chmod 755 {} +; find "$APP_DIR" -type f -exec chmod 644 {} +
  find "$APP_DIR/deploy" -name '*.sh' -exec chmod 755 {} +; chmod 755 "$APP_DIR/start.sh" 2>/dev/null || true
fi
good "Program files are in $APP_DIR"

if [ ! -f "$(P "$ENV_FILE")" ]; then
  [ -f "$SRC/deploy/aau-typst.env.example" ] || die "deploy/aau-typst.env.example is missing."
  write_file "$ENV_FILE" 0640 "root:$RUN_USER" < "$SRC/deploy/aau-typst.env.example"
  good "Created $ENV_FILE"
else good "Keeping your existing settings in $ENV_FILE"; fi
setenv PUBLIC_URL "$PUBLIC_URL"
if [ -n "$ADMIN_EMAILS" ]; then setenv ADMIN_EMAILS "$ADMIN_EMAILS"; fi
if [ "$DRY" != 1 ]; then chown "root:$RUN_USER" "$ENV_FILE"; chmod 0640 "$ENV_FILE"; fi

# --------------------------------------------------------------------------------------------------------------------------
say "Setting up the service"
write_file /etc/systemd/system/aau-typst.service 0644 root:root < "$SRC/deploy/aau-typst.service"
write_file /etc/systemd/system/aau-typst-backup.service 0644 root:root < "$SRC/deploy/aau-typst-backup.service"
write_file /etc/systemd/system/aau-typst-backup.timer 0644 root:root < "$SRC/deploy/aau-typst-backup.timer"
if [ "$UPGRADES" = 1 ]; then
  write_file /etc/systemd/system/aau-typst-upgrade.service 0644 root:root < "$SRC/deploy/aau-typst-upgrade.service"
  write_file /etc/systemd/system/aau-typst-upgrade.timer 0644 root:root < "$SRC/deploy/aau-typst-upgrade.timer"
fi
write_file /etc/systemd/journald.conf.d/aau-typst.conf 0644 root:root <<'EOF'
# keep logs across reboots, but never more than 300 MB or one month
[Journal]
Storage=persistent
SystemMaxUse=300M
MaxRetentionSec=1month
EOF

write_caddyfile() {
  local cf nf site; cf="$(P /etc/caddy/Caddyfile)"; nf="$cf.new"; mkdir -p "$(dirname "$cf")"
  if [ -f "$cf" ] && ! grep -q 'AAU-TYPST-MANAGED' "$cf"; then cp -a "$cf" "$cf.bak-$(date +%Y%m%d-%H%M%S)"; note "Your old Caddyfile was saved as $cf.bak-*"; fi
  if [ "$HTTP_ONLY" = 1 ]; then site=":80"; else site="$DOMAIN"; fi
  sed -e "s#@SITE@#$site#g" -e "s#@PORT@#$PORT#g" "$SRC/deploy/Caddyfile.template" > "$nf"
  if [ "$DRY" != 1 ] && ! caddy validate --config "$nf" --adapter caddyfile >/dev/null 2>&1; then
    warn "The full Caddy settings were not accepted by this version of Caddy; using the minimal ones."
    printf '# AAU-TYPST-MANAGED (minimal)\n%s {\n\treverse_proxy 127.0.0.1:%s\n}\n' "$site" "$PORT" > "$nf"
    caddy validate --config "$nf" --adapter caddyfile >/dev/null 2>&1 || die "Caddy rejects its settings:  $(caddy validate --config "$nf" --adapter caddyfile 2>&1 | tail -3)"
  fi
  chmod 0644 "$nf"; mv -f "$nf" "$cf"
}
write_caddyfile
good "Web server settings written (/etc/caddy/Caddyfile)"

# firewall, brute-force protection, automatic updates, swap ---------------------------------------------------------------
if [ "$FIREWALL" = 1 ]; then
  say "Firewall"
  run ufw default deny incoming; run ufw default allow outgoing
  run ufw limit "${SSH_PORT}/tcp" comment 'ssh'
  run ufw allow 80/tcp comment 'http (certificate and redirect)'
  run ufw allow 443/tcp comment 'https'
  run ufw allow 443/udp comment 'http/3'
  run ufw --force enable
  good "Only SSH ($SSH_PORT), 80 and 443 are open"
fi
say "Protection against password guessing (fail2ban)"
write_file /etc/fail2ban/jail.d/aau-typst.local 0644 root:root <<EOF
[DEFAULT]
bantime  = 1h
findtime = 10m
maxretry = 5
backend  = systemd

[sshd]
enabled = true
port    = $SSH_PORT
EOF
run systemctl enable fail2ban
run systemctl restart fail2ban
if [ "$UPGRADES" = 1 ]; then
  say "Automatic security updates"
  write_file /etc/apt/apt.conf.d/20auto-upgrades 0644 root:root <<'EOF'
APT::Periodic::Update-Package-Lists "1";
APT::Periodic::Unattended-Upgrade "1";
EOF
  write_file /etc/apt/apt.conf.d/52aau-typst-unattended 0644 root:root <<'EOF'
// restart by itself, but only when an update needs it and only at night (the editor is back within a minute)
Unattended-Upgrade::Automatic-Reboot "true";
Unattended-Upgrade::Automatic-Reboot-Time "04:30";
Unattended-Upgrade::Remove-Unused-Dependencies "true";
EOF
  good "Ubuntu security updates install themselves; Node.js and Caddy are upgraded weekly"
fi
ensure_swap() {
  swapon --show --noheadings 2>/dev/null | grep -q . && return 0
  local mem_kb free_kb; mem_kb="$(awk '/MemTotal/{print $2}' /proc/meminfo)"; free_kb="$(df --output=avail -k / | tail -n1 | tr -d ' ')"
  [ "$mem_kb" -gt 3000000 ] && return 0
  [ "$free_kb" -lt 6000000 ] && return 0
  say "Adding 1 GB of swap (this computer has little memory)"
  { fallocate -l 1G /swapfile || dd if=/dev/zero of=/swapfile bs=1M count=1024 status=none; } && chmod 600 /swapfile && mkswap /swapfile >/dev/null && swapon /swapfile \
    && { grep -q '^/swapfile' /etc/fstab || echo '/swapfile none swap sw 0 0' >> /etc/fstab; } \
    && printf 'vm.swappiness=10\n' > /etc/sysctl.d/99-aau-typst-swap.conf && sysctl -q -p /etc/sysctl.d/99-aau-typst-swap.conf
}
if [ "$DRY" != 1 ]; then ensure_swap || warn "Could not add swap; continuing without it."; fi

# --------------------------------------------------------------------------------------------------------------------------
say "Starting"
run systemctl daemon-reload
run systemctl restart systemd-journald
run systemctl enable aau-typst
run systemctl restart aau-typst
run systemctl enable --now aau-typst-backup.timer
[ "$UPGRADES" = 1 ] && run systemctl enable --now aau-typst-upgrade.timer
run systemctl enable caddy
run systemctl restart caddy

if [ "$DRY" != 1 ]; then
  ok=0
  for _ in $(seq 1 40); do
    if curl -fsS --max-time 3 "http://127.0.0.1:$PORT/healthz" >/dev/null 2>&1; then ok=1; break; fi; sleep 1
  done
  if [ "$ok" = 1 ]; then good "The editor is running"
  else journalctl -u aau-typst -n 30 --no-pager || true; die "The editor did not start. The log lines above say why (also: journalctl -u aau-typst -n 100)."; fi
  if [ "$HTTP_ONLY" = 0 ]; then
    say "Waiting for the https certificate (up to a minute)"
    pubok=0
    for _ in $(seq 1 20); do
      code="$(curl -sS -o /dev/null -w '%{http_code}' --max-time 8 "https://$DOMAIN/healthz" 2>/dev/null || true)"
      if [ "$code" = 200 ]; then pubok=1; break; fi; sleep 3
    done
    if [ "$pubok" = 1 ]; then good "https://$DOMAIN is live"
    else
      warn "https://$DOMAIN does not answer yet. This is normal if DNS was only just changed. Check: (1) the DNS A record for $DOMAIN points to this server,"
      warn "(2) your hosting provider's own firewall allows ports 80 and 443. Then look at:  journalctl -u caddy -n 50 --no-pager"
    fi
  fi
fi

# --------------------------------------------------------------------------------------------------------------------------
cat <<EOF

${B}Done.${N}

  Address:   $PUBLIC_URL
  Admin(s):  ${ADMIN_EMAILS:-(none yet - edit $ENV_FILE)}
  Settings:  $ENV_FILE   (after editing:  sudo systemctl restart aau-typst)
  Data:      $DATA_DIR   (a nightly backup goes to $BACKUP_DIR)
  Logs:      journalctl -u aau-typst -f
  Health:    sudo bash $APP_DIR/deploy/status.sh

${B}Next steps${N}
  1. Set up email, so that new accounts are confirmed with a code. It asks a few questions and checks that it really works:
         sudo bash $APP_DIR/deploy/setup-mail.sh
     Until then anybody can sign up with any address, and the admin tools stay switched off.
  2. Open $PUBLIC_URL and create your account with your @student.aau.dk address.
  3. Optional: connect GitHub (DEPLOY.md, "GitHub"). Download a backup from Admin tools now and then.

EOF
