/* 圖表：直接畫成 SVG，顏色用 CSS 變數（切換主題不用重畫），寬度跟著容器；滑鼠、觸控、方向鍵都能看數值 */
(() => {
  'use strict';

  const HS = window.HS;
  const { esc } = HS;
  const live = [];

  // 刻度取整齊的數字
  function ticks(lo, hi, want = 4, fixed) {
    const raw = (hi - lo) / want;
    const mag = 10 ** Math.floor(Math.log10(raw));
    const step = fixed || [1, 2, 5, 10].map((m) => m * mag).find((s) => s >= raw * 0.85) || raw;
    const out = [];
    for (let v = Math.ceil(lo / step) * step; v <= hi + step * 1e-6; v += step) out.push(Math.round(v * 1e6) / 1e6);
    return out;
  }
  const tickText = (v) => (Math.abs(v) >= 1000 ? v.toLocaleString('en-US') : String(v));

  // 容器共用行為：寬度改變就重畫、十字線、提示框、方向鍵
  // draw(寬度) 回傳 { svg, xs: [每個資料點的 x], tip: (i) => { title, rows: [[數值, 說明]] } }
  function mount(el, draw) {
    if (!el) return;
    let cur = null, width = 0, at = -1;
    el.classList.add('chart');
    el.tabIndex = 0;
    const paint = () => {
      const w = Math.round(el.clientWidth);
      if (!w || w === width) return;
      width = w;
      cur = draw(w);
      el.innerHTML = `${cur.svg}<i class="cross" hidden></i><div class="tip" hidden></div>`;
    };
    const hide = () => {
      at = -1;
      el.querySelectorAll('.cross, .tip').forEach((x) => { x.hidden = true; });
      el.querySelectorAll('.on').forEach((x) => x.classList.remove('on'));
    };
    const show = (i) => {
      if (!cur || !cur.xs.length || i === at) return;
      at = i;
      const x = cur.xs[i], t = cur.tip(i);
      const cross = el.querySelector('.cross'), tip = el.querySelector('.tip');
      cross.hidden = false;
      cross.style.left = `${x}px`;
      cross.style.height = `${cur.plot[1] - cur.plot[0]}px`;
      cross.style.top = `${cur.plot[0]}px`;
      tip.hidden = false;
      tip.innerHTML = `<b>${esc(t.title)}</b>${t.rows.map(([v, l]) => `<span><strong>${esc(v)}</strong>${l ? ` ${esc(l)}` : ''}</span>`).join('')}`;
      tip.style.left = `${Math.min(Math.max(0, x - tip.offsetWidth / 2), width - tip.offsetWidth)}px`;
      el.querySelectorAll('.on').forEach((n) => n.classList.remove('on'));
      el.querySelectorAll(`[data-i="${i}"]`).forEach((n) => n.classList.add('on'));
    };
    const near = (e) => {
      const x = e.clientX - el.getBoundingClientRect().left;
      let best = 0;
      cur.xs.forEach((v, i) => { if (Math.abs(v - x) < Math.abs(cur.xs[best] - x)) best = i; });
      show(best);
    };
    el.addEventListener('pointermove', near);
    el.addEventListener('pointerdown', near);
    el.addEventListener('pointerleave', hide);
    el.addEventListener('blur', hide);
    el.addEventListener('keydown', (e) => {
      if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
      e.preventDefault();
      const n = cur.xs.length;
      show(at < 0 ? n - 1 : Math.min(n - 1, Math.max(0, at + (e.key === 'ArrowRight' ? 1 : -1))));
    });
    const ro = new ResizeObserver(paint);
    ro.observe(el);
    live.push(ro);
    paint();
  }

  // x 軸日期：由新到舊挑，太靠近的略過，避免重疊
  function dateTicks(points, x, gap) {
    const kept = [];
    for (const p of [...points].reverse()) if (!kept.length || x(kept[kept.length - 1].t) - x(p.t) >= gap) kept.push(p);
    return kept.reverse();
  }

  // 趨勢線：points = [{ t, v, s, source }]；zones 只畫出「良好」的範圍，看得出離目標多遠
  function line(el, { points, zones, unit = '', fmt = String, height = 200, label }) {
    if (!el || !points.length) return;
    el.setAttribute('aria-label', `${label || '趨勢'}：${points.map((p) => `${HS.md(p.t)} ${fmt(p.v)}${unit}`).join('，')}`);
    el.setAttribute('role', 'img');
    const vs = points.map((p) => p.v);
    let lo = Math.min(...vs), hi = Math.max(...vs);
    const now = vs[vs.length - 1];
    const goods = zones ? HS.spans(zones).filter((z) => z.s === 'good') : [];
    const good = goods.sort((a, b) => dist(a, now) - dist(b, now))[0];
    if (good && now >= good.to) lo = Math.min(lo, good.to - (hi - good.to) * 0.18);
    if (good && now < good.from) hi = Math.max(hi, good.from + (good.from - lo) * 0.18);
    // 縱軸至少涵蓋數值的 5%，避免把量測誤差畫成大起大落
    const pad = Math.max((hi - lo) * 0.16, (Math.abs(hi) * 0.05 - (hi - lo)) / 2) || 1;
    lo -= pad; hi += pad;
    const ts = points.map((p) => p.t), t0 = Math.min(...ts), t1 = Math.max(...ts);
    mount(el, (W) => {
      const L = 38, R = 20, T = 22, B = 26, H = height;
      const x = (t) => (t1 === t0 ? (L + W - R) / 2 : L + 12 + ((t - t0) / (t1 - t0)) * (W - L - R - 24));
      const y = (v) => T + (1 - (v - lo) / (hi - lo)) * (H - T - B);
      const grid = ticks(lo, hi).map((v) => `<line class="grid" x1="${L}" x2="${W - R}" y1="${y(v)}" y2="${y(v)}"/><text class="tick" x="${L - 8}" y="${y(v) + 4}" text-anchor="end">${tickText(v)}</text>`).join('');
      let band = '';
      if (good) {
        const top = y(Math.min(hi, good.to)), bottom = y(Math.max(lo, good.from));
        if (bottom - top > 2 && bottom - top < (H - T - B) * 0.98) band = `<rect class="ok" x="${L}" y="${top}" width="${W - L - R}" height="${bottom - top}" rx="4"/>`;
      }
      const last = points[points.length - 1];
      const lx = x(last.t), ly = y(last.v);
      const dense = points.length > 16; // 點太多時只畫線和最後一點，滑過才顯示其他點
      // 前一點比較高時，數字放在點的下方，才不會壓到線
      const before = points[points.length - 2];
      const ey = before && before.v > last.v && ly + 24 < H - B ? ly + 24 : ly - 12;
      return {
        svg: `<svg width="${W}" height="${H}" aria-hidden="true">${band}${grid}
          <polyline class="line" points="${points.map((p) => `${x(p.t).toFixed(1)},${y(p.v).toFixed(1)}`).join(' ')}"/>
          ${points.map((p, i) => `<circle class="pt${dense && i < points.length - 1 ? ' off' : ''}" data-i="${i}" cx="${x(p.t).toFixed(1)}" cy="${y(p.v).toFixed(1)}" r="5"/>`).join('')}
          <text class="end" x="${Math.min(lx, W - 4)}" y="${ey}" text-anchor="${lx > W - 50 ? 'end' : 'middle'}">${esc(fmt(last.v))}</text>
          ${dateTicks(points, x, 46).map((p) => `<text class="tick" x="${x(p.t)}" y="${H - 6}" text-anchor="middle">${HS.md(p.t)}</text>`).join('')}</svg>${band ? '<p class="legend"><span><i class="okk"></i>良好範圍</span></p>' : ''}`,
        xs: points.map((p) => x(p.t)), plot: [T, H - B],
        tip: (i) => ({ title: HS.fmtDate(HS.dateStr(new Date(points[i].t))), rows: [[`${fmt(points[i].v)}${unit ? ` ${unit}` : ''}`, points[i].s ? HS.STATUS[points[i].s].label : ''], ...(points[i].source ? [['', points[i].source]] : [])] }),
      };
    });
  }
  const dist = (z, v) => (v < z.from ? z.from - v : v >= z.to ? v - z.to : 0);

  // 直條圖：items = [{ label, value, tip, on }]；on=false 畫成淡色（例如沒達標）
  function bars(el, { items, target, unit = '', height = 170, label, every }) {
    if (!el || !items.length) return;
    el.setAttribute('aria-label', `${label || ''}：${items.map((d) => `${d.label} ${d.value}${unit}`).join('，')}`);
    el.setAttribute('role', 'img');
    const hi = Math.max(target || 0, ...items.map((d) => d.value), 1) * 1.15;
    mount(el, (W) => {
      const L = 34, R = 2, T = 8, B = 26, H = height;
      const slot = (W - L - R) / items.length, bw = Math.min(24, slot * 0.62);
      const cx = (i) => L + slot * (i + 0.5);
      const y = (v) => T + (1 - v / hi) * (H - T - B);
      const step = every || Math.max(1, Math.ceil(44 / slot));
      return {
        svg: `<svg width="${W}" height="${H}" aria-hidden="true">
          ${ticks(0, hi).filter((v) => Number.isInteger(v)).map((v) => `<line class="grid" x1="${L}" x2="${W - R}" y1="${y(v)}" y2="${y(v)}"/><text class="tick" x="${L - 8}" y="${y(v) + 4}" text-anchor="end">${tickText(v)}</text>`).join('')}
          ${items.map((d, i) => {
            const h = y(0) - y(d.value), r = Math.min(4, h, bw / 2), x0 = cx(i) - bw / 2;
            return h > 0.5
              ? `<path class="bar${d.on === false ? ' soft' : ''}" data-i="${i}" d="M${x0} ${y(0)}V${y(d.value) + r}Q${x0} ${y(d.value)} ${x0 + r} ${y(d.value)}H${x0 + bw - r}Q${x0 + bw} ${y(d.value)} ${x0 + bw} ${y(d.value) + r}V${y(0)}Z"/>`
              : `<rect class="bar nil" data-i="${i}" x="${x0}" y="${y(0) - 3}" width="${bw}" height="3" rx="1.5"/>`;
          }).join('')}
          ${target ? `<line class="target" x1="${L}" x2="${W - R}" y1="${y(target)}" y2="${y(target)}"/>` : ''}
          ${items.map((d, i) => ((items.length - 1 - i) % step === 0 ? `<text class="tick" x="${cx(i)}" y="${H - 6}" text-anchor="middle">${esc(d.label)}</text>` : '')).join('')}</svg>`,
        xs: items.map((_, i) => cx(i)), plot: [T, H - B],
        tip: (i) => ({ title: items[i].tip || items[i].label, rows: [[`${tickText(items[i].value)}${unit}`, '']] }),
      };
    });
  }

  // 堆疊直條（睡眠分期）：sets = [{ label, cls, data }]，由下往上疊
  function stack(el, { labels, sets, unit = '', height = 220, target, step: gap, label }) {
    if (!el) return;
    el.setAttribute('role', 'img');
    el.setAttribute('aria-label', `${label || ''}，數值見下方明細`);
    const totals = labels.map((_, i) => sets.reduce((a, s) => a + (s.data[i] || 0), 0));
    const hi = Math.max(...totals, target || 0) * 1.12;
    mount(el, (W) => {
      const L = 28, R = 2, T = 8, B = 26, H = height;
      const slot = (W - L - R) / labels.length, bw = Math.min(24, slot * 0.66);
      const cx = (i) => L + slot * (i + 0.5);
      const y = (v) => T + (1 - v / hi) * (H - T - B);
      const step = Math.max(1, Math.ceil(44 / slot));
      return {
        svg: `<svg width="${W}" height="${H}" aria-hidden="true">
          ${ticks(0, hi, 4, gap).map((v) => `<line class="grid" x1="${L}" x2="${W - R}" y1="${y(v)}" y2="${y(v)}"/><text class="tick" x="${L - 8}" y="${y(v) + 4}" text-anchor="end">${tickText(v)}</text>`).join('')}
          ${labels.map((_, i) => { let sum = 0; return sets.map((s) => { const v = s.data[i] || 0; if (!v) return ''; const top = y(sum + v), bottom = y(sum); sum += v; return bottom - top > 2 ? `<rect class="${s.cls}" data-i="${i}" x="${cx(i) - bw / 2}" y="${top}" width="${bw}" height="${bottom - top - 2}" rx="3"/>` : ''; }).join(''); }).join('')}
          ${target ? `<line class="target" x1="${L}" x2="${W - R}" y1="${y(target)}" y2="${y(target)}"/>` : ''}
          ${labels.map((l, i) => ((labels.length - 1 - i) % step === 0 ? `<text class="tick" x="${cx(i)}" y="${H - 6}" text-anchor="middle">${esc(l)}</text>` : '')).join('')}</svg>`,
        xs: labels.map((_, i) => cx(i)), plot: [T, H - B],
        tip: (i) => ({ title: labels[i], rows: sets.filter((s) => s.data[i]).map((s) => [`${s.data[i].toFixed(1)}${unit}`, s.label]) }),
      };
    });
  }

  // 作息圖：每晚一條，上緣是入睡、下緣是起床；good=true 的晚上畫成實心
  function nights(el, { items, height = 260, label }) {
    if (!el || !items.length) return;
    el.setAttribute('role', 'img');
    el.setAttribute('aria-label', `${label}：${items.map((d) => `${d.label} ${d.from} 到 ${d.to}`).join('，')}`);
    const lo = Math.floor(Math.min(...items.map((d) => d.a)) / 60) * 60, hi = Math.ceil(Math.max(...items.map((d) => d.b)) / 60) * 60;
    mount(el, (W) => {
      const L = 44, R = 2, T = 10, B = 26, H = height;
      const slot = (W - L - R) / items.length, bw = Math.min(18, slot * 0.6);
      const cx = (i) => L + slot * (i + 0.5);
      const y = (m) => T + ((m - lo) / (hi - lo)) * (H - T - B);
      const hours = [];
      for (let m = Math.ceil(lo / 120) * 120; m <= hi; m += 120) hours.push(m);
      const step = Math.max(1, Math.ceil(44 / slot));
      return {
        svg: `<svg width="${W}" height="${H}" aria-hidden="true">
          ${hours.map((m) => `<line class="grid" x1="${L}" x2="${W - R}" y1="${y(m)}" y2="${y(m)}"/><text class="tick" x="${L - 8}" y="${y(m) + 4}" text-anchor="end">${HS.pad2(((m / 60 + 18) % 24))}:00</text>`).join('')}
          ${items.map((d, i) => `<rect class="bar${d.good ? '' : ' soft'}" data-i="${i}" x="${cx(i) - bw / 2}" y="${y(d.a)}" width="${bw}" height="${Math.max(4, y(d.b) - y(d.a))}" rx="${bw / 2}"/>`).join('')}
          ${items.map((d, i) => ((items.length - 1 - i) % step === 0 ? `<text class="tick" x="${cx(i)}" y="${H - 6}" text-anchor="middle">${esc(d.label)}</text>` : '')).join('')}</svg>`,
        xs: items.map((_, i) => cx(i)), plot: [T, H - B],
        tip: (i) => ({ title: items[i].tip, rows: [[items[i].hours, ''], [`${items[i].from}–${items[i].to}`, '']] }),
      };
    });
  }

  // 一晚的睡眠分期：由上到下是清醒到深層；segs = [{ stage, from, to }]（分鐘，由入睡起算）
  function hypnogram(el, { segs, lanes, total, times, clockAt, label }) {
    if (!el) return;
    el.setAttribute('role', 'img');
    el.setAttribute('aria-label', label);
    const row = (s) => lanes.findIndex(([k]) => k === s);
    const list = segs.filter((p) => row(p.stage) >= 0).sort((a, b) => a.from - b.from);
    mount(el, (W) => {
      const wide = W > 520, L = 66, R = 2, lane = wide ? 56 : 44, bar = wide ? 30 : 24, H = lane * lanes.length + 26;
      const x = (m) => L + (m / total) * (W - L - R);
      const y = (s) => row(s) * lane + (lane - bar) / 2;
      return {
        svg: `<svg width="${W}" height="${H}" aria-hidden="true">
          ${lanes.map(([, l], i) => `<text class="tick" x="0" y="${(i + 0.5) * lane + 5}">${l}</text><line class="grid" x1="${L}" x2="${W - R}" y1="${(i + 0.5) * lane}" y2="${(i + 0.5) * lane}"/>`).join('')}
          ${list.map((p, i) => { const q = list[i + 1]; return q && q.stage !== p.stage && q.from - p.to < 2 ? `<path class="join" d="M${x(p.to).toFixed(1)} ${y(p.stage) + bar / 2}V${y(q.stage) + bar / 2}"/>` : ''; }).join('')}
          ${list.map((p, i) => `<rect class="h-${p.stage}" data-i="${i}" x="${x(p.from).toFixed(1)}" y="${y(p.stage)}" width="${Math.max(3, x(p.to) - x(p.from)).toFixed(1)}" height="${bar}" rx="${Math.min(6, Math.max(3, x(p.to) - x(p.from)) / 2).toFixed(1)}"/>`).join('')}
          ${times.map(([m, t], i) => `<text class="tick" x="${x(m).toFixed(1)}" y="${H - 4}" text-anchor="${i === 0 ? 'start' : i === times.length - 1 ? 'end' : 'middle'}">${t}</text>`).join('')}</svg>`,
        xs: list.map((p) => x((p.from + p.to) / 2)), plot: [0, lane * lanes.length],
        tip: (i) => ({ title: `${clockAt(list[i].from)}–${clockAt(list[i].to)}`, rows: [[lanes[row(list[i].stage)][1], `${Math.round(list[i].to - list[i].from)} 分鐘`]] }),
      };
    });
  }

  function destroyAll() { live.splice(0).forEach((ro) => ro.disconnect()); }

  // 其他需要跟著版面重畫的東西（例如人體圖引線），換頁時一起清掉
  const track = (ro) => live.push(ro);

  HS.charts = { line, bars, stack, nights, hypnogram, track, destroyAll };
})();
