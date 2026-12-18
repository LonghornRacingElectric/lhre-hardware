#!/usr/bin/env bash
# Run once on a fresh GitHub-hosted ubuntu-24.04 runner, from a trusted checkout.
set -euo pipefail
: "${RUNNER_TEMP:?GitHub Actions runner required}" "${GITHUB_ENV:?GitHub Actions step required}"
export LC_ALL=C.UTF-8
tools="$RUNNER_TEMP/lhre-review-tools"
mkdir -m 700 "$tools"
cd "$tools"

# GitHub source ZIP for aklofas/kicad-happy 6b9767e19979cdef91631573753b1547efdbeab9.
# Keep the verified scripts and MIT license outside the site and report cache.
happy=3.0.2
sha256=fdb47c07bf1f943dde57ecf85f5ada13999aa039bcc9ef9078e465ba247b4bbc
curl --fail --silent --show-error --location --proto '=https' --retry 3 \
  --connect-timeout 15 --max-time 90 --output happy.zip \
  "https://codeload.github.com/aklofas/kicad-happy/zip/refs/tags/v$happy"
printf '%s  happy.zip\n' "$sha256" | sha256sum --check -
unzip -q happy.zip "kicad-happy-$happy/LICENSE" "kicad-happy-$happy/skills/kicad/scripts/*"
scripts="$tools/kicad-happy-$happy/skills/kicad/scripts"
for analyzer in analyze_schematic analyze_pcb; do
  env -i HOME="$tools" PATH=/usr/bin:/bin LC_ALL=C.UTF-8 \
    /usr/bin/python3 -Bs "$scripts/$analyzer.py" --help >/dev/null
done

# KiCad's signed stable PPA retires superseded patches. Pin the 10.0 series
# and require the exact same published version for the CLI and libraries.
# https://www.kicad.org/download/details/ubuntu/
sudo add-apt-repository --yes --no-update ppa:kicad/kicad-10.0-releases
sudo apt-get -o Acquire::Retries=3 update -qq
release=$(apt-cache policy kicad | awk '$1 == "Candidate:" { print $2 }')
if [[ ! $release =~ ^10\.0\.[0-9]+~ubuntu24\.04\.[0-9]+$ ]]; then
  echo "Expected a stable KiCad 10.0 package on Ubuntu 24.04, found $release" >&2
  exit 1
fi
sudo env DEBIAN_FRONTEND=noninteractive apt-get -o Acquire::Retries=3 install -y --no-install-recommends \
  "kicad=$release" "kicad-symbols=$release" "kicad-footprints=$release" "kicad-templates=$release"

# Seed the two stock library tables normally created by the first-run wizard.
export KICAD_CONFIG_HOME="$tools/config"
mkdir -p "$KICAD_CONFIG_HOME/10.0"
cp /usr/share/kicad/template/{sym,fp}-lib-table "$KICAD_CONFIG_HOME/10.0/"
cli=$(command -v kicad-cli)
version=$("$cli" version)
[[ $version == 10.0.* ]]
printf 'KiCad CLI %s, KiCad Happy %s\n' "$version" "$happy"

{
  echo "KICAD_CLI=$cli"
  echo "KICAD_CONFIG_HOME=$KICAD_CONFIG_HOME"
  echo "KICAD_HAPPY_PYTHON=/usr/bin/python3"
  echo "KICAD_HAPPY_SCRIPTS=$scripts"
  echo "KICAD_HAPPY_VERSION=$happy"
} >> "$GITHUB_ENV"
