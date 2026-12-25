#!/bin/bash
# 双击本文件即可在本地起一个只读服务并打开地图（关闭终端窗口即停止服务）。
# 固定优先用 8000 端口：PWA 的离线缓存和「添加到桌面」都绑定在这个地址上，换端口会变成另一个应用。
cd "$(dirname "$0")" || exit 1

PORT=8000
URL="http://localhost:$PORT/index.html"

# 已经有一个实例在跑？直接打开它，避免起第二个服务、也避免换端口。
if curl -s -m 1 -o /dev/null "http://127.0.0.1:$PORT/index.html"; then
  echo "服务已在运行：$URL"
  open "$URL"
  exit 0
fi

# 端口被别的程序占了就顺延，顺延时提示一下（离线缓存会变成独立的一份）。
while lsof -nP -iTCP:$PORT -sTCP:LISTEN >/dev/null 2>&1; do
  PORT=$((PORT + 1))
  URL="http://localhost:$PORT/index.html"
  echo "8000 端口被占用，改用 $PORT（该地址的离线缓存与已安装的应用互相独立）。"
done

if ! command -v python3 >/dev/null 2>&1; then
  echo "没有找到 python3。"
  echo "可以直接双击同目录下的 index.html 打开地图，效果相同（但没有 PWA 安装与离线缓存）。"
  read -r -p "按回车关闭本窗口…" _
  exit 1
fi

echo "羊蹄山之魂 · 互动地图（离线版）"
echo "地址：$URL"
echo "浏览器菜单里可以「安装」/「添加到程序坞」，装好之后断网也能用。"
echo "关闭本窗口或按 Control-C 即可停止服务。"
echo

( sleep 1; open "$URL" ) &
exec python3 -m http.server "$PORT" --bind 127.0.0.1
