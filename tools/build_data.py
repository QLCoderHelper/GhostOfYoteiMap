#!/usr/bin/env python3
"""从游民星空互动地图接口抓取《羊蹄山之魂》地图数据，生成离线页面用的 data/data.js 与图标。

数据来源：
  POST https://mapapi.gamersky.com/map/getMap            {"gameMapId": 127}
  POST https://mapapi.gamersky.com/landmark/getLandmarkList
       {"gameMapId": 127, "catalogIdsSelected": [], "userId": 0}

生成物：
  data/data.js                 浏览器直接 <script> 引入，避免 file:// 下的 fetch 限制
  assets/icons/{catalogId}.png 分类图标（普通态与选中态）
"""
import json
import os
import urllib.request

API = "https://mapapi.gamersky.com"
GAME_MAP_ID = 127
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
HEADERS = {
    "User-Agent": "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 "
                  "(KHTML, like Gecko) Chrome/120.0 Safari/537.36",
    "Content-Type": "application/json",
    "Referer": "https://www.gamersky.com/tools/map/goy/",
}


def post(path, payload):
    req = urllib.request.Request(API + path, data=json.dumps(payload).encode(),
                                 headers=HEADERS, method="POST")
    with urllib.request.urlopen(req, timeout=30) as r:
        return json.loads(r.read().decode())


def download(url, dest):
    if os.path.exists(dest) and os.path.getsize(dest) > 100:
        return
    req = urllib.request.Request(url, headers={"User-Agent": HEADERS["User-Agent"],
                                               "Referer": "https://www.gamersky.com/"})
    with urllib.request.urlopen(req, timeout=30) as r:
        data = r.read()
    os.makedirs(os.path.dirname(dest), exist_ok=True)
    with open(dest, "wb") as f:
        f.write(data)


def main():
    map_data = post("/map/getMap", {"gameMapId": GAME_MAP_ID})["map"]
    landmarks = post("/landmark/getLandmarkList",
                     {"gameMapId": GAME_MAP_ID, "catalogIdsSelected": [], "userId": 0})["landmarks"]

    groups = []
    for group in map_data["landmarkCatalogGroups"]:
        catalogs = []
        for c in group["landmarkCatalogs"]:
            download(c["iconUrl"], os.path.join(ROOT, "assets/icons", f"{c['id']}.png"))
            download(c["iconSelectedUrl"], os.path.join(ROOT, "assets/icons", f"{c['id']}_sel.png"))
            catalogs.append({
                "id": c["id"],
                "name": c["name"],
                "icon": f"assets/icons/{c['id']}.png",
                "iconSelected": f"assets/icons/{c['id']}_sel.png",
                "count": c.get("landmarksCount") or 0,
                "defaultIntro": c.get("defaultIntro") or "",
            })
        groups.append({"name": group.get("groupName") or "其他", "catalogs": catalogs})

    slim = []
    for l in sorted(landmarks, key=lambda i: (i["landmarkCatalogId"], i["name"])):
        slim.append({
            "id": l["id"],
            "name": l["name"],
            "cat": l["landmarkCatalogId"],
            "group": l["landmarkCatalogGroupName"],
            "catName": l["landmarkCatalogName"],
            "x": round(l["x"], 6),
            "y": round(l["y"], 6),
            "desc": l.get("description") or "",
            "by": l.get("createUserName") or l.get("updateUserName") or "",
            "updated": (l.get("updateTime") or "")[:10],
        })

    meta = {
        "title": map_data["name"],
        "region": map_data["regionName"],
        "description": map_data["description"],
        "tileRoot": "tiles/{z}/{y}_{x}.jpg",
        "tileZoomMin": int(map_data["mapTileZoomMin"]),
        "tileZoomMax": int(map_data["mapTileZoomMax"]),
        "defaultZoom": map_data["mapDefaultZoom"],
        "defaultX": map_data["mapDefaultPositionX"],
        "defaultY": map_data["mapDefaultPositionY"],
        "iconSize": map_data.get("defaultIconSize") or 32,
        "fillColor": map_data.get("fillColor"),
        "nameColor": map_data.get("landmarkNameColor"),
        "nameBgColor": map_data.get("landmarkNameBackgroundColor"),
        "source": "https://www.gamersky.com/tools/map/goy/",
        "updated": (map_data.get("updateTime") or "")[:10],
    }

    payload = {"meta": meta, "groups": groups, "landmarks": slim}
    os.makedirs(os.path.join(ROOT, "data"), exist_ok=True)
    with open(os.path.join(ROOT, "data", "data.js"), "w", encoding="utf-8") as f:
        f.write("/* 由 tools/build_data.py 生成，请勿手工编辑 */\n")
        f.write("window.GOY_DATA = ")
        json.dump(payload, f, ensure_ascii=False, separators=(",", ":"))
        f.write(";\n")
    print(f"分组 {len(groups)}，分类 {sum(len(g['catalogs']) for g in groups)}，点位 {len(slim)}")


if __name__ == "__main__":
    main()
