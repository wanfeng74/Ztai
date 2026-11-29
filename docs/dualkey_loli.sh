#!/bin/sh
# LoliAPP 双键截屏守护（v2.0.54）
# 逻辑源自设备实测定案的 /data/dualkey_final.sh（文档 /data/dualkey_screenshot.md）：
#   evtest --grab 独占 HOME 与 POWER，H/P/C 状态机识别双键同按；单键还原走系统命令：
#   HOME -> miniapp_cli start 桌面应用 / POWER -> hal-screen switch 息亮屏切换。
# v2.0.45 新增长按 HOME：curl 18090 /mt 通知桌面页亮简易多任务页。
# v2.0.47：①长按 1.2s 到点立即亮（按下即起看门狗）；②版本门卫按 /data/loli_dualkey.ver 顶旧版。
# v2.0.61 相机前台双键拍照：/data/loli_cam_fg=1（相机页 onShow 写、退出清零）时
# 双键只写 /data/loli_cam_shot 触发文件，由相机页轮询消费走原生拍照；否则照旧全局截图。
# v2.0.54 双设备兼容：不再写死 event 号——按 KEY_HOME(102)/KEY_POWER(116) capability +
# 设备名自动探测（x7 event2=gpio-keys 有 102；x7p event3=gpio-keys 有 102、event2=led_control
# 是扫描压感触头被误 grab 致死；x7p event4=sitronix_ts_spi 也报 KEY_POWER 但排除防死触摸）。
# 找不到匹配设备时静默退出（不出事），日志落 /data/keylog/loli_dualkey.log。
# v2.0.73 修复（2026-10-25 真机）：本守护由应用进程 setsid 拉起，会连同宿主已监听
# 的 fd（桌面页 HttpServer 18090 等）一起继承。宿主重启后老回调消失，守护却仍攥着
# 监听套接字：新连接只进内核队列无人应答（实测 recv-q 9、桌面 startfail 连续 12 次、
# 相册/键盘 HTTP 通道全堵）。启动即枚举 /proc/$$/fd 关掉全部继承 fd（实测落在 fd 86，固定 3..63 关不到），只留 0/1/2。
for f in /proc/$$/fd/*; do
  n=${f##*/}
  case "$n" in ""|0|1|2) continue;; esac
  # fd 10 是 shell 正在读的脚本自身——关了 shell 立即死（v56 教训）
  t=$(readlink "$f" 2>/dev/null)
  case "$t" in "$0"|/data/loli_dualkey.sh) continue;; esac
  eval "exec $n>&-" 2>/dev/null
done
unset n t f
VER=57
VERF=/data/loli_dualkey.ver
PIDF=/data/loli_dualkey.pid
if [ -f "$PIDF" ]; then
  OP=$(cat "$PIDF" 2>/dev/null)
  if [ -n "$OP" ] && grep -q 'loli_dualke[y]' "/proc/$OP/cmdline" 2>/dev/null; then
    if [ "$(cat "$VERF" 2>/dev/null)" = "$VER" ]; then exit 0; fi
    kill -9 "$OP" 2>/dev/null
    sleep 0.2
  fi
  rm -f "$PIDF"
fi
echo "$VER" > "$VERF"
pkill -f 'dualkey_final.sh' 2>/dev/null
pkill -f 'dualkey_test.sh' 2>/dev/null
pkill -9 -f 'evtest --grab' 2>/dev/null
mkdir -p /userdisk/Pictures /data/keylog
LOG=/data/keylog/loli_dualkey.log
FIFO=/data/keylog/loli.fifo
DESK=8080222437664451
HOLDF=/data/loli_dk_hold
H=0
P=0
C=0
HP=0
HR=0
WP=0
[ -p "$FIFO" ] || mkfifo "$FIFO"
: > "$LOG"
echo $$ > "$PIDF"
E1=
E2=

# v2.0.54：按 capability 探测 HOME/POWER 所在的 event 节点
# 返回匹配 event 路径，找不到返回空
find_dev_by_key() {
  key="$1"; name_pat="$2"
  for ev in /dev/input/event*; do
    info=$(timeout 0.2 evtest "$ev" 2>/dev/null | head -12)
    echo "$info" | grep -q "$name_pat" || continue
    echo "$info" | grep -q "Event code $key " || continue
    echo "$ev"; return 0
  done
  return 1
}

HDEV=$(find_dev_by_key 102 'gpio-keys')
PDEV=$(find_dev_by_key 116 'pwrkey')
[ -z "$HDEV" ] && HDEV=$(find_dev_by_key 102 'keys')
[ -z "$PDEV" ] && PDEV=$(find_dev_by_key 116 'pwrkey')
if [ -z "$HDEV" ] || [ -z "$PDEV" ]; then
  echo "$(date +%m%d_%H%M%S) no-home-or-power-dev" >> "$LOG"
  rm -f "$PIDF" "$VERF"
  exit 1
fi
echo "$(date +%m%d_%H%M%S) home=$HDEV power=$PDEV" >> "$LOG"

cleanup() {
  [ -n "$E1" ] && kill -9 $E1 2>/dev/null
  [ -n "$E2" ] && kill -9 $E2 2>/dev/null
  [ "$WP" != 0 ] && kill -9 $WP 2>/dev/null
  echo up > "$HOLDF" 2>/dev/null
  rm -f "$PIDF"
}
trap cleanup EXIT
evtest --grab "$HDEV" > "$FIFO" 2>/dev/null &
E1=$!
evtest --grab "$PDEV" > "$FIFO" 2>/dev/null &
E2=$!
while read line; do
  case $line in
    *code*102*value*[12]*)
      if [ $H = 0 ]; then HP=$(date +%s%N 2>/dev/null); [ -z "$HP" ] && HP=$(date +%s)000000000; HR=0
        echo down > "$HOLDF"
        ( sleep 1.2
          if [ "$(cat "$HOLDF" 2>/dev/null)" = down ]; then
            echo fired > "$HOLDF"
            curl -s -m 2 "http://127.0.0.1:18090/mt" </dev/null >> "$LOG" 2>&1 &
          fi
        ) </dev/null >/dev/null 2>&1 &
        WP=$!
      fi
      H=1 ;;
    *code*116*value*1*) P=1 ;;
    *code*102*value*0*)
      if [ $H = 1 ]; then
        if [ "$WP" != 0 ]; then kill -9 "$WP" 2>/dev/null; WP=0; fi
        HOLD=$(cat "$HOLDF" 2>/dev/null)
        echo up > "$HOLDF"
        NOW=$(date +%s%N 2>/dev/null); [ -z "$NOW" ] && NOW=$(date +%s)000000000
        if [ "$HOLD" = fired ] || [ $HR = 1 ]; then
          :
        elif [ $C = 0 ] && [ $((NOW - HP)) -ge 1200000000 ]; then
          curl -s -m 2 "http://127.0.0.1:18090/mt" </dev/null >> "$LOG" 2>&1 &
          HR=1
        elif [ $C = 0 ]; then
          miniapp_cli start $DESK >> "$LOG" 2>&1
        fi
      fi
      H=0; [ $P = 0 ] && C=0 ;;
    *code*116*value*0*)
      [ $C = 0 ] && hal-screen switch >> "$LOG" 2>&1
      P=0; [ $H = 0 ] && C=0 ;;
  esac
  if [ $H = 1 ] && [ $P = 1 ] && [ $C = 0 ]; then
    C=1
    if [ "$WP" != 0 ]; then kill -9 "$WP" 2>/dev/null; WP=0; fi
    echo up > "$HOLDF"
    # v2.0.61：相机页前台 → 写触发文件由相机页自己拍照；否则全局截图
    if [ "$(cat /data/loli_cam_fg 2>/dev/null)" = 1 ]; then
      echo 1 > /data/loli_cam_shot
    else
      SHOT=/userdisk/Pictures/shot_$(date +%Y%m%d_%H%M%S)_001.png
      miniapp_cli capture "$SHOT" >> "$LOG" 2>&1
      [ -f "$SHOT" ] && curl -s -m 3 "http://127.0.0.1:18090/shot?p=$SHOT" </dev/null >> "$LOG" 2>&1 &
    fi
  fi
done < "$FIFO"
