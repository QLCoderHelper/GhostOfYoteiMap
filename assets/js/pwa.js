/* PWA 支持：注册 Service Worker、显示离线缓存进度、处理「安装到桌面」。
 * 只在 http(s) 下生效；用 file:// 双击打开时这段代码直接退出，不影响正常使用。
 */
(function () {
  var statusEl = document.getElementById('pwa-status');
  var installBtn = document.getElementById('pwa-install');
  var isHttp = /^https?:$/.test(location.protocol);

  var lineEl = document.getElementById('pwa-line');

  function setStatus(text, ready) {
    if (statusEl) statusEl.textContent = text;
    if (lineEl) lineEl.classList.toggle('is-ready', !!ready);
  }

  if (!isHttp) {
    // file:// 下没有 Service Worker，页脚那行提示没必要留着
    var line = document.getElementById('pwa-line');
    if (line) line.parentNode.removeChild(line);
    return;
  }

  if (!('serviceWorker' in navigator)) {
    setStatus('此浏览器不支持离线缓存');
    if (installBtn) installBtn.parentNode.removeChild(installBtn);
    return;
  }

  /* ---------- 安装到桌面 ---------- */
  var deferredPrompt = null;
  window.addEventListener('beforeinstallprompt', function (e) {
    e.preventDefault();
    deferredPrompt = e;
    if (installBtn) installBtn.hidden = false;
  });

  if (installBtn) {
    installBtn.addEventListener('click', function () {
      if (!deferredPrompt) return;
      deferredPrompt.prompt();
      deferredPrompt.userChoice.then(function () {
        deferredPrompt = null;
        installBtn.hidden = true;
      });
    });
  }

  window.addEventListener('appinstalled', function () {
    deferredPrompt = null;
    if (installBtn) installBtn.hidden = true;
    setStatus('已添加到桌面', true);
  });

  var standalone = window.matchMedia('(display-mode: standalone)').matches ||
    window.navigator.standalone === true;

  /* ---------- 注册 Service Worker ---------- */
  navigator.serviceWorker.addEventListener('message', function (event) {
    var data = event.data || {};
    if (data.type === 'precache') {
      if (data.total && data.done >= data.total) {
        setStatus('离线缓存就绪 · ' + data.total + ' 项', true);
      } else if (data.total) {
        setStatus('离线缓存 ' + Math.round((data.done / data.total) * 100) + '%');
      }
    } else if (data.type === 'ready') {
      setStatus('可离线使用 · ' + (data.total || 0) + ' 项已缓存', true);
    }
  });

  setStatus('离线缓存准备中…');

  function register() {
    navigator.serviceWorker.register('sw.js').then(function (reg) {
      if (navigator.serviceWorker.controller) {
        setStatus('可离线使用', true);
      }
      // 已经装过就直接问一下缓存规模
      if (reg.active) reg.active.postMessage({ type: 'status' });
      // 新版本接管后刷新一次提示
      navigator.serviceWorker.addEventListener('controllerchange', function () {
        setStatus('可离线使用', true);
      });
    }).catch(function () {
      setStatus('离线缓存未启用');
    });
  }

  // 首次访问时 Service Worker 要连着下载 1517 个文件（1422 块瓦片 + 站点自身），
  // 会和正在看的瓦片抢带宽和 CPU。放到空闲时再开始，最多延后 3 秒。
  function scheduleRegister() {
    if ('requestIdleCallback' in window) {
      window.requestIdleCallback(register, { timeout: 3000 });
    } else {
      setTimeout(register, 2500);
    }
  }

  if (document.readyState === 'complete') scheduleRegister();
  else window.addEventListener('load', scheduleRegister);
})();
