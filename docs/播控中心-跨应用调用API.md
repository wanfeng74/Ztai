# LoliAPP 桌面播控中心 · 跨应用调用公开 API（v1）

LoliAPP（appid `8001687764241341`，尾1）桌面第三页的播控中心（音乐/音频播放引擎，随桌面常驻后台）开放给笔上任意 miniapp 调用。

- **写入（控制/点歌）**：本机 HTTP `127.0.0.1:18090/mc`，即答即回，**无需 Shell / Datas 权限**
- **读取（状态/队列）**：同端点 `state`/`queue` 动作回实时值；或 1808x 静态 `/@file/` 拉落盘快照
- **兜底**：18090 不可用时走 `mc_ext_pending` 文件通道（需 Shell，见 §5）
- **提示**：外部点歌成功后 LoliAPP 灵动岛会**跨应用置顶**显示「播控中心 · 已接收播放：\<歌名\>」

要求 LoliAPP ≥ **v2.0.34**。协议动作与 LoliAPP 内部 `music_command` 事件（歌单抽屉同款）完全同面。

## 0. 前置条件

笔上已安装并**至少启动过一次** LoliAPP（桌面页存活即引擎存活；LoliAPP 后台也不停）。健康检查：

```
GET http://127.0.0.1:18090/ping     → 200 {"ok":1,...}
```

18090 是 LoliAPP 自研 jsapi HttpServer（动态服务，支持 POST 与即答）；若连不上（旧固件/服务未起），控制命令走 §5 文件兜底。

## 1. 控制命令（HTTP /mc）

载荷三形态，任选其一：

**GET + data（小载荷）**

```
GET http://127.0.0.1:18090/mc?data=<urlencoded JSON>
```

**POST + JSON body（大歌单推荐；原生侧 body 上限 1MB，URL 含在 16KB 请求头上限内）**

```
POST http://127.0.0.1:18090/mc
Content-Type: application/json

{"action":"play_list","list":[ ...歌曲数组... ]}
```

**GET + cmd 简写（curl 友好）**

```sh
curl "http://127.0.0.1:18090/mc?cmd=next"
curl "http://127.0.0.1:18090/mc?cmd=seek&position=30000"
curl "http://127.0.0.1:18090/mc?cmd=jump&index=2"
```

命令响应（即答，不挂起）：

```json
{ "ok": 1, "accepted": "next" }
```

错误：`400 {"ok":0,"error":"bad_json"|"no_action"|"unknown_action"}`。

### 动作表

| action | 参数 | 语义 |
| --- | --- | --- |
| `play_song` | `song` | 播一首（已在队列则跳到该首，否则入队尾并播） |
| `play_list` | `list` | 整单替换队列，从头播 |
| `play_list_at` | `list`, `index` | 整单替换队列，从 index 播（越界钳位） |
| `toggle` | | 播放/暂停 |
| `next` / `prev` | | 上/下一首（随机模式按随机走） |
| `toggle_mode` | | 顺序 → 单曲 → 随机 循环 |
| `vol_up` / `vol_down` | | 音量 ±0.1（0–2） |
| `set_volume` | `value` | 音量绝对值（钳 0–2，0.1 步进） |
| `cycle_speed` | | 倍速循环 1.0/1.25/1.5/2.0/0.75 |
| `set_speed` | `value` | 倍速绝对值（钳 0.5–3） |
| `seek` | `position` | 进度跳转（毫秒） |
| `jump` | `index` | 跳到队列第 index 首（越界忽略） |
| `remove_queue_item` | `index` | 删队列项（删当前首自动续播） |
| `clear_queue` | | 清空队列并停止 |

### 歌曲条目结构（与 LoliAPP 歌单同构）

```jsonc
// 在线（QQ 音乐源，默认）：走 LoliAPP 上游取播放链接
{ "song_mid": "002bSWWb2vC8Kv", "title": "歌名", "singer_text": "歌手",
  "cover": "https://...", "duration_ms": 240000 }
// 网易云源：sourceType/platform 任一为 netease
{ "song_mid": "2057981236", "title": "...", "singer_text": "...", "cover": "...",
  "duration_ms": 240000, "sourceType": "netease" }
// 直链音频：自带 play_url / audio_url
{ "song_mid": "x1", "title": "...", "singer_text": "...", "play_url": "https://..." }
// 本地文件：local_path 必须是绝对路径
{ "song_mid": "local_1", "title": "...", "singer_text": "...", "local_path": "/userdisk/Music/a.mp3" }
// 番茄音频 / bili 本地视频同理由 sourceType 区分（fanqie_audio / bili_video）
```

## 2. 查询状态

```
GET http://127.0.0.1:18090/mc?cmd=state
```

```json
{ "ok": 1, "v": "2.0.34",
  "data": { "playing": true, "paused": false, "position": 42000, "duration": 180000,
            "mode": 2, "modeText": "随机", "volume": 1.0, "speed": 1.0,
            "queueLen": 12, "queueIdx": 3,
            "nowPlaying": { "song_mid": "...", "title": "...", "singer_text": "...",
                            "cover": "...", "quality": "320", "duration": 180000 },
            "ts": 1760123456789 } }
```

读的是组件实时内存值，永远新鲜。`queue` 动作回整张队列：

```
GET http://127.0.0.1:18090/mc?cmd=queue      → { "ok":1, "data": { "queue": [...], "queueIdx": 3, "ts": ... } }
```

## 3. 协议自描述（发现机制）

```
GET http://127.0.0.1:18080/@file//userdisk/loli/datas/mc_api_info.db
```

（18080 被占则 18081-18085 逐个探测；`/@file//` 后是绝对路径，双斜杠非笔误）

```json
{ "api": "loli-mc", "version": 1, "appid": "8001687764241341",
  "http": "http://127.0.0.1:18090/mc", "staticBase": "http://127.0.0.1:18080",
  "stateKey": "desktop_player_state", "queueKey": "desktop_play_queue",
  "songKey": "system_current_song", "pendingKey": "mc_ext_pending",
  "heartbeatKey": "mc_ext_heartbeat", "ts": 1760123456789 }
```

`cat /userdisk/loli/datas/mc_api_info.db` 同内容（有 Shell 时）。

## 4. 静态状态快照（1808x，无 18090 时也可用）

播放状态本来就落盘，经 LoliAPP 静态服务直接可读：

```
GET http://127.0.0.1:18080/@file//userdisk/loli/datas/desktop_player_state.db
GET http://127.0.0.1:18080/@file//userdisk/loli/datas/desktop_play_queue.db
GET http://127.0.0.1:18080/@file//userdisk/loli/datas/system_current_song.db
```

`desktop_player_state` 形如 `{playing, paused, position, duration, mode, volume, speed, nowPlaying}`。注意**落盘有去重键，稳态播放时 position 会滞留在上次状态变化处**——要新鲜进度用 `/mc state`，文件快照适合开机恢复、桌面小组件等低频场景。

## 5. 文件兜底通道（18090 不可用时，需 Shell）

命令写入（Shell printf 直写，LoliAPP 桌面 ~1.8s 轮询消费后自动清空）：

```sh
printf '%s' '{"ts":1760123456789,"data":{"action":"next"}}' > /userdisk/loli/datas/mc_ext_pending.db
# 扁平形态也认：{"ts":...,"action":"next"}
```

- `ts` 为毫秒时间戳：**30s 前的过期请求不响应**（应用不在时积压的），同 ts 不重放
- 命令即发即忘，无回执；结果靠 §2/§4 读
- 存活探测：`mc_ext_heartbeat` 键 10s 一跳（`cat /userdisk/loli/datas/mc_ext_heartbeat.db`，`ts` 新鲜 = 桌面页后台存活，兜底通道可用）

## 实现备注

- 播放引擎=LoliAPP 桌面页 musicMixin（原生 `Video.playAudio`），`/mc` 命令经 `handleMusicCommand` 分发，与 LoliAPP 歌单抽屉、应用内 `music_command` 事件同一协议面——内部外部行为天然一致。
- 18090 服务与软键盘 `/kb` 同进程（`startKbHttpServer` 自愈拉起）；`/mc` 与 `/kb` 的区别：命令即答即回，不占用长轮询挂起位。
- 点歌成功经 `pushDesktopNotification`（`_mergeKey: mc_ext_play`）弹灵动岛，连续调用合并计数不刷屏；纯控制动作（next/音量等）不弹。
- 外部点歌与 LoliMedia（尾9）自身播放互不相干：本 API 操作的是 LoliAPP 的队列与原生音频通道。
