/* 睡眠：最近一晚 → 近 7 晚重點 → 作息和分期 → 心率 → 手動紀錄（新增、編輯、刪除） */
(() => {
  'use strict';

  const HS = window.HS;
  const { esc, md, val, mark, icon, clock, fmtDate } = HS;
  const DAY = 864e5;
  const QUALITY = ['', '很差', '差', '普通', '好', '很好'];
  const LANES = [['awake', '清醒'], ['rem', '快速動眼'], ['core', '核心'], ['deep', '深層']];

  const avg = (a) => (a.length ? a.reduce((x, y) => x + y, 0) / a.length : null);
  const sd = (a) => { const m = avg(a); return a.length > 1 ? Math.sqrt(avg(a.map((x) => (x - m) ** 2))) : null; };
  const ageDays = (date) => (Date.now() - HS.time(date)) / DAY;
  const one = (v) => (v == null ? '—' : v.toFixed(1));
  const spreadStatus = (v) => (v == null ? null : v < 30 ? 'good' : v < 60 ? 'fair' : 'warn');

  // ---------- 手動紀錄 ----------
  const toMin = (hhmm) => { const [h, m] = String(hhmm || '').split(':').map(Number); return h * 60 + m; };
  // 睡眠時數：起床 − 就寢，跨午夜自動加 24 小時
  const hoursOf = (e) => { let d = toMin(e.wake) - toMin(e.bedtime); if (d <= 0) d += 1440; return d / 60; };
  // 就寢時間換成「18:00 起算的分鐘數」，跨午夜也能比較
  const fromSix = (minutes) => (minutes - 18 * 60 + 1440) % 1440;
  const isoMin = (iso) => { const d = new Date(iso); return d.getHours() * 60 + d.getMinutes(); };

  function manualStats() {
    const list = HS.store.list('sleep').filter((e) => e.bedtime && e.wake);
    const last7 = list.filter((e) => ageDays(e.date) < 7);
    const avg7 = avg(last7.map(hoursOf));
    return {
      list, total: list.length, avg7,
      avgStatus: avg7 == null ? null : HS.grade('sleepHours', avg7),
      spread: sd(last7.map((e) => fromSix(toMin(e.bedtime)))),
      short7: last7.filter((e) => hoursOf(e) < 6).length,
      quality7: avg(last7.map((e) => e.quality).filter(Boolean)),
    };
  }

  // ---------- Apple Watch ----------
  const pct = (part, whole) => (whole ? (part / whole) * 100 : null);

  function watchStats() {
    const h = HS.health ? HS.health.data() : null;
    const nights = h ? h.nights.slice().sort((a, b) => a.date.localeCompare(b.date)) : [];
    const last7 = nights.filter((n) => ageDays(n.date) < 7);
    const staged7 = last7.filter((n) => n.staged);
    const between = (list, field, days) => avg(list.filter((x) => ageDays(x.date) < days).map((x) => x[field]));
    const rhr = h ? h.restingHR : [];
    const hrv = h ? h.hrv : [];
    const s = {
      h, nights, last7,
      avgH: avg(last7.map((n) => n.asleepMin / 60)),
      deep: avg(staged7.map((n) => pct(n.deepMin, n.asleepMin))),
      rem: avg(staged7.map((n) => pct(n.remMin, n.asleepMin))),
      spread: sd(last7.map((n) => fromSix(isoMin(n.start)))),
      short7: last7.filter((n) => n.asleepMin < 360).length,
      rhr, hrv,
      rhr7: between(rhr, 'bpm', 7), rhr30: between(rhr, 'bpm', 30),
      hrv7: between(hrv, 'ms', 7), hrv30: between(hrv, 'ms', 30),
    };
    s.avgStatus = s.avgH == null ? null : HS.grade('sleepHours', s.avgH);
    s.deepStatus = s.deep == null ? null : HS.grade('sleepDeepPct', s.deep);
    s.remStatus = s.rem == null ? null : HS.grade('sleepRemPct', s.rem);
    s.spreadStatus = spreadStatus(s.spread);
    s.rhrStatus = s.rhr7 == null ? null : HS.grade('restingHR', s.rhr7);
    // HRV 因人而異，看的是和自己 30 天平均相比
    s.hrvStatus = s.hrv7 == null || s.hrv30 == null ? null : s.hrv7 >= s.hrv30 * 0.9 ? 'good' : s.hrv7 >= s.hrv30 * 0.8 ? 'fair' : 'warn';
    return s;
  }

  // 其他頁使用：有 Apple Watch 數據時以手錶為準
  HS.sleepStats = () => {
    const w = watchStats();
    if (w.nights.length) return { total: w.nights.length, avg7: w.avgH, avgStatus: w.avgStatus, last: w.nights[w.nights.length - 1] };
    const m = manualStats();
    return { total: m.total, avg7: m.avg7, avgStatus: m.avgStatus, last: null };
  };

  function watchInsights(w) {
    const out = [];
    if (w.avgH != null) out.push({ s: w.avgStatus, text: `近 7 晚平均睡 ${one(w.avgH)} 小時；建議 7–9 小時，減脂期睡不夠會讓肌肉更容易流失。` });
    if (w.short7) out.push({ s: w.short7 >= 3 ? 'warn' : 'fair', text: `近 7 晚有 ${w.short7} 晚睡不到 6 小時。` });
    if (w.spread != null) out.push({ s: w.spreadStatus, text: `入睡時間的變動約 ±${Math.round(w.spread)} 分鐘；固定在 30 分鐘內最利於恢復。` });
    if (w.rhr7 != null && w.rhr30 != null && w.rhr7 > w.rhr30 + 3) out.push({ s: 'fair', text: '靜止心率比平常高，可能是疲勞、睡眠不足、生病或訓練量過大的訊號。' });
    if (w.hrvStatus && w.hrvStatus !== 'good') out.push({ s: w.hrvStatus, text: 'HRV 比平常低，代表恢復不足，可以減少高強度訓練、早點睡。' });
    return out;
  }
  function manualInsights(m) {
    const out = [];
    if (m.avg7 != null) out.push({ s: m.avgStatus, text: `近 7 晚平均睡 ${one(m.avg7)} 小時（手動紀錄）；建議 7–9 小時。` });
    if (m.spread != null) out.push({ s: spreadStatus(m.spread), text: `就寢時間的變動約 ±${Math.round(m.spread)} 分鐘；固定在 30 分鐘內最利於恢復。` });
    if (m.short7) out.push({ s: m.short7 >= 3 ? 'warn' : 'fair', text: `近 7 晚有 ${m.short7} 晚睡不到 6 小時。` });
    if (m.quality7 != null) out.push({ s: m.quality7 >= 4 ? 'good' : m.quality7 >= 3 ? 'fair' : 'warn', text: `自評睡眠品質平均 ${one(m.quality7)}／5。` });
    return out;
  }

  // ---------- 最近一晚 ----------
  const span = (min) => {
    const m = Math.round(min), h = Math.floor(m / 60);
    return `<span class="val">${h ? `<span class="n">${h}</span><span class="u">時</span>` : ''}<span class="n">${m % 60}</span><span class="u">分</span></span>`;
  };

  function nightPlate(w) {
    const n = w.nights[w.nights.length - 1];
    const sums = n.staged ? [['深層', n.deepMin, 4], ['核心', n.coreMin, 3], ['快速動眼', n.remMin, 2], ['清醒', n.awakeMin, 1]] : [];
    const totals = sums.length ? `<ul class="night-sum">${sums.map(([l, m, i]) => `<li><span><i class="n${i}"></i>${l}</span>${span(m)}</li>`).join('')}</ul>` : '';
    // 沒有逐段資料時，畫整晚的長條和各期比例
    const bar = `<div class="night-bar" aria-hidden="true">${sums.length ? sums.map(([, m, i]) => `<i class="n${i}" style="flex-grow:${m}"></i>`).join('') : '<i class="n3" style="flex-grow:1"></i>'}</div><p class="night-t"><span>${clock(n.start)}</span><span>${clock(n.end)}</span></p>`;
    return `<div class="night">${segsOf(w, n).length ? '<div data-hyp></div>' : bar}${totals}</div>`;
  }
  // 那一晚的逐段分期（只保留最近 21 天）
  function segsOf(w, n) {
    const t0 = Date.parse(n.start), t1 = Date.parse(n.end);
    return (w.h.samples || []).filter((s) => LANES.some(([k]) => k === s.stage) && Date.parse(s.start) >= t0 - 6e4 && Date.parse(s.end) <= t1 + 6e4)
      .map((s) => ({ stage: s.stage, from: (Date.parse(s.start) - t0) / 6e4, to: (Date.parse(s.end) - t0) / 6e4 }));
  }
  function drawNight(el, w) {
    if (!el) return;
    if (!w.nights.length) {
      // 還沒有數據時的示意圖
      const s = [['core', 0, 18], ['deep', 18, 62], ['core', 62, 88], ['rem', 88, 104], ['core', 104, 142], ['deep', 142, 176], ['core', 176, 204], ['rem', 204, 232], ['awake', 232, 240], ['core', 240, 296], ['rem', 296, 332], ['core', 332, 384], ['rem', 384, 418], ['awake', 418, 426], ['core', 426, 450]];
      const at = (m) => `第 ${(m / 60).toFixed(1)} 小時`;
      HS.charts.hypnogram(el, { lanes: LANES, segs: s.map(([stage, from, to]) => ({ stage, from, to })), total: 450, times: [[0, '入睡'], [450, '起床']], clockAt: at, label: '示意圖：接上手錶後，每天會看到昨晚的睡眠分期' });
      return;
    }
    const n = w.nights[w.nights.length - 1], t0 = Date.parse(n.start), total = (Date.parse(n.end) - t0) / 6e4;
    const at = (m) => clock(new Date(t0 + m * 6e4));
    const times = [[0, at(0)]];
    for (let h = 2; h * 60 < total - 60; h += 2) times.push([h * 60, at(h * 60)]);
    times.push([total, at(total)]);
    HS.charts.hypnogram(el, { lanes: LANES, segs: segsOf(w, n), total, times, clockAt: at, label: `${md(n.date)} 的睡眠分期，${clock(n.start)} 到 ${clock(n.end)}` });
  }

  // ---------- 內容 ----------
  const tile = (label, v, unit, s, small) => `<div class="tile"><span class="tile-h">${mark(s)}${label}${s ? `<span class="vh">，${HS.STATUS[s].label}</span>` : ''}</span>${val(v, unit)}<small>${esc(small || '')}</small></div>`;

  function nightTable(w) {
    const m = (n, v) => (n.staged ? (v / 60).toFixed(1) : '—');
    return `<div class="table-wrap" tabindex="0"><table>
      <thead><tr><th scope="col">起床日</th><th scope="col">入睡</th><th scope="col">起床</th><th scope="col">睡眠 小時</th><th scope="col">深層</th><th scope="col">核心</th><th scope="col">快速動眼</th><th scope="col">清醒</th></tr></thead>
      <tbody>${w.nights.slice(-30).reverse().map((n) => `<tr><th scope="row">${esc(md(n.date))}</th><td>${clock(n.start)}</td><td>${clock(n.end)}</td><td>${(n.asleepMin / 60).toFixed(1)}</td><td>${m(n, n.deepMin)}</td><td>${m(n, n.coreMin)}</td><td>${m(n, n.remMin)}</td><td>${(n.awakeMin / 60).toFixed(1)}</td></tr>`).join('')}</tbody></table></div>`;
  }

  function watchSections(w, ins) {
    const legend = [['1', '深層'], ['2', '核心'], ['3', '快速動眼'], ['0', '清醒']].map(([i, l]) => `<span><i class="st-${i}"></i>${l}</span>`).join('');
    return `${HS.section('近 7 晚', '手錶的分期是估計值，看長期趨勢比單晚準確', `<div class="tiles">
        ${tile('平均睡眠', one(w.avgH), '小時', w.avgStatus, '目標 7–9 小時')}
        ${tile('入睡時間變動', w.spread == null ? '—' : `±${Math.round(w.spread)}`, '分', w.spreadStatus, '30 分鐘內最好')}
        ${tile('深層睡眠', one(w.deep), '%', w.deepStatus, '一般約 13–23%')}
        ${tile('快速動眼期', one(w.rem), '%', w.remStatus, '一般約 20–25%')}
      </div>${ins.length ? HS.says(ins) : ''}`)}
      ${HS.section('作息', '最近 14 晚，從入睡到起床', '<div><p class="legend"><span><i class="key-on"></i>睡滿 7 小時</span><span><i class="key-off"></i>不到 7 小時</span></p><div data-nights></div></div>')}
      ${HS.section('每晚睡了多久', '最近 14 晚，單位小時；虛線是 7 小時', `<div class="stages"><p class="legend">${legend}</p><div data-stages></div></div><div class="folds">${HS.fold('每晚明細', nightTable(w), { small: `最近 ${Math.min(30, w.nights.length)} 晚` })}</div>`)}
      ${w.rhr.length || w.hrv.length ? HS.section('恢復狀況', '靜止心率越低、HRV 越高，通常代表恢復得越好', `
        ${w.rhr.length ? `<div><h3 class="sub-h">${mark(w.rhrStatus)} 靜止心率 <small>7 日平均 ${one(w.rhr7)} 次／分${w.rhr30 != null ? `，30 日平均 ${one(w.rhr30)}` : ''}</small></h3><div data-rhr></div></div>` : ''}
        ${w.hrv.length ? `<div><h3 class="sub-h">${mark(w.hrvStatus)} HRV <small>7 日平均 ${one(w.hrv7)} ms${w.hrv30 != null ? `，30 日平均 ${one(w.hrv30)}` : ''}</small></h3><div data-hrv></div></div>` : ''}`) : ''}`;
  }

  const entryRow = (e) => {
    const h = hoursOf(e);
    return `<details class="fold log"><summary><span class="log-d"><span class="n">${esc(md(e.date))}</span><small>${HS.weekday(e.date)}</small></span>
      <span class="log-t"><b>${h.toFixed(1)} 小時</b><small>${esc(e.bedtime)} 到 ${esc(e.wake)}${e.quality ? `・品質${QUALITY[e.quality]}` : ''}</small></span></summary>
      <div class="fold-body">${HS.state(HS.grade('sleepHours', h))}${e.awakenings != null ? `<p class="note">夜醒 ${e.awakenings} 次</p>` : ''}${e.notes ? `<p class="note">備註：${esc(e.notes)}</p>` : ''}
      <div class="btn-row"><button type="button" class="btn small" data-act="edit" data-id="${esc(e.id)}">${icon('edit')}編輯</button><button type="button" class="btn small danger" data-act="delete" data-id="${esc(e.id)}">${icon('trash')}刪除</button></div></div></details>`;
  };

  // ---------- 手動紀錄表單 ----------
  function formBody(e) {
    return `<form novalidate class="form-grid">
      <label class="field full"><span>日期（起床當天）</span><input type="date" name="date" value="${esc(e.date)}"></label>
      <label class="field"><span>就寢時間</span><input type="time" name="bedtime" value="${esc(e.bedtime)}"></label>
      <label class="field"><span>起床時間</span><input type="time" name="wake" value="${esc(e.wake)}"></label>
      <label class="field"><span>睡眠品質</span><select name="quality">${QUALITY.map((q, i) => `<option value="${i || ''}"${Number(e.quality) === i && i ? ' selected' : ''}>${i ? `${i}・${q}` : '未填'}</option>`).join('')}</select></label>
      <label class="field"><span>夜醒次數</span><input type="number" min="0" inputmode="numeric" name="awakenings" value="${e.awakenings ?? ''}"></label>
      <label class="field full"><span>備註</span><textarea name="notes" placeholder="咖啡因、壓力、運動時間等">${esc(e.notes || '')}</textarea></label>
    </form>`;
  }

  function open(id) {
    const editing = id ? HS.store.get('sleep', id) : null;
    const e = editing ? { ...editing } : { date: HS.todayStr(), bedtime: '23:30', wake: '07:00', quality: '', awakenings: null, notes: '' };
    const sheet = HS.openSheet({
      title: editing ? '編輯睡眠紀錄' : '記錄睡眠',
      body: formBody(e),
      dismissible: false,
      foot: '<button type="button" class="btn" data-close>取消</button><button type="button" class="btn primary" data-act="save">儲存</button>',
    });
    sheet.el.querySelector('[data-act="save"]').addEventListener('click', () => {
      const f = sheet.el.querySelector('form');
      const v = (n) => f.elements[n].value;
      const rec = {
        ...e, date: v('date'), bedtime: v('bedtime'), wake: v('wake'),
        quality: v('quality') ? Number(v('quality')) : null,
        awakenings: v('awakenings') === '' ? null : Number(v('awakenings')),
        notes: v('notes').trim(),
      };
      if (!rec.date || !rec.bedtime || !rec.wake) { HS.toast('請填日期、就寢與起床時間'); return; }
      if (!HS.store.save('sleep', rec)) return;
      sheet.close();
      HS.toast(editing ? '已更新睡眠紀錄' : '已儲存睡眠紀錄');
    });
  }

  function heroOf(w, m) {
    const log = `<button type="button" class="btn" data-log-sleep>${icon('plus')}手動記錄</button>`;
    if (w.nights.length) {
      const n = w.nights[w.nights.length - 1], h = n.asleepMin / 60, days = HS.daysSince(n.date);
      const s = HS.grade('sleepHours', h);
      return HS.hero({
        title: `${days <= 0 ? '昨晚' : `${md(n.date)} 那晚`}睡了 ${h.toFixed(1)} 小時`,
        sub: `${mark(s)} ${HS.STATUS[s].label}・${clock(n.start)} 入睡，${clock(n.end)} 起床`,
        actions: `<div class="btn-row">${log}</div>`, plate: nightPlate(w), cls: 'hero-night',
      });
    }
    return HS.hero({
      title: HS.phrase(m.avg7 != null ? `近 7 晚平均睡 ${one(m.avg7)} 小時` : '接上手錶，就知道睡得好不好'),
      sub: '在 iPhone 設定好捷徑後，每天早上會自動把 Apple Watch 記錄的睡眠、靜止心率和 HRV 傳進來。',
      actions: `<div class="btn-row"><a class="btn primary" href="setup.html">打開設定教學</a>${log}</div>`,
      plate: '<div class="night is-sample"><div data-hyp></div><p class="note">示意圖，不是你的數據</p></div>', cls: 'hero-night',
    });
  }

  HS.views.sleep = {
    title: '睡眠',
    render(root) {
      const w = watchStats();
      const m = manualStats();
      const has = w.nights.length > 0;
      const st = HS.health ? HS.health.status() : { busy: false, error: '' };
      const alerts = [st.error, ...((w.h && w.h.problems) || [])].filter(Boolean).map((t) => `<p class="alert">${mark('warn')}<span>${esc(t)}</span></p>`).join('');
      const last = w.h && w.h.lastImport;
      const mi = manualInsights(m);
      root.innerHTML = `
        ${heroOf(w, m)}
        ${alerts ? `<div class="wrap">${alerts}</div>` : ''}
        ${has ? watchSections(w, watchInsights(w)) : mi.length ? HS.section('近 7 晚', '依手動紀錄計算', HS.says(mi)) : ''}
        ${HS.section('手動紀錄', '沒戴錶的晚上可以在這裡補記', m.total ? `<div class="folds">${m.list.map(entryRow).join('')}</div>` : `<p class="lead">目前沒有手動紀錄。</p><div class="btn-row"><button type="button" class="btn" data-log-sleep>${icon('plus')}記錄一晚</button></div>`)}
        ${HS.A.sections.sleep ? HS.section('怎麼看睡眠數據', '', `<p class="lead">${esc(HS.A.sections.sleep)}</p>`) : ''}
        ${HS.foot(last ? `<p>Apple Watch 最後匯入 ${esc(md(last.at.slice(0, 10)))} ${clock(last.at)}，共 ${w.nights.length} 晚</p>` : '')}`;

      root.onclick = (ev) => {
        const b = ev.target.closest('[data-act]');
        if (!b) return;
        if (b.dataset.act === 'edit') open(b.dataset.id);
        if (b.dataset.act === 'delete') {
          const e = HS.store.get('sleep', b.dataset.id);
          if (e && window.confirm(`刪除 ${fmtDate(e.date)} 的睡眠紀錄？刪除後無法復原。`)) {
            HS.store.remove('sleep', e.id);
            HS.toast('已刪除');
          }
        }
      };
      drawNight(root.querySelector('[data-hyp]'), w);
      if (!has) return;

      const two = w.nights.slice(-14);
      HS.charts.nights(root.querySelector('[data-nights]'), {
        label: '最近 14 晚的作息',
        items: two.map((n) => {
          const a = fromSix(isoMin(n.start));
          return { label: md(n.date), tip: `${md(n.date)} ${HS.weekday(n.date)}`, a, b: a + (Date.parse(n.end) - Date.parse(n.start)) / 6e4, from: clock(n.start), to: clock(n.end), hours: `睡 ${(n.asleepMin / 60).toFixed(1)} 小時`, good: n.asleepMin >= 420 };
        }),
      });
      const hrs = (v) => v / 60;
      const sets = [
        { label: '深層', cls: 'st-1', data: two.map((n) => (n.staged ? hrs(n.deepMin) : 0)) },
        { label: '核心', cls: 'st-2', data: two.map((n) => (n.staged ? hrs(n.coreMin) : 0)) },
        { label: '快速動眼', cls: 'st-3', data: two.map((n) => (n.staged ? hrs(n.remMin) : 0)) },
      ];
      if (two.some((n) => !n.staged)) sets.push({ label: '睡眠（沒有分期）', cls: 'st-2', data: two.map((n) => (n.staged ? 0 : hrs(n.asleepMin))) });
      sets.push({ label: '清醒', cls: 'st-0', data: two.map((n) => hrs(n.awakeMin)) });
      HS.charts.stack(root.querySelector('[data-stages]'), { labels: two.map((n) => md(n.date)), sets, unit: ' 小時', target: 7, step: 2, label: '每晚睡眠分期' });
      const crit = HS.A.criteria.restingHR;
      HS.charts.line(root.querySelector('[data-rhr]'), { points: w.rhr.slice(-30).map((x) => ({ t: HS.time(x.date), v: x.bpm, s: HS.grade('restingHR', x.bpm) })), zones: crit && crit.zones, unit: '次／分', label: '靜止心率' });
      HS.charts.line(root.querySelector('[data-hrv]'), { points: w.hrv.slice(-30).map((x) => ({ t: HS.time(x.date), v: x.ms })), unit: 'ms', label: 'HRV' });
    },
  };

  HS.sleep = { hoursOf, open };
})();
