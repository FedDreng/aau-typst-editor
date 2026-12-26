# Putting the AAU Typst Editor online

You do not need this guide to use the editor: it is already online at https://typstaau.online (an unofficial student project, not run by Aalborg University or Typst). This guide is for running **your own copy**, for example for another group.

This guide takes you from an empty rented server to a working editor for your group, step by step. Allow about 45 minutes the first time. You do not need to know Linux: you copy a few commands, and the installer does the rest (https certificate, firewall, automatic updates, nightly backups).

**The short version**

1. Rent a small server with **Ubuntu Server 24.04 LTS** and give it a web address (a domain, or a free DuckDNS name).
2. On the server, get the code from GitHub (`git clone https://github.com/FedDreng/aau-typst-editor.git`) and run `sudo bash deploy/install-ubuntu.sh` in that folder.
3. Run `sudo bash /opt/aau-typst-editor/deploy/setup-mail.sh` so that new accounts get a 6-digit code by email.
4. Open the address, create your account, send the link to your group.

Already running? [Keeping it alive](#keeping-it-alive) says what runs out and when, how to hand it over, and what to do if it is down.

## What you need

- **A server (VPS)** running **Ubuntu 24.04 LTS** (it is also called "Noble Numbat"; not 22.04 "Jammy Jellyfish"). 1 CPU and 1 GB of memory is enough for a group; 2 GB is comfortable. 20 GB of disk is plenty. The compiler runs in each student's browser, so the server only stores and syncs.
- **A web address.** https needs a name, not just a number. Either a domain you own, or a free name such as `yourgroup.duckdns.org` (step 2).
- **An email account** that can send the codes (a normal Gmail account is the easiest; step 4).
- The code, from GitHub: https://github.com/FedDreng/aau-typst-editor. You fetch it straight onto the server in step 3, so there is nothing to download to your own computer.

## 1. Create the server

At your hosting company (Hetzner, DigitalOcean, Vultr, Contabo, ...), create a new server:

- Image / operating system: **Ubuntu 24.04**. Take the plain "Ubuntu Server" image, no extras.
- Location: somewhere close to your group (Europe for AAU).
- Size: the cheapest plan with at least 1 GB of memory.
- **Login: choose "SSH key"** if it offers it (safer than a password). If you have no key yet, make one on your own computer (Windows 10/11 PowerShell, macOS or Linux Terminal):

  ```
  ssh-keygen -t ed25519
  ```

  Press Enter at each question. Then show the **public** key and paste that one line (it starts with `ssh-ed25519`) into the hosting company's "SSH key" box:

  ```
  type $env:USERPROFILE\.ssh\id_ed25519.pub        (Windows PowerShell)
  cat ~/.ssh/id_ed25519.pub                         (macOS / Linux)
  ```

  Never share the other file, `id_ed25519` (without `.pub`); it is your private key.

When the server is ready you get its **IPv4 address**, four numbers like `203.0.113.7`. In this guide it is written `SERVER_IP`.

If your hosting company has its own firewall (Hetzner "Firewalls", Oracle "security lists", AWS "security groups"), allow these incoming ports: **22** (ssh), **80** and **443** (web; TCP, and 443 UDP too). The installer sets up the firewall inside the server itself.

## 2. Give it an address

**Option A: a domain you own.** At the place where you manage the domain, add a DNS record of type **A**: name `typst` (that makes `typst.yourdomain.com`), value `SERVER_IP`. If the company also asks for a TTL, 300 is fine. If you use Cloudflare, switch the orange cloud to **grey ("DNS only")**: the editor needs to see each visitor's real address for its protection against password guessing.

**Option B: a free DuckDNS name.** Go to https://www.duckdns.org, sign in, type a name (for example `ourgroup`), press "add domain", then type `SERVER_IP` into the "current ip" box and press "update ip". Your address is `ourgroup.duckdns.org`.

Check that it works (on your own computer; it can take a few minutes with Option A):

```
nslookup ourgroup.duckdns.org
```

It should show `SERVER_IP`.

## 3. Install

Log in to the server (on your computer; for Windows use PowerShell, which has `ssh` built in). The first time, answer `yes` when it asks whether you trust the server:

```
ssh root@SERVER_IP
```

Some hosting companies give you a normal user (often `ubuntu`) instead of `root`; use that name instead, and everything below works the same because the commands start with `sudo`.

You are now logged in on the server. Run:

```
sudo apt-get update && sudo apt-get install -y git
git clone https://github.com/FedDreng/aau-typst-editor.git
cd aau-typst-editor
sudo bash deploy/install-ubuntu.sh
```

(No git on the server? On GitHub, **Code, Download ZIP** gives the same files; copy the zip over with `scp`, unzip it and run the installer from the unzipped folder.)

It asks two questions:

- **Web address:** `ourgroup.duckdns.org` (without `https://`).
- **Admin email(s):** your own `@student.aau.dk` address. Administrators get the "Admin tools" in the settings (user list, reset a password, download a full backup). Several addresses are separated by commas.

Then it works for a few minutes: it installs Node.js and the Caddy web server, puts the program in `/opt/aau-typst-editor`, keeps all data in `/var/lib/aau-typst`, starts everything, turns on the firewall, protection against password guessing (fail2ban), automatic security updates (the server restarts by itself at about 04:30 server time when an update needs it) and a nightly backup. At the end it shows `https://your-address is live`.

If it says the address does not point to the server yet (and asks "Continue anyway?"; press Enter), DNS is still catching up. Let it finish anyway; the site starts to work as soon as DNS is ready (a few minutes, sometimes an hour). You can run the same command again at any time. It is safe to repeat: it keeps your data and your settings.

## 4. Email (the 6-digit codes)

New accounts and "Forgot your password?" work with a 6-digit code that is emailed to the student address. **Do this step before you share the address.** Without it, anybody could sign up with somebody else's address, and the admin tools stay switched off for that reason.

```
sudo bash /opt/aau-typst-editor/deploy/setup-mail.sh
```

It asks which email service to use, sends *you* a real test email, and only saves the settings if that worked. When it fails it tells you why and changes nothing, so you can just run it again.

**Gmail (easiest, 5 minutes).** You need a Google account with 2-step verification switched on (some school and work accounts do not allow it; a private Gmail account does):

1. Open https://myaccount.google.com/apppasswords (or: Google account, Security, 2-Step Verification, App passwords).
2. Name it `AAU Typst` and press Create. Google shows 16 letters. Copy them (spaces do not matter).
3. In the script choose `1`, type your Gmail address, paste the app password (it stays invisible while you type), press Enter for the test address.

Google allows far more emails per day than a group needs, and codes sent from Gmail arrive reliably.

**Brevo** (free, 300 emails a day): create a free account, add and verify a sender address (Senders, domains & dedicated IPs), then SMTP & API, SMTP, "Generate a new SMTP key". In the script choose `2` and type the SMTP login shown there (it ends in `@smtp-brevo.com`), the key, and the verified sender address.

**Another service:** choose `3` and type the host, port (587 or 465), login and password that the service gives you.

When the script is done, try it: open the address in a private browser window and create an account with another of your `@student.aau.dk` addresses. A code arrives within a minute (look in the spam folder the first time).

*Doing it by hand:* the script only fills in these lines of `/etc/aau-typst/aau-typst.env` (`sudo nano /etc/aau-typst/aau-typst.env`, save with Ctrl+O, Enter, Ctrl+X, then `sudo systemctl restart aau-typst`):

```
SMTP_HOST=smtp.gmail.com
SMTP_PORT=587
SMTP_USER=you@gmail.com
SMTP_PASS=abcdabcdabcdabcd
MAIL_FROM=AAU Typst Editor <you@gmail.com>
```

For port 465 add `SMTP_SECURE=1`. If a password contains spaces or special characters, put it in single quotes: `SMTP_PASS='my pass'`.

## 5. Your account

Open your address in the browser, press "Create account" and use your student email. Type the code you receive. If you are in the list of administrators, the settings (the gear on the home screen) now show **Admin tools**.

- *"Account already exists" for your own address?* Somebody registered it before email checks were on. Press "Forgot your password?"; the code goes to the real owner of the address.
- *More administrators:* edit `ADMIN_EMAILS` in `/etc/aau-typst/aau-typst.env` (comma separated), then `sudo systemctl restart aau-typst`. Having two administrators means you are never locked out.
- *Upload alerts:* if one person uploads a lot of large files in a short time (by default 5 files over 2 MB, or 40 MB in total, within 10 minutes), every administrator gets a message on their Dashboard, at most once an hour per person. To change the limits add `UPLOAD_ALERT_FILE_MB`, `UPLOAD_ALERT_COUNT`, `UPLOAD_ALERT_TOTAL_MB` or `UPLOAD_ALERT_MINUTES` to the settings file.
- *Everybody can sign up* with an `@student.aau.dk` address (to also allow staff, set `ALLOWED_DOMAIN=aau.dk` in the same file).

Tell your group the address. They create an account (with the emailed code), then you create a team and invite them (their invitations show up on their Dashboard), as described in the [guide](GUIDE.md#sharing-teams-and-codes).

## GitHub (optional)

Only needed if people want to push to and pull from GitHub. The editor works without it, including git history.

1. On GitHub: Settings, Developer settings, GitHub Apps, **New GitHub App** (https://github.com/settings/apps/new).
2. Name: anything unique, for example `AAU Typst Editor ourgroup`. Homepage URL: your address, for example `https://ourgroup.duckdns.org`.
3. **Callback URL:** `https://ourgroup.duckdns.org/api/github/callback` (your address followed by `/api/github/callback`). Tick **Request user authorization (OAuth) during installation**. Leave "Expire user authorization tokens" ticked.
4. Webhook: untick **Active**.
5. Permissions: Repository permissions, **Contents: Read and write**. Nothing else.
6. "Where can this GitHub App be installed": **Any account** (so teammates can use their own repositories).
7. Create the app. On its page copy the **Client ID** and press **Generate a new client secret** (copy it at once; GitHub shows it only once). The app's address is `github.com/apps/<slug>`; the last part is the slug.
8. On the server: `sudo nano /etc/aau-typst/aau-typst.env`, remove the `#` in front of the three `GITHUB_` lines and fill in:

   ```
   GITHUB_APP_SLUG=the-slug
   GITHUB_CLIENT_ID=Iv1.xxxxxxxxxxxx
   GITHUB_CLIENT_SECRET=the-secret
   ```

   Save, then `sudo systemctl restart aau-typst`. `sudo journalctl -u aau-typst -n 20 --no-pager` now says `GitHub App "..." is set up`.
9. In a project: Version control, **Connect GitHub**.

The client secret is a password. Never paste it into a chat or an email. If it leaks, press "Generate a new client secret" on GitHub, put the new one in the file and restart.

## Backups

What exists without you doing anything:

- **Every night** (about 03:15 server time) a compressed copy of all data goes to `/var/backups/aau-typst/` on the server; the newest 14 are kept.
- The editor also keeps its own daily copy of the database inside its data folder.
- **Admin tools, "Download full backup"** gives you the same data as one `.tar.gz` file in your browser.

A backup that lives only on the server disappears with the server. So, **now and then (once a week is good), copy the newest one to your own computer** (on your computer, in the folder where you want them; the ones you already have are simply fetched again):

```
scp "root@SERVER_IP:/var/backups/aau-typst/*.tar.gz" .
```

A snapshot / backup option at your hosting company is a good extra layer, but it does not replace this.

**Restoring** (to the same server or a new one with the editor installed; replace the file name):

```
sudo systemctl stop aau-typst
sudo mv /var/lib/aau-typst /var/lib/aau-typst.old
sudo install -d -m 0700 -o aau -g aau /var/lib/aau-typst
sudo tar -xzf /var/backups/aau-typst/aau-typst-2026-12-04-0315.tar.gz -C /var/lib/aau-typst
sudo chown -R aau:aau /var/lib/aau-typst
sudo systemctl start aau-typst
```

(To restore from a file on your computer, copy it to the server first with `scp the-file.tar.gz root@SERVER_IP:` and use `~/the-file.tar.gz` in the `tar` line.) The backup files hold everyone's projects and password hashes: keep them private.

Two things are not in a backup: the settings file (see [Keeping it alive](#keeping-it-alive)) and the automatic older versions of projects.

## Updating

When there is a new version on GitHub, fetch it into the folder you cloned in step 3 and hand that folder to the update script:

```
ssh root@SERVER_IP
cd ~/aau-typst-editor && git pull
sudo bash /opt/aau-typst-editor/deploy/update.sh ~/aau-typst-editor
```

(`update.sh` also accepts a zip, for example one from **Code, Download ZIP** on GitHub: `sudo bash /opt/aau-typst-editor/deploy/update.sh ~/aau-typst-editor-main.zip`.)

It takes a backup first, replaces the program, restarts, and checks that the editor answers. If the new version does not start, it **puts the old version back by itself**. Your data and settings are never replaced. The previous version stays in `/opt/aau-typst-editor.previous`. A new version may convert your data the first time it starts (it keeps a copy of the old file next to it).

Ubuntu's own security updates, Node.js and Caddy update themselves (Ubuntu daily, Node.js and Caddy on Sundays).

## Keeping it alive

The editor looks after itself for a long time: it needs no programmer, no GitHub and no AI to keep running. When a site like this disappears, it is usually because a bill was not paid or nobody else could log in.

**What runs out**

| What | When | What happens, and what to do |
| --- | --- | --- |
| The server | Every month or year; see your hosting company | The site goes offline, and after a while the company **deletes the server with everything on it**. Turn on automatic payment, and use an email address you still read after you graduate. |
| The domain | Usually every year; see where you bought it | The address stops working, and later somebody else can buy it. Turn on automatic renewal. |
| The email account that sends the codes | When its password changes or the account closes | New people cannot sign up and nobody can reset a password. Run `setup-mail.sh` again. |
| Node.js 22 | Gets security fixes until 30 April 2027 | It keeps working after that, but unsafe. See [Big updates](#big-updates). |
| Ubuntu 24.04 | Gets security fixes until May 2029 | The same. The easiest way is to [move to a new server](#moving-to-a-new-server). |
| The https certificate | Every few months | Nothing to do: it renews itself. |

**Once a month (five minutes)**

1. Run the health report: `sudo bash /opt/aau-typst-editor/deploy/status.sh`. It should say `active` for the editor and the web server, the newest backup should be from last night, and the disk should not be nearly full.
2. Copy the newest backup to your own computer (see [Backups](#backups)), or press **Download full backup** in the Admin tools.

**Do this once**

- **Save the settings file too.** The backups hold accounts and projects, but not the settings: the email password, the GitHub secret and the list of administrators. Keep a private copy of `/etc/aau-typst/aau-typst.env`, for example in a password manager. Without it you can still restore everything, but you set up email and GitHub again.
- **Have a second person who can get in**, as described below.

### Handing it over to somebody else

Choose somebody you trust completely: whoever has the server can read every project on it. They need:

1. **The hosting account and the domain**, or at least that the bills keep being paid. Most companies can transfer both to another customer; do not share your password.
2. **A way into the server.** They make an SSH key on their own computer (step 1) and send you the public part, one line that starts with `ssh-`. On the server, put that line between the quotes and run:

   ```
   echo 'ssh-ed25519 AAAA... name' >> ~/.ssh/authorized_keys
   ```

   Let them try to log in while you are still around.
3. **To be an administrator:** add their address to `ADMIN_EMAILS` in the settings file and restart (step 5).
4. **The email account and the GitHub App**, if they belong to you personally. The new person can make their own: run `setup-mail.sh` again, and follow [GitHub](#github-optional) again.
5. **This guide**, and [DEVELOPING.md](https://github.com/FedDreng/aau-typst-editor/blob/main/DEVELOPING.md) if they want to change the program.

Tell the people who use the site that somebody else runs it now.

### If the site is down

1. Can you log in with `ssh`? If not, look at the hosting company's website: is the server switched on, and is the bill paid? Most have a "restart" button and a "console" that works even when `ssh` does not.
2. If you can, run `sudo bash /opt/aau-typst-editor/deploy/status.sh` and compare with [If something fails](#if-something-fails).
3. `sudo reboot` is safe: everything starts again by itself.
4. Did it break right after an update? Go back to the version before it (your data stays as it is):

   ```
   sudo rsync -a --delete /opt/aau-typst-editor.previous/ /opt/aau-typst-editor/ && sudo systemctl restart aau-typst
   ```

5. Is the server gone? Rent a new one, install the editor (steps 1 to 4), and restore your newest backup (see [Backups](#backups)).

## Moving to a new server

For a cheaper company, a bigger server, or a newer Ubuntu. Everything comes along: accounts, projects, settings and older versions. Plan an hour in which nobody writes, and tell people beforehand. Keep the old server until you have seen the new one work.

**1. Rent the new server** as in step 1, with its firewall open for 80 and 443. In the commands below, `OLD_IP` and `NEW_IP` are the addresses of the two servers.

**2. On the old server:** stop the editor, so that nothing changes any more, and pack everything into one file. This needs about as much free disk space as the data takes (`df -h /`).

```
sudo systemctl disable --now aau-typst
sudo tar -czf ~/move.tar.gz -C / --exclude=var/lib/aau-typst/cache --exclude=var/lib/aau-typst/pkgcache --exclude=var/lib/aau-typst/backups var/lib/aau-typst etc/aau-typst
sudo chown "$USER" ~/move.tar.gz
```

**3. On your own computer:** copy the file over. It holds everybody's projects and your passwords, so keep it private.

```
scp root@OLD_IP:move.tar.gz .
scp move.tar.gz root@NEW_IP:
```

**4. Point the web address to `NEW_IP`** (step 2 of this guide), and wait until `nslookup your-address` shows it.

**5. On the new server:** put the settings in place first and then install. The installer finds them and asks no questions.

```
sudo apt-get update && sudo apt-get install -y git
sudo tar -xzf ~/move.tar.gz -C / etc/aau-typst
git clone https://github.com/FedDreng/aau-typst-editor.git
cd aau-typst-editor
sudo bash deploy/install-ubuntu.sh
```

(If you changed the program, use your own copy instead of the one from GitHub.)

**6. Then put the data in place:**

```
sudo systemctl stop aau-typst
sudo tar -xzf ~/move.tar.gz -C / var/lib/aau-typst
sudo chown -R aau:aau /var/lib/aau-typst
sudo systemctl start aau-typst
sudo bash /opt/aau-typst-editor/deploy/status.sh
```

**7. Check it:** log in with your usual password, open a project, and have somebody else do the same. No https yet? `sudo systemctl restart caddy` makes it try again.

**8. Afterwards:** delete `move.tar.gz` in all three places. Wait a week before you cancel the old server.

**Going back:** point the address to the old server again and run `sudo systemctl enable --now aau-typst` there. What people wrote on the new server does not come along.

## Big updates

Small updates install themselves. These do not, because they can break something. Make a backup first (`sudo bash /opt/aau-typst-editor/deploy/backup.sh`), and pick a quiet day, not the week of a deadline.

### A newer Node.js

The program that runs the editor. Do this before a version stops getting security fixes (the dates are at https://nodejs.org/en/about/previous-releases). The even numbers (24, 26) are the ones with long support. The editor is used daily with version 22; newer ones have not been tried yet, so check it afterwards. For version 24:

```
sudo sed -i 's/node_[0-9]*\.x/node_24.x/' /etc/apt/sources.list.d/nodesource.list
sudo apt-get update && sudo apt-get install -y nodejs
node -v
sudo systemctl restart aau-typst
```

Then log in, open a project, type something and reload the page. To go back, run the same commands with `node_22.x`, and `sudo apt-get install -y --allow-downgrades 'nodejs=22.*'` as the install command.

A new server gets the version in the line `NODE_MAJOR=22` in `deploy/install-ubuntu.sh`; change the number there before you install.

### A newer Ubuntu

Move to a new server with the newer version instead of upgrading the old one: the site keeps its old home until the new one works. Take a version with "LTS" in its name.

### Newer Typst packages

Nothing to do for most people: a package that does not come with the editor is fetched the first time somebody uses it, in the version they write. To have a newer one offered in the Packages tab, see "Bundle a Typst package" in [DEVELOPING.md](https://github.com/FedDreng/aau-typst-editor/blob/main/DEVELOPING.md#common-changes).

### A newer Typst

This one needs a programmer. The editor has Typst 0.15.1 built in, and reports keep compiling the same way for as long as it stays there, so there is no hurry. Be careful: a new Typst can change how existing reports look, or stop them from compiling. [DEVELOPING.md](https://github.com/FedDreng/aau-typst-editor/blob/main/DEVELOPING.md#updating-the-typst-compiler) says which files are involved.

## Closing down

If nobody wants to run it any more, close it kindly:

1. **Tell everybody at least a month before**, and not in the weeks before a hand-in.
2. **Ask them to save their work:** open each project and press **Download**, once for the PDF and once for the **ZIP**. The ZIP has every file, and can be used on typst.app or in another copy of this editor (**Import zip**).
3. **Take a last full backup** for the people who forget, and decide how long you keep it. It holds personal data, so do not keep it forever.
4. Follow [Uninstall](#uninstall), delete the data and the backups, and cancel the server and the domain.

## Moving projects from your own computer (optional)

If you have been running the editor on your own computer and want those accounts and projects on the server: do it **before** you share the address, because it replaces the server's data. On your computer, in the old editor's folder, copy the data (only the ones that exist; `data.json` is the important one):

```
scp -r data.json docs uploads repos thumbs avatars root@SERVER_IP:old-data/
```

If `scp` complains about `old-data`, first run `ssh root@SERVER_IP mkdir old-data` and try again. Then on the server:

```
sudo systemctl stop aau-typst
sudo cp -a ~/old-data/. /var/lib/aau-typst/
sudo chown -R aau:aau /var/lib/aau-typst
sudo systemctl start aau-typst
```

## Everyday commands

| What | Command |
| --- | --- |
| Is everything healthy? (also good to paste when asking for help) | `sudo bash /opt/aau-typst-editor/deploy/status.sh` |
| Watch the log live (Ctrl+C to stop) | `sudo journalctl -u aau-typst -f` |
| Restart the editor | `sudo systemctl restart aau-typst` |
| Change settings, then restart | `sudo nano /etc/aau-typst/aau-typst.env` |
| Make a backup right now | `sudo bash /opt/aau-typst-editor/deploy/backup.sh` |
| Change the address or admin emails | `sudo bash deploy/install-ubuntu.sh --reconfigure` (from the folder you cloned) |
| Set up the email again | `sudo bash /opt/aau-typst-editor/deploy/setup-mail.sh` |
| Disk space | `df -h /` |

## Security

Done for you by the installer:

- Only SSH, 80 and 443 are open (firewall); repeated wrong SSH passwords get an address blocked for an hour (fail2ban).
- https with a free certificate that renews itself; browsers are told to always use https.
- Ubuntu security updates install themselves; Node.js and Caddy are upgraded weekly.
- The editor runs as its own user without any rights, in a locked-down box (no access to home folders, devices or the rest of the system), and only the web server can reach it.
- The editor limits sign-ups, logins and uploads per address, stores passwords only as salted hashes, and uses a strict Content-Security-Policy.

What only you can do:

- **Use an SSH key** (step 1). Once your key works, the best single protection of the server is to switch off password logins with `sudo bash /opt/aau-typst-editor/deploy/harden-ssh.sh`. It makes you test the key in a second window first, so it cannot lock you out by accident.
- Give your hosting account a strong password and two-factor login. Whoever controls it controls the server.
- Keep `/etc/aau-typst/aau-typst.env` private: it holds the email password and GitHub secret. Do not paste it anywhere.
- Set up email (step 4) before sharing the address, and keep at least two administrators.
- Remember that you are now responsible for your group's data (names, student email addresses, projects). Tell them where it is stored, and delete accounts you no longer need (Admin tools).

## If something fails

| What you see | What to do |
| --- | --- |
| The installer says the address does not point to the server | DNS is not ready (step 2). Wait a little, check with `nslookup`, and run the installer again, or just `sudo systemctl restart caddy`. |
| The browser says "can't connect" or times out | The hosting company's firewall is blocking ports 80/443 (step 1), or the server is switched off. |
| The browser warns that the connection is not private | The certificate has not been issued. Check that the address points to the server and ports 80 and 443 are open, then `sudo journalctl -u caddy -n 50 --no-pager`. After many failed tries the certificate service pauses for an hour. |
| "502 Bad Gateway" | The editor is not running. `sudo systemctl status aau-typst` and `sudo journalctl -u aau-typst -n 50 --no-pager` say why. |
| No code email arrives | Look in the spam folder, then run `setup-mail.sh` again (it sends a test and shows the error). For Gmail the app password must be new and 2-step verification must be on. |
| "Could not send the email" when signing up | The email settings stopped working (password changed or revoked). Run `setup-mail.sh` again. |
| No "Admin tools" | Your address must be in `ADMIN_EMAILS` exactly as you registered, email (step 4) must be set up, and the editor restarted. To use them for a short while before email works, add `ADMIN_WITHOUT_VERIFY=1` to the settings file and restart; remove it again afterwards. |
| "Too many attempts" | The protections are generous (a whole class behind one campus network is fine), but they do exist. Wait ten minutes. |
| Typst package "could not be loaded" | The server downloads packages from packages.typst.org the first time somebody uses them; it needs internet access, and you must be signed in. Retry in a minute. |
| Disk full | `sudo du -sh /var/lib/aau-typst/* /var/backups/aau-typst`; delete old files in `/var/backups/aau-typst`; `sudo journalctl --vacuum-size=100M`; if it keeps happening, rent a bigger disk. |
| Installer stopped with an error | Read the red line; most are network hiccups. Run it again, it is safe. If Node.js could not be installed, `sudo apt-get update` and run it again. |
| Anything else | `sudo bash /opt/aau-typst-editor/deploy/status.sh` prints a report you can paste into a message. It contains no passwords. |

## Uninstall

```
sudo systemctl disable --now aau-typst aau-typst-backup.timer aau-typst-upgrade.timer
sudo rm -rf /opt/aau-typst-editor /opt/aau-typst-editor.previous /etc/aau-typst
sudo rm -f /etc/systemd/system/aau-typst.service /etc/systemd/system/aau-typst-backup.* /etc/systemd/system/aau-typst-upgrade.*
sudo systemctl daemon-reload
```

The data stays in `/var/lib/aau-typst` and `/var/backups/aau-typst` until you delete them yourself (`sudo rm -rf` on those two folders cannot be undone).

## Reference

The details behind the steps above: every setting, where the data lives, what the admin tools do, and how the editor protects itself.

### Settings

When the editor runs as a service these live in `/etc/aau-typst/aau-typst.env` (step 3); otherwise set them as environment variables. Everything is optional.

| Setting | Default | Meaning |
| --- | --- | --- |
| `PORT` | `8001` | Port to listen on. |
| `HOST` | `0.0.0.0` (the service uses `127.0.0.1`) | Address to listen on. Use `127.0.0.1` when a web server on the same machine passes requests on. |
| `DATA_DIR` | this folder (the service: `/var/lib/aau-typst`) | Where all data is stored. |
| `NODE_ENV` | | `production` is stricter: admin tools stay off until email verification works. |
| `PUBLIC_URL` | | The address people type, with `https://`. Used for the GitHub callback, the picture in link previews, and to recognise a public site. |
| `ALLOWED_DOMAIN` | `student.aau.dk` | Email domain allowed to sign up (subdomains included). Use `aau.dk` to let staff in; empty allows any address. |
| `ADMIN_EMAILS` | | Comma-separated addresses that get Admin tools. |
| `ALLOWED_EMAILS` | | Comma-separated addresses that may sign up and be invited even if they are not in `ALLOWED_DOMAIN` (for example a friend with a private address). Admins can also add and remove such addresses in **Admin tools, Allowed emails** without restarting. |
| `ADMIN_WITHOUT_VERIFY` | | `1` lets admins use the admin tools before email verification is set up (temporary). |
| `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`, `SMTP_SECURE`, `MAIL_FROM` | | Email for the 6-digit codes (or one `SMTP_URL`). `SMTP_SECURE=1` or port 465 means encrypted from the start. |
| `REQUIRE_VERIFY` | | `0` switches the email codes off even when SMTP is configured. |
| `GITHUB_APP_SLUG`, `GITHUB_CLIENT_ID`, `GITHUB_CLIENT_SECRET` | | The GitHub App (see below). `GITHUB_WEB_URL` and `GITHUB_API_URL` are for GitHub Enterprise. |
| `GIT_HOSTS` | `github.com` | Comma-separated git hosts that projects may be linked to. |
| `ALLOWED_ORIGINS` | | Extra addresses (with `https://`) from which the live-editing connection is accepted, if the editor is reachable under more than one name. |
| `TRUST_PROXY` | automatic | By default the editor believes `X-Forwarded-For` / `-Proto` only from a program on the same machine. `1` believes them from any sender (only when a proxy is the only way in), `0` never. |
| `PACKAGE_REGISTRY_URL` | `https://packages.typst.org/preview` | Where packages that are not bundled are downloaded from. |
| `SMTP_URL` | | All SMTP settings in one address, instead of the separate `SMTP_` lines. |
| `RESEND_API_KEY`, `RESEND_TEMPLATE`, `RESEND_CODE_VAR` | | Send the codes with Resend instead of SMTP (see "Email with Resend" below). |
| `EMAIL_FORMAT` | | `off` lets any address at `ALLOWED_DOMAIN` sign up, not only the `name26@student.aau.dk` format. |
| `UPLOAD_ALERT_FILE_MB`, `UPLOAD_ALERT_COUNT`, `UPLOAD_ALERT_TOTAL_MB`, `UPLOAD_ALERT_MINUTES` | `2`, `5`, `40`, `10` | When admins get an upload alert (step 5). |
| `STATS_TZ` | `Europe/Copenhagen` | Time zone in which the daily typing statistics (Contributions, Wrapped) are cut. |

### The data folder

| Path | What it holds |
| --- | --- |
| `data.json` | Accounts (password hashes only), sessions (hashed), teams, the project list, comments, chat. |
| `docs/` | One `.ystate` file per project with its live text. |
| `uploads/`, `repos/` | Files uploaded to projects, and each project's git history. |
| `versions/` | The automatic versions of each project (at most 60 days). Deleted pictures are kept here with hard links. Not in the nightly backup file. |
| `surveys/` | The answers to surveys, one file per survey (the questions themselves live in the project). |
| `thumbs/`, `avatars/` | Project thumbnails and profile pictures. |
| `backups/` | The editor's own daily copy of `data.json` and `docs/` (the newest 14 days). |
| `cache/`, `pkgcache/` | Rebuildable: compressed copies of static files, and packages downloaded on demand. Safe to delete. |

Every file is written in a safe way (temporary file, then rename), so a crash or power cut never leaves half a file. If `data.json` is ever damaged, the editor restores the newest daily copy on start-up and keeps the damaged file next to it. If there is no copy it stops instead of starting empty.

### Admin tools

Administrators (`ADMIN_EMAILS`) get **Admin tools** in the home settings: **Allowed emails** (let a person outside the school domain sign up and be invited: type the address and press Allow, or Remove it again), the list of users with their project counts, **Reset password** (gives a temporary password to pass on), deleting accounts, **Download full backup** (all data as one `.tar.gz`) and a JSON overview.

### Email with Resend
**Resend** (resend.com) works too: verify your domain there, publish the email template `verificatin-code` (it gets the code as the variable `VERIFICATION_CODE`), and put `RESEND_API_KEY=re_...` and `MAIL_FROM=AAU Typst Editor <noreply@your-domain>` in the settings file, then `sudo systemctl restart aau-typst`. When `RESEND_API_KEY` is set it is used instead of SMTP. The template has to be published and write the code as the variable `VERIFICATION_CODE` (set `RESEND_CODE_VAR=other_name` if yours is called differently); `RESEND_TEMPLATE=none` sends the plain built-in message instead of the template. The `MAIL_FROM` address must be on the domain you verified in Resend, otherwise Resend refuses the email (the start-up text and `journalctl -u aau-typst` then show why).

Without any email service, accounts are created straight away; that is fine on your own computer, but on a public site anybody could register somebody else's address, which is why the admin tools stay off there until email works. Existing accounts are never affected by turning verification on.

### GitHub App
Pushing and pulling goes through a GitHub App, so nobody creates or pastes tokens: each person presses **Connect GitHub**, approves the app, and picks a repository. The app can only touch repositories it is installed on, with Contents read and write access. Whoever runs the server creates the app once; the steps are in "GitHub (optional)" above. In short: callback URL `PUBLIC_URL/api/github/callback`, request user authorization during installation, webhook off, permission Contents read and write, then put `GITHUB_APP_SLUG`, `GITHUB_CLIENT_ID` and `GITHUB_CLIENT_SECRET` in the settings (or in `github-app.json`; copy `github-app.example.json`) and restart. Keep the client secret private. If the start-up text says "GitHub App not set up yet", the line under it tells you why (file not found, not valid JSON, a value missing). On Windows make sure the file is not called `github-app.json.txt`.

### How the editor protects itself

What protects the site, for people who want to check:

- **Passwords** are stored only as salted scrypt hashes, never in clear text. Logging in with the old hash format upgrades it. Resetting a password signs out all sessions of that account.
- **Sessions** are random 256-bit tokens kept only as hashes on the server, they expire after 30 days, and a stolen backup contains nothing that can be used to sign in.
- **Guessing is slowed down:** failed logins are counted per account and address, sign-up, verification and reset requests are limited per address, uploads and package downloads are limited, and probing for non-existent paths is throttled. The limits are generous enough for a whole class behind one campus network.
- **Sign-up** is limited to `ALLOWED_DOMAIN`, confirmed by a code that expires, with a hard cap on tries. For `student.aau.dk` a new account also needs the public-facing student mail: letters followed by a two-digit year, such as `name26@student.aau.dk` (addresses in `ADMIN_EMAILS` and `ALLOWED_EMAILS` are exempt; `EMAIL_FORMAT=off` switches this check off).
- **Access is checked on the server for every request and every live-editing connection.** The live-editing WebSocket is authenticated with the sign-in token in the connection's subprotocol (never in the address, so it cannot end up in logs), and the page it comes from must be this site (`ALLOWED_ORIGINS` lists any extra).
- **Uploads** are checked: paths cannot leave the project, images are verified by their real file signature, each kind of request has a size limit, and every project has a storage quota (500 MB of files).
- **The browser is locked down.** A strict Content-Security-Policy allows only this site's own scripts (each inline script by fingerprint, no `eval`), WebAssembly for the compiler, and connections back to the same site. Pages cannot be put in frames, and the usual protective headers are set (`nosniff`, `no-referrer`, HSTS on https, a locked-down permissions policy). The preview's SVG is cleaned of scripts and event handlers before it is shown.
- **Nothing is loaded from third parties:** the compiler, fonts and packages come from your own server, so no student's address or reading habits leave it, and the page works even when a public CDN is down.
- **Git and package downloads** can only go to the hosts you allow (`GIT_HOSTS`, the package registry), package names are strictly validated, downloads are size-limited and only for signed-in users.
- **The server process is boxed in** when installed with `deploy/install-ubuntu.sh`: its own unprivileged user, no access to home folders or devices, no new privileges, restricted network families, namespaces and kernel access, and memory limits, behind a firewall and an https web server.
- **Your data stays whole:** atomic writes, daily copies, and a refusal to overwrite damaged data.

Report security problems to whoever runs your server; if that is you, update with `deploy/update.sh` when a new version arrives.

### Performance

- The compiler's two WebAssembly files are separate, content-named files next to a 230 KB script, so browsers start compiling the WebAssembly while it downloads, and the files are cached for a year because their names change whenever their content does.
- Everything is sent compressed with brotli: files are pre-compressed at build time, and the server compresses anything else once and keeps the result in `cache/`. The page itself is checked with an ETag on every visit and answers "not modified" in a few hundred bytes.
- Measured in Chrome: the **first visit** with the AAU template transfers about 17 MB (compiler 8 MB, fonts 5.5 MB, the template's packages 2.5 MB, everything else under 1 MB). A **repeat visit** transfers about 10 KB, because every file comes from the browser's cache.
- Typing is synced as small increments over one WebSocket per open project; a project is written to disk within a few seconds of a change, and only when it changed. Compiling happens in each student's browser, so the server stays light: one small virtual machine serves a whole class.

### Limits

500 MB of uploaded files per project (a saved version can be restored up to 250 MB), 12 MB per file, 64 MB of text per project, 5000 accounts, 1000 chat messages per project, sessions last 30 days. At most 200 code emails are sent per hour (all users together), which protects your email account's daily quota. The package cache keeps at most 500 MB.

### Where the workspace is stored
The workspace lives in the live document of its hidden project (`wsItems`, `wsCards`, `wsEdges`, `wsCfg`, `wsSv`, `wsQs`, `wsSrc`), made the first time you open one of the tabs. `GET /api/ws/me` and `GET /api/ws/<team code>` return it. It needs no extra setup. The calendar feed adds one route, `/cal/<token>.ics` (no sign-in, rate-limited, cached for a minute), and one editor-only API, `/api/cal/<code>`.

### Files in this folder

- `page/`: the web app (served at `/`): `index.html` with its styles (`css/`) and script (`js/`), one file per topic, which the server puts together into one page; also the documentation pages (`docs/`) and the public survey page (`survey/`). [page/README.md](page/README.md) is a map of it
- `server.js`: starts the server (`node server.js`)
- `server/`: the server's code, one file per topic; [server/README.md](server/README.md) is a map of it
- `vendor/libs.js`: the libraries the server uses (WebSocket, Yjs, git, email), bundled into one file so no `npm install` is needed
- `collab.js`, `spell-worker.js`: the code editor with live editing, and the spell checker, built from `src/`
- `typst-all-in-one.js` and `typst/`: the Typst compiler (typst.ts 0.8.0-rc4, Typst 0.15.1; WebAssembly in `typst/`)
- `templates/`, `pkg/`, `fonts/`: AAU template, a Screenplay template, bundled Typst packages, and fonts (including Courier Prime for screenplays) (`fonts/typst/` holds the 17 default Typst fonts with their licences)
- `icons/`: logo in several sizes (the favicon is embedded in the page), and `link-preview.png`, the picture apps show when someone shares the address
- `README.md`: the short introduction on GitHub; `FEATURES.md`: the feature overview and keyboard shortcuts; `GUIDE.md`: the user guide
- `page/docs/`: the documentation pages at `/docs` (`FEATURES.md`), `/docs/guide` (`GUIDE.md`) and `/docs/hosting` (`DEPLOY.md`), rendered from those three files, so editing them updates the docs. Open them from the account menu (**Documentation**) or Ctrl+K in the workspace
- `src/`: source of the browser bundles (`collab.js`, `spell-worker.js`), and the calendar, survey and screenplay code that the page and the server share; [src/README.md](src/README.md) says how to rebuild
- `deploy/`: installer, service files, backup, update, status and mail scripts
- `DEPLOY.md`: step-by-step guide to hosting; `DEVELOPING.md`: for programmers changing the code; `smtp.example.json`, `github-app.example.json`: examples for the optional config files

- `LICENSE`: the editor's own code is public domain (the Unlicense); `THIRD-PARTY-NOTICES.md`: the licences and copyright notices of the bundled libraries and the Typst compiler. Fonts, dictionaries, packages and the AAU template carry their licence files next to them.
