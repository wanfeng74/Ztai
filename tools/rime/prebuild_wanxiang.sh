#!/usr/bin/env bash
set -euo pipefail

# Compile the locked Wanxiang Pure data on macOS so devices never deploy YAML.
# Usage: prebuild_wanxiang.sh [rime-deployer] [wanxiang-pure.zip]

repo_root="$(cd "$(dirname "$0")/../.." && pwd)"
deployer="${1:-/tmp/rime-host-prefix/bin/rime_deployer}"
archive="${2:-/tmp/wanxiang-pure-17.2.5.zip}"
expected="797135afdf8b6c1d13256ac85d39cc03169ea38d310805c3ec04535d6c82906d"

test -x "$deployer" || { echo "missing rime_deployer: $deployer" >&2; exit 1; }
if [[ ! -f "$archive" ]]; then
  curl -fL 'https://github.com/amzxyz/rime-wanxiang/releases/download/v17.2.5/rime-wanxiang-pure.zip' -o "$archive"
fi
echo "$expected  $archive" | shasum -a 256 -c -

work_dir="$(mktemp -d /tmp/loliapp-wanxiang.XXXXXX)"
trap 'rm -rf "$work_dir"' EXIT
mkdir -p "$work_dir/shared" "$work_dir/user" "$work_dir/build"
unzip -q "$archive" -d "$work_dir/shared"
cp "$repo_root/rime/source/default.yaml" "$work_dir/shared/default.yaml"
cp "$repo_root/rime/source/loli_wanxiang_pure.schema.yaml" "$work_dir/shared/loli_wanxiang_pure.schema.yaml"
cp "$repo_root/rime/source/loli_wanxiang_t9.schema.yaml" "$work_dir/shared/loli_wanxiang_t9.schema.yaml"
cp "$repo_root/rime/source/custom_phrase.txt" "$work_dir/shared/custom_phrase.txt"

host_lib="$(cd "$(dirname "$deployer")/../lib" && pwd)"
DYLD_LIBRARY_PATH="$host_lib" "$deployer" --build \
  "$work_dir/user" "$work_dir/shared" "$work_dir/build"

runtime="$repo_root/rime/runtime"
mkdir -p "$runtime/shared" "$runtime/build"
for file in default.yaml loli_wanxiang_pure.schema.yaml loli_wanxiang_t9.schema.yaml; do
  cp "$repo_root/rime/source/$file" "$runtime/shared/$file"
done
for file in \
  default.yaml \
  loli_wanxiang_pure.prism.bin loli_wanxiang_pure.schema.yaml \
  loli_wanxiang_t9.prism.bin loli_wanxiang_t9.schema.yaml \
  wanxiang_pure.reverse.bin wanxiang_pure.table.bin; do
  test -s "$work_dir/build/$file" || { echo "missing deployed file: $file" >&2; exit 1; }
  cp "$work_dir/build/$file" "$runtime/build/$file"
done

node "$repo_root/tools/rime/write_runtime_manifest.js"
node "$repo_root/tools/rime/package_runtime.js"
echo "Wanxiang runtime package prebuilt under $repo_root/rime/packages"
