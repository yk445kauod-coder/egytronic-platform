#!/usr/bin/env bash
# Bundles every function the way Cloudflare will, because a missing export is
# not caught at deploy time: it surfaces as a 500 on the first request.
set -u
cd "$(dirname "$0")/.."
fail=0
tmp=$(mktemp -d)
while IFS= read -r file; do
  if ! out=$(npx -y esbuild "$file" --bundle --format=esm --platform=neutral \
      --external:cloudflare:* --outfile="$tmp/$(basename "$file" .ts).js" 2>&1); then
    echo "✗ $file"
    echo "$out" | sed 's/^/    /'
    fail=1
  fi
done < <(find functions -name '*.ts' | sort)
rm -rf "$tmp"
if [ "$fail" -ne 0 ]; then echo "function bundle check failed"; exit 1; fi
echo "✓ all functions bundle"
