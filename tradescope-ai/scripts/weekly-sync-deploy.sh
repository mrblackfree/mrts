#!/usr/bin/env bash
# Weekly refresh of trade.한국: official data sync (laws in force, Philippine FDA and DART registers, carrier pages,
# statistics, tariffs, links…), commit + push of the snapshot, then deploy — so the automatic checks, which count for
# 45 days (AUTO_CHECK_DAYS in src/data/official/index.ts), never lapse.
#
# Run by the Windows scheduled task "TradeScope weekly sync" (README, C-0); by hand: bash scripts/weekly-sync-deploy.sh
# Log: ~/.tradescope/weekly-sync.log — every run ends with "=== … end ok" or "=== … end FAILED: <step>".
#
# It never touches work in progress: it stops when the clone has uncommitted changes or is not on main, and it only
# fast-forwards from origin/main. Only src/data/official/snapshot.json is committed.
set -uo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
REPO="$(cd "$ROOT/.." && pwd)"
LOG_DIR="$HOME/.tradescope"
LOG="$LOG_DIR/weekly-sync.log"
LOCK="$LOG_DIR/weekly-sync.lock"
mkdir -p "$LOG_DIR"
# keep the log short: the last ~4000 lines
if [ -f "$LOG" ] && [ "$(wc -l <"$LOG")" -gt 6000 ]; then tail -n 4000 "$LOG" >"$LOG.tmp" && mv "$LOG.tmp" "$LOG"; fi
exec >>"$LOG" 2>&1

stamp() { date '+%Y-%m-%d %H:%M:%S %z'; }
echo "=== $(stamp) start"
fail() {
  echo "=== $(stamp) end FAILED: $*"
  exit 1
}

# one run at a time (a lock older than 6 h is left over from a crash)
if [ -e "$LOCK" ] && [ $(($(date +%s) - $(stat -c %Y "$LOCK"))) -lt 21600 ]; then
  echo "=== $(stamp) end skipped: another run holds $LOCK"
  exit 0
fi
touch "$LOCK"
trap 'rm -f "$LOCK"' EXIT

# Node from nvm-windows when the task's PATH does not have it
command -v node >/dev/null 2>&1 || export PATH="/c/nvm4w/nodejs:/c/Program Files/nodejs:$PATH"
command -v node >/dev/null 2>&1 || fail "node not found"

cd "$REPO" || fail "repository $REPO not found"
branch="$(git rev-parse --abbrev-ref HEAD)"
[ "$branch" = main ] || fail "the clone is on $branch, not main — left alone"
[ -z "$(git status --porcelain)" ] || fail "the clone has uncommitted changes — left alone"
git pull -q --ff-only origin main || fail "git pull --ff-only"

cd "$ROOT" || fail "app folder missing"
# dependencies changed upstream → reinstall
if [ ! -d node_modules ] || [ package-lock.json -nt node_modules/.package-lock.json ]; then
  npm ci --no-audit --no-fund || fail "npm ci"
fi

node scripts/sync-official-data.mjs || fail "data sync (see the lines above)"
node -e "
const s = require('./src/data/official/snapshot.json').sources;
console.log('sources:', Object.entries(s).map(([k, v]) => k + '=' + v.status).join(' '));
for (const k of ['laws', 'registers', 'schedules']) for (const e of s[k]?.errors ?? []) console.log('  !', k, e);
"

git add src/data/official/snapshot.json
if git diff --cached --quiet; then
  echo "snapshot unchanged"
else
  git commit -q -m "Weekly official data sync $(date +%F) (automatic)" -m "Laws in force, registers, carrier pages and statistics re-read by scripts/weekly-sync-deploy.sh." || fail "git commit"
  git push -q origin main || echo "! push failed — the deploy goes ahead; push by hand later"
fi

bash scripts/deploy-hostinger-web.sh || fail "deploy (see the lines above)"
echo "=== $(stamp) end ok ($(git rev-parse --short HEAD))"
