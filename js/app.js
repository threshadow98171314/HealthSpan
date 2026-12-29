/* 啟動：導覽、路由、「更多功能」選單（同步狀態、外觀、匯出、教學、鎖定），以及各頁共用的點擊行為 */
(() => {
  'use strict';

  const HS = window.HS;
  const { esc } = HS;
  const ROUTES = [['overview', '總覽'], ['body', '身體'], ['labs', '血液'], ['training', '訓練'], ['sleep', '睡眠'], ['plan', '計畫']];
  const THEMES = [['', '跟隨系統'], ['light', '淺色'], ['dark', '深色']];
  const view = document.getElementById('view');

  // 電腦用上方文字選單，手機用下方圖示選單
  document.querySelectorAll('.nav, .tabs').forEach((n) => {
    n.innerHTML = ROUTES.map(([k, label]) => `<a href="#/${k}" data-route="${k}">${n.classList.contains('tabs') ? HS.icon(k) : ''}<span>${label}</span></a>`).join('');
  });
  document.querySelector('[data-menu]').innerHTML = HS.icon('more');

  const current = () => {
    const k = location.hash.replace(/^#\/?/, '');
    return ROUTES.some(([r]) => r === k) ? k : 'overview';
  };

  function render() {
    const k = current();
    HS.charts.destroyAll();
    view.onclick = null;
    HS.views[k].render(view);
    document.querySelectorAll('[data-route]').forEach((a) => {
      if (a.dataset.route === k) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current');
    });
    document.title = `${HS.views[k].title} · HealthSpan`;
  }

  function openMenu() {
    const now = HS.storedTheme() || '';
    const sync = document.querySelector('.top [data-sync]');
    const sheet = HS.openSheet({
      title: '更多功能',
      body: `
        <p class="sync" data-sync data-state="${esc(sync.dataset.state || 'ok')}">${esc(sync.textContent)}</p>
        <div class="field"><span>外觀</span><div class="seg" role="group" aria-label="外觀">${THEMES.map(([k, label]) => `<button type="button" data-theme-set="${k}" aria-pressed="${k === now}">${label}</button>`).join('')}</div></div>
        <div class="menu">
          <button type="button" data-menu-export>${HS.icon('export')}<span>匯出給 AI 與備份</span></button>
          <a href="setup.html">${HS.icon('watch')}<span>設定教學</span></a>
          <button type="button" data-lock>${HS.icon('lock')}<span>鎖定</span></button>
        </div>`,
    });
    sheet.el.addEventListener('click', (e) => {
      const t = e.target.closest('[data-theme-set]');
      if (t) {
        HS.setTheme(t.dataset.themeSet);
        sheet.el.querySelectorAll('[data-theme-set]').forEach((b) => b.setAttribute('aria-pressed', String(b === t)));
      }
      if (e.target.closest('[data-menu-export]')) { sheet.close(); HS.exporter.open(); }
      // 鎖定：清掉這個分頁的登入狀態，下次要重新輸入密碼
      if (e.target.closest('[data-lock]')) { window.HSRemote.session.clear(); window.location.reload(); }
    });
  }

  document.addEventListener('click', (e) => {
    const hit = (sel) => e.target.closest(sel);
    if (hit('[data-menu]')) openMenu();
    else if (hit('[data-export]')) HS.exporter.open();
    else if (hit('[data-log]')) HS.training.open();
    else if (hit('[data-log-sleep]')) HS.sleep.open();
    else if (hit('[data-metric]')) HS.detail(hit('[data-metric]').dataset.metric);
    else if (hit('[data-goal]')) HS.goalDetail(hit('[data-goal]').dataset.goal);
    else if (hit('.veil a[href^="#/"]')) hit('.veil').querySelector('[data-close]').click();
  });

  // 手機瀏覽器上緣的顏色跟著主題
  document.addEventListener('hs:theme', () => {
    document.querySelector('meta[name="theme-color"]').setAttribute('content', document.documentElement.dataset.theme === 'dark' ? '#0c2069' : '#1233b8');
  });
  window.addEventListener('hashchange', () => { render(); window.scrollTo(0, 0); });
  HS.store.onChange(render);
  HS.applyTheme();
  render();
})();
