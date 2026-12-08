#!/bin/sh
set -eu

SCRIPT_DIR=$(CDPATH= cd -- "$(dirname -- "$0")" && pwd)
SERVER_DIR=$(dirname "$SCRIPT_DIR")
LOG_DIR="${EASTMONEY_LOG_DIR:-$HOME/codex_andy/logs}"
LOG_FILE="$LOG_DIR/eastmoney-crawl.log"
LOCK_DIR="${TMPDIR:-/tmp}/zeze-eastmoney-crawl.lock"

mkdir -p "$LOG_DIR"

if [ -f "$LOG_FILE" ] && [ "$(wc -c < "$LOG_FILE" | tr -d ' ')" -gt 5242880 ]; then
  mv "$LOG_FILE" "$LOG_FILE.1"
fi

log() {
  printf '[%s] %s\n' "$(date '+%Y-%m-%d %H:%M:%S')" "$*" >> "$LOG_FILE"
}

if [ "${1:-}" != "--force" ] && [ "${FORCE:-0}" != "1" ]; then
  if [ "$(date '+%u')" -ge 6 ]; then
    log "skip: weekend"
    exit 0
  fi
fi

if ! mkdir "$LOCK_DIR" 2>/dev/null; then
  log "skip: previous crawl still running"
  exit 0
fi
trap 'rmdir "$LOCK_DIR" 2>/dev/null || true' EXIT INT TERM

cd "$SERVER_DIR"
LIMIT="${EASTMONEY_STOCK_LIMIT:-50}"
PAGE_SIZE="${EASTMONEY_PAGE_SIZE:-30}"
PAGES="${EASTMONEY_PAGES:-1}"
CMD="npm run crawl:eastmoney -- --limit=$LIMIT --page-size=$PAGE_SIZE --pages=$PAGES"

if [ "${DRY_RUN:-0}" = "1" ]; then
  log "dry-run: $CMD"
  printf '%s\n' "$CMD"
  exit 0
fi

log "start: $CMD"
if npm run crawl:eastmoney -- --limit="$LIMIT" --page-size="$PAGE_SIZE" --pages="$PAGES" >> "$LOG_FILE" 2>&1; then
  if node scripts/sync-seed.js >> "$LOG_FILE" 2>&1; then
    log "seed synced"
    log "done"
  else
    code=$?
    log "seed sync failed: exit $code"
    exit "$code"
  fi
else
  code=$?
  log "failed: exit $code"
  exit "$code"
fi
