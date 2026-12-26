# 羊蹄山之魂 · 全收集互动地图（离线单机版 + PWA）

![界面预览](preview.png)

把游民星空的《羊蹄山之魂》互动地图打包成完全离线可用的单页应用：地图瓦片、点位数据、分类图标、
Leaflet 运行时全部存放在本地，双击 `index.html` 就能打开，不联网、不起服务器；
同时它也是个 PWA，在本地服务下可以「安装」成独立应用，断网照常使用。

## 使用

三种打开方式，任选其一：

1. **双击 `index.html`**（Chrome / Edge / Safari 均可）——完全离线，不需要服务器，但没有 PWA 安装与离线缓存；
2. **双击 `打开地图.command`**——在本地起一个只读服务（`http://localhost:8000`）并自动打开浏览器，关掉终端窗口即停止。
   这是用 PWA 的方式，收集记录保存也更可靠；
3. 自己起服务：`python3 -m http.server 8000`，然后访问 `http://localhost:8000`。

- 左侧按「地点 / 活动 / 装备 / 收集品 / 服务 / 故事 / 其他」七个分组、三十九个分类筛选点位，
  勾选框即时生效；分组标题也能整组开关
- 搜索框按名称或分类过滤，点结果直接飞到对应点位并展开详情
- 点击地图图标弹出详情：分类、说明文字、线索提供者、更新时间
- 详情里可「标记为已收集」，状态存在浏览器 localStorage（键 `goy-done-v1`），刷新不丢；
  侧栏顶部显示总进度，每个分类和分组后面显示「已收 / 总数」
- 「只看未收集」隐藏已拿到的点位，方便扫图
- 右下角 `＋` / `－` / `⟲`，配合 `+` / `-` / `Esc` 快捷键；滚轮缩放、拖拽平移
- 窄屏（≤900px）下侧栏收进左上角 `☰` 抽屉

## 装成 App（PWA）

`file://` 双击打开时浏览器不给用 Service Worker，所以安装/离线缓存必须通过 `http://localhost` 访问
（`打开地图.command` 已经帮你起好了）。

- **首次打开**会自动把整站塞进 Cache Storage（1517 项、约 10 MB，含 1422 块瓦片）。
  侧栏页脚有一行状态：`离线缓存 42%` → `可离线使用 · 1517 项已缓存`，绿点亮起就表示缓存齐了；
- **安装**：Chrome / Edge 用地址栏右侧的安装图标或「应用 → 安装此站点」，Safari（macOS 14+）用
  「文件 → 添加到程序坞」。装好后从启动台/程序坞打开，是独立窗口、没有地址栏；
  页脚也会出现「添加到桌面」按钮（浏览器允许安装时才显示）；
- **离线**：装好后即使 `python3 -m http.server` 已经关掉、或者完全断网，打开依然是完整地图；
- **更新**：改完内容跑一次 `python3 tools/build_pwa.py`，它会重写 `data/precache.json` 并把新的构建号写进
  `sw.js`；下次联网打开时 Service Worker 自动换新缓存、删掉旧的；
- 想强制重来：浏览器开发者工具 → Application → Storage → Clear site data，或删掉该站点数据。

缓存策略很简单：同源 GET 一律 **cache-first**（命中就直接返回，不碰网络），未命中时回源并顺手补进缓存；
导航请求额外用缓存里的 `index.html` 兜底，所以直接输 `http://localhost:8000/` 也能离线打开。

## 目录结构

```
index.html                 页面入口（双击即可运行）
manifest.webmanifest       PWA 清单（名称、图标、启动方式、快捷方式）
sw.js                      Service Worker：预缓存全站 + cache-first
打开地图.command           一键起本地服务并打开地图（macOS）
preview.png                界面截图
assets/css/app.css         界面样式（深色金褐主题 + 纸白地图底）
assets/js/app.js           地图逻辑
assets/js/pwa.js           PWA 注册、缓存进度、安装按钮（file:// 下自动跳过）
assets/pwa/                应用图标 192 / 512 / maskable / apple-touch
assets/leaflet/            Leaflet 1.9.4 运行时（离线）
assets/icons/              39 个分类的图标，普通态 / 选中态共 78 个 PNG
data/data.js               地图元信息 + 分组分类 + 858 个点位（脚本生成，勿手改）
data/precache.json         预缓存清单（脚本生成，勿手改）
tiles/{z}/{y}_{x}.jpg      地图瓦片，z=8..14，共 1422 块
tiles/missing.txt          缺图索引（4039 行，地图外的空白区域）
tools/build_data.py        重新抓取点位与图标
tools/download_tiles.py    重新下载并校验瓦片
tools/build_pwa.py         重新生成预缓存清单、刷新 sw.js 构建号
```

整个目录约 13 MB，可以直接拷到 U 盘或另一台机器上用。

## 数据来源与重新抓取

数据来自游民星空互动地图接口（源页面 `https://www.gamersky.com/tools/map/goy/`，`gameMapId=127`）：

| 内容 | 接口 |
| --- | --- |
| 地图元信息、分组分类 | `POST https://mapapi.gamersky.com/map/getMap`，body `{"gameMapId":127}` |
| 点位列表 | `POST https://mapapi.gamersky.com/landmark/getLandmarkList`，body `{"gameMapId":127,"catalogIdsSelected":[],"userId":0}` |
| 瓦片 | `https://image.gamersky.com/webimg13/db/game_map/yts/{z}/{y}_{x}.jpg` |

两个接口都只接受 POST；`getMap` 的参数名必须是 `gameMapId`。

游戏更新后再抓一次即可（需要联网）：

```bash
python3 tools/build_data.py       # 刷新 data/data.js 和 78 个图标
python3 tools/download_tiles.py   # 补齐/校验瓦片，可反复运行
python3 tools/build_pwa.py        # 刷新预缓存清单与 SW 构建号
```

瓦片这一侧有两个坑，脚本里已经处理：

- 地图只占整张瓦片画布的一小块不规则区域，取不到的瓦片 CDN 返回的是 **HTTP 200 + 一段
  `AccessDenied` XML（约 250 字节）**，不是 404，所以按 JPEG 魔数 `FF D8` 加文件大小判断有效性；
- CDN 并发一高就会限流，脚本用 `curl --parallel` 分批跑，并做两轮降并发重试，失败时重跑即可。

有效瓦片数：z=8 1 块、z=9 4 块、z=10 10 块、z=11 25 块、z=12 77 块、z=13 276 块、z=14 1029 块，
合计 1422 块。

## 坐标与视角

瓦片是标准 Web 墨卡托 XYZ 切片，整张地图的画布为 `lon [-1.40625, 0] × lat [0, 1.40625]`，
所以 z=10 时正好 4×4 块、z=14 时 64×64 块。点位接口返回的 `x`、`y` 就是经纬度，
直接当作 `[lat, lng]` 交给 Leaflet。

实际有图区域（按 z=13 统计）为 `lon [-1.0547, -0.1758] × lat [0.2197, 1.1425]`，
页面把可视范围限制在这个区间内，最小缩放 10、最大 14、默认 12，
避免缩到整图只有一个小方块、或把视点拖到地图外。

## 缩放与自愈

点位和瓦片都不少，早期版本缩放时偶发「整体卡住」。原因与处置：

- **动画失联导致的假死**：Leaflet 的缩放动画靠「过渡结束」事件收尾。标签页切到后台、系统进入省电模式、
  或运行在把动画冻结的内嵌浏览器里时，这个事件可能永远不来，地图就一直以为自己仍在动画中，
  此后的缩放和拖动全部被忽略。现在 `zoomstart` 后 1 秒若还没结束会自动收尾；也可以在控制台执行
  `GOY.recover()` 手动救回来。
- **投影只在需要时渲染**：858 个图标原本个个带 `drop-shadow`，缩放时要重绘近千层带模糊的图层。
  现在投影只出现在悬停和选中的那个图标上，其余位置保持纯净。
- **瓦片按需加载**：缩放动画过程中不加载新层级的瓦片，动画结束后再补（`updateWhenZooming: false`、`keepBuffer: 2`）。
- 首次访问时离线缓存要抓 1517 个文件，注册时机放到页面空闲后，避免和正在看的瓦片抢带宽。

## 已知限制

- 点位只覆盖游民星空已收录的内容（858 条），不是游戏全部收集品；
- 地图外圈（海面外）是没有瓦片的纯白背景，边缘呈不规则形状；
- `file://` 下没有 Service Worker，也没有「添加到桌面」，用这三种打开方式里的第 2 种才有；
- PWA 的身份绑定在访问地址上，换端口（比如 8000 被占用了）就等于另一个应用，缓存和已装的应用互不相通；
- 若浏览器禁用了本地文件的 localStorage，收集状态只在本次打开期间有效。

## 版权

地图瓦片、点位数据与分类图标版权归游民星空（gamersky.com）及原作者所有。
本目录仅为个人离线查阅存档，请勿用于商业用途或二次分发。
