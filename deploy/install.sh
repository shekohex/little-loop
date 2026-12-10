#!/bin/sh
# LittleLoop self-host installer.
#
#   curl -fsSL https://littleloop.page/self-host.sh | sh
#   curl -fsSL https://littleloop.page/self-host.sh | sh -s -- --help
#
# Installs Docker if it is missing (Linux), downloads compose.yaml, asks a few questions,
# writes .env, starts the stack and waits for it to be healthy. Run it again to upgrade.
# POSIX sh. Nothing from the network is ever evaluated: files are downloaded, checked,
# and only then used. Docs: docs/self-hosting.md
set -eu

REPO=shekohex/little-loop
RAW_URL=https://raw.githubusercontent.com/$REPO
LATEST_URL=https://api.github.com/repos/$REPO/releases/latest
DOCS_URL=https://github.com/$REPO/blob/main/docs/self-hosting.md
MIN_COMPOSE=2.23.1

usage() {
  cat <<'EOF'
LittleLoop self-host installer

Usage: install.sh [options]
       curl -fsSL https://littleloop.page/self-host.sh | sh -s -- [options]

What it does (default): checks Docker (installs it on Linux if missing), downloads
compose.yaml, asks a few questions, writes .env (mode 600), starts LittleLoop and waits for
/health. Run it again on a machine that has it: that is an upgrade.

Actions (one of):
  (none)              install, or upgrade an existing install
  --upgrade           upgrade an existing install, no questions
  --status            show the install: version, containers, health
  --uninstall         stop and remove the containers; the data volumes are kept
  --help, -h          this text

Options:
  -y, --unattended    no questions: every answer comes from flags or environment
                      variables, and a missing one is an error. Implies "yes" to
                      installing Docker.
  --dir DIR           install directory (LITTLELOOP_DIR). Default: /opt/littleloop as
                      root, else ~/littleloop
  --version V         the release to run and to take compose.yaml from, for example 0.1.0
                      (LITTLELOOP_VERSION). Default: latest, with the files of the newest
                      release (or of main when there is no release yet). Also: edge
  --domain NAME       public domain, for example loop.example.com (LITTLELOOP_DOMAIN)
  --admin-emails L    comma-separated admin emails (LITTLELOOP_ADMIN_EMAILS)
  --https MODE        caddy | tunnel | none (LITTLELOOP_HTTPS)
                        caddy   Caddy gets a free certificate (ports 80 and 443 open)
                        tunnel  Cloudflare Tunnel (no open ports; needs a token)
                        none    you run your own HTTPS reverse proxy
  --tunnel-token T    Cloudflare Tunnel token (LITTLELOOP_TUNNEL_TOKEN)
  --lan-https, --no-lan-https
                      faster at home: also serve devices on your network directly over
                      HTTPS, next to the tunnel or on its own (LITTLELOOP_LAN_HTTPS=1|0).
                      Needs your home DNS to answer the domain with this machine's address
  --cf-dns-token T    Cloudflare API token for --lan-https, to get the certificate: Zone
                      DNS Edit and Zone Read, for that one zone (LITTLELOOP_CF_DNS_TOKEN)
  --google-client-id ID, --google-client-secret S
                      your Google sign-in (GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET).
                      Prefer the environment variables: flags show in the process list.
  --reconfigure       ask again about everything, with the current values as defaults
  --backup, --no-backup
                      back up before an upgrade (stops the stack for a minute).
                      Default: ask; with --unattended, no
  --purge             with --uninstall: also DELETE the data volumes (videos, database,
                      secrets). Without it, a terminal asks you to type a confirmation
  --source DIR|URL    take compose.yaml and .env.example from this folder or base URL
                      instead of GitHub (LITTLELOOP_SOURCE)
  --dry-run           print what would be done; change nothing

Environment only: LITTLELOOP_BIND, LITTLELOOP_PORT (where the server listens on this
machine; default 127.0.0.1:8787), LITTLELOOP_LAN_BIND (the address --lan-https listens on;
default all), COMPOSE_PROJECT_NAME.

Examples:
  # unattended, behind Caddy
  LITTLELOOP_DOMAIN=loop.example.com LITTLELOOP_ADMIN_EMAILS=me@gmail.com \
  LITTLELOOP_HTTPS=caddy GOOGLE_CLIENT_ID=... GOOGLE_CLIENT_SECRET=... sh install.sh -y
  # add direct HTTPS at home to an existing tunnel install (asks for the token, hidden)
  sh install.sh --lan-https
  # upgrade, with a backup first
  sh install.sh --upgrade --backup
  # remove everything, data included
  sh install.sh --uninstall --purge -y
EOF
}

# ------------------------------------------------------------------ output

if [ -t 1 ] && [ -z "${NO_COLOR:-}" ] && [ "${TERM:-dumb}" != dumb ]; then
  C_B=$(printf '\033[1m'); C_R=$(printf '\033[31m'); C_G=$(printf '\033[32m')
  C_Y=$(printf '\033[33m'); C_0=$(printf '\033[0m')
else
  C_B=; C_R=; C_G=; C_Y=; C_0=
fi

say() { printf '%s\n' "$*"; }
step() { printf '\n%s==>%s %s%s%s\n' "$C_G" "$C_0" "$C_B" "$*" "$C_0"; }
warn() { printf '%swarning:%s %s\n' "$C_Y" "$C_0" "$*" >&2; }
die() { printf '%serror:%s %s\n' "$C_R" "$C_0" "$*" >&2; exit 1; }

# ------------------------------------------------------------------ state

ACTION=install
UNATTENDED=0
DRY_RUN=0
PURGE=0
RECONFIGURE=0
BACKUP=ask
DIR=${LITTLELOOP_DIR:-}
VERSION_IN=${LITTLELOOP_VERSION:-}
DOMAIN_IN=${LITTLELOOP_DOMAIN:-}
ADMINS_IN=${LITTLELOOP_ADMIN_EMAILS:-}
HTTPS_IN=${LITTLELOOP_HTTPS:-}
TOKEN_IN=${LITTLELOOP_TUNNEL_TOKEN:-}
LAN_IN=${LITTLELOOP_LAN_HTTPS:-}
CFTOKEN_IN=${LITTLELOOP_CF_DNS_TOKEN:-}
LAN_BIND_IN=${LITTLELOOP_LAN_BIND:-}
GID_IN=${GOOGLE_CLIENT_ID:-}
GSECRET_IN=${GOOGLE_CLIENT_SECRET:-}
SOURCE=${LITTLELOOP_SOURCE:-}
BIND_IN=${LITTLELOOP_BIND:-}
PORT_IN=${LITTLELOOP_PORT:-}
# Compose would put these ahead of .env. Everything is read above, and goes to .env.
unset LITTLELOOP_VERSION GOOGLE_CLIENT_ID GOOGLE_CLIENT_SECRET LITTLELOOP_BIND LITTLELOOP_PORT \
  LITTLELOOP_LAN_BIND CLOUDFLARE_DNS_API_TOKEN
ENV_SAVED=0

TTY=/dev/tty
HAVE_TTY=0
OS=
ARCH=
DISTRO=
DOCKER_SUDO=0
DOCKER_MISSING=0
TMP=
ECHO_OFF=0
ANSWER=
STAMP=$(date +%Y%m%d-%H%M%S)

CFG_DOMAIN=; CFG_ADMINS=; CFG_MODE=; CFG_TOKEN=; CFG_GID=; CFG_GSECRET=; CFG_VERSION=
CFG_LAN=0; CFG_CFTOKEN=; LAN_VIA_CADDY=0; PREV_PROFILES=
START=1

cleanup() {
  if [ "$ECHO_OFF" = 1 ]; then stty echo <"$TTY" 2>/dev/null || true; fi
  if [ -n "$TMP" ] && [ -d "$TMP" ]; then rm -rf "$TMP"; fi
}

# ------------------------------------------------------------------ helpers

# Run a command that changes something; in a dry run only say it.
run() {
  if [ "$DRY_RUN" = 1 ]; then
    case $1 in compose) shift; say "  [dry-run] $(docker_hint) compose $*" ;; *) say "  [dry-run] $*" ;; esac
  else
    "$@"
  fi
}

# Run as root: directly, or through sudo, saying so first.
run_root() {
  if [ "$(id -u)" = 0 ]; then
    "$@" </dev/null
  elif command -v sudo >/dev/null 2>&1; then
    say "  (using sudo) $*"
    sudo "$@" </dev/null
  else
    die "this step needs root and sudo is not installed. Run the installer as root: $*"
  fi
}

# stdin is closed for docker: when the script is piped to sh, a command that read stdin
# would swallow the rest of the script.
docker_cmd() {
  if [ "$DOCKER_SUDO" = 1 ]; then sudo docker "$@" </dev/null; else docker "$@" </dev/null; fi
}
compose() { docker_cmd compose "$@"; }
# What to type, for the hints at the end.
docker_hint() { if [ "$DOCKER_SUDO" = 1 ]; then printf 'sudo docker'; else printf 'docker'; fi; }

fetch() { # URL DEST
  if command -v curl >/dev/null 2>&1; then
    curl -fsSL --retry 3 --connect-timeout 15 -o "$2" "$1"
  elif command -v wget >/dev/null 2>&1; then
    wget -q -O "$2" "$1"
  else
    die "curl or wget is needed to download files"
  fi
}

http_ok() { # URL: 0 when it answers 2xx
  if command -v curl >/dev/null 2>&1; then
    curl -fsS --max-time 5 -o /dev/null "$1" 2>/dev/null
  elif command -v wget >/dev/null 2>&1; then
    wget -q -T 5 -O /dev/null "$1" 2>/dev/null
  else
    return 1
  fi
}

version_ge() { # A >= B for dotted numbers
  awk -v a="$1" -v b="$2" 'BEGIN {
    split(a, x, "."); split(b, y, ".")
    for (i = 1; i <= 3; i++) { if (x[i] + 0 > y[i] + 0) exit 0; if (x[i] + 0 < y[i] + 0) exit 1 }
    exit 0 }'
}

get_env() { # KEY [FILE]: the value in .env, quotes and trailing comment removed
  ge_file=${2:-$DIR/.env}
  [ -f "$ge_file" ] || return 0
  ge_v=$(sed -n "s/^$1=//p" "$ge_file" | tail -n 1)
  ge_v=${ge_v%% \#*}
  ge_v=${ge_v%"${ge_v##*[! ]}"}
  ge_v=${ge_v#\"}; ge_v=${ge_v%\"}; ge_v=${ge_v#\'}; ge_v=${ge_v%\'}
  printf '%s\n' "$ge_v"
}

set_env() { # KEY VALUE: replace the KEY= line in .env, or add it. Values go through the
  # environment, so awk does not touch their backslashes.
  se_new="$DIR/.env.new.$$"
  (umask 077 && SE_K=$1 SE_V=$2 awk '
    BEGIN { k = ENVIRON["SE_K"]; v = ENVIRON["SE_V"] }
    index($0, k "=") == 1 && !done { print k "=" v; done = 1; next }
    { print }
    END { if (!done) print k "=" v }' "$DIR/.env" >"$se_new")
  mv "$se_new" "$DIR/.env"
}

# Before the first change to an existing .env, keep a copy (it holds secrets: mode 600).
save_env() {
  [ "$ENV_SAVED" = 0 ] || return 0
  ENV_SAVED=1
  (umask 077 && cp "$DIR/.env" "$DIR/config-backups/env.$STAMP")
  say "  previous .env saved to config-backups/env.$STAMP"
}

# Keys of .env.example that .env does not have yet are appended with their comments.
merge_env() { # EXAMPLE
  me_have="$TMP/env.keys"
  sed -n 's/^\([A-Z][A-Z0-9_]*\)=.*/\1/p' "$DIR/.env" >"$me_have"
  ME_ADD=$(awk '
    NR == FNR { have[$1] = 1; next }
    /^[[:space:]]*$/ { buf = ""; next }
    /^#/ { buf = buf $0 "\n"; next }
    /^[A-Z][A-Z0-9_]*=/ {
      k = $0; sub(/=.*/, "", k)
      if (!(k in have)) { out = out "\n" buf $0 "\n" }
      buf = ""; next }
    END { printf "%s", out }' "$me_have" "$1")
  if [ -n "$ME_ADD" ]; then
    save_env
    {
      printf '\n# ---- Added by the installer on %s: new settings of this release ----\n' "$(date +%Y-%m-%d)"
      printf '%s\n' "$ME_ADD"
    } >>"$DIR/.env"
    me_names=$(printf '%s\n' "$ME_ADD" | sed -n 's/^\([A-Z][A-Z0-9_]*\)=.*/\1/p' | tr '\n' ' ')
    say "  .env: added new settings: $me_names"
  fi
}

# ------------------------------------------------------------------ validation

# Each check normalises ANSWER in place and, if it is not acceptable, prints why and fails.
plain_value() {
  case $1 in
    '' | *[[:space:]]* | *\"* | *\'* | *\$* | *\#* | *\\*) return 1 ;;
  esac
}

check_domain() {
  ANSWER=$(printf '%s' "$ANSWER" | tr '[:upper:]' '[:lower:]')
  ANSWER=${ANSWER#https://}; ANSWER=${ANSWER#http://}; ANSWER=${ANSWER%%/*}
  cd_host=${ANSWER%%:*}
  cd_port=
  case $ANSWER in *:*) cd_port=${ANSWER#*:} ;; esac
  case $cd_host in
    '' | .* | *. | -* | *..* | *[!a-z0-9.-]*)
      say "  Not a domain name. Use something like loop.example.com (no https://, no path)." >&2
      return 1 ;;
  esac
  case $cd_port in
    '') ;;
    *[!0-9]*) say "  The port after the colon must be a number." >&2; return 1 ;;
    *) if [ "$cd_port" -lt 1 ] || [ "$cd_port" -gt 65535 ]; then
         say "  The port must be between 1 and 65535." >&2; return 1
       fi ;;
  esac
}

check_mode() {
  case $ANSWER in
    1 | caddy) ANSWER=caddy ;;
    2 | tunnel) ANSWER=tunnel ;;
    3 | none | local) ANSWER=none ;;
    *) say "  Choose 1 (caddy), 2 (tunnel) or 3 (none)." >&2; return 1 ;;
  esac
}

check_emails() {
  ANSWER=$(printf '%s' "$ANSWER" | tr -d ' \t')
  ANSWER=${ANSWER%,}
  [ -n "$ANSWER" ] || { say "  At least one email address is needed." >&2; return 1; }
  ce_old=$IFS; IFS=,
  for ce_e in $ANSWER; do
    IFS=$ce_old
    case $ce_e in
      '' | *[!A-Za-z0-9._%+@-]* | @* | *@ | *@*@* | *@.* | *@*..*)
        say "  '$ce_e' is not an email address." >&2; return 1 ;;
      *@*.*) ;;
      *) say "  '$ce_e' is not an email address." >&2; return 1 ;;
    esac
    IFS=,
  done
  IFS=$ce_old
}

check_gid() {
  case $ANSWER in
    *.apps.googleusercontent.com) plain_value "$ANSWER" && return 0 ;;
  esac
  say "  A Google client ID looks like 123456789-abc....apps.googleusercontent.com" >&2
  return 1
}

check_gsecret() {
  if plain_value "$ANSWER" && [ "${#ANSWER}" -ge 8 ]; then return 0; fi
  say "  That does not look like a client secret (no spaces or quotes, at least 8 characters)." >&2
  return 1
}

check_token() {
  # Accept the whole command Cloudflare shows ("cloudflared ... run --token XXXX").
  case $ANSWER in *--token*) ANSWER=${ANSWER##*--token} ;; esac
  ANSWER=$(printf '%s' "$ANSWER" | tr -d ' \t')
  if plain_value "$ANSWER" && [ "${#ANSWER}" -ge 20 ]; then return 0; fi
  say "  That does not look like a tunnel token (a long string from Cloudflare Zero Trust)." >&2
  return 1
}

check_lan() {
  case $ANSWER in
    1 | y | yes | true | on) ANSWER=1 ;;
    0 | n | no | false | off) ANSWER=0 ;;
    *) say "  LAN HTTPS is 1 (on) or 0 (off)." >&2; return 1 ;;
  esac
}

# The shapes Caddy's Cloudflare module accepts: it logs a token it rejects, so a wrong
# paste is stopped here. The 37 hex digits of the Global API Key are refused too.
check_cf_token() {
  ANSWER=$(printf '%s' "$ANSWER" | tr -d ' \t\r')
  case $ANSWER in
    *[!A-Za-z0-9_-]*) ;;
    cfut_* | cfat_*) if [ "${#ANSWER}" -ge 37 ] && [ "${#ANSWER}" -le 261 ]; then return 0; fi ;;
    cfk_*) say "  That is the Global API Key, which can do anything in your account. Create an API token." >&2; return 1 ;;
    *)
      if [ "${#ANSWER}" = 37 ]; then
        case $ANSWER in
          *[!0-9a-f]*) ;;
          *) say "  That is the Global API Key, which can do anything in your account. Create an API token." >&2; return 1 ;;
        esac
      fi
      if [ "${#ANSWER}" -ge 35 ] && [ "${#ANSWER}" -le 50 ]; then return 0; fi
      ;;
  esac
  say "  That does not look like a Cloudflare API token (about 40 letters, digits, - or _, or" >&2
  say "  a longer one starting cfut_ or cfat_)." >&2
  return 1
}

check_version() {
  ANSWER=${ANSWER#v}
  case $ANSWER in
    latest | edge | sha-[0-9a-f]*) return 0 ;;
    [0-9]*.[0-9]*.[0-9]*)
      case $ANSWER in *[!A-Za-z0-9.+-]*) ;; *) return 0 ;; esac ;;
  esac
  say "  Use latest, edge, or a release number such as 0.1.0." >&2
  return 1
}

# ------------------------------------------------------------------ questions

# Turns echo off for a secret, or stops rather than show it on the screen.
hide_input() { # ENVIRONMENT_VARIABLE
  stty -echo <"$TTY" 2>/dev/null ||
    die "this terminal cannot hide what you type. Put the value in $1 in the environment and run this again."
  ECHO_OFF=1
}

# ask PROMPT DEFAULT CHECK [VARIABLE]: sets ANSWER. Reads the terminal, even when piped.
# VARIABLE marks a secret, and names the environment variable that carries it instead.
ask() {
  ask_prompt=$1; ask_default=$2; ask_check=$3; ask_secret=${4:-}
  while :; do
    # Before the prompt: nothing may be typed or pasted while the terminal still echoes.
    if [ -n "$ask_secret" ]; then hide_input "$ask_secret"; fi
    if [ -n "$ask_default" ] && [ -n "$ask_secret" ]; then
      printf '%s [Enter keeps the current one]: ' "$ask_prompt" >&2
    elif [ -n "$ask_default" ]; then
      printf '%s [%s]: ' "$ask_prompt" "$ask_default" >&2
    else
      printf '%s: ' "$ask_prompt" >&2
    fi
    if ! IFS= read -r ANSWER <"$TTY"; then
      printf '\n' >&2
      die "no answer (the input ended)"
    fi
    if [ "$ECHO_OFF" = 1 ]; then stty echo <"$TTY" 2>/dev/null || true; ECHO_OFF=0; printf '\n' >&2; fi
    [ -n "$ANSWER" ] || ANSWER=$ask_default
    if "$ask_check"; then return 0; fi
  done
}

# Like ask, but an empty answer is allowed and means "later".
ask_optional() {
  ao_prompt=$1; ao_default=$2; ao_check=$3; ao_secret=${4:-}
  while :; do
    # Before the prompt: nothing may be typed or pasted while the terminal still echoes.
    if [ -n "$ao_secret" ]; then hide_input "$ao_secret"; fi
    if [ -n "$ao_default" ] && [ -n "$ao_secret" ]; then
      printf '%s [Enter keeps the current one]: ' "$ao_prompt" >&2
    elif [ -n "$ao_default" ]; then
      printf '%s [%s]: ' "$ao_prompt" "$ao_default" >&2
    else
      printf '%s (Enter to skip): ' "$ao_prompt" >&2
    fi
    if ! IFS= read -r ANSWER <"$TTY"; then
      printf '\n' >&2
      die "no answer (the input ended)"
    fi
    if [ "$ECHO_OFF" = 1 ]; then stty echo <"$TTY" 2>/dev/null || true; ECHO_OFF=0; printf '\n' >&2; fi
    [ -n "$ANSWER" ] || ANSWER=$ao_default
    [ -n "$ANSWER" ] || return 0
    if "$ao_check"; then return 0; fi
  done
}

# confirm PROMPT DEFAULT(y|n) UNATTENDED(y|n): 0 for yes. Unattended runs take the last.
confirm() {
  if [ "$UNATTENDED" = 1 ]; then [ "$3" = y ]; return; fi
  while :; do
    if [ "$2" = y ]; then printf '%s [Y/n]: ' "$1" >&2; else printf '%s [y/N]: ' "$1" >&2; fi
    IFS= read -r cf_a <"$TTY" || die "no answer (the input ended)"
    case $cf_a in
      '') [ "$2" = y ]; return ;;
      y | Y | yes | YES | Yes) return 0 ;;
      n | N | no | NO | No) return 1 ;;
    esac
  done
}

# ------------------------------------------------------------------ platform and Docker

detect_platform() {
  case $(uname -s) in
    Linux) OS=linux ;;
    Darwin) OS=macos ;;
    *) die "this installer supports Linux and macOS. On Windows, use WSL 2 with Docker Desktop and run it there, or follow the manual steps in $DOCS_URL" ;;
  esac
  case $(uname -m) in
    x86_64 | amd64) ARCH=amd64 ;;
    aarch64 | arm64) ARCH=arm64 ;;
    *) die "the LittleLoop images are built for amd64 and arm64; this machine is $(uname -m)" ;;
  esac
  if [ "$OS" = linux ] && [ -r /etc/os-release ]; then
    # shellcheck source=/dev/null
    DISTRO=$(. /etc/os-release 2>/dev/null; printf '%s %s' "${ID:-}" "${ID_LIKE:-}")
  fi
}

install_docker() {
  case $DISTRO in
    *arch* | *manjaro*) how="pacman: docker and docker-compose" ;;
    *alpine*) how="apk: docker and docker-cli-compose" ;;
    *) how="Docker's official script, https://get.docker.com (Docker Engine and the compose plugin)" ;;
  esac
  step "Installing Docker"
  say "  Docker Engine with the compose plugin is not (fully) installed here."
  say "  I will install it with $how."
  if [ "$(id -u)" != 0 ]; then say "  That needs administrator rights, so it runs through sudo."; fi
  confirm "Install Docker now?" y y || die "Docker is required. Install it ($DOCS_URL#what-you-need) and run this again."
  if [ "$DRY_RUN" = 1 ]; then say "  [dry-run] would install Docker with $how"; DOCKER_MISSING=1; return 0; fi
  case $DISTRO in
    *arch* | *manjaro*)
      run_root pacman -Sy --noconfirm docker docker-compose
      ;;
    *alpine*)
      run_root apk add --no-cache docker docker-cli-compose
      run_root rc-update add docker boot
      run_root service docker start
      ;;
    *)
      fetch https://get.docker.com "$TMP/get-docker.sh"
      [ -s "$TMP/get-docker.sh" ] || die "could not download Docker's install script"
      run_root sh "$TMP/get-docker.sh"
      ;;
  esac
  if command -v systemctl >/dev/null 2>&1; then run_root systemctl enable --now docker || true; fi
}

# Sets DOCKER_SUDO and checks the daemon answers.
find_docker_access() {
  if docker info >/dev/null 2>&1 </dev/null; then DOCKER_SUDO=0; return 0; fi
  if [ "$OS" = linux ] && [ "$(id -u)" != 0 ] && command -v sudo >/dev/null 2>&1; then
    if sudo docker info >/dev/null 2>&1 </dev/null; then DOCKER_SUDO=1; return 0; fi
  fi
  return 1
}

ensure_docker() {
  step "Checking Docker"
  say "  $OS, $ARCH"
  need_install=0
  if ! command -v docker >/dev/null 2>&1; then
    need_install=1
  elif ! docker compose version >/dev/null 2>&1 </dev/null; then
    need_install=2
  fi
  if [ "$need_install" != 0 ]; then
    if [ "$OS" = macos ]; then
      die "Docker is not installed (or has no compose). Install Docker Desktop (https://www.docker.com/products/docker-desktop/) or OrbStack (https://orbstack.dev), start it, and run this again."
    fi
    if [ "$need_install" = 2 ]; then say "  Docker is installed, but without 'docker compose' (v2)."; fi
    install_docker
    if [ "$DOCKER_MISSING" = 1 ]; then return 0; fi
  fi
  if ! find_docker_access; then
    if [ "$OS" = macos ]; then
      die "Docker is installed but not running. Start Docker Desktop or OrbStack, wait until it says it is running, and run this again."
    fi
    if command -v systemctl >/dev/null 2>&1; then
      say "  The Docker service is not running; starting it."
      run_root systemctl enable --now docker || true
      ed_n=0
      while [ "$ed_n" -lt 15 ] && ! find_docker_access; do ed_n=$((ed_n + 1)); sleep 2; done
    fi
    find_docker_access || die "cannot talk to the Docker daemon. Is it running? Is your user in the 'docker' group (or can it use sudo)?"
  fi
  if [ "$DOCKER_SUDO" = 1 ]; then say "  Your user is not in the 'docker' group, so docker runs through sudo."; fi
  dv=$(docker_cmd compose version --short 2>/dev/null) || dv=
  dv=${dv#v}
  [ -n "$dv" ] || die "Docker Compose v2 is not available ('docker compose version' failed)"
  version_ge "$dv" "$MIN_COMPOSE" || die "Docker Compose $dv is too old; $MIN_COMPOSE or newer is needed. Update Docker: https://docs.docker.com/engine/install/"
  say "  Docker $(docker_cmd version --format '{{.Server.Version}}' 2>/dev/null || printf '?'), Compose $dv: ok"
}

# ------------------------------------------------------------------ install directory, files

pick_dir() {
  if [ -z "$DIR" ]; then
    if [ "$(id -u)" = 0 ]; then pd_def=/opt/littleloop; else pd_def=$HOME/littleloop; fi
    DIR=$pd_def
    # Management commands: find an install in the other usual place.
    if [ "$ACTION" != install ] && [ ! -f "$DIR/compose.yaml" ]; then
      for pd_c in /opt/littleloop "$HOME/littleloop"; do
        if [ -f "$pd_c/compose.yaml" ]; then DIR=$pd_c; break; fi
      done
    fi
  fi
  case $DIR in /*) ;; *) DIR=$(pwd)/$DIR ;; esac
  DIR=${DIR%/}
}

make_dir() {
  [ -d "$DIR" ] && [ -w "$DIR" ] && return 0
  if [ "$DRY_RUN" = 1 ]; then say "  [dry-run] would create $DIR"; return 0; fi
  if mkdir -p "$DIR" 2>/dev/null && [ -w "$DIR" ]; then return 0; fi
  say "  Creating $DIR needs administrator rights."
  run_root mkdir -p "$DIR"
  run_root chown "$(id -u):$(id -g)" "$DIR"
}

# The ref of the files to use, from the version: sets REF.
resolve_ref() {
  REF=main
  case $CFG_VERSION in
    [0-9]*)
      REF=v$CFG_VERSION
      if ! http_ok "$RAW_URL/$REF/deploy/compose/compose.yaml"; then
        die "release $CFG_VERSION was not found (no tag $REF in $REPO). See https://github.com/$REPO/releases"
      fi
      ;;
    latest)
      rr_tag=$(fetch_stdout "$LATEST_URL" 2>/dev/null | sed -n 's/.*"tag_name": *"\([^"]*\)".*/\1/p' | head -n 1) || rr_tag=
      if [ -n "$rr_tag" ]; then REF=$rr_tag; fi
      ;;
  esac
}

fetch_stdout() {
  if command -v curl >/dev/null 2>&1; then curl -fsSL --max-time 15 "$1"
  elif command -v wget >/dev/null 2>&1; then wget -q -T 15 -O - "$1"
  else return 1; fi
}

# Downloads compose.yaml and .env.example into $TMP/new.
download_files() {
  step "Getting the files"
  mkdir -p "$TMP/new"
  if [ -n "$SOURCE" ]; then
    SRC_LABEL=$SOURCE
    case $SOURCE in
      https://* | http://*)
        case $SOURCE in http://*) warn "$SOURCE is plain http: files are not protected on the way." ;; esac
        for df in compose.yaml .env.example; do fetch "${SOURCE%/}/$df" "$TMP/new/$df" || die "could not download ${SOURCE%/}/$df"; done ;;
      *)
        for df in compose.yaml .env.example; do
          [ -f "$SOURCE/$df" ] || die "$SOURCE/$df does not exist (--source takes a folder with compose.yaml and .env.example)"
          cp "$SOURCE/$df" "$TMP/new/$df"
        done ;;
    esac
  else
    resolve_ref
    base=$RAW_URL/$REF/deploy/compose
    SRC_LABEL="$REF ($REPO)"
    for df in compose.yaml .env.example; do
      fetch "$base/$df" "$TMP/new/$df" || die "could not download $base/$df"
    done
  fi
  grep -q '^services:' "$TMP/new/compose.yaml" || die "the downloaded compose.yaml does not look right"
  grep -q '^PUBLIC_ORIGIN=' "$TMP/new/.env.example" || die "the downloaded .env.example does not look right"
  say "  from $SRC_LABEL"
}

# Put the new compose.yaml in place; the old one (and a Caddyfile from before the
# configuration was built in) is kept in config-backups/.
install_files() {
  if [ "$DRY_RUN" = 1 ]; then
    say "  [dry-run] would write $DIR/compose.yaml (the old one is saved in $DIR/config-backups/)"
    return 0
  fi
  mkdir -p "$DIR/config-backups"
  if [ -f "$DIR/compose.yaml" ]; then
    if cmp -s "$DIR/compose.yaml" "$TMP/new/compose.yaml"; then
      say "  compose.yaml is up to date"
      return 0
    fi
    cp "$DIR/compose.yaml" "$DIR/config-backups/compose.yaml.$STAMP"
    say "  old compose.yaml saved to config-backups/compose.yaml.$STAMP"
  fi
  cp "$TMP/new/compose.yaml" "$DIR/compose.yaml.new.$$"
  mv "$DIR/compose.yaml.new.$$" "$DIR/compose.yaml"
  say "  compose.yaml written"
  if [ -f "$DIR/Caddyfile" ]; then
    mv "$DIR/Caddyfile" "$DIR/config-backups/Caddyfile.$STAMP"
    say "  the Caddyfile is part of compose.yaml now; yours was moved to config-backups/Caddyfile.$STAMP"
  fi
}

# ------------------------------------------------------------------ configuration

require_cfg() { # NAME VALUE HOW
  [ -n "$2" ] && return 0
  if [ "$DRY_RUN" = 1 ]; then warn "$1 is not set ($3); a real run would stop here"; return 0; fi
  die "$1 is missing: $3"
}

has_profile() { # LIST NAME: is NAME one of the comma separated profiles?
  case ",$1," in *",$2,"*) return 0 ;; *) return 1 ;; esac
}

load_existing() {
  EX_DOMAIN=$(get_env PUBLIC_ORIGIN); EX_DOMAIN=${EX_DOMAIN#https://}
  EX_ADMINS=$(get_env ADMIN_EMAILS)
  EX_GID=$(get_env GOOGLE_CLIENT_ID)
  EX_GSECRET=$(get_env GOOGLE_CLIENT_SECRET)
  EX_TOKEN=$(get_env TUNNEL_TOKEN)
  EX_VERSION=$(get_env LITTLELOOP_VERSION)
  EX_CFTOKEN=$(get_env CLOUDFLARE_DNS_API_TOKEN)
  PREV_PROFILES=$(get_env COMPOSE_PROFILES | tr -d ' ')
  EX_LAN=0
  if has_profile "$PREV_PROFILES" lan; then EX_LAN=1; fi
  EX_MODE=
  if [ -f "$DIR/.env" ]; then
    case $(get_env COMPOSE_PROFILES) in
      *caddy*) EX_MODE=caddy ;;
      *tunnel*) EX_MODE=tunnel ;;
      *) EX_MODE=none ;;
    esac
  fi
}

# Check an explicitly given value, failing with its name.
check_given() { # NAME VALUE CHECK
  ANSWER=$2
  "$3" || die "invalid $1 (see above)"
  GIVEN=$ANSWER
}

google_help() {
  say ""
  say "LittleLoop signs parents in with Google, through a client that you create once in your"
  say "own Google Cloud project (free, about ten minutes):"
  say "  1. https://console.cloud.google.com/ > APIs & Services > Credentials >"
  say "     Create credentials > OAuth client ID > Web application"
  say "  2. Authorized JavaScript origin:   https://$CFG_DOMAIN"
  say "     Authorized redirect URI:        https://$CFG_DOMAIN/api/auth/callback/google"
  say "  Step by step, with screenshots of the consent screen: $DOCS_URL#google-sign-in"
  say "  Not ready? Press Enter at both prompts: the files are written, and you add the two"
  say "  values to $DIR/.env later."
  say ""
}

cf_token_help() {
  say ""
  say "The certificate is proven with a DNS record, so no port has to be open to the internet."
  say "Caddy writes that record with a Cloudflare API token, for ${CFG_DOMAIN}'s zone only:"
  say "  Cloudflare > My Profile > API Tokens > Create Token > \"Edit zone DNS\" template"
  say "  Permissions:    Zone / DNS / Edit, and add: Zone / Zone / Read"
  say "  Zone Resources: Include / Specific zone / your domain's zone"
}

ask_cf_token() {
  cf_token_help
  ask "Cloudflare API token (hidden as you type)" "$CFG_CFTOKEN" check_cf_token LITTLELOOP_CF_DNS_TOKEN
  CFG_CFTOKEN=$ANSWER
}

# Caddy mode already answers on the home network with its own certificate.
settle_lan() {
  LAN_VIA_CADDY=0
  if [ "$CFG_MODE" = caddy ] && [ "$CFG_LAN" = 1 ]; then CFG_LAN=0; LAN_VIA_CADDY=1; fi
  [ "$CFG_LAN" = 1 ] || return 0
  case $CFG_DOMAIN in
    *:*) die "LAN HTTPS needs a domain without a port (devices use 443)" ;;
  esac
}

gather_config() {
  load_existing

  # Explicit values (flags and environment) win over the existing .env.
  CFG_DOMAIN=$EX_DOMAIN; CFG_ADMINS=$EX_ADMINS; CFG_MODE=$EX_MODE; CFG_TOKEN=$EX_TOKEN
  CFG_GID=$EX_GID; CFG_GSECRET=$EX_GSECRET; CFG_VERSION=${EX_VERSION:-}
  CFG_LAN=$EX_LAN; CFG_CFTOKEN=$EX_CFTOKEN
  if [ -n "$DOMAIN_IN" ]; then check_given "domain" "$DOMAIN_IN" check_domain; CFG_DOMAIN=$GIVEN; fi
  if [ -n "$ADMINS_IN" ]; then check_given "admin emails" "$ADMINS_IN" check_emails; CFG_ADMINS=$GIVEN; fi
  if [ -n "$HTTPS_IN" ]; then check_given "https mode" "$HTTPS_IN" check_mode; CFG_MODE=$GIVEN; fi
  if [ -n "$TOKEN_IN" ]; then check_given "tunnel token" "$TOKEN_IN" check_token; CFG_TOKEN=$GIVEN; fi
  if [ -n "$GID_IN" ]; then check_given "Google client id" "$GID_IN" check_gid; CFG_GID=$GIVEN; fi
  if [ -n "$GSECRET_IN" ]; then check_given "Google client secret" "$GSECRET_IN" check_gsecret; CFG_GSECRET=$GIVEN; fi
  if [ -n "$VERSION_IN" ]; then check_given "version" "$VERSION_IN" check_version; CFG_VERSION=$GIVEN; fi
  if [ -n "$CFTOKEN_IN" ]; then check_given "Cloudflare API token" "$CFTOKEN_IN" check_cf_token; CFG_CFTOKEN=$GIVEN; CFG_LAN=1; fi
  if [ -n "$LAN_IN" ]; then check_given "LAN HTTPS" "$LAN_IN" check_lan; CFG_LAN=$GIVEN; fi

  complete=1
  { [ -n "$CFG_DOMAIN" ] && [ -n "$CFG_ADMINS" ] && [ -n "$CFG_GID" ] && [ -n "$CFG_GSECRET" ] && [ -n "$CFG_MODE" ]; } || complete=0
  { [ "$CFG_MODE" != tunnel ] || [ -n "$CFG_TOKEN" ]; } || complete=0

  if [ "$UNATTENDED" = 1 ]; then
    [ -n "$CFG_VERSION" ] || CFG_VERSION=latest
    require_cfg domain "$CFG_DOMAIN" "set LITTLELOOP_DOMAIN or --domain"
    require_cfg "https mode" "$CFG_MODE" "set LITTLELOOP_HTTPS (caddy, tunnel or none) or --https"
    if [ "$CFG_MODE" = tunnel ]; then
      require_cfg "tunnel token" "$CFG_TOKEN" "set LITTLELOOP_TUNNEL_TOKEN or --tunnel-token"
    fi
    require_cfg "admin emails" "$CFG_ADMINS" "set LITTLELOOP_ADMIN_EMAILS or --admin-emails"
    require_cfg "Google client id" "$CFG_GID" "set GOOGLE_CLIENT_ID (see $DOCS_URL#google-sign-in)"
    require_cfg "Google client secret" "$CFG_GSECRET" "set GOOGLE_CLIENT_SECRET"
    settle_lan
    if [ "$CFG_LAN" = 1 ]; then
      require_cfg "Cloudflare API token" "$CFG_CFTOKEN" "set LITTLELOOP_CF_DNS_TOKEN or --cf-dns-token"
    fi
    return 0
  fi

  if [ "$complete" = 1 ] && [ "$RECONFIGURE" = 0 ]; then
    [ -n "$CFG_VERSION" ] || CFG_VERSION=latest
    # Turning on LAN HTTPS for a working install needs one more answer, not all of them.
    settle_lan
    if [ "$CFG_LAN" = 1 ] && [ -z "$CFG_CFTOKEN" ]; then ask_cf_token; fi
    return 0
  fi

  step "A few questions"
  if [ -n "$EX_MODE" ] && [ "$complete" = 0 ]; then say "  (the existing .env is incomplete; its values are the defaults)"; fi
  if [ -z "$DOMAIN_IN" ]; then
    say "The domain people will reach LittleLoop at. It must be a name you control (the apps"
    say "only talk to a server over https)."
    ask "Public domain, for example loop.example.com" "$CFG_DOMAIN" check_domain
    CFG_DOMAIN=$ANSWER
  fi
  if [ -z "$HTTPS_IN" ]; then
    say ""
    say "How does LittleLoop get HTTPS?"
    say "  1) caddy   Caddy gets a free certificate for the domain. Ports 80 and 443 must reach"
    say "             this machine, and the domain's DNS must point here."
    say "  2) tunnel  A Cloudflare Tunnel: no open ports. Needs a tunnel token."
    say "  3) none    You run your own HTTPS reverse proxy in front of it, or you want LittleLoop"
    say "             on your home network only (say yes to the question after this one)."
    ask "HTTPS mode" "${CFG_MODE:-caddy}" check_mode
    CFG_MODE=$ANSWER
  fi
  if [ "$CFG_MODE" = tunnel ] && [ -z "$TOKEN_IN" ]; then
    say ""
    say "Cloudflare Zero Trust > Networks > Tunnels > your tunnel: copy the token (the long text"
    say "after --token). Its public hostname must be $CFG_DOMAIN, service http://server:8787."
    ask "Tunnel token (hidden as you type)" "$CFG_TOKEN" check_token LITTLELOOP_TUNNEL_TOKEN
    CFG_TOKEN=$ANSWER
  fi
  if [ "$CFG_MODE" != caddy ]; then
    if [ -z "$LAN_IN" ] && [ -z "$CFTOKEN_IN" ]; then
      say ""
      say "Faster at home: devices on your Wi-Fi can connect to this machine directly over HTTPS,"
      say "at the same address. It needs the domain in Cloudflare, and a DNS server at home"
      say "(AdGuard Home, Pi-hole, a router) that you can point the domain at this machine."
      if [ "$CFG_LAN" = 1 ]; then lan_def=y; else lan_def=n; fi
      if confirm "Also serve your home network directly?" "$lan_def" "$lan_def"; then CFG_LAN=1; else CFG_LAN=0; fi
    fi
    if [ "$CFG_LAN" = 1 ] && [ -z "$CFTOKEN_IN" ]; then ask_cf_token; fi
  fi
  if [ -z "$ADMINS_IN" ]; then
    say ""
    say "Who runs this server: Google email addresses, comma separated. They can sign in and"
    say "approve the other parents."
    ask "Admin email(s)" "$CFG_ADMINS" check_emails
    CFG_ADMINS=$ANSWER
  fi
  if [ -z "$GID_IN" ] || [ -z "$GSECRET_IN" ]; then
    google_help
    if [ -z "$GID_IN" ]; then
      ask_optional "Google client ID" "$CFG_GID" check_gid
      CFG_GID=$ANSWER
    fi
    if [ -z "$GSECRET_IN" ] && [ -n "$CFG_GID" ]; then
      ask_optional "Google client secret (hidden as you type)" "$CFG_GSECRET" check_gsecret GOOGLE_CLIENT_SECRET
      CFG_GSECRET=$ANSWER
    fi
    if [ -z "$CFG_GID" ] || [ -z "$CFG_GSECRET" ]; then START=0; fi
  fi
  if [ -z "$VERSION_IN" ]; then
    say ""
    say "Which release to run: latest follows new releases (a plain upgrade picks them up); a"
    say "number such as 0.1.0 stays until you change it."
    ask "Version" "${CFG_VERSION:-latest}" check_version
    CFG_VERSION=$ANSWER
  fi
  [ -n "$CFG_VERSION" ] || CFG_VERSION=latest
  settle_lan
}

show_config() {
  say "  Directory:   $DIR"
  say "  Domain:      https://$CFG_DOMAIN"
  say "  HTTPS:       $CFG_MODE"
  if [ "$CFG_LAN" = 1 ]; then
    say "  At home:     direct HTTPS on this network (certificate through Cloudflare DNS)"
  elif [ "$LAN_VIA_CADDY" = 1 ]; then
    say "  At home:     Caddy already serves this network; only your home DNS needs the record"
  fi
  say "  Admins:      $CFG_ADMINS"
  if [ -z "$CFG_GID" ]; then
    say "  Google:      not set yet"
  elif [ -n "$CFG_GSECRET" ]; then
    say "  Google:      $CFG_GID (secret set)"
  else
    say "  Google:      $CFG_GID (secret not set yet)"
  fi
  say "  Version:     $CFG_VERSION"
}

write_env() {
  if [ "$DRY_RUN" = 1 ]; then
    if [ -f "$DIR/.env" ]; then
      say "  [dry-run] would keep $DIR/.env, update the values given, and add any new settings from .env.example"
    else
      say "  [dry-run] would create $DIR/.env (mode 600) from .env.example with the values above"
    fi
    return 0
  fi
  if [ -f "$DIR/.env" ]; then
    say "  keeping the existing .env"
    merge_env "$TMP/new/.env.example"
  else
    (umask 077 && cp "$TMP/new/.env.example" "$DIR/.env")
    ENV_SAVED=1
    say "  .env created"
  fi
  chmod 600 "$DIR/.env"
  we_set() { # KEY VALUE: only touches the file when the value differs
    [ "$(get_env "$1")" = "$2" ] && return 0
    save_env
    set_env "$1" "$2"
  }
  we_set PUBLIC_ORIGIN "https://$CFG_DOMAIN"
  we_set ADMIN_EMAILS "$CFG_ADMINS"
  we_set GOOGLE_CLIENT_ID "$CFG_GID"
  we_set GOOGLE_CLIENT_SECRET "$CFG_GSECRET"
  case $CFG_MODE in
    caddy) we_profiles=caddy ;;
    tunnel) we_profiles=tunnel; we_set TUNNEL_TOKEN "$CFG_TOKEN" ;;
    none) we_profiles= ;;
  esac
  if [ "$CFG_LAN" = 1 ]; then
    we_profiles=${we_profiles:+$we_profiles,}lan
    we_set CLOUDFLARE_DNS_API_TOKEN "$CFG_CFTOKEN"
    if [ -n "$LAN_BIND_IN" ]; then we_set LITTLELOOP_LAN_BIND "$LAN_BIND_IN"; fi
  fi
  we_set COMPOSE_PROFILES "$we_profiles"
  we_set LITTLELOOP_VERSION "$CFG_VERSION"
  if [ -n "$BIND_IN" ]; then we_set LITTLELOOP_BIND "$BIND_IN"; fi
  if [ -n "$PORT_IN" ]; then we_set LITTLELOOP_PORT "$PORT_IN"; fi
  chmod 600 "$DIR/.env"
}

# ------------------------------------------------------------------ run the stack

server_port() { p=$(get_env LITTLELOOP_PORT); printf '%s' "${p:-8787}"; }
health_url() { printf 'http://127.0.0.1:%s/health' "$(server_port)"; }

svc_health() { # SERVICE: healthy | starting | unhealthy | running | none
  sh_id=$(compose ps -q "$1" 2>/dev/null || true)
  if [ -z "$sh_id" ]; then printf 'none'; return 0; fi
  docker_cmd inspect -f '{{if .State.Health}}{{.State.Health.Status}}{{else}}{{.State.Status}}{{end}}' "$sh_id" 2>/dev/null || printf 'none'
}

wait_healthy() {
  step "Waiting for LittleLoop to be healthy"
  if [ "$DRY_RUN" = 1 ]; then say "  [dry-run] would wait for $(health_url) and for the three containers to be healthy"; return 0; fi
  wh_n=0
  until http_ok "$(health_url)"; do
    wh_n=$((wh_n + 1))
    if [ "$wh_n" -gt 60 ]; then
      compose ps || true
      compose logs --tail 40 server || true
      die "the server did not answer at $(health_url) within three minutes. The log above shows why. Fix it, then run: cd $DIR && $(docker_hint) compose up -d"
    fi
    printf '.' >&2
    sleep 3
  done
  [ "$wh_n" = 0 ] || printf '\n' >&2
  say "  server: healthy ($(health_url))"
  for wh_s in media-processor media-decoder; do
    wh_n=0
    while :; do
      wh_h=$(svc_health "$wh_s")
      case $wh_h in healthy | running) break ;; esac
      wh_n=$((wh_n + 1))
      if [ "$wh_n" -gt 30 ]; then warn "$wh_s is '$wh_h'. Videos will not convert until it is healthy: $(docker_hint) compose logs $wh_s"; break; fi
      sleep 3
    done
    [ "$wh_h" != healthy ] || say "  $wh_s: healthy"
  done
}

public_check() {
  [ "$CFG_MODE" != none ] || return 0
  [ "$DRY_RUN" = 0 ] || return 0
  pc_n=0
  while ! http_ok "https://$CFG_DOMAIN/health"; do
    pc_n=$((pc_n + 1))
    if [ "$pc_n" -gt 8 ]; then
      warn "https://$CFG_DOMAIN/health does not answer yet from here."
      if [ "$CFG_MODE" = caddy ]; then
        say "  Caddy needs the domain's DNS to point at this machine and ports 80 and 443 open, then it"
        say "  gets the certificate by itself. Watch it: cd $DIR && $(docker_hint) compose logs -f caddy"
      else
        say "  Check the tunnel's public hostname is $CFG_DOMAIN with service http://server:8787:"
        say "  cd $DIR && $(docker_hint) compose logs cloudflared"
      fi
      return 0
    fi
    sleep 5
  done
  say "  https://$CFG_DOMAIN/health answers"
}

https_port() { p=$(get_env HTTPS_PORT); printf '%s' "${p:-443}"; }

# Does the LAN's Caddy on this machine answer for the domain, with a certificate that is
# good? Asked of it directly, so what DNS says about the domain does not matter.
lan_ok() {
  lo_ip=$(get_env LITTLELOOP_LAN_BIND)
  curl -fsS --max-time 5 -o /dev/null --resolve "$CFG_DOMAIN:$(https_port):${lo_ip:-127.0.0.1}" \
    "https://$CFG_DOMAIN:$(https_port)/health" 2>/dev/null
}

lan_check() {
  [ "$CFG_LAN" = 1 ] && [ "$DRY_RUN" = 0 ] || return 0
  command -v curl >/dev/null 2>&1 || return 0
  say "  waiting for the certificate for home HTTPS (a minute or two the first time)"
  lc_n=0
  until lan_ok; do
    lc_n=$((lc_n + 1))
    if [ "$lc_n" -gt 36 ]; then
      warn "home HTTPS has no certificate yet. The log says why (often the Cloudflare token's"
      warn "permissions or zone): cd $DIR && $(docker_hint) compose logs caddy-lan"
      warn "To change the token: run the installer again with --reconfigure."
      return 0
    fi
    sleep 5
  done
  say "  home HTTPS: https://$CFG_DOMAIN answers on this machine, with a valid certificate"
}

# This machine's private IPv4 addresses, one per line, the default route's first.
lan_ips() {
  {
    if [ "$OS" = linux ]; then
      ip -4 route get 1.1.1.1 2>/dev/null | sed -n 's/.* src \([0-9.]*\).*/\1/p' || true
      ip -4 -o addr show scope global 2>/dev/null |
        awk '$2 !~ /^(docker|br-|veth|virbr|cni|flannel|cali|tailscale|wg|zt)/ { sub(/\/.*/, "", $4); print $4 }' || true
    else
      li_if=$(route -n get default 2>/dev/null | awk '/interface:/ { print $2 }') || li_if=
      if [ -n "$li_if" ]; then ipconfig getifaddr "$li_if" 2>/dev/null || true; fi
      ifconfig 2>/dev/null | awk '/^[a-z]/ { i = $1 } $1 == "inet" && i ~ /^en/ { print $2 }' || true
    fi
  } | awk '/^(10\.|192\.168\.|172\.(1[6-9]|2[0-9]|3[01])\.)/ && !seen[$0]++'
}

lan_hint() {
  lh_host=${CFG_DOMAIN%%:*}
  lh_all=$(get_env LITTLELOOP_LAN_BIND)
  [ -n "$lh_all" ] || lh_all=$(lan_ips)
  lh_ip=$(printf '%s\n' "$lh_all" | head -n 1)
  say ""
  printf '%sAt home%s: devices on your network can reach LittleLoop directly.\n' "$C_B" "$C_0"
  if [ -z "$lh_ip" ]; then
    say "  No private network address was found here. Use this machine's LAN address below."
    lh_ip=LAN-ADDRESS
  else
    say "  This machine's address on your network: $(printf '%s' "$lh_all" | tr '\n' ' ')"
  fi
  say "  Make your home DNS server answer $lh_host with it, and keep that address fixed"
  say "  (a DHCP reservation in the router)."
  say "    AdGuard Home, Filters > Custom filtering rules:"
  say "      ||$lh_host^\$dnsrewrite=$lh_ip"
  say "    Pi-hole, Settings > Local DNS Records: $lh_host -> $lh_ip"
  say "      and under All settings > Miscellaneous > misc.dnsmasq_lines: local=/$lh_host/"
  say "  Then, from another computer at home:"
  say "    curl -sI https://$lh_host/health     (direct: \"via: 1.1 Caddy\" and no \"cf-ray\")"
  say "  More: $DOCS_URL#faster-at-home-connect-directly-on-your-wi-fi"
}

do_backup() {
  step "Backing up"
  say "  Stopping LittleLoop so that no file changes while it is copied."
  run mkdir -p "$DIR/backups"
  run chmod 700 "$DIR/backups"
  run compose stop
  if ! run compose run --rm -T tools backup; then
    compose start || true
    die "the backup failed; nothing was upgraded and LittleLoop is running as before"
  fi
  if [ "$DRY_RUN" = 0 ]; then
    bk=
    for bk_f in "$DIR"/backups/littleloop-*.tar.gz; do
      if [ -f "$bk_f" ] && { [ -z "$bk" ] || [ "$bk_f" -nt "$bk" ]; }; then bk=$bk_f; fi
    done
    [ -z "$bk" ] || say "  $bk (copy it somewhere else: a backup on this disk does not survive this disk)"
  fi
}

# A profile that was switched off leaves its container running, holding ports 80 and 443
# that another one may need now.
retire_services() {
  [ "$DRY_RUN" = 0 ] || return 0
  rs_now=$(get_env COMPOSE_PROFILES | tr -d ' ')
  for rs_pair in caddy:caddy cloudflared:tunnel caddy-lan:lan; do
    rs_svc=${rs_pair%:*}; rs_prof=${rs_pair#*:}
    has_profile "$PREV_PROFILES" "$rs_prof" || continue
    if has_profile "$rs_now" "$rs_prof"; then continue; fi
    grep -q "^  $rs_svc:" compose.yaml || continue
    [ -n "$(compose --profile "$rs_prof" ps -aq "$rs_svc" 2>/dev/null)" ] || continue
    say "  removing the $rs_svc container: it is no longer used"
    compose --profile "$rs_prof" rm --stop --force "$rs_svc"
  done
}

deploy_stack() { # existing(0|1)
  step "Pulling the images"
  # A terminal shows Docker's progress bars; a log or a pipe would get thousands of lines.
  if [ -t 1 ]; then run compose pull; else run compose pull --quiet; fi
  if [ "$1" = 1 ] && [ "$DRY_RUN" = 0 ] && [ -n "$(compose ps -aq 2>/dev/null)" ]; then
    case $BACKUP in
      yes) do_backup ;;
      no) ;;
      *) if confirm "Back up the data before upgrading? (stops LittleLoop for a minute)" y n; then do_backup; fi ;;
    esac
  elif [ "$1" = 1 ] && [ "$DRY_RUN" = 1 ] && [ "$BACKUP" = yes ]; then
    do_backup
  fi
  step "Starting"
  retire_services
  run compose up -d --remove-orphans
}

# ------------------------------------------------------------------ summary

summary() {
  dh=$(docker_hint)
  say ""
  printf '%sLittleLoop is running.%s\n' "$C_G" "$C_0"
  say ""
  say "  Address:     ${C_B}https://$CFG_DOMAIN${C_0}"
  case $CFG_MODE in
    caddy) say "               Caddy is getting the certificate; the domain's DNS must point at this machine." ;;
    tunnel) say "               Through your Cloudflare Tunnel." ;;
    none) if [ "$CFG_LAN" = 1 ]; then
            say "               On your home network, once your home DNS has it (below). For access from"
            say "               outside, add a tunnel (--reconfigure) or your own reverse proxy."
          else
            say "               Your reverse proxy must send https://$CFG_DOMAIN to http://127.0.0.1:$(server_port)"
            say "               (see $DOCS_URL#your-own-reverse-proxy-nginx-traefik-nginx-proxy-manager)."
          fi ;;
  esac
  if [ "$CFG_LAN" = 1 ] || [ "$LAN_VIA_CADDY" = 1 ]; then lan_hint; fi
  say ""
  say "Next, in the app: install LittleLoop from the store, choose ${C_B}Connect to my own server${C_0},"
  say "type https://$CFG_DOMAIN, then Continue with Google using an address from ADMIN_EMAILS."
  say "The parent dashboard is https://$CFG_DOMAIN/admin."
  say ""
  say "Files:        $DIR   (compose.yaml, .env with your settings and secrets: keep it private)"
  say "Logs:         cd $DIR && $dh compose logs -f server"
  say "Status:       cd $DIR && $dh compose ps"
  say "Back up:      cd $DIR && $dh compose stop && $dh compose run --rm tools backup && $dh compose start"
  say "              (writes $DIR/backups/; copy that file somewhere else)"
  say "Upgrade:      curl -fsSL https://littleloop.page/self-host.sh | sh -s -- --upgrade [--backup]"
  say "              Pin a release instead of latest: add --version 0.1.0"
  say "Uninstall:    curl -fsSL https://littleloop.page/self-host.sh | sh -s -- --uninstall"
  if [ "$DOCKER_SUDO" = 1 ]; then
    say ""
    say "Docker needed sudo here. To use it without: sudo usermod -aG docker \"\$USER\", then log out and in."
  fi
  say ""
  say "Guide: $DOCS_URL"
}

# ------------------------------------------------------------------ actions

do_install() {
  existing=0
  if [ -f "$DIR/compose.yaml" ] && [ -f "$DIR/.env" ]; then existing=1; fi
  if [ "$ACTION" = upgrade ] && [ "$existing" = 0 ]; then
    die "no install found in $DIR (it needs compose.yaml and .env). Use --dir, or run without --upgrade to install."
  fi

  say "${C_B}LittleLoop self-host installer${C_0}"
  if [ "$DRY_RUN" = 1 ]; then say "(dry run: nothing is changed)"; fi
  if [ "$existing" = 1 ]; then say "Found an existing install in $DIR: this will be an upgrade."; fi

  ensure_docker

  if [ "$existing" = 1 ] && [ "$ACTION" = install ] && [ "$UNATTENDED" = 0 ] && [ "$RECONFIGURE" = 0 ]; then
    load_existing
    say "  Current: https://${EX_DOMAIN:-?}, version ${EX_VERSION:-latest}"
    confirm "Upgrade it now (keeping your settings)?" y y || { say "Nothing changed. To change settings: run again with --reconfigure."; exit 0; }
  fi

  gather_config
  step "Plan"
  show_config
  if [ "$UNATTENDED" = 0 ] && { [ "$existing" = 0 ] || [ "$RECONFIGURE" = 1 ]; }; then
    confirm "Continue?" y y || { say "Cancelled."; exit 0; }
  fi

  download_files
  if [ "$CFG_LAN" = 1 ] && ! grep -q '^  caddy-lan:' "$TMP/new/compose.yaml"; then
    # Asked for by name: stop. Answered yes in passing on a new install: carry on without.
    if [ -n "$LAN_IN$CFTOKEN_IN" ] || [ "$existing" = 1 ]; then
      die "$SRC_LABEL has no LAN HTTPS yet. Nothing was changed. Run again with --version edge (the newest build of main), or wait for the next release."
    fi
    warn "$SRC_LABEL has no LAN HTTPS yet, so it is left out. Add it later with --lan-https."
    CFG_LAN=0
  fi
  make_dir
  if [ "$DRY_RUN" = 0 ]; then mkdir -p "$DIR/config-backups"; fi
  step "Writing the configuration"
  install_files
  write_env
  if [ "$DRY_RUN" = 0 ]; then cd "$DIR"; fi

  if [ "$START" = 0 ]; then
    step "Saved, not started"
    say "  The Google client ID and secret are still missing, and the server cannot start without them."
    say "  Edit $DIR/.env (GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET), then start it with:"
    say "    cd $DIR && $(docker_hint) compose up -d"
    say "  or run this installer again."
    say "  Google setup, with the redirect URI https://$CFG_DOMAIN/api/auth/callback/google : $DOCS_URL#google-sign-in"
    exit 0
  fi

  if [ "$DRY_RUN" = 1 ] && [ "$DOCKER_MISSING" = 1 ]; then
    say "  [dry-run] would then pull the images, start the stack and wait for /health"
    return 0
  fi
  deploy_stack "$existing"
  wait_healthy
  # Explicit: the if above ends with status 1 in a dry run on some shells (macOS sh).
  if [ "$DRY_RUN" = 0 ]; then lan_check; public_check; summary; fi
  return 0
}

do_status() {
  [ -f "$DIR/compose.yaml" ] || die "no LittleLoop install found in $DIR. Use --dir to point at it."
  command -v docker >/dev/null 2>&1 || die "Docker is not installed"
  find_docker_access || die "cannot talk to the Docker daemon"
  cd "$DIR"
  CFG_DOMAIN=$(get_env PUBLIC_ORIGIN); CFG_DOMAIN=${CFG_DOMAIN#https://}
  st_profiles=$(get_env COMPOSE_PROFILES | tr -d ' ')
  say "${C_B}LittleLoop${C_0} in $DIR"
  say "  Address:   https://${CFG_DOMAIN:-?}"
  say "  Version:   $(get_env LITTLELOOP_VERSION) (images: $(get_env LITTLELOOP_IMAGE_PREFIX))"
  say "  HTTPS:     profiles '$(get_env COMPOSE_PROFILES)'"
  say "  Admins:    $(get_env ADMIN_EMAILS)"
  say ""
  compose ps -a || true
  say ""
  if http_ok "$(health_url)"; then say "  local health:  ok ($(health_url))"; else say "  local health:  NOT answering ($(health_url))"; fi
  if has_profile "$st_profiles" lan && command -v curl >/dev/null 2>&1; then
    if lan_ok; then say "  home HTTPS:    ok (this machine's Caddy, valid certificate)"; else say "  home HTTPS:    NOT answering (see: compose logs caddy-lan)"; fi
  fi
  if [ -n "$CFG_DOMAIN" ] && [ -n "$st_profiles" ] && [ "$st_profiles" != lan ]; then
    if http_ok "https://$CFG_DOMAIN/health"; then say "  public health: ok (https://$CFG_DOMAIN/health)"; else say "  public health: NOT answering (https://$CFG_DOMAIN/health)"; fi
  fi
  if [ -d backups ]; then
    st_n=0
    for st_f in backups/littleloop-*.tar.gz; do if [ -f "$st_f" ]; then st_n=$((st_n + 1)); fi; done
    say "  backups:       $st_n in $DIR/backups"
  fi
}

do_uninstall() {
  [ -f "$DIR/compose.yaml" ] || die "no LittleLoop install found in $DIR. Use --dir to point at it."
  command -v docker >/dev/null 2>&1 || die "Docker is not installed, so there is nothing running"
  say "${C_B}Uninstall LittleLoop${C_0} in $DIR"
  if [ "$DRY_RUN" = 0 ]; then find_docker_access || die "cannot talk to the Docker daemon"; fi
  cd "$DIR"
  if [ "$PURGE" = 1 ]; then
    say "  This stops and removes the containers and ${C_R}deletes the data volumes${C_0} (data, media, secrets)."
  else
    say "  This stops and removes the containers. Your data stays in the Docker volumes"
    say "  (data, media, secrets) unless you also delete them."
  fi
  confirm "Stop and remove the LittleLoop containers?" n y || { say "Nothing changed."; exit 0; }
  if [ "$PURGE" = 0 ] && [ "$UNATTENDED" = 0 ]; then
    say ""
    say "  ${C_R}Delete the data too?${C_0} That erases every video, the database and the secrets, for good."
    if confirm "Delete the data volumes?" n n; then
      printf 'Type "delete my data" to confirm: ' >&2
      IFS= read -r un_a <"$TTY" || die "no answer (the input ended)"
      if [ "$un_a" = "delete my data" ]; then PURGE=1; else say "  Not confirmed: the data is kept."; fi
    fi
  fi
  if [ "$PURGE" = 1 ] && [ "$BACKUP" != no ] && [ -n "$(compose ps -aq 2>/dev/null || true)" ]; then
    if [ "$BACKUP" = yes ] || { [ "$UNATTENDED" = 0 ] && confirm "Make a backup before deleting the data?" y n; }; then do_backup; fi
  fi
  step "Removing"
  if [ "$PURGE" = 1 ]; then
    run compose --profile '*' down --remove-orphans --volumes
  else
    run compose --profile '*' down --remove-orphans
  fi
  say ""
  if [ "$PURGE" = 1 ]; then say "  Containers and data volumes removed."; else say "  Containers removed; the data volumes are kept. Installing again brings it all back."; fi
  say "  $DIR still holds compose.yaml, .env (with your secrets) and backups/. Delete it yourself"
  say "  if you want it gone: rm -rf $DIR"
  say "  Downloaded images stay until: $(docker_hint) image prune -a"
}

# ------------------------------------------------------------------ main

main() {
  while [ $# -gt 0 ]; do
    case $1 in --*=*) ma_o=${1%%=*}; ma_v=${1#*=}; shift; set -- "$ma_o" "$ma_v" "$@" ;; esac
    case $1 in
      -h | --help) ACTION=help ;;
      -y | --unattended | --yes) UNATTENDED=1 ;;
      --upgrade) ACTION=upgrade; UNATTENDED=1 ;;
      --status) ACTION=status ;;
      --uninstall) ACTION=uninstall ;;
      --purge) PURGE=1 ;;
      --dry-run) DRY_RUN=1 ;;
      --reconfigure) RECONFIGURE=1 ;;
      --lan-https) LAN_IN=1 ;;
      --no-lan-https) LAN_IN=0 ;;
      --backup) BACKUP=yes ;;
      --no-backup) BACKUP=no ;;
      --dir | --version | --domain | --admin-emails | --https | --tunnel-token | --cf-dns-token | --google-client-id | --google-client-secret | --source)
        [ $# -ge 2 ] || die "$1 needs a value (see --help)"
        case $1 in
          --dir) DIR=$2 ;;
          --version) VERSION_IN=$2 ;;
          --domain) DOMAIN_IN=$2 ;;
          --admin-emails) ADMINS_IN=$2 ;;
          --https) HTTPS_IN=$2 ;;
          --tunnel-token) TOKEN_IN=$2 ;;
          --cf-dns-token) CFTOKEN_IN=$2 ;;
          --google-client-id) GID_IN=$2 ;;
          --google-client-secret) GSECRET_IN=$2 ;;
          --source) SOURCE=$2 ;;
        esac
        shift ;;
      *) die "unknown option '$1' (see --help)" ;;
    esac
    shift
  done

  if [ "$ACTION" = help ]; then usage; exit 0; fi

  trap cleanup EXIT
  trap 'exit 130' INT TERM
  TMP=$(mktemp -d "${TMPDIR:-/tmp}/littleloop-install.XXXXXX")

  if ( : <"$TTY" ) 2>/dev/null; then HAVE_TTY=1; fi
  if [ "$UNATTENDED" = 0 ] && [ "$HAVE_TTY" = 0 ] && [ "$ACTION" != status ]; then
    die "no terminal to ask questions on. Use --unattended (-y) and give the answers as flags or environment variables: see --help."
  fi

  detect_platform
  pick_dir

  case $ACTION in
    status) do_status ;;
    uninstall) do_uninstall ;;
    *) do_install ;;
  esac
}

main "$@"
