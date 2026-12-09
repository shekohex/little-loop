#!/bin/bash
# The server image's one command. `littleloop-server <command>`:
#
#   serve        (default) run the server: workerd with the bundled Worker
#   init         make the secrets the stack needs, once; safe to run again
#   healthcheck  exit 0 when /health answers OK (what the compose healthcheck runs)
#   backup       tar /vol/{data,media,secrets} into /backups
#   restore F    replace /vol/{data,media,secrets} with the contents of /backups/F
set -euo pipefail

secrets=${SECRETS_DIR:-/secrets}
say() { echo "[littleloop] $*" >&2; }
die() { say "$*"; exit 1; }

case "${1:-serve}" in
  init)
    mkdir -p "$secrets"
    for name in auth-secret settings-key processor-token; do
      file="$secrets/$name"
      if [ -s "$file" ]; then
        say "$name: already there"
      else
        # 32 random bytes as hex. Written whole, then moved into place.
        (umask 077 && head -c 32 /dev/urandom | od -An -vtx1 | tr -d ' \n' >"$file.tmp" && mv "$file.tmp" "$file")
        say "$name: created"
      fi
    done
    ;;

  healthcheck)
    exec 3<>/dev/tcp/127.0.0.1/8787
    printf 'GET /health HTTP/1.0\r\nHost: localhost\r\n\r\n' >&3
    head -n 1 <&3 | grep -q ' 200 '
    ;;

  backup)
    stamp=$(date -u +%Y%m%d-%H%M%S)
    file="littleloop-$stamp.tar.gz"
    tar -C /vol -czf "/backups/$file" data media secrets
    say "wrote backups/$file ($(du -h "/backups/$file" | cut -f1))"
    ;;

  restore)
    file="/backups/${2:?usage: restore <file in backups/>}"
    [ -r "$file" ] || die "$file does not exist"
    # Look inside before anything is deleted.
    tar -tzf "$file" data >/dev/null 2>&1 || die "$file is not a LittleLoop backup"
    for dir in data media secrets; do
      find "/vol/$dir" -mindepth 1 -delete
    done
    tar -C /vol -xzf "$file" --numeric-owner
    say "restored from ${file#/backups/}"
    ;;

  serve)
    require() { [ -n "${!1:-}" ] || die "$1 is empty. Set it in .env: see .env.example."; }
    require ADMIN_EMAILS
    require PUBLIC_ORIGIN
    require GOOGLE_CLIENT_ID
    require GOOGLE_CLIENT_SECRET
    if [ "${LITTLELOOP_STAGE:-selfhost}" = dev ]; then
      say "WARNING: this is a development build with fake sign-in. Never expose it."
    else
      case "$PUBLIC_ORIGIN" in
        https://*[!/]) ;;
        *) die "PUBLIC_ORIGIN must be a bare https origin such as https://loop.example.com, not '$PUBLIC_ORIGIN'" ;;
      esac
      case "${PUBLIC_ORIGIN#https://}" in
        */*) die "PUBLIC_ORIGIN must be a bare https origin such as https://loop.example.com, not '$PUBLIC_ORIGIN'" ;;
      esac
    fi

    # The secrets `init` made. The Worker reads what Alchemy generated as a "Redacted" JSON
    # marker, so that is how it is handed over (the value is hex: nothing to escape).
    from_file() {
      [ -s "$secrets/$1" ] || die "$secrets/$1 is missing. Run: docker compose run --rm init"
      export "$2={\"_tag\":\"Redacted\",\"value\":\"$(<"$secrets/$1")\"}"
    }
    from_file auth-secret WORKERD_SECRET_LITTLE_LOOP_BETTERAUTHSECRET_TEXT
    from_file settings-key WORKERD_SECRET_LITTLE_LOOP_IMPORTERSETTINGSKEY_TEXT
    from_file processor-token WORKERD_SECRET_LITTLE_LOOP_MEDIAPROCESSORTOKEN_TEXT

    # Settings from .env. The Worker reads each as a binding that workerd takes from the
    # environment variable of this name; a setting left empty is left out, so the
    # Worker's own default applies.
    for name in ADMIN_EMAILS PUBLIC_ORIGIN GOOGLE_CLIENT_ID GOOGLE_CLIENT_SECRET \
      GOOGLE_APP_AUDIENCES ORPHAN_GRACE_SECONDS UPLOAD_IDLE_SECONDS IMPORT_MAX_BYTES \
      IMPORT_MAX_SECONDS IMPORT_WALL_SECONDS HOUSEHOLD_QUOTA_BYTES DISK_FLOOR_BYTES; do
      if [ -n "${!name:-}" ]; then export "WORKERD_SECRET_LITTLE_LOOP_$name=${!name}"; fi
    done

    # The disk services' folders. A mounted volume starts empty.
    mkdir -p /data/do /data/r2 /data/workers/little-loop/cache /data/workers/alchemy-admin/cache
    say "serving ${PUBLIC_ORIGIN} on :8787"
    exec workerd serve --experimental /app/config.capnp
    ;;

  *)
    die "unknown command '$1' (serve, init, healthcheck, backup, restore)"
    ;;
esac
