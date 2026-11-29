# Rime input resources

LoliAPP embeds **librime 1.16.1**, distributed under the BSD 3-Clause
License, and **Wanxiang Pinyin Pure 17.2.5**, distributed under
[CC BY 4.0](https://creativecommons.org/licenses/by/4.0/).

This embedded adaptation removes the desktop grammar model and Lua extensions,
keeps Wanxiang Pure's primary dictionary and pinyin algebra, and adds the
project-specific `loli_wanxiang_t9` schema. It must not be represented as the
full desktop Wanxiang Base/Pro distribution.

Static target builds also include Boost.Regex 1.89.0, LevelDB, marisa-trie,
OpenCC, yaml-cpp and miniz 3.1.2. miniz provides the embedded ZIP extraction
used to restore the read-only Rime package into the miniapp data directory.
Their exact locked revisions are recorded in
`dependency-lock.json`; license texts are retained in `rime/licenses`.

Version 1.12.94 uses only the bundled, verified Rime resource package. The
resource-provider interface reserves a future downloaded-package source, but
this release contains no dictionary URL and performs no runtime download.
