#!/bin/bash
# Mach in the background (macOS): start | stop | restart | status | logs | install | uninstall
#   start/stop           one background process, gone after logout or restart
#   install/uninstall    a LaunchAgent of this user, started at login and after a crash
# Paths follow this file, node comes from the PATH, folder and port from config/local.json or DESK_FM_HOME / DESK_PORT.
set -u
APP="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
VAR="$APP/var"
PID="$VAR/mach.pid"
LOG="$VAR/mach.log"
LABEL=local.mach-workbench
AGENT="$HOME/Library/LaunchAgents/$LABEL.plist"
DOMAIN="gui/$(id -u)"

[ "$(uname)" = Darwin ] || { echo "ctl.sh 只在 macOS 上验证过；其他系统请直接运行 node server.mjs" >&2; exit 1; }
NODE="$(command -v node)" || { echo "PATH 中找不到 node" >&2; exit 1; }
# one place decides about folder and port: lib/setup.mjs and server.mjs
read_config() {
  "$NODE" --input-type=module -e '
    const { makeConfig } = await import(process.argv[1] + "/server.mjs"), { homeProblem } = await import(process.argv[1] + "/lib/setup.mjs");
    const c = makeConfig(), p = homeProblem(c.fmHome, c.fmRoot);
    if (p) { console.error(p); process.exit(1); }
    console.log(c.port + "\n" + c.fmHome);' "$APP"
}
CONFIG="$(read_config 2>/dev/null)"
PORT="$(printf '%s\n' "$CONFIG" | sed -n 1p)"; PORT="${PORT:-${DESK_PORT:-18924}}"
FM="$(printf '%s\n' "$CONFIG" | sed -n 2p)"
URL="http://127.0.0.1:$PORT"

running() { [ -f "$PID" ] && kill -0 "$(cat "$PID")" 2>/dev/null && ps -p "$(cat "$PID")" -o command= | grep -qF "$APP/server.mjs"; }
loaded() { launchctl print "$DOMAIN/$LABEL" >/dev/null 2>&1; }
taken() { lsof -nP -iTCP:"$PORT" -sTCP:LISTEN >/dev/null 2>&1; }
ready() { for _ in 1 2 3 4 5 6 7 8 9 10 11 12; do sleep 0.5; curl -s -o /dev/null --max-time 2 "$URL/api/session" && return 0; done; return 1; }
need() { [ -n "$FM" ] || { read_config >/dev/null; exit 1; }; mkdir -p "$VAR"; chmod 700 "$VAR"; }
xml() { printf '%s' "$1" | sed -e 's/&/\&amp;/g' -e 's/</\&lt;/g' -e 's/>/\&gt;/g'; }

case "${1:-status}" in
  start)
    need
    if loaded; then launchctl kickstart "$DOMAIN/$LABEL" >/dev/null 2>&1; ready && { echo "已在运行（开机启动）：$URL"; exit 0; }; echo "启动失败，见 $LOG" >&2; exit 1; fi
    if running; then echo "已在运行：$URL"; exit 0; fi
    if taken; then echo "端口 $PORT 已被其他程序占用，未启动" >&2; exit 1; fi
    # a session of its own, so closing the terminal does not stop it
    DESK_FM_HOME="$FM" DESK_PORT="$PORT" nohup /usr/bin/perl -MPOSIX -e 'POSIX::setsid(); exec @ARGV or die "exec: $!"' \
      "$NODE" "$APP/server.mjs" >>"$LOG" 2>&1 </dev/null &
    echo $! > "$PID"
    ready && { echo "已启动：$URL"; exit 0; }
    echo "启动失败，见 $LOG" >&2; exit 1 ;;
  stop)
    if loaded; then echo "已设为开机启动，请使用 bin/ctl.sh uninstall 或 restart" >&2; exit 1; fi
    if running; then kill "$(cat "$PID")"; rm -f "$PID"; echo "已停止"; else rm -f "$PID"; echo "没有在运行"; fi ;;
  restart)
    if loaded; then launchctl kickstart -k "$DOMAIN/$LABEL" && ready && { echo "已重新启动：$URL"; exit 0; }; echo "重新启动失败，见 $LOG" >&2; exit 1; fi
    "$0" stop; sleep 0.5; "$0" start ;;
  status)
    if loaded; then echo "开机启动：已设置"; fi
    if running || { loaded && taken; }; then echo "运行中：$URL"; else echo "没有在运行"; fi ;;
  logs) tail -n 50 "$LOG" ;;
  install)
    need
    if loaded; then echo "已设为开机启动：$URL"; exit 0; fi
    if running; then "$0" stop; sleep 0.5; fi
    if taken; then echo "端口 $PORT 已被其他程序占用，未设置" >&2; exit 1; fi
    mkdir -p "$HOME/Library/LaunchAgents"
    cat > "$AGENT" <<PLIST
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
  <key>Label</key><string>$LABEL</string>
  <key>ProgramArguments</key><array><string>$(xml "$NODE")</string><string>$(xml "$APP/server.mjs")</string></array>
  <key>EnvironmentVariables</key><dict>
    <key>PATH</key><string>$(xml "$PATH")</string>
    <key>DESK_FM_HOME</key><string>$(xml "$FM")</string>
    <key>DESK_PORT</key><string>$PORT</string>
  </dict>
  <key>WorkingDirectory</key><string>$(xml "$APP")</string>
  <key>RunAtLoad</key><true/>
  <key>KeepAlive</key><true/>
  <key>ThrottleInterval</key><integer>10</integer>
  <key>ProcessType</key><string>Background</string>
  <key>StandardOutPath</key><string>$(xml "$LOG")</string>
  <key>StandardErrorPath</key><string>$(xml "$LOG")</string>
</dict></plist>
PLIST
    plutil -lint "$AGENT" >/dev/null && launchctl bootstrap "$DOMAIN" "$AGENT" || { rm -f "$AGENT"; echo "设置失败，未留下任何文件" >&2; exit 1; }
    ready && { echo "已设为开机启动：$URL（取消：bin/ctl.sh uninstall）"; exit 0; }
    echo "已设置，但尚未响应，见 $LOG" >&2; exit 1 ;;
  uninstall)
    if loaded; then launchctl bootout "$DOMAIN/$LABEL" || { echo "取消失败" >&2; exit 1; }; fi
    rm -f "$AGENT"; echo "已取消开机启动，服务已停止" ;;
  *) echo "用法：bin/ctl.sh start|stop|restart|status|logs|install|uninstall" >&2; exit 2 ;;
esac
