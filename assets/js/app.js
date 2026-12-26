/* 羊蹄山之魂 · 离线互动地图
 * 依赖：Leaflet 1.9.4（assets/leaflet）+ data/data.js（tools/build_data.py 生成）
 */
(function () {
  'use strict';

  var DATA = window.GOY_DATA;
  if (!DATA) {
    document.body.innerHTML = '<p style="padding:40px;color:#d6992f">缺少 data/data.js，请先运行 python3 tools/build_data.py</p>';
    return;
  }

  var META = DATA.meta;
  // 瓦片画布覆盖 lon [-1.40625, 0] × lat [0, 1.40625]（Web 墨卡托切片），
  // 实际有图的区域只有中间一块，浏览范围按有效范围收窄，避免飘到大片空白里。
  var MAP_BOUNDS = [[0, -1.40625], [1.40625, 0]];
  var VIEW_BOUNDS = [[0.19, -1.09], [1.17, -0.14]];
  var STORE_DONE = 'goy-done-v1';

  var catalogs = {};
  var catOrder = [];
  DATA.groups.forEach(function (g) {
    g.catalogs.forEach(function (c) {
      c.group = g.name;
      catalogs[c.id] = c;
      catOrder.push(c.id);
    });
  });

  var landmarks = DATA.landmarks.filter(function (l) { return catalogs[l.cat]; });
  landmarks.forEach(function (l) { l.catInfo = catalogs[l.cat]; });

  var state = {
    visible: new Set(catOrder),
    done: new Set(loadDone()),
    onlyUndone: false,
    activeId: null,
    query: ''
  };

  /* ---------------- 存储 ---------------- */
  function loadDone() {
    try {
      var raw = localStorage.getItem(STORE_DONE);
      return raw ? JSON.parse(raw) : [];
    } catch (e) { return []; }
  }
  function saveDone() {
    try { localStorage.setItem(STORE_DONE, JSON.stringify(Array.from(state.done))); } catch (e) {}
  }

  /* ---------------- 地图 ---------------- */
  var map = L.map('map', {
    minZoom: 10,
    maxZoom: META.tileZoomMax,
    zoomControl: false,
    attributionControl: false,
    maxBounds: VIEW_BOUNDS,
    maxBoundsViscosity: 0.9,
    zoomSnap: 0.5,
    fadeAnimation: false,
    // 858 个 divIcon 一起做缩放动画代价很高（弱显卡上会明显掉帧），
    // 交给浏览器在 zoomend 时一次性重排更稳。
    markerZoomAnimation: false,
    zoomDelta: 0.5,
    wheelPxPerZoomLevel: 110,
    worldCopyJump: false,
    preferCanvas: false
  });

  L.tileLayer(META.tileRoot, {
    minZoom: META.tileZoomMin,
    maxZoom: META.tileZoomMax,
    minNativeZoom: META.tileZoomMin,
    maxNativeZoom: META.tileZoomMax,
    tileSize: 256,
    noWrap: true,
    bounds: MAP_BOUNDS,
    keepBuffer: 2,
    // 缩放动画过程中不再加载/解码新层级的瓦片，等 zoomend 再补，
    // 避免一滚轮下去几百张 JPEG 同时解码把主线程顶住。
    updateWhenZooming: false,
    errorTileUrl: 'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7'
  }).addTo(map);

  var homeView = {
    center: [META.defaultY || 0.7, META.defaultX || -0.7],
    zoom: META.defaultZoom || META.tileZoomMin
  };
  map.setView(homeView.center, homeView.zoom);

  /* ---------------- 点位图层 ---------------- */
  var layer = L.layerGroup().addTo(map);
  var markers = {};

  landmarks.forEach(function (lm) {
    var icon = L.divIcon({
      className: 'goy-marker',
      html: '<img src="' + lm.catInfo.icon + '" alt="">',
      iconSize: [30, 30],
      iconAnchor: [15, 15],
      popupAnchor: [0, -14]
    });
    var m = L.marker([lm.y, lm.x], { icon: icon, riseOnHover: true, keyboard: false });
    m.bindTooltip(lm.name, { className: 'marker-tip', direction: 'top', offset: [0, -14], opacity: 1 });
    m.on('click', function () { openDetail(lm, false); });
    lm.marker = m;
    markers[lm.id] = m;
  });

  function isShown(lm) {
    if (!state.visible.has(lm.cat)) return false;
    if (state.onlyUndone && state.done.has(lm.id)) return false;
    return true;
  }

  function refreshMarkers() {
    layer.clearLayers();
    var shown = [];
    landmarks.forEach(function (lm) {
      if (!isShown(lm)) return;
      layer.addLayer(lm.marker);
      shown.push(lm);
    });
    // 重新挂载后需要重新应用“已收集 / 选中”样式
    shown.forEach(paintMarker);
  }

  function paintMarker(lm) {
    var el = lm.marker.getElement();
    if (!el) return;
    el.classList.toggle('is-done', state.done.has(lm.id));
    el.classList.toggle('is-active', state.activeId === lm.id);
  }

  /* ---------------- 侧栏 ---------------- */
  var groupsEl = document.getElementById('groups');
  var groupEls = [];

  function buildSidebar() {
    var frag = document.createDocumentFragment();
    DATA.groups.forEach(function (g, gi) {
      var groupEl = document.createElement('section');
      groupEl.className = 'group';
      groupEls.push(groupEl);

      var head = document.createElement('button');
      head.type = 'button';
      head.className = 'group-head';
      head.innerHTML = '<span class="caret"></span><span class="g-name"></span><span class="g-count"></span>';
      head.querySelector('.g-name').textContent = g.name;
      head.addEventListener('click', function () { groupEl.classList.toggle('collapsed'); });

      var body = document.createElement('div');
      body.className = 'group-body';

      g.catalogs.forEach(function (c) {
        var row = document.createElement('label');
        row.className = 'cat-row';
        row.dataset.cat = c.id;
        row.innerHTML =
          '<input type="checkbox" checked>' +
          '<img src="' + c.icon + '" alt="">' +
          '<span class="c-name"></span>' +
          '<span class="c-num"></span>';
        row.querySelector('.c-name').textContent = c.name;
        var box = row.querySelector('input');
        box.addEventListener('change', function () {
          if (box.checked) state.visible.add(c.id); else state.visible.delete(c.id);
          row.classList.toggle('off', !box.checked);
          refreshMarkers();
        });
        body.appendChild(row);
      });

      groupEl.appendChild(head);
      groupEl.appendChild(body);
      frag.appendChild(groupEl);
    });
    groupsEl.appendChild(frag);
    updateCounts();
  }

  function updateCounts() {
    var doneTotal = 0;
    var total = 0;
    var perCat = {};
    landmarks.forEach(function (lm) {
      perCat[lm.cat] = perCat[lm.cat] || [0, 0];
      perCat[lm.cat][1] += 1;
      total += 1;
      if (state.done.has(lm.id)) {
        perCat[lm.cat][0] += 1;
        doneTotal += 1;
      }
    });

    Object.keys(perCat).forEach(function (id) {
      var row = groupsEl.querySelector('.cat-row[data-cat="' + id + '"]');
      if (!row) return;
      var num = row.querySelector('.c-num');
      var d = perCat[id][0], t = perCat[id][1];
      num.textContent = d ? d + '/' + t : String(t);
      num.classList.toggle('done', d > 0 && d === t);
    });

    DATA.groups.forEach(function (g, gi) {
      var done = 0, sum = 0;
      g.catalogs.forEach(function (c) {
        var v = perCat[c.id] || [0, 0];
        done += v[0]; sum += v[1];
      });
      var groupEl = groupEls[gi];
      if (groupEl) groupEl.querySelector('.g-count').textContent = done + '/' + sum;
    });

    document.getElementById('done-count').textContent = doneTotal;
    document.getElementById('total-count').textContent = total;
    document.getElementById('overall-bar').style.width = (total ? (doneTotal / total * 100) : 0).toFixed(1) + '%';
  }

  /* ---------------- 详情面板 ---------------- */
  var detailEl = document.getElementById('detail');
  var detailIcon = document.getElementById('detail-icon');
  var detailName = document.getElementById('detail-name');
  var detailCat = document.getElementById('detail-cat');
  var detailDesc = document.getElementById('detail-desc');
  var detailMeta = document.getElementById('detail-meta');
  var detailToggle = document.getElementById('detail-toggle');
  var current = null;

  var ALLOWED = { P: 1, BR: 1, DIV: 1, SPAN: 1, B: 1, STRONG: 1, I: 1, EM: 1, U: 1, UL: 1, OL: 1, LI: 1, SMALL: 1, H3: 1, H4: 1 };
  var DROP = { SCRIPT: 1, STYLE: 1, IFRAME: 1, OBJECT: 1, EMBED: 1, LINK: 1, META: 1, IMG: 1, VIDEO: 1, AUDIO: 1 };

  function sanitize(html) {
    var tpl = document.createElement('template');
    tpl.innerHTML = html || '';
    (function walk(node) {
      var kids = Array.prototype.slice.call(node.childNodes);
      kids.forEach(function (child) {
        if (child.nodeType === 1) {
          var tag = child.tagName;
          if (DROP[tag]) { child.remove(); return; }
          if (!ALLOWED[tag]) {
            walk(child);
            while (child.firstChild) node.insertBefore(child.firstChild, child);
            child.remove();
            return;
          }
          Array.prototype.slice.call(child.attributes).forEach(function (a) {
            child.removeAttribute(a.name);
          });
          walk(child);
        } else if (child.nodeType === 8) {
          child.remove();
        }
      });
    })(tpl.content);
    return tpl.innerHTML;
  }

  function openDetail(lm, fromSearch) {
    current = lm;
    state.activeId = lm.id;
    detailIcon.src = lm.catInfo.icon;
    detailIcon.alt = lm.catInfo.name;
    detailName.textContent = lm.name;
    detailCat.textContent = lm.group + ' · ' + lm.catInfo.name;
    var html = sanitize(lm.desc);
    detailDesc.innerHTML = html.trim()
      ? html
      : '<p class="empty-desc">这个点位暂时没有额外说明，直接前往地图位置即可。</p>';
    detailMeta.textContent = (lm.by ? '线索：' + lm.by + ' · ' : '') + (lm.updated ? '更新于 ' + lm.updated : '');
    paintToggle();
    detailEl.hidden = false;

    landmarks.forEach(function (l) {
      var el = l.marker.getElement();
      if (el) el.classList.toggle('is-active', l.id === lm.id);
    });

    if (!fromSearch) {
      keepMarkerVisible(lm);
    } else {
      // 从搜索结果飞过去时，等飞行动画结束再把点位挪出详情面板遮挡区
      map.once('moveend', function () { keepMarkerVisible(lm); });
    }
  }

  function keepMarkerVisible(lm) {
    if (!current || current.id !== lm.id) return;
    var p = map.latLngToContainerPoint([lm.y, lm.x]);
    var size = map.getSize();
    var narrow = window.innerWidth <= 900;
    var safe = narrow
      ? { left: 24, top: 24, right: size.x - 24, bottom: size.y * 0.45 }
      : { left: 24, top: 24, right: size.x - 380, bottom: size.y - 90 };
    if (p.x < safe.left || p.x > safe.right || p.y < safe.top || p.y > safe.bottom) {
      map.panInside([lm.y, lm.x], {
        paddingTopLeft: [safe.left, safe.top],
        paddingBottomRight: [size.x - safe.right, size.y - safe.bottom],
        animate: true
      });
    }
  }

  function paintToggle() {
    if (!current) return;
    var done = state.done.has(current.id);
    detailToggle.textContent = done ? '✓ 已收集' : '标记为已收集';
    detailToggle.title = done ? '点击可取消收集标记' : '标记为已收集';
    detailToggle.classList.toggle('is-done', done);
  }

  function closeDetail() {
    detailEl.hidden = true;
    current = null;
    state.activeId = null;
    landmarks.forEach(function (l) {
      var el = l.marker.getElement();
      if (el) el.classList.remove('is-active');
    });
  }

  detailToggle.addEventListener('click', function () {
    if (!current) return;
    var id = current.id;
    if (state.done.has(id)) state.done.delete(id); else state.done.add(id);
    saveDone();
    paintToggle();
    paintMarker(current);
    updateCounts();
    if (state.onlyUndone) refreshMarkers();
  });

  document.getElementById('detail-close').addEventListener('click', closeDetail);

  /* ---------------- 搜索 ---------------- */
  var searchEl = document.getElementById('search');
  var resultsEl = document.getElementById('search-results');
  var clearEl = document.getElementById('search-clear');

  function renderResults(q) {
    state.query = q;
    var key = q.trim().toLowerCase();
    if (!key) {
      resultsEl.hidden = true;
      resultsEl.innerHTML = '';
      clearEl.hidden = true;
      return;
    }
    clearEl.hidden = false;
    var hits = landmarks.filter(function (lm) {
      return lm.name.toLowerCase().indexOf(key) >= 0 ||
        lm.catInfo.name.toLowerCase().indexOf(key) >= 0;
    }).slice(0, 60);

    resultsEl.innerHTML = '';
    if (!hits.length) {
      var li = document.createElement('li');
      li.className = 'empty';
      li.textContent = '没有匹配的点位';
      resultsEl.appendChild(li);
    } else {
      hits.forEach(function (lm) {
        var li = document.createElement('li');
        li.innerHTML = '<img src="' + lm.catInfo.icon + '" alt=""><span class="sr-name"></span><span class="sr-cat"></span>';
        li.querySelector('.sr-name').textContent = lm.name;
        li.querySelector('.sr-cat').textContent = lm.catInfo.name;
        li.addEventListener('click', function () { pickResult(lm); });
        resultsEl.appendChild(li);
      });
    }
    resultsEl.hidden = false;
  }

  function pickResult(lm) {
    resultsEl.hidden = true;
    clearEl.hidden = false;
    if (!state.visible.has(lm.cat)) {
      state.visible.add(lm.cat);
      var row = groupsEl.querySelector('.cat-row[data-cat="' + lm.cat + '"]');
      if (row) { row.querySelector('input').checked = true; row.classList.remove('off'); }
      refreshMarkers();
    }
    if (window.innerWidth <= 900) document.body.classList.remove('sidebar-open');
    var targetZoom = Math.max(map.getZoom(), 13.5);
    map.flyTo([lm.y, lm.x], targetZoom, { duration: 0.55 });
    // 兜底：若动画没有把我们带到目标（个别环境会冻结动画），直接瞬移过去
    setTimeout(function () {
      if (current !== lm) return;
      if (map._animatingZoom) recoverFromStuckAnim();
      var c = map.getCenter();
      if (Math.abs(c.lat - lm.y) > 0.002 || Math.abs(c.lng - lm.x) > 0.002) {
        map.setView([lm.y, lm.x], targetZoom, { animate: false });
        keepMarkerVisible(lm);
      }
    }, 700);
    openDetail(lm, true);
  }

  searchEl.addEventListener('input', function () { renderResults(searchEl.value); });
  searchEl.addEventListener('keydown', function (e) {
    if (e.key === 'Enter') {
      var first = resultsEl.querySelector('li:not(.empty)');
      if (first) first.click();
    } else if (e.key === 'Escape') {
      searchEl.value = '';
      renderResults('');
    }
  });
  clearEl.addEventListener('click', function () {
    searchEl.value = '';
    renderResults('');
    searchEl.focus();
  });
  document.addEventListener('click', function (e) {
    if (!e.target.closest('.search-wrap')) resultsEl.hidden = true;
  });

  /* ---------------- 顶部操作 ---------------- */
  document.getElementById('btn-all').addEventListener('click', function () {
    state.visible = new Set(catOrder);
    groupsEl.querySelectorAll('.cat-row').forEach(function (row) {
      row.querySelector('input').checked = true;
      row.classList.remove('off');
    });
    refreshMarkers();
  });

  document.getElementById('btn-none').addEventListener('click', function () {
    state.visible.clear();
    groupsEl.querySelectorAll('.cat-row').forEach(function (row) {
      row.querySelector('input').checked = false;
      row.classList.add('off');
    });
    refreshMarkers();
  });

  var onlyUndoneEl = document.getElementById('only-undone');
  onlyUndoneEl.addEventListener('change', function (e) {
    state.onlyUndone = e.target.checked;
    refreshMarkers();
  });
  // 支持 PWA 快捷方式 / 书签参数：?filter=undone 直接进入「只看未收集」
  if (/[?&]filter=undone\b/.test(location.search)) {
    onlyUndoneEl.checked = true;
    state.onlyUndone = true;
  }

  document.getElementById('btn-reset').addEventListener('click', function () {
    if (!state.done.size) return;
    if (!window.confirm('确定清空全部「已收集」记录吗？此操作不可撤销。')) return;
    state.done.clear();
    saveDone();
    paintToggle();
    refreshMarkers();
    updateCounts();
  });

  /* ---------------- 动画自愈 ----------------
   * Leaflet 的缩放动画靠 CSS transition 收尾：transitionend 没来，
   * 它就一直认为"我正在动画中"（_animatingZoom = true），
   * 之后所有缩放、拖动、双击都会被忽略 —— 表现就是"整体卡住"。
   * 后台标签页、省电模式、部分内嵌浏览器（rAF / transition 被冻结）
   * 都会让 transitionend 永远不到。这里加看门狗，超时就替 Leaflet 收尾。
   */
  var zoomGuard = null;
  var panGuard = null;

  function clearGuards() {
    if (zoomGuard) { clearTimeout(zoomGuard); zoomGuard = null; }
    if (panGuard) { clearTimeout(panGuard); panGuard = null; }
  }

  function recoverFromStuckAnim() {
    if (map._animatingZoom) {
      // 调用 Leaflet 自己的"过渡结束"回调，把视图落到目标缩放
      try { map._onZoomTransitionEnd(); } catch (e) {}
    }
    if (map._panAnim && map._panAnim._inProgress) {
      try { map._panAnim._stop(); } catch (e) {}
    }
  }

  map.on('zoomstart', function () {
    if (zoomGuard) clearTimeout(zoomGuard);
    zoomGuard = setTimeout(function () {
      zoomGuard = null;
      if (map._animatingZoom) recoverFromStuckAnim();
    }, 1000);
  });

  map.on('movestart', function () {
    if (panGuard) clearTimeout(panGuard);
    panGuard = setTimeout(function () {
      panGuard = null;
      if (map._panAnim && map._panAnim._inProgress) {
        try { map._panAnim._stop(); } catch (e) {}
      }
    }, 2000);
  });

  map.on('zoomend moveend', clearGuards);

  /* ---------------- 视图控制 ---------------- */
  document.getElementById('zoom-in').addEventListener('click', function () { map.zoomIn(0.5); });
  document.getElementById('zoom-out').addEventListener('click', function () { map.zoomOut(0.5); });
  document.getElementById('zoom-reset').addEventListener('click', function () {
    map.flyTo(homeView.center, homeView.zoom, { duration: 0.5 });
  });

  document.getElementById('sidebar-toggle').addEventListener('click', function () {
    document.body.classList.toggle('sidebar-open');
  });
  // 窄屏点地图空白处收起抽屉
  map.on('click', function () {
    if (document.body.classList.contains('sidebar-open')) document.body.classList.remove('sidebar-open');
  });

  document.addEventListener('keydown', function (e) {
    if (e.target.tagName === 'INPUT') return;
    if (e.key === 'Escape') closeDetail();
    if (e.key === '+' || e.key === '=') map.zoomIn(0.5);
    if (e.key === '-' || e.key === '_') map.zoomOut(0.5);
  });

  function updateMarkerScale() {
    var z = map.getZoom();
    var s = z >= 13 ? 1 : z >= 11 ? 0.82 : z >= 9 ? 0.66 : 0.54;
    document.getElementById('map').style.setProperty('--ms', s);
  }

  map.on('zoomend', function () {
    var el = document.getElementById('hint');
    if (el) el.style.opacity = '0';
    updateMarkerScale();
  });

  /* ---------------- 启动 ---------------- */
  buildSidebar();
  refreshMarkers();
  updateMarkerScale();

  document.getElementById('foot-count').textContent = landmarks.length;
  document.getElementById('foot-date').textContent = META.updated || '—';

  setTimeout(function () {
    var el = document.getElementById('hint');
    if (el) el.style.opacity = '0';
  }, 7000);

  // 便于调试
  window.GOY = { map: map, state: state, landmarks: landmarks, recover: recoverFromStuckAnim };
})();
