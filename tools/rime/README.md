# LoliAPP Rime build

The input engine is pinned by `rime/dependency-lock.json` to librime 1.16.1,
Boost 1.89.0 and Wanxiang Pinyin Pure 17.2.5. No grammar model or Lua plugin is
included. X7 and S6 receive only host-prebuilt schemas and dictionaries.

Build the native dependencies into isolated prefixes:

```sh
tools/rime/build_rime_deps.sh host /tmp/loli-rime-host /tmp/rime-host-prefix
tools/rime/build_rime_deps.sh x7 /tmp/loli-rime-x7 /tmp/rime-x7-prefix
tools/rime/build_rime_deps.sh s6 /tmp/loli-rime-s6 /tmp/rime-s6-prefix
```

Prebuild the schemes with the host deployer:

```sh
tools/rime/prebuild_wanxiang.sh /tmp/rime-host-prefix/bin/rime_deployer \
  /tmp/wanxiang-pure-17.2.5.zip
```

Then pass the matching target prefix to the bridge build as
`-DRIME_DEPS_ROOT=/tmp/rime-x7-prefix` or
`-DRIME_DEPS_ROOT=/tmp/rime-s6-prefix`. The prebuild step creates a
deterministic package under `rime/packages` and a bootstrap descriptor at
`rime/package.json`. The AMR packaging patch copies only that archive,
descriptor, third-party notices and complete license texts before the manifest
is hashed. At runtime the native bridge validates and extracts the package
into `/userdisk/loliapp/rime/resources`; librime never opens loose dictionary
files from the miniapp slot.
