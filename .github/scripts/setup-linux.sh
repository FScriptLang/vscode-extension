#!/usr/bin/env bash
# Only run in the disposable Debian guest. Never modify a developer machine.
set -euo pipefail
[[ "${RUNNER_OS:-}" == Linux && "${RUNNER_ARCH:-}" == X64 && "${HTTPS_PROXY:-}" == http://127.0.0.1:3128 ]]
case "$1" in
  build) packages=(make zip xz-utils gettext-base gh python3) ;;
  *) exit 2 ;;
esac
# Use Debian's signed indexes through the guest HTTPS proxy.
list=$(mktemp --suffix=.list)
trap 'rm -f "$list"' EXIT
echo 'deb [signed-by=/usr/share/keyrings/debian-archive-keyring.gpg] https://deb.debian.org/debian trixie main' > "$list"
chmod 644 "$list"
apt=(sudo apt-get -o Acquire::https::Proxy="$HTTPS_PROXY" -o Acquire::Retries=3
     -o Dir::Etc::sourcelist="$list" -o Dir::Etc::sourceparts=-)
"${apt[@]}" update
"${apt[@]}" install -y --no-install-recommends "${packages[@]}"
sudo rm -rf /var/lib/apt/lists/*
