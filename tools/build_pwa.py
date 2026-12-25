#!/usr/bin/env python3
"""生成 PWA 预缓存清单 data/precache.json。

Service Worker 安装时会读这个清单，把站点用到的全部资源（页面、样式、脚本、
图标、瓦片）一次性塞进 Cache Storage，之后断网也能用。

用法：
    python3 tools/build_pwa.py

点位/瓦片有变化（例如重跑了 build_data.py 或 download_tiles.py）后再跑一次即可。
"""

import hashlib
import json
import os
import re

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))

# 固定要缓存的入口文件（顺序无关，但把首页放前面，安装时先可用）
CORE = [
    "index.html",
    "manifest.webmanifest",
    "assets/css/app.css",
    "assets/js/app.js",
    "assets/js/pwa.js",
    "assets/leaflet/leaflet.css",
    "assets/leaflet/leaflet.js",
    "data/data.js",
    "assets/pwa/icon-192.png",
    "assets/pwa/icon-512.png",
    "assets/pwa/icon-maskable-512.png",
    "assets/pwa/apple-touch-icon.png",
]


def walk(rel_dir, exts):
    """列出目录下的相对路径（用 / 分隔，方便直接当 URL）。"""
    out = []
    base = os.path.join(ROOT, rel_dir)
    for dirpath, _dirnames, filenames in os.walk(base):
        for name in sorted(filenames):
            if not name.lower().endswith(exts):
                continue
            full = os.path.join(dirpath, name)
            rel = os.path.relpath(full, ROOT).replace(os.sep, "/")
            out.append(rel)
    return sorted(out)


def fingerprint(items):
    """按「路径 + 修改时间 + 大小」算一个短哈希，内容变则缓存版本变。"""
    digest = hashlib.sha1()
    for path in items:
        full = os.path.join(ROOT, path)
        try:
            stat = os.stat(full)
        except OSError:
            continue
        digest.update(f"{path}|{int(stat.st_mtime)}|{stat.st_size}\n".encode("utf-8"))
    return digest.hexdigest()[:10]


def main():
    items = []
    seen = set()

    def add(path):
        if path in seen:
            return
        seen.add(path)
        items.append(path)

    for p in CORE:
        if not os.path.exists(os.path.join(ROOT, p)):
            print("缺少文件，跳过：", p)
            continue
        add(p)

    for p in walk("assets/leaflet/images", (".png", ".svg")):
        add(p)
    for p in walk("assets/icons", (".png",)):
        add(p)
    for p in walk("tiles", (".jpg",)):
        add(p)

    out = os.path.join(ROOT, "data", "precache.json")
    with open(out, "w", encoding="utf-8") as fh:
        json.dump(items, fh, ensure_ascii=False, indent=0)
        fh.write("\n")

    build = fingerprint(items)
    sw_path = os.path.join(ROOT, "sw.js")
    with open(sw_path, encoding="utf-8") as fh:
        sw = fh.read()
    sw_new = re.sub(r"const BUILD = '[^']*';", f"const BUILD = '{build}';", sw, count=1)
    if sw_new != sw:
        with open(sw_path, "w", encoding="utf-8") as fh:
            fh.write(sw_new)
        print("已更新 sw.js 缓存版本：", build)

    size = sum(
        os.path.getsize(os.path.join(ROOT, p))
        for p in items
        if os.path.exists(os.path.join(ROOT, p))
    )
    print(f"已写入 {os.path.relpath(out, ROOT)}：{len(items)} 项，约 {size / 1048576:.1f} MB")


if __name__ == "__main__":
    main()
