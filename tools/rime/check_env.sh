#!/usr/bin/env bash
echo "=== 工具检查 ==="
for t in git cmake ninja curl shasum tar gcc g++ make; do
  if command -v $t >/dev/null 2>&1; then echo "$t OK"; else echo "$t MISSING"; fi
done
echo "=== 交叉工具链 ==="
if [ -x /mnt/d/Doc/youdao/Toolchains/aarch64/bin/aarch64-buildroot-linux-gnu-g++ ]; then echo "x7 toolchain OK"; else echo "x7 toolchain MISSING"; fi
if [ -x /mnt/d/Doc/youdao/Toolchains/armv7/bin/arm-unknown-linux-gnueabihf-g++ ]; then echo "s6 toolchain OK"; else echo "s6 toolchain MISSING"; fi
echo "=== 版本 ==="
cmake --version 2>/dev/null | head -1
ninja --version 2>/dev/null || echo "ninja MISSING"
gcc --version 2>/dev/null | head -1
