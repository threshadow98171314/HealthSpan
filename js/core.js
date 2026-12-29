/* 核心：資料索引、格式化、狀態判讀、共用元件（狀態標記、範圍條、指標列、側邊視窗）、主題 */
(() => {
  'use strict';

  const D = window.HEALTH_DATA;
  const A = window.HEALTH_ANALYSIS;
  const DEF = Object.fromEntries([...D.metricDefinitions, ...D.labDefinitions].map((d) => [d.key, d]));

  // ---------- 格式化 ----------
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const decimals = (v) => (String(v).split('.')[1] || '').length;
  // 依報表列印位數顯示：至少 digits 位；原始值位數更多時保留（例如 SMI 10.17）
  const fmt = (v, digits = 1) => (v == null ? null : Number(v).toFixed(Math.max(decimals(v), digits)));
  const digitsOf = (key) => (DEF[key] && DEF[key].digits != null ? DEF[key].digits : 1);
  const fmtNum = (n, d = 0) => Number(n).toLocaleString('zh-TW', { maximumFractionDigits: d, minimumFractionDigits: d });
  const fmtKey = (key, v) => fmt(v, digitsOf(key));
  const unitOf = (key) => (DEF[key] && DEF[key].unit) || '';
  const labelOf = (key) => (DEF[key] ? DEF[key].zh : key);

  // ---------- 日期 ----------
  const WEEKDAY = '日一二三四五六';
  const pad2 = (n) => String(n).padStart(2, '0');
  const dateStr = (d) => `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
  const todayStr = () => dateStr(new Date());
  const parseDate = (s) => new Date(String(s).slice(0, 16).replace(' ', 'T') + (String(s).length <= 10 ? 'T00:00' : ''));
  const time = (s) => parseDate(s).getTime();
  const daysSince = (s) => Math.floor((Date.now() - time(String(s).slice(0, 10))) / 864e5);
  const fmtDate = (s) => String(s).slice(0, 10).replace(/-/g, '/');
  // 月/日；不是今年的才補上年份
  const md = (t) => {
    const d = new Date(typeof t === 'string' ? time(t) : t);
    return `${d.getFullYear() === new Date().getFullYear() ? '' : `${d.getFullYear()}/`}${d.getMonth() + 1}/${d.getDate()}`;
  };
  const weekday = (s) => `週${WEEKDAY[parseDate(s).getDay()]}`;
  const clock = (iso) => { const d = new Date(iso); return `${pad2(d.getHours())}:${pad2(d.getMinutes())}`; };

  function ago(s) {
    const n = daysSince(s);
    if (n <= 0) return '今天';
    if (n < 14) return `${n} 天前`;
    if (n < 60) return `${Math.round(n / 7)} 週前`;
    if (n < 365) return `${Math.round(n / 30.4)} 個月前`;
    return `${(n / 365).toFixed(1)} 年前`;
  }

  // 資料新鮮度：越舊的資料在整體評估中權重越低
  function freshness(s) {
    const n = daysSince(s);
    if (n <= 45) return { key: 'fresh', label: '最新' };
    if (n <= 180) return { key: 'recent', label: '近期' };
    if (n <= 365) return { key: 'old', label: '較舊' };
    return { key: 'stale', label: '過時' };
  }

  function ageOn(birth, date) {
    const [y, m, d] = birth.split('-').map(Number);
    let age = date.getFullYear() - y;
    if (date.getMonth() + 1 < m || (date.getMonth() + 1 === m && date.getDate() < d)) age--;
    return age;
  }

  // ---------- 狀態判讀 ----------
  const STATUS = { good: { label: '良好' }, fair: { label: '留意' }, warn: { label: '警戒' }, bad: { label: '不佳' }, info: { label: '參考' } };
  const RANK = { bad: 4, warn: 3, fair: 2, good: 1, info: 0 };
  const worst = (list) => list.filter(Boolean).sort((a, b) => RANK[b] - RANK[a])[0] || null;

  function zoneOf(zones, v) {
    let s = zones[0];
    for (let i = 1; i < zones.length; i += 2) {
      if (v < zones[i]) return s;
      s = zones[i + 1];
    }
    return s;
  }
  // 判讀區間展開成 [{ s, from, to }]
  function spans(zones) {
    const out = [];
    for (let i = 0; i < zones.length; i += 2) out.push({ s: zones[i], from: i ? zones[i - 1] : -Infinity, to: i + 1 < zones.length ? zones[i + 1] : Infinity });
    return out;
  }

  function grade(key, value, ctx = {}) {
    const c = A.criteria[key];
    if (!c || value == null) return null;
    return zoneOf(c.zones, c.relativeTo === 'age' ? value - ctx.age : value);
  }
  function gradeText(key, text) {
    if (A.pendingKeys.includes(key)) return 'info';
    return A.normalText.includes(text) ? 'good' : 'warn';
  }

  // ---------- 狀態標記：形狀和顏色都不同，不只靠顏色分辨 ----------
  const MARK = {
    good: '<circle cx="8" cy="8" r="8"/><path class="k" d="M4.7 8.3l2.3 2.3 4.4-4.9"/>',
    fair: '<circle cx="8" cy="8" r="8"/><path class="k" d="M8 4.2v4.4M8 11.6v.05"/>',
    warn: '<path d="M6.7 1.6a1.5 1.5 0 0 1 2.6 0l6.2 11a1.5 1.5 0 0 1-1.3 2.3H1.8a1.5 1.5 0 0 1-1.3-2.3z"/><path class="k" d="M8 5.6v3.6M8 12v.05"/>',
    bad: '<path d="M5 .4h6L15.6 5v6L11 15.6H5L.4 11V5z"/><path class="k" d="M5.4 5.4l5.2 5.2M10.6 5.4l-5.2 5.2"/>',
    info: '<circle cx="8" cy="8" r="8"/><path class="k" d="M8 7.4v4.2M8 4.4v.05"/>',
  };
  const mark = (s) => (s ? `<svg class="mk s-${s}" viewBox="0 0 16 16" aria-hidden="true">${MARK[s]}</svg>` : '<span class="mk"></span>');
  const state = (s, label) => (s ? `<span class="state">${mark(s)}${esc(label || STATUS[s].label)}</span>` : '');
  const saidState = (s) => (s ? `<span class="vh">，${STATUS[s].label}</span>` : '');

  // 標題以標點分段，整段放得下就不拆開
  const phrase = (t) => (String(t).match(/[^，、：；]+[，、：；]*/g) || []).map((p) => `<span class="ph">${esc(p)}</span>`).join('');

  // 用「・」連接的說明：只在・後面換行
  const dots = (list) => { const a = list.filter(Boolean); return a.map((t, i) => `<span class="ph">${esc(t)}${i < a.length - 1 ? '・' : ''}</span>`).join(''); };

  const val = (v, unit) => `<span class="val"><span class="n">${esc(v)}</span>${unit ? `<span class="u">${esc(unit)}</span>` : ''}</span>`;

  // ---------- 範圍條 ----------
  const pct = (v, lo, hi) => Math.min(100, Math.max(0, ((v - lo) / (hi - lo)) * 100));

  // 小：只標出「良好」的範圍和目前位置
  function rangeMini(key, v, s) {
    const c = A.criteria[key];
    if (!c || !c.scale || v == null) return '';
    const [lo, hi] = c.scale;
    const ok = spans(c.zones).filter((z) => z.s === 'good' && z.to > lo && z.from < hi)
      .map((z) => { const a = pct(z.from, lo, hi), b = pct(z.to, lo, hi); return `<i style="left:${a}%;width:${b - a}%"></i>`; }).join('');
    return `<span class="rm" aria-hidden="true">${ok}<b class="s-${s || 'info'}" style="left:${pct(v, lo, hi)}%"></b></span>`;
  }

  // 大：完整的判讀區間，標出界線數字、目前與前次的位置
  function rangeFull(key, v, prev) {
    const c = A.criteria[key];
    if (!c || !c.scale || v == null) return '';
    const [lo, hi] = c.scale;
    const segs = spans(c.zones).filter((z) => z.to > lo && z.from < hi).map((z) => ({ ...z, a: pct(z.from, lo, hi), b: pct(z.to, lo, hi) }));
    const round = (x) => String(Math.round(x * 1000) / 1000);
    let lastAt = -20;
    const edges = segs.slice(1).map((z) => {
      const show = z.a - lastAt > 8;
      if (show) lastAt = z.a;
      return show ? `<span style="left:${z.a}%">${round(z.from)}</span>` : '';
    }).join('');
    return `<div class="rf" role="img" aria-label="判讀區間：${esc(segs.map((z) => `${STATUS[z.s].label} ${z.from === -Infinity ? '' : round(z.from)}–${z.to === Infinity ? '' : round(z.to)}`).join('，'))}">
      <div class="rf-track">${segs.map((z) => `<i class="s-${z.s}" style="width:${z.b - z.a}%"></i>`).join('')}</div>
      ${prev != null ? `<b class="prev" style="--x:${pct(prev, lo, hi)}%"></b>` : ''}<b class="now" style="--x:${pct(v, lo, hi)}%"></b>
      <div class="rf-edges">${edges}</div>
    </div>
    <p class="rf-key"><span>▼ 這次</span>${prev != null ? '<span>◯ 前次</span>' : ''}</p>`;
  }

  // ---------- 資料組裝 ----------
  const bodyRecords = () => [...D.bodyComposition].sort((a, b) => time(a.datetime) - time(b.datetime));
  const checkups = () => [...D.checkups].sort((a, b) => a.date.localeCompare(b.date));

  function bodySeries(key, withCheckups) {
    const out = bodyRecords().filter((r) => r.metrics[key] != null).map((r) => ({
      date: r.datetime.slice(0, 10), t: time(r.datetime), v: r.metrics[key], s: grade(key, r.metrics[key], { age: r.ageAtTest }),
      source: `${r.location}・${r.brand}`, kind: 'body',
    }));
    if (withCheckups) {
      for (const c of checkups()) {
        for (const x of c.results) {
          if (x.key === key && x.value != null) {
            out.push({ date: c.date, t: time(c.date), v: x.value, s: grade(key, x.value), source: `${c.location}・${c.kind}`, kind: 'checkup', ref: x.ref, qualifier: x.qualifier, printed: x.printed, printedUnit: x.printedUnit });
          }
        }
      }
    }
    return out.sort((a, b) => a.t - b.t);
  }

  function labSeries(key) {
    const out = [];
    for (const c of checkups()) {
      for (const x of c.results) if (x.key === key) out.push({ ...x, date: c.date, t: time(c.date), report: c });
    }
    return out;
  }

  // 一個項目的全部紀錄（身體組成與健檢合併，依日期由舊到新）
  function history(key) {
    const nums = bodySeries(key, true);
    if (nums.length) return nums;
    return labSeries(key).filter((x) => x.text != null)
      .map((x) => ({ date: x.date, t: x.t, text: x.text, s: gradeText(key, x.text), source: `${x.report.location}・${x.report.kind}`, kind: 'checkup', ref: x.ref }));
  }
  function latestOf(key) {
    const h = history(key);
    return h.length ? { ...h[h.length - 1], prev: h.length > 1 ? h[h.length - 2] : null, first: h[0], count: h.length } : null;
  }
  const valueText = (key, x) => (x.text != null ? x.text : `${x.qualifier ? `${x.qualifier} ` : ''}${fmtKey(key, x.v)}`);

  // 和另一筆相比，例如「比 8/7 高 13」
  function changeText(key, last, from, withUnit) {
    if (!from || from.v == null || last.v == null) return '';
    const diff = last.v - from.v;
    if (Math.abs(diff) < 1e-9) return `和 ${md(from.t)} 相同`;
    const digits = Math.max(decimals(last.v), decimals(from.v), digitsOf(key));
    const unit = !withUnit ? '' : unitOf(key) === '%' ? ' 個百分點' : unitOf(key) ? ` ${unitOf(key)}` : '';
    return `比 ${md(from.t)} ${diff > 0 ? '高' : '低'} ${Math.abs(diff).toFixed(digits)}${unit}`;
  }

  // 「留意」以上的項目，依嚴重程度排序
  function flagged(keys = Object.keys(DEF)) {
    return keys.filter((k) => !A.pendingKeys.includes(k)).map((key) => ({ key, l: latestOf(key) }))
      .filter(({ l }) => l && l.s && RANK[l.s] >= RANK.fair)
      .sort((a, b) => RANK[b.l.s] - RANK[a.l.s]);
  }

  // ---------- 指標列：點一下打開細節 ----------
  const firstSentence = (t) => (t ? t.match(/^[\s\S]*?(。|$)/)[0] : '');
  // 列表裡只放一句重點，分號後面的建議留到詳細視窗
  const gist = (t) => firstSentence(t).replace(/；[\s\S]*$/, '。');
  // 例如「1 項警戒、2 項留意」
  const flagText = (states) => ['bad', 'warn', 'fair'].map((s) => [states.filter((x) => x === s).length, STATUS[s].label]).filter(([n]) => n).map(([n, l]) => `${n} 項${l}`).join('、');

  function metricRow(key, { note = false, sub } = {}) {
    const l = latestOf(key);
    if (!l) return '';
    const text = l.text != null;
    const small = sub != null ? sub : [md(l.t), changeText(key, l, l.prev)].filter(Boolean).join('・');
    return `<button type="button" class="row${note ? ' has-note' : ''}" data-metric="${key}">
      ${mark(l.s)}
      <span class="row-name"><b>${esc(labelOf(key))}</b>${saidState(l.s)}<small>${esc(small)}</small></span>
      <span class="row-val">${text ? `<span class="row-text">${esc(l.text)}</span>` : val(valueText(key, l), unitOf(key))}${text ? '' : rangeMini(key, l.v, l.s)}</span>
      ${note ? `<span class="row-note">${esc(gist(A.comments[key]))}</span>` : ''}
      ${icon('chev')}
    </button>`;
  }

  // 迷你趨勢線：points = [{ t, v }]
  function spark(points, W = 120, H = 36) {
    if (points.length < 2) return '';
    const P = 5;
    const ts = points.map((p) => p.t), vs = points.map((p) => p.v);
    const t0 = Math.min(...ts), t1 = Math.max(...ts);
    // 縱軸至少涵蓋數值的 5%，微小波動才不會看起來像大起大落
    const mid = (Math.min(...vs) + Math.max(...vs)) / 2, half = Math.max((Math.max(...vs) - Math.min(...vs)) / 2, Math.abs(mid) * 0.025);
    const v0 = mid - half, v1 = mid + half;
    const x = (t) => (t1 === t0 ? W / 2 : 2 + ((t - t0) / (t1 - t0)) * (W - 2 - P)); // 左緣對齊上方的文字
    const y = (v) => (v1 === v0 ? H / 2 : P + (1 - (v - v0) / (v1 - v0)) * (H - 2 * P));
    const last = points[points.length - 1];
    return `<svg class="spark" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" aria-hidden="true">
      <polyline points="${points.map((p) => `${x(p.t).toFixed(1)},${y(p.v).toFixed(1)}`).join(' ')}"/><circle cx="${x(last.t).toFixed(1)}" cy="${y(last.v).toFixed(1)}" r="4"/></svg>`;
  }

  // ---------- 圖示 ----------
  const ICONS = {
    overview: '<path d="M2.5 12.5h4L9 6l5 12.5 2.8-6h4.7"/>',
    body: '<circle cx="12" cy="4.8" r="2.4"/><path d="M8.6 21v-6.4l-2-2V11c0-1.3 1-2.2 2.3-2.2h6.2c1.3 0 2.3.9 2.3 2.2v1.6l-2 2V21M12 15v6"/>',
    labs: '<path d="M7.5 3.5h9M9 3.5v14a3 3 0 0 0 6 0v-14M9 11h6"/>',
    training: '<path d="M7 6.5v11M17 6.5v11M3.8 9.3v5.4M20.2 9.3v5.4M7 12h10"/>',
    sleep: '<path d="M20 14.2A8.2 8.2 0 1 1 9.8 4a6.6 6.6 0 0 0 10.2 10.2z"/>',
    plan: '<rect x="4" y="5" width="16" height="15.5" rx="3"/><path d="M4 10h16M8.5 3v3.6M15.5 3v3.6M9 15.2l2.1 2 4-4.2"/>',
    sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2.8v2M12 19.2v2M5.5 5.5l1.4 1.4M17.1 17.1l1.4 1.4M2.8 12h2M19.2 12h2M5.5 18.5l1.4-1.4M17.1 6.9l1.4-1.4"/>',
    moon: '<path d="M20 14.2A8.2 8.2 0 1 1 9.8 4a6.6 6.6 0 0 0 10.2 10.2z"/>',
    walk: '<circle cx="13" cy="4.3" r="1.9"/><path d="M8 21l2.9-5.6M16.6 21l-1.5-4.8-3.6-3.1 1.1-5.2M12.6 7.9L9 9.4l-1.8 3.5M12.6 7.9l2.3 3.2 3.1 1.1"/>',
    more: '<path d="M5.5 12h.01M12 12h.01M18.5 12h.01" stroke-width="3.2"/>',
    export: '<path d="M12 3.5v11.5M7.8 7.5L12 3.3l4.2 4.2M5 14v4.2A2.3 2.3 0 0 0 7.3 20.5h9.4a2.3 2.3 0 0 0 2.3-2.3V14"/>',
    plus: '<path d="M12 5v14M5 12h14"/>',
    x: '<path d="M6 6l12 12M18 6L6 18"/>',
    chev: '<path d="M9 5.5l6.5 6.5L9 18.5"/>',
    edit: '<path d="M4 20h4L19.2 8.8l-4-4L4 16zM13.4 6.6l4 4"/>',
    trash: '<path d="M4.5 7h15M9.5 7V4.5h5V7M6.5 7l1 13h9l1-13"/>',
    lock: '<rect x="5" y="10.5" width="14" height="10" rx="2.5"/><path d="M8.5 10.5V7.7a3.5 3.5 0 0 1 7 0v2.8"/>',
    watch: '<rect x="6.5" y="6.5" width="11" height="11" rx="3"/><path d="M9 6.3l.6-3.3h4.8l.6 3.3M9 17.7l.6 3.3h4.8l.6-3.3M12 9.8V12l1.6 1.2"/>',
  };
  const icon = (name) => `<svg class="ic" viewBox="0 0 24 24" aria-hidden="true">${ICONS[name] || ''}</svg>`;

  // ---------- 提示與側邊視窗 ----------
  function toast(msg) {
    document.querySelectorAll('.toast').forEach((x) => x.remove()); // 新訊息取代舊訊息，不重疊
    const el = document.createElement('div');
    el.className = 'toast';
    el.setAttribute('role', 'status');
    el.textContent = msg;
    document.body.appendChild(el);
    setTimeout(() => el.remove(), 2400);
  }

  // 手機由下方滑出，電腦由右側滑出；dismissible=false 時點背景不會關閉（避免表單誤關）
  function openSheet({ title, body, foot = '', dismissible = true, tall = false, onClose }) {
    const back = document.activeElement;
    const app = document.querySelector('.app');
    const wrap = document.createElement('div');
    wrap.className = 'veil';
    wrap.innerHTML = `<div class="sheet${tall ? ' tall' : ''}" role="dialog" aria-modal="true" aria-label="${esc(title)}" tabindex="-1">
      <div class="sheet-head"><h2>${esc(title)}</h2><button type="button" class="round" data-close aria-label="關閉">${icon('x')}</button></div>
      <div class="sheet-body">${body}</div>
      ${foot ? `<div class="sheet-foot">${foot}</div>` : ''}
    </div>`;
    const onKey = (e) => {
      if (wrap !== [...document.querySelectorAll('.veil')].pop()) return;
      if (e.key === 'Escape') close();
      if (e.key !== 'Tab') return;
      // Tab 到最後一個就回到第一個，焦點不會跑到視窗後面
      const list = [...wrap.querySelectorAll('button, a[href], input, select, textarea, summary, [tabindex="0"]')].filter((x) => !x.disabled && x.offsetParent);
      const now = document.activeElement, end = e.shiftKey ? list[0] : list[list.length - 1];
      if (now === end || !wrap.contains(now)) { e.preventDefault(); (e.shiftKey ? list[list.length - 1] : list[0]).focus(); }
    };
    let closed = false;
    function close() {
      if (closed) return;
      closed = true;
      wrap.remove();
      if (!document.querySelector('.veil')) { document.documentElement.classList.remove('locked'); app.inert = false; }
      document.removeEventListener('keydown', onKey);
      if (onClose) onClose();
      if (back && back.isConnected) back.focus({ preventScroll: true });
    }
    wrap.addEventListener('click', (e) => { if (e.target.closest('[data-close]') || (dismissible && e.target === wrap)) close(); });
    document.addEventListener('keydown', onKey);
    document.body.appendChild(wrap);
    document.documentElement.classList.add('locked');
    app.inert = true;
    const el = wrap.querySelector('.sheet');
    el.focus({ preventScroll: true });
    return { el, close };
  }

  // 每頁上方的看片燈：結論＋人體圖或主圖
  const hero = ({ title, sub = '', actions = '', plate = '', cls = '' }) => `<section class="hero ${cls}"><div class="wrap">
    <div class="hero-text"><h1>${title}</h1>${sub ? `<p>${sub}</p>` : ''}${actions}</div>${plate}</div></section>`;

  // 內容區塊：電腦版標題在左、內容在右
  const section = (title, sub, content, { id = '', cls = '' } = {}) => `<section class="sec ${cls}"${id ? ` id="${id}"` : ''}><div class="wrap">
    <div class="sec-head"><h2>${title}</h2>${sub ? `<p>${sub}</p>` : ''}</div><div class="sec-body">${content}</div></div></section>`;

  const fold = (title, content, { small = '', open = false, attr = '' } = {}) => `<details class="fold"${open ? ' open' : ''}${attr}><summary>${title}${small ? ` <small>${small}</small>` : ''}</summary><div class="fold-body">${content}</div></details>`;
  const bullets = (list) => `<ul class="bul">${list.map((x) => `<li>${esc(x)}</li>`).join('')}</ul>`;

  // 頁尾：免責說明與資料日期，每頁相同
  const foot = (extra = '') => `<footer class="foot"><div class="wrap">${extra}<p>${esc(A.disclaimer)}</p><p>${esc(A.statusScale)}</p><p>AI 分析日期 ${esc(fmtDate(A.asOf))}</p></div></footer>`;

  // ---------- 主題：淺色／深色／跟隨系統 ----------
  const THEME_KEY = 'healthspan:theme';
  const media = window.matchMedia('(prefers-color-scheme: dark)');
  const storedTheme = () => { try { return localStorage.getItem(THEME_KEY); } catch (e) { return null; } };
  function applyTheme() {
    document.documentElement.dataset.theme = storedTheme() || (media.matches ? 'dark' : 'light');
    document.dispatchEvent(new CustomEvent('hs:theme'));
  }
  function setTheme(next) {
    try { if (next) localStorage.setItem(THEME_KEY, next); else localStorage.removeItem(THEME_KEY); } catch (e) { /* 無法儲存時只套用本次 */ }
    applyTheme();
  }
  media.addEventListener('change', () => { if (!storedTheme()) applyTheme(); });

  window.HS = {
    D, A, DEF, STATUS, RANK,
    esc, phrase, dots, fmt, fmtKey, fmtNum, digitsOf, unitOf, labelOf, decimals,
    pad2, dateStr, todayStr, parseDate, time, daysSince, fmtDate, md, weekday, clock, ago, freshness, ageOn,
    grade, gradeText, worst, spans, mark, state, val, rangeMini, rangeFull, spark, metricRow, firstSentence, flagText,
    bodyRecords, checkups, bodySeries, labSeries, history, latestOf, valueText, changeText, flagged,
    icon, toast, openSheet, hero, section, fold, bullets, foot, applyTheme, setTheme, storedTheme,
    views: {},
  };
})();
