#!/usr/bin/env bash
set -euo pipefail
base=/home/loliyc/rime-build
mkdir -p "$base"
rm -rf "$base/loli-rime-host"
mkdir -p "$base/loli-rime-host"
cp -r /mnt/c/Users/loliyc/rime-src/librime "$base/loli-rime-host/librime"
cp -r /mnt/c/Users/loliyc/rime-src/miniz "$base/loli-rime-host/miniz"
cp /mnt/c/Users/loliyc/rime-src/boost_1_89_0.tar.gz "$base/loli-rime-host/boost_1_89_0.tar.gz"
cd "$base/loli-rime-host"
tar -xzf boost_1_89_0.tar.gz
echo "SETUP_DONE"
du -sh librime miniz boost_1_89_0
