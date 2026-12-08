#!/bin/sh
set -eu

cd "$(dirname "$0")/.."
node scripts/crawl-eastmoney.js "$@"
node scripts/sync-seed.js
