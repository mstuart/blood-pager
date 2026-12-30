#!/usr/bin/env bash
# Verify the examples as a downstream application, using just this package and Blood.
set -euo pipefail

root=$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")/.." && pwd -P)
work=$(mktemp -d /tmp/blood-pager.XXXXXXXX)
trap 'rm -rf -- "$work"' EXIT
mkdir "$work/home" "$work/consumer"

# Isolate the consumer from the developer's Git config, package cache and test
# verdicts. Allow an explicit compiler setup and an optional official Git mirror.
clean=(env -i "PATH=$PATH" "HOME=$work/home" GIT_CONFIG_NOSYSTEM=1
    GIT_TERMINAL_PROMPT=0 GIT_ALLOW_PROTOCOL=file:https
    BLOOD_TOOLCHAIN_AUTO=0 BLOOD_NO_VERDICT_CACHE=1
    "BLOOD_CACHE_DIR=$work/cache" "BLOOD_PKG_CACHE=$work/packages")
for var in BLOOD_PKG_OFFICIAL_REPO BLOOD_CC BLOOD_TEST_CC LD_LIBRARY_PATH; do
    if [[ -n ${!var:-} ]]; then clean+=("$var=${!var}"); fi
done

# Snapshot the working sources so this also works from a source distribution.
mkdir "$work/library"
cp -R "$root"/{src,package.blood,package.lock,LICENSE} "$work/library/"
cd "$work/library"
"${clean[@]}" git init -q
"${clean[@]}" git add -- src package.blood package.lock LICENSE
"${clean[@]}" git -c user.name=Examples -c user.email=examples@example.invalid commit -qm "Test snapshot"
rev=$("${clean[@]}" git rev-parse HEAD)

cd "$work/consumer"
"${clean[@]}" git init -q
# Mirror the quickstart from a consumer with no HTTP dependency.
cp "$root"/examples/cursor_tests.blood .
cat > package.blood <<'MANIFEST'
Package {
    name: "examples"
    toolchain: "0.0.27"
    caps: []
}
MANIFEST
"${clean[@]}" blood pkg add "file://$work/library" --name=pager --rev="$rev"
"${clean[@]}" blood check --frozen --offline
"${clean[@]}" blood test --engine native --frozen --offline

# Add the official HTTP package only for the client stub example.
cp "$root"/examples/*_tests.blood .
cat > package.blood <<MANIFEST
Package {
    name: "examples"
    toolchain: "0.0.27"
    caps: [.Clock, .Fs, .Net, .Process, .Random, .Scheduler]
    deps: [
        Dep { name: "pager", source: .Git { url: "file://$work/library", rev: "$rev" }, caps: [] }
        Dep { name: "http", source: .Blood, caps: [.Clock, .Fs, .Net, .Process, .Random, .Scheduler] }
    ]
    grants: [
        Grant { via: ["http", "schedule"], source: .Blood, caps: [.Clock] }
        Grant { via: ["http", "tls"], source: .Blood, caps: [.Fs] }
        Grant { via: ["http", "tls.io"], source: .Blood, caps: [.Fs, .Net] }
    ]
}
MANIFEST

"${clean[@]}" blood --version
"${clean[@]}" blood pkg lock
"${clean[@]}" blood pkg fetch --offline
"${clean[@]}" blood check --frozen --offline
"${clean[@]}" blood test --engine native --frozen --offline
