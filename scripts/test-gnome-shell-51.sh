#!/usr/bin/env bash
set -euo pipefail

for command in node unzip realpath gnome-shell gnome-extensions gjs dbus-run-session xvfb-run gdbus pipewire; do
  if ! command -v "$command" >/dev/null 2>&1; then
    echo "Missing required command: $command" >&2
    exit 2
  fi
done

archive="${1:-}"
if [[ -z "$archive" || ! -f "$archive" ]]; then
  echo "Usage: $0 dist/<uuid>.shell-extension.zip" >&2
  exit 2
fi
archive="$(realpath "$archive")"
uuid="$(unzip -p "$archive" metadata.json | node -e 'let data=""; process.stdin.on("data", chunk => data += chunk); process.stdin.on("end", () => process.stdout.write(JSON.parse(data).uuid ?? ""));')"
if [[ -z "$uuid" ]]; then
  echo "The extension archive has no metadata UUID." >&2
  exit 2
fi

version="$(gnome-shell --version)"
if [[ ! "$version" =~ GNOME\ Shell\ 51\. ]]; then
  echo "Expected GNOME Shell 51, found: $version" >&2
  exit 2
fi

data_home="$(mktemp -d)"
runtime_dir="$(mktemp -d)"
chmod 700 "$runtime_dir"
trap 'rm -rf "$data_home" "$runtime_dir" 2>/dev/null || true' EXIT
export XDG_DATA_HOME="$data_home"
export XDG_CACHE_HOME="$data_home/cache"
# `gnome-extensions enable` and `disable` write the settings of the Shell: never those of the user.
export XDG_CONFIG_HOME="$data_home/config"
export XDG_STATE_HOME="$data_home/state"
export GVFS_DISABLE_FUSE=1
mkdir -p "$XDG_CACHE_HOME" "$XDG_CONFIG_HOME" "$XDG_STATE_HOME"
export XDG_RUNTIME_DIR="$runtime_dir"
export LIBGL_ALWAYS_SOFTWARE=1
# The state of the extensions is read from the output of gnome-extensions, which is translated.
export LC_ALL=C.UTF-8
for typelib in /usr/lib64/gnome-shell/St-51.typelib /usr/lib64/mutter-51/Meta-51.typelib; do
  if [[ ! -f "$typelib" ]]; then
    echo "Missing GNOME Shell 51 runtime typelib: $typelib" >&2
    exit 2
  fi
done
export GI_TYPELIB_PATH="/usr/lib64/gnome-shell:/usr/lib64/mutter-51${GI_TYPELIB_PATH:+:$GI_TYPELIB_PATH}"
export LD_LIBRARY_PATH="/usr/lib64/gnome-shell:/usr/lib64/mutter-51${LD_LIBRARY_PATH:+:$LD_LIBRARY_PATH}"

dbus-run-session -- xvfb-run -a bash -euo pipefail -c '
  archive="$1"
  uuid="$2"
  probe="$3"
  framework="$4"
  installed_uuid="$(gnome-extensions install --force --print-uuid "$archive")"
  if [[ "$installed_uuid" != "$uuid" ]]; then
    echo "Installed extension UUID does not match archive metadata: $installed_uuid" >&2
    exit 1
  fi
  extension_dir="${XDG_DATA_HOME}/gnome-shell/extensions/${uuid}"
  if [[ ! -f "$extension_dir/metadata.json" ]]; then
    echo "GNOME Shell extension was not installed at: $extension_dir" >&2
    exit 1
  fi

  # Stage the test extension separately; its imports point into the framework of the installed candidate.
  if [[ -n "$probe" ]]; then
    probe_dir="${XDG_DATA_HOME}/gnome-shell/extensions/$probe"
    mkdir "$probe_dir"
    cp tests/gnome-shell-51/repeat-probe/{metadata.json,extension.js} tests/gnome-shell-51/shell-integration.js tests/native-{repeat,flex}.js "$probe_dir/"
    ln -s "$framework" "$probe_dir/candidate"
  fi

  pipewire >/tmp/gef-pipewire.log 2>&1 &
  pipewire_pid=$!
  # A persistent output gives headless Shell a stage on which to allocate actors.
  gnome-shell --wayland --headless --virtual-monitor 1024x768 &
  shell_pid=$!
  cleanup() {
    kill "$shell_pid" "$pipewire_pid" 2>/dev/null || true
    wait "$shell_pid" "$pipewire_pid" 2>/dev/null || true
  }
  trap cleanup EXIT

  ready=0
  for attempt in $(seq 1 45); do
    if ! kill -0 "$shell_pid" 2>/dev/null; then
      echo "GNOME Shell exited before the session became ready." >&2
      wait "$shell_pid"
      exit 1
    fi
    if gdbus introspect --session --dest org.gnome.Shell --object-path /org/gnome/Shell >/dev/null 2>&1; then
      ready=1
      break
    fi
    sleep 1
  done
  if [[ "$ready" -ne 1 ]]; then
    echo "Timed out waiting for the GNOME Shell D-Bus session." >&2
    exit 1
  fi

  gjs -m tests/gnome-shell-51/smoke.js

  check_cycles() {
    local target="$1" extension_info cycle action expected
    local result="${XDG_DATA_HOME}/gnome-shell/extensions/$target/probe-result"
    for cycle in 1 2; do
      for action in enable disable; do
        expected=ACTIVE
        if [[ "$action" == disable ]]; then expected=INACTIVE; fi
        if [[ "$target" == "$probe" && "$action" == enable ]]; then rm -f "$result"; fi
        gnome-extensions "$action" "$target"
        # The Shell applies enable and disable asynchronously: poll the state instead of reading it once.
        for attempt in $(seq 1 30); do
          extension_info="$(gnome-extensions info "$target")"
          grep -Fq "State: $expected" <<< "$extension_info" && break
          sleep 0.5
        done
        if ! grep -Fq "State: $expected" <<< "$extension_info"; then
          echo "$target failed to reach $expected (cycle $cycle)." >&2
          printf "%s\n" "$extension_info" >&2
          exit 1
        fi
        if [[ "$target" == "$probe" && "$action" == enable ]]; then
          for attempt in $(seq 1 30); do
            [[ -f "$result" ]] && break
            sleep 1
          done
          if [[ ! -f "$result" ]]; then echo "Timed out waiting for the mapped Shell probe." >&2; exit 1; fi
          if [[ "$(cat "$result")" != ok ]]; then cat "$result" >&2; exit 1; fi
        fi
      done
    done
    echo "$target passed two enable/disable cycles."
  }
  check_cycles "$uuid"
  if [[ -n "$probe" ]]; then check_cycles "$probe"; fi
' _ "$archive" "$uuid" "${2:-}" "${3:+$(realpath "$3")}"
