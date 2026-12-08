#!/usr/bin/env bash
# OPTIONAL: switches off password logins over SSH so only your SSH key can get in (the single biggest protection for a server).
#
#   sudo bash /opt/aau-typst-editor/deploy/harden-ssh.sh
#
# It refuses to do anything unless an SSH key is already installed for the account you are using. Before it closes the door it asks
# you to open a SECOND terminal and check that your key works, because a mistake here locks you out.
set -euo pipefail
die() { echo "[x] $*" >&2; exit 1; }
[ "$(id -u)" -eq 0 ] || die "Run this as root:  sudo bash $0"
who="${SUDO_USER:-root}"; home="$(getent passwd "$who" | cut -d: -f6)"
keys="$home/.ssh/authorized_keys"
[ -s "$keys" ] || die "There is no SSH key in $keys, so switching off passwords would lock you out. Add your public key first (ssh-copy-id), then run this again."
grep -Eq '^(ssh-(rsa|ed25519)|ecdsa-sha2-|sk-)' "$keys" || die "$keys does not look like it contains a valid public key."
cat <<TXT

Your key file ($keys) has $(grep -Ecv '^\s*(#|$)' "$keys") key(s).

BEFORE going on: open a NEW terminal window and log in again with your key:   ssh $who@<this server>
It must work WITHOUT asking for the account password. Keep that window open until this script has finished.

TXT
read -r -p "Does the key login work in the second window? Type yes to continue: " ans </dev/tty
[ "$ans" = "yes" ] || die "Stopped. Nothing was changed."
install -d -m 0755 /etc/ssh/sshd_config.d
# the file name starts with 00 so it is read before cloud images' own settings (the first setting that is read wins)
cat > /etc/ssh/sshd_config.d/00-aau-typst.conf <<'CONF'
PasswordAuthentication no
KbdInteractiveAuthentication no
PermitRootLogin prohibit-password
PubkeyAuthentication yes
MaxAuthTries 4
LoginGraceTime 30
CONF
if ! sshd -t; then rm -f /etc/ssh/sshd_config.d/00-aau-typst.conf; die "sshd did not accept the settings; they were removed. Nothing changed."; fi
systemctl reload ssh 2>/dev/null || systemctl reload sshd
eff="$(sshd -T | awk '$1=="passwordauthentication"{print $2}')"
echo "Done. Password logins are now: $eff (should be no). Test again from a new window before closing this one."
echo "To undo:  sudo rm /etc/ssh/sshd_config.d/00-aau-typst.conf && sudo systemctl reload ssh"
