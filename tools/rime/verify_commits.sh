#!/usr/bin/env bash
set -euo pipefail
base=/tmp/loli-rime-host
for d in librime librime/deps/glog librime/deps/googletest librime/deps/leveldb librime/deps/marisa-trie librime/deps/opencc librime/deps/yaml-cpp miniz; do
  printf "%s: %s\n" "$d" "$(git -C "$base/$d" rev-parse HEAD)"
done
