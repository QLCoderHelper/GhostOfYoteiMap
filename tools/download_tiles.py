#!/usr/bin/env python3
"""下载游民星空《羊蹄山之魂》互动地图的瓦片到本地 tiles/ 目录。

瓦片服务是标准的 XYZ 切片（Web 墨卡托），文件名格式 {z}/{y}_{x}.jpg。
整张地图只覆盖 lon [-1.40625, 0] × lat [0, 1.40625]，
因此在每个缩放级别都只占一小块瓦片：z=8 时 1×1，z=14 时 64×64。
其中地图实际只占一个不规则岛形区域，缺图的位置 CDN 会返回 HTTP 200 + 一段
AccessDenied XML，所以按 JPEG 魔数校验，无效的记到 tiles/missing.txt。

用法：python3 tools/download_tiles.py        # 已存在的瓦片会自动跳过
"""
import os
import subprocess
import tempfile

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, "tiles")
BASE = "https://image.gamersky.com/webimg13/db/game_map/yts/{z}/{y}_{x}.jpg"
ZMIN, ZMAX = 8, 14
Z10_MIN, Z10_MAX = 508, 511  # 地图在 z=10 时占据的瓦片范围，其余级别按 2 的幂缩放


def tile_range(z):
    if z >= 10:
        scale = 2 ** (z - 10)
        return Z10_MIN * scale, (Z10_MAX + 1) * scale - 1
    div = 2 ** (10 - z)
    return Z10_MIN // div, (Z10_MAX + 1) // div - 1


def is_valid_tile(path):
    try:
        if os.path.getsize(path) < 800:
            return False
        with open(path, "rb") as f:
            return f.read(2) == b"\xff\xd8"
    except OSError:
        return False


def download_batch(jobs, parallel):
    lines = []
    for z, y, x, path in jobs:
        os.makedirs(os.path.dirname(path), exist_ok=True)
        lines.append(f'url = "{BASE.format(z=z, y=y, x=x)}"')
        lines.append(f'output = "{path}"')
    with tempfile.NamedTemporaryFile("w", suffix=".curlrc", delete=False) as f:
        cfg = f.name
        f.write("\n".join(lines) + "\n")
    cmd = ["curl", "-sS", "--fail", "--http1.1", "--parallel", "--parallel-max", str(parallel),
           "--max-time", "60",
           "-H", "User-Agent: Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) "
                 "AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0 Safari/537.36",
           "-H", "Referer: https://www.gamersky.com/tools/map/goy/",
           "-K", cfg]
    subprocess.run(cmd, capture_output=True, text=True)
    os.unlink(cfg)


def main():
    all_tiles = []
    for z in range(ZMIN, ZMAX + 1):
        lo, hi = tile_range(z)
        for y in range(lo, hi + 1):
            for x in range(lo, hi + 1):
                all_tiles.append((z, y, x, os.path.join(OUT, str(z), f"{y}_{x}.jpg")))

    # 清掉上次失败留下的 AccessDenied 文本
    cleaned = 0
    for z, y, x, path in all_tiles:
        if os.path.exists(path) and not is_valid_tile(path):
            os.unlink(path)
            cleaned += 1
    if cleaned:
        print(f"清理无效文件 {cleaned} 个")

    pending = [t for t in all_tiles if not is_valid_tile(t[3])]
    print(f"共 {len(all_tiles)} 块，本机已有 {len(all_tiles) - len(pending)} 块，待下载 {len(pending)} 块")

    # 服务端对不存在的瓦片返回 HTTP 200 + AccessDenied XML，所以只能靠内容判断。
    # 有效瓦片的响应是稳定的，连试两轮即可区分“请求抖动”和“本身没有这块图”。
    for attempt, parallel in enumerate((12, 6), 1):
        if not pending:
            break
        print(f"第 {attempt} 轮下载：{len(pending)} 块，并发 {parallel}")
        download_batch(pending, parallel)
        pending = [t for t in pending if not is_valid_tile(t[3])]
        print(f"  剩余 {len(pending)} 块")

    # 仍未取到的视为地图本身没有这块（海洋空白处），删掉残留的错误响应
    missing = []
    for z, y, x, path in pending:
        if os.path.exists(path):
            os.unlink(path)
        missing.append(f"{z}/{y}_{x}")
    if missing:
        os.makedirs(OUT, exist_ok=True)
        with open(os.path.join(OUT, "missing.txt"), "w", encoding="utf-8") as f:
            f.write("\n".join(missing) + "\n")
    ok = len(all_tiles) - len(pending)
    print(f"完成：{ok}/{len(all_tiles)} 块可用，{len(pending)} 块地图本身无图（已记入 tiles/missing.txt）")


if __name__ == "__main__":
    main()
