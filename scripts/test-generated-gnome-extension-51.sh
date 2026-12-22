#!/usr/bin/env bash
set -euo pipefail

root="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$root"
archive="${1:-}"
framework="${2:-}"
if [[ ! -f "$archive" || ! -f "$framework/runtime/src/index.js" || ! -f "$framework/ui/src/index.js" ]]; then
  echo "Usage: $0 <generated.shell-extension.zip> <dist folder of the installed framework>" >&2
  exit 2
fi

archive_entries="$(unzip -Z1 "$archive")"
# The framework and the components are bundled into extension.js.
for required in extension.js metadata.json; do
  if ! grep -Fxq "$required" <<< "$archive_entries"; then
    echo "Generated GNOME extension archive is missing required file: $required" >&2
    echo "Archive entries:" >&2
    unzip -Z1 "$archive" >&2
    exit 1
  fi
done

bash "$root/scripts/test-gnome-shell-51.sh" "$archive" gef-repeat-probe@example.com "$framework"
