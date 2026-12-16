#!/usr/bin/env bash
set -euo pipefail

root="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$root"
archive="${1:-}"
if [[ ! -f "$archive" ]]; then
  echo "Usage: $0 <generated.shell-extension.zip>" >&2
  exit 2
fi

archive_entries="$(unzip -Z1 "$archive")"
for required in extension.js metadata.json app/app.component.view.js runtime/src/index.js ui/src/index.js shared/src/events/event-emitter.js; do
  if ! grep -Fxq "$required" <<< "$archive_entries"; then
    echo "Generated GNOME extension archive is missing required file: $required" >&2
    echo "Archive entries:" >&2
    unzip -Z1 "$archive" >&2
    exit 1
  fi
done

bash "$root/scripts/test-gnome-shell-51.sh" "$archive" gef-repeat-probe@example.com
