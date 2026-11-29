#!/usr/bin/env bash
# Deploys TradeScope AI to https://trade.한국 (trade.xn--3e0b707e), the main site, on Hostinger web hosting.
# LiteSpeed runs the Next.js standalone server there as one Node process (lsnode; deploy/hostinger-web/htaccess
# becomes public_html/.htaccess). Builds here, uploads over SSH (never over an SSHFS mount), switches releases,
# then waits for https://trade.xn--3e0b707e/api/health. Works from Git Bash on Windows and from Linux/macOS.
#
#   bash scripts/deploy-hostinger-web.sh              # build, upload, switch, check
#   SKIP_BUILD=1 bash scripts/deploy-hostinger-web.sh # upload the existing .next/standalone build
#   ROLLBACK=1 bash scripts/deploy-hostinger-web.sh   # swap back to the previous release
#
# Server, ~/domains/trade.xn--3e0b707e (all outside the web root except public_html):
#   tradescope/          running release: server.js, app.js (lsnode entry), .next, node_modules, public,
#                        DEPLOYED (commit + time)
#   tradescope.prev/     the release before it (ROLLBACK=1 swaps the two)
#   tradescope.env       settings, KEY=VALUE, mode 600, written once on the first deploy with a generated
#                        ADMIN_PASSWORD and ADMIN_SECRET; edit it there (AI keys etc. can also go in /admin)
#   tradescope-data/     TRADESCOPE_DATA_DIR (700): admin settings (encrypted), expert requests, verification
#                        entries, metrics, admin sessions. Releases never touch it.
#   public_html/.htaccess  the Passenger lines; Hostinger's placeholder default.php is moved to private-backups/
# Restart = stop the running Node process; LiteSpeed starts the new release on the next request.
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
SSH_HOST="${TRADESCOPE_SSH_HOST:-u922941321@189.49.97.130}"
SSH_PORT="${TRADESCOPE_SSH_PORT:-65002}"
SSH_KEY="${TRADESCOPE_SSH_KEY:-$HOME/.ssh/hostinger}"
SITE_URL="${SITE_URL:-https://trade.xn--3e0b707e}"
DIR=domains/trade.xn--3e0b707e
ssh_() { ssh -i "$SSH_KEY" -p "$SSH_PORT" -o BatchMode=yes -o ConnectTimeout=20 "$SSH_HOST" "$@"; }

wait_health() {
  local i body
  for i in $(seq 1 30); do
    body="$(curl -s --max-time 20 "$SITE_URL/api/health" || true)"
    case "$body" in *'"status":"ok"'*) echo "health ok: ${body:0:160}"; return 0 ;; esac
    sleep 3
  done
  echo "health check failed: ${body:0:300}" >&2
  echo "see ~/$DIR/tradescope/stderr.log on the server" >&2
  return 1
}

if [ "${ROLLBACK:-}" = 1 ]; then
  ssh_ bash -s <<'REMOTE'
set -euo pipefail
cd ~/domains/trade.xn--3e0b707e
[ -d tradescope.prev ] || { echo "no tradescope.prev to roll back to" >&2; exit 1; }
mv tradescope tradescope.swap && mv tradescope.prev tradescope && mv tradescope.swap tradescope.prev
# Next.js renames its process "next-server (v…)", so find it by its working folder (a release folder).
for pid in $(ps -u "$(id -u)" -o pid=); do
  case "$(readlink "/proc/$pid/cwd" 2>/dev/null)" in
    */domains/trade.xn--3e0b707e/tradescope|*/domains/trade.xn--3e0b707e/tradescope.*) kill "$pid" && echo "stopped $pid" ;;
  esac
done
cat tradescope/DEPLOYED 2>/dev/null || true
REMOTE
  wait_health
  exit 0
fi

cd "$ROOT"
if [ "${SKIP_BUILD:-}" != 1 ]; then
  NEXT_PUBLIC_SITE_URL="$SITE_URL" NEXT_TELEMETRY_DISABLED=1 npm run build
fi
node scripts/prepare-standalone.mjs

TMP="$(mktemp -d)"
trap 'rm -rf "$TMP"' EXIT
STAGE="$TMP/release"
cp -R .next/standalone "$STAGE"
cp deploy/hostinger-web/app.js "$STAGE/app.js"
# The build traces sharp with this machine's native binary; the server is linux-x64 and the app does not use
# next/image, so drop the foreign binaries (sharp falls back to its wasm build if it is ever loaded).
rm -rf "$STAGE"/node_modules/@img/sharp-win32-* "$STAGE"/node_modules/@img/sharp-darwin-* \
  "$STAGE"/node_modules/@img/sharp-libvips-darwin-*
rm -rf "$STAGE/.data" "$STAGE"/.env*
COMMIT="$(git rev-parse --short HEAD 2>/dev/null || echo unknown)"
git diff --quiet HEAD 2>/dev/null || COMMIT="$COMMIT+local-changes"
printf 'commit=%s\nbuilt=%s\nsite=%s\n' "$COMMIT" "$(date -u +%Y-%m-%dT%H:%M:%SZ)" "$SITE_URL" > "$STAGE/DEPLOYED"
tar -czf "$TMP/release.tgz" -C "$STAGE" .
echo "release $COMMIT: $(du -h "$TMP/release.tgz" | cut -f1)"

scp -q -i "$SSH_KEY" -P "$SSH_PORT" "$TMP/release.tgz" "$SSH_HOST:$DIR/tradescope-upload.tgz"
scp -q -i "$SSH_KEY" -P "$SSH_PORT" deploy/hostinger-web/htaccess "$SSH_HOST:$DIR/tradescope-htaccess.new"

ssh_ bash -s <<'REMOTE'
set -euo pipefail
cd ~/domains/trade.xn--3e0b707e
STAMP="$(date +%Y%m%d-%H%M%S)"
rm -rf tradescope.new && mkdir tradescope.new
tar -xzmf tradescope-upload.tgz -C tradescope.new && rm -f tradescope-upload.tgz
mkdir -p tradescope-data && chmod 700 tradescope-data

if [ ! -f tradescope.env ]; then
  umask 077
  cat > tradescope.env <<ENV
# TradeScope AI settings for trade.한국, read by tradescope/app.js at start (KEY=VALUE, not in git).
# After editing, restart: kill the lsnode process (see scripts/deploy-hostinger-web.sh) or redeploy.
# Values here win over /admin and show there as locked.
NODE_ENV=production
TRADESCOPE_DATA_DIR=$HOME/domains/trade.xn--3e0b707e/tradescope-data
# Hostinger's edge puts the visitor address last in X-Forwarded-For.
TRUST_PROXY=1
ADMIN_PASSWORD=$(head -c 18 /dev/urandom | base64 | tr -d '/+=\n')
ADMIN_SECRET=$(head -c 48 /dev/urandom | base64 | tr -d '\n')
ENV
  umask 022
  echo "wrote tradescope.env (generated ADMIN_PASSWORD and ADMIN_SECRET)"
fi

# Keep the previous release's hashed chunks, so a page still open (or cached anywhere) can load its scripts.
if [ -d tradescope/.next/static ]; then cp -Rn tradescope/.next/static/. tradescope.new/.next/static/; fi

mkdir -p private-backups
sed "s#__HOME__#$HOME#" tradescope-htaccess.new > tradescope-htaccess.tmp && rm -f tradescope-htaccess.new
if ! cmp -s tradescope-htaccess.tmp public_html/.htaccess; then
  [ -f public_html/.htaccess ] && cp -p public_html/.htaccess "private-backups/htaccess-$STAMP"
  cp tradescope-htaccess.tmp public_html/.htaccess && chmod 644 public_html/.htaccess
  echo "installed public_html/.htaccess"
fi
rm -f tradescope-htaccess.tmp
if [ -f public_html/default.php ]; then
  mkdir -p "private-backups/hostinger-default-$STAMP"
  mv public_html/default.php "private-backups/hostinger-default-$STAMP/"
  echo "moved Hostinger's placeholder default.php to private-backups/hostinger-default-$STAMP"
fi

rm -rf tradescope.prev
[ -d tradescope ] && mv tradescope tradescope.prev
mv tradescope.new tradescope
# Next.js renames its process "next-server (v…)", so find it by its working folder (a release folder).
for pid in $(ps -u "$(id -u)" -o pid=); do
  case "$(readlink "/proc/$pid/cwd" 2>/dev/null)" in
    */domains/trade.xn--3e0b707e/tradescope|*/domains/trade.xn--3e0b707e/tradescope.*) kill "$pid" && echo "stopped $pid" ;;
  esac
done
cat tradescope/DEPLOYED
REMOTE

sleep 2
wait_health
