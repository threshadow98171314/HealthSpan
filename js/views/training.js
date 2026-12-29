/* 訓練：肌群熱區 → 現在的狀況 → 紀錄（新增、編輯、刪除）→ 各肌群組數 → 每週次數 → 主要動作進步 → Apple Watch */
(() => {
  'use strict';

  const HS = window.HS;
  const { esc, md, val, mark, icon, fmtDate, fmtNum } = HS;
  const DAY = 864e5;
  const MAJOR = ['chest', 'back', 'shoulders', 'quads', 'hamstrings', 'glutes', 'biceps', 'triceps'];
  const M = () => HS.training.MUSCLES;
  let period = null; // 熱區顯示這週或近 4 週平均
  let shown = 4; // 紀錄先顯示幾筆

  const isCardio = (ex) => ex.muscle === 'cardio';
  const kgOf = (x) => HS.training.kgOf(x);
  // Epley 公式估計 1RM，只採 12 下以內的組
  const e1rm = (w, reps) => (w > 0 && reps > 0 && reps <= 12 ? w * (1 + reps / 30) : 0);

  // 訓練量只計算有標單位（可換算成公斤）的組
  function summary(s) {
    const out = { sets: 0, volume: 0, cardioMin: 0, byMuscle: {} };
    for (const ex of s.exercises) {
      for (const x of ex.sets) {
        if (isCardio(ex)) { out.cardioMin += x.min || 0; continue; }
        if (!(x.reps > 0)) continue;
        out.sets++;
        out.volume += (kgOf(x) || 0) * x.reps;
        out.byMuscle[ex.muscle] = (out.byMuscle[ex.muscle] || 0) + 1;
      }
    }
    return out;
  }
  function add(acc, x) {
    acc.sets += x.sets; acc.volume += x.volume; acc.cardioMin += x.cardioMin;
    for (const [m, n] of Object.entries(x.byMuscle)) acc.byMuscle[m] = (acc.byMuscle[m] || 0) + n;
    return acc;
  }
  const zero = () => ({ sets: 0, volume: 0, cardioMin: 0, byMuscle: {} });

  const weekStart = (t) => {
    const d = new Date(t);
    d.setHours(0, 0, 0, 0);
    d.setDate(d.getDate() - ((d.getDay() + 6) % 7));
    return d.getTime();
  };

  function stats() {
    const list = HS.store.list('training');
    const now = Date.now();
    const age = (s) => (now - HS.time(s.date)) / DAY;
    const last7 = list.filter((s) => age(s) < 7);
    const prev7 = list.filter((s) => age(s) >= 7 && age(s) < 14);
    const monday = weekStart(now);
    const weeks = [];
    for (let i = 11; i >= 0; i--) {
      const start = monday - i * 7 * DAY;
      weeks.push({ start, n: list.filter((s) => HS.time(s.date) >= start && HS.time(s.date) < start + 7 * DAY).length });
    }
    // 主要動作進步：有單位的用公斤，機台刻度沒有單位時用刻度數字（同一台機器前後仍可比較）
    const lifts = {};
    for (const s of list) {
      for (const ex of s.exercises) {
        if (isCardio(ex) || ex.muscle === 'core') continue;
        const vals = ex.sets.map((x) => ({ v: e1rm(kgOf(x) ?? x.w, x.reps), kg: kgOf(x) != null, bar: !!x.bar }));
        const best = Math.max(0, ...vals.map((x) => x.v));
        if (!best) continue;
        const l = (lifts[ex.name] = lifts[ex.name] || { byDate: {}, kg: 0, scale: 0, bar: false });
        l.byDate[s.date] = Math.max(l.byDate[s.date] || 0, Math.round(best * 10) / 10);
        vals.forEach((x) => { if (x.kg) l.kg++; else l.scale++; if (x.bar) l.bar = true; });
      }
    }
    const liftSeries = Object.entries(lifts)
      .map(([name, l]) => [name, Object.entries(l.byDate).map(([date, v]) => ({ date, t: HS.time(date), v, source: '' })).sort((a, b) => a.t - b.t),
        l.scale && !l.kg ? '機台刻度' : l.kg && !l.scale ? (l.bar ? 'kg（不含空槓）' : 'kg') : '單位混用'])
      .sort((a, b) => b[1].length - a[1].length)
      .slice(0, 6);
    const avgOf = (weeksN) => Object.fromEntries(Object.entries(list.filter((s) => age(s) < weeksN * 7).map(summary).reduce(add, zero()).byMuscle).map(([m, n]) => [m, n / weeksN]));
    return {
      list, total: list.length, week: last7.length, weekStatus: HS.grade('weeklySessions', last7.length),
      lastDate: list[0] && list[0].date,
      last7: last7.map(summary).reduce(add, zero()), prev7: prev7.map(summary).reduce(add, zero()),
      weeks, liftSeries, monday,
      thisWeek: list.filter((s) => HS.time(s.date) >= monday),
      avgSessions8: list.filter((s) => age(s) < 56).length / 8,
      avgSets4: avgOf(4), avgSetsByMuscle8: avgOf(8),
      weekSets: (start) => list.filter((s) => HS.time(s.date) >= start && HS.time(s.date) < start + 7 * DAY).map(summary).reduce(add, zero()),
      weekStart,
    };
  }
  HS.trainingStats = stats;

  // ---------- 文字格式 ----------
  // 機台名稱拆成「中文名稱」和「型號」，例如 AB-12 - Chest Press 推胸機
  function splitName(raw) {
    const s = String(raw);
    const cjk = s.search(/[㐀-鿿]/);
    if (cjk <= 0) return [s, ''];
    const head = s.slice(0, cjk).trim(), zh = s.slice(cjk).trim();
    if (!/[A-Za-z0-9]/.test(head) || /[（(]$/.test(head)) return [s, ''];
    const code = head.split(/\s+/)[0];
    return [zh.replace(/^版 - /, ''), /[0-9-]|^[A-Z]{2,}/.test(code) ? code : head];
  }
  HS.splitName = splitName;

  // 一組的重量，例如「空槓＋每邊 25 lbs」；機台刻度沒有單位就只顯示數字
  function loadLabel(x) {
    if (x.w == null) return x.bar ? '空槓' : x.kg != null ? `${x.kg} kg` : '自體重';
    return `${x.bar ? '空槓＋' : ''}${x.perSide ? '每邊 ' : ''}${x.w}${x.unit ? ` ${x.unit}` : ''}`;
  }
  // 連續相同的組合併：20 kg × 12 下 × 2 組
  function setGroups(ex) {
    if (isCardio(ex)) return ex.sets.map((x) => [`${x.min || 0} 分鐘`, x.km ? `${x.km} km` : '']);
    const out = [];
    for (const x of ex.sets) {
      const l = loadLabel(x), last = out[out.length - 1];
      if (last && last.l === l && last.r === x.reps) last.n++;
      else out.push({ l, r: x.reps, n: 1 });
    }
    return out.map((g) => [g.l, `${g.r || 0}\u00a0下${g.n > 1 ? `\u00a0×\u00a0${g.n}\u00a0組` : ''}`]);
  }

  const chips = (ex) => `<div class="sets">${setGroups(ex).map(([a, b]) => `<span><b>${esc(a)}</b>${b ? ` ${esc(b)}` : ''}</span>`).join('')}</div>`;

  // 某個動作上次做的最重一組（每週計畫用）
  HS.lastLift = (name, muscle) => {
    for (const s of HS.store.list('training')) {
      const ex = s.exercises.find((e) => e.name === name && (!muscle || e.muscle === muscle));
      if (!ex) continue;
      const best = ex.sets.filter((x) => x.reps > 0).sort((a, b) => (b.w || 0) - (a.w || 0) || b.reps - a.reps)[0];
      if (best) return { date: s.date, text: `${loadLabel(best)} ×\u00a0${best.reps}\u00a0下` };
    }
    return null;
  };

  // ---------- 目標與熱區 ----------
  const target = () => (HS.planTarget ? HS.planTarget() : 4);
  // 每週目標組數：以「每週計畫」為準，沒有計畫時用一般建議 10–20 組
  function muscleTargets() {
    const p = HS.A.weeklyPlan;
    return p && p.muscleTargets ? p.muscleTargets : Object.fromEntries(MAJOR.map((m) => [m, [10, 20]]));
  }
  // 人體圖上的部位對應到紀錄裡的肌群；of(肌群) 回傳 { n, full }：n 組、full 組算全亮
  const SAME = { traps: 'back', sides: 'core', adductors: 'quads' };
  HS.muscleLevel = (of) => (part) => {
    if (part === 'knee' || part === 'forearm') return 0;
    const { n, full } = of(SAME[part] || part);
    if (!n) return 0;
    const r = n / full;
    return r >= 1 ? 4 : r >= 0.7 ? 3 : r >= 0.35 ? 2 : 1;
  };
  const setsNow = (st) => (period === 'week' ? st.thisWeek.map(summary).reduce(add, zero()).byMuscle : st.avgSets4);
  const heat = (st) => {
    const t = muscleTargets(), sets = setsNow(st);
    return HS.muscleLevel((m) => ({ n: sets[m] || 0, full: t[m] ? t[m][0] || t[m][1] : 6 }));
  };

  function plate(st) {
    return `<div class="plate plate-heat">
      <div class="seg" role="group" aria-label="熱區顯示的期間">${[['week', '這週'], ['4w', '近 4 週平均']].map(([k, l]) => `<button type="button" data-period="${k}" aria-pressed="${period === k}">${l}</button>`).join('')}</div>
      <div data-heat>${HS.figure.pair(heat(st))}</div>
      <p class="heat-key"><span>沒練到</span>${[0, 1, 2, 3, 4].map((n) => `<i class="lv${n}"></i>`).join('')}<span>達到每週目標組數</span></p>
    </div>`;
  }

  // 目標組數和實際組數：色帶是目標範圍，實心條是實際
  function bullets(st) {
    const sets = setsNow(st), t = muscleTargets();
    const max = Math.max(...Object.entries(t).map(([m, [, hi]]) => Math.max(hi, sets[m] || 0))) * 1.08;
    return `<ul class="bullets">${Object.entries(t).map(([m, [lo, hi]]) => {
      const n = sets[m] || 0, s = lo === 0 && n === 0 ? 'info' : HS.vsTarget(n, [lo, hi]);
      return `<li><span class="b-name">${mark(s)}${esc(M()[m])}<span class="vh">，${HS.STATUS[s].label}</span></span>
        <span class="b-track" aria-hidden="true"><i style="left:${(lo / max) * 100}%;width:${((hi - lo) / max) * 100}%"></i><b style="width:${(n / max) * 100}%"></b></span>
        <span class="b-val"><span class="n">${Number.isInteger(n) ? n : n.toFixed(1)}</span><small>目標 ${lo}–${hi}${lo === 0 ? '，可選' : ''}</small></span></li>`;
    }).join('')}</ul>`;
  }

  // ---------- 依紀錄即時計算的分析（規則式） ----------
  const watchSessions = () => (HS.health ? HS.health.sessions() : []);
  const spanMin = (x) => Math.round((Date.parse(x.end) - Date.parse(x.start)) / 60000);

  function insights(st) {
    if (!st.total) return [];
    const out = [];
    const gap = HS.daysSince(st.lastDate);
    if (gap >= 8) out.push({ s: gap >= 14 ? 'warn' : 'fair', text: `距離上次訓練已經 ${gap} 天，恢復的前兩週重量先降 10–20%。` });
    else out.push({ s: st.weekStatus, text: `近 7 天訓練 ${st.week} 次；每週計畫是 ${target()} 次。` });
    const targets = muscleTargets();
    const low = Object.entries(targets).filter(([m, [lo]]) => lo > 0 && (st.last7.byMuscle[m] || 0) < lo).map(([m]) => M()[m]);
    if (st.week && low.length) out.push({ s: 'fair', text: `近 7 天還沒達到每週目標組數的肌群：${low.join('、')}。` });
    const high = Object.entries(targets).filter(([m, [, hi]]) => (st.last7.byMuscle[m] || 0) > Math.max(hi * 1.3, 20)).map(([m]) => `${M()[m]} ${st.last7.byMuscle[m]} 組`);
    if (high.length) out.push({ s: 'fair', text: `${high.join('、')}，明顯超過目標，留意恢復與關節負擔。` });
    if (st.prev7.volume > 0 && st.last7.volume > 0) {
      const r = st.last7.volume / st.prev7.volume - 1;
      out.push({ s: r < -0.3 ? 'fair' : 'good', text: `近 7 天訓練量 ${fmtNum(st.last7.volume)} kg，比前 7 天${r >= 0 ? '多' : '少'} ${Math.abs(Math.round(r * 100))}%。` });
    }
    // 手錶記到、但那天沒有重訓紀錄的運動，視為有氧
    const logged = new Set(st.list.map((s) => s.date));
    const watchMin = watchSessions().filter((x) => HS.daysSince(x.date) < 7 && !logged.has(x.date)).reduce((a, x) => a + (x.activeMin || spanMin(x)), 0);
    const cardio = st.last7.cardioMin + watchMin;
    const from = !watchMin ? '' : watchMin === cardio ? '（由 Apple Watch 記錄）' : `（其中 ${watchMin} 分鐘由 Apple Watch 記錄）`;
    out.push({ s: cardio >= 60 ? 'good' : 'fair', text: `近 7 天有氧 ${cardio} 分鐘${from}${cardio >= 60 ? '，達到建議的每週 60–135 分鐘。' : '；為了提升 HDL、降低血壓，建議每週 60–135 分鐘。'}` });
    return out;
  }
  const says = (list) => `<ul class="says">${list.map((i) => `<li>${mark(i.s)}<span>${esc(i.text)}</span></li>`).join('')}</ul>`;
  HS.says = says;

  // ---------- 主要動作 ----------
  const liftUnit = (unit) => (unit.startsWith('kg') ? 'kg' : '');
  function liftRow([name, pts, unit]) {
    const [zh, code] = splitName(name);
    const last = pts[pts.length - 1], d = last.v - pts[0].v;
    return `<button type="button" class="row lift" data-lift="${esc(name)}">
      <span class="row-name"><b>${esc(zh)}</b><small>${esc([code, pts.length > 1 ? `比 ${md(pts[0].t)} ${Math.abs(d) < 0.05 ? '持平' : `${d > 0 ? '進步' : '下降'} ${Math.abs(d).toFixed(1)}`}` : '只有一次紀錄'].filter(Boolean).join('・'))}</small></span>
      ${HS.spark(pts, 84, 34) || '<span></span>'}
      <span class="row-val">${val(last.v, liftUnit(unit) || '刻度')}</span>${icon('chev')}
    </button>`;
  }
  function liftDetail(name) {
    const l = stats().liftSeries.find((x) => x[0] === name);
    if (!l) return;
    const [, pts, unit] = l;
    const [zh, code] = splitName(name);
    const last = pts[pts.length - 1];
    const sheet = HS.openSheet({
      title: zh,
      body: `<div class="dt-top"><span class="dt-val">${val(last.v, liftUnit(unit) || '刻度')}</span></div>
        <p class="dt-sub">${HS.dots([code, `${fmtDate(last.date)} 估計最大重量`, unit])}</p>
        ${pts.length > 1 ? '<h3>趨勢</h3><div data-line></div>' : ''}
        <p class="note" style="margin-top:16px">「估計最大重量」是用重量和次數推算出一次能舉起的極限（Epley 公式，只採 12 下以內的組），用來比較前後有沒有變強，不需要真的去測。</p>
        <h3>歷次紀錄</h3>
        <ul class="hist plain">${stats().list.filter((s) => s.exercises.some((e) => e.name === name)).map((s) => `<li><div><b>${esc(fmtDate(s.date))}</b>${s.exercises.filter((e) => e.name === name).map(chips).join('')}</div></li>`).join('')}</ul>`,
    });
    if (pts.length > 1) HS.charts.line(sheet.el.querySelector('[data-line]'), { points: pts, unit: liftUnit(unit), fmt: (v) => String(v), label: zh });
  }

  // ---------- 紀錄 ----------
  function sessionItem(s, open) {
    const x = summary(s);
    // 同一天手錶記到最長的一次運動，當作這次訓練的實際時間
    const watch = watchSessions().filter((y) => y.date === s.date).sort((a, b) => spanMin(b) - spanMin(a))[0];
    const small = [`${x.sets} 組`, x.volume ? `總量 ${fmtNum(x.volume)} kg` : '', x.cardioMin ? `有氧 ${x.cardioMin} 分鐘` : '', s.durationMin ? `${s.durationMin} 分鐘` : ''].filter(Boolean).join('・');
    return `<details class="fold log"${open ? ' open' : ''}>
      <summary><span class="log-d"><span class="n">${esc(md(s.date))}</span><small>${HS.weekday(s.date)}</small></span><span class="log-t"><b>${esc(s.title || '訓練')}</b><small>${esc(small)}</small></span></summary>
      <div class="fold-body">
        ${watch ? `<p class="note">Apple Watch 記錄 ${HS.clock(watch.start)}–${HS.clock(watch.end)}</p>` : ''}
        <ul class="log-ex">${s.exercises.map((ex) => {
          const [zh, code] = splitName(ex.name);
          return `<li><p><b>${esc(zh)}</b> <small>${esc([code, M()[ex.muscle]].filter(Boolean).join('・'))}</small></p>
            ${chips(ex)}
            ${ex.note ? `<p class="note">${esc(ex.note)}</p>` : ''}${ex.inferred ? `<p class="note">${esc(ex.inferred)}${ex.originalName ? `（原寫「${esc(ex.originalName)}」）` : ''}</p>` : ''}</li>`;
        }).join('')}</ul>
        ${s.notes ? `<p class="note">備註：${esc(s.notes)}</p>` : ''}
        ${s.readonly ? '' : `<div class="btn-row"><button type="button" class="btn small" data-act="edit" data-id="${esc(s.id)}">${icon('edit')}編輯</button><button type="button" class="btn small danger" data-act="delete" data-id="${esc(s.id)}">${icon('trash')}刪除</button></div>`}
      </div></details>`;
  }
  const logList = (st) => `<div class="folds">${st.list.slice(0, shown).map((s, i) => sessionItem(s, i === 0)).join('')}</div>${st.total > shown ? `<button type="button" class="btn" data-act="more">顯示其他 ${st.total - shown} 筆</button>` : ''}`;

  // ---------- Apple Watch ----------
  function watchBlock(st) {
    const h = HS.health.data();
    const status = HS.health.status();
    const list = watchSessions();
    const alerts = [status.error, ...h.problems].filter(Boolean).map((t) => `<p class="alert">${mark('warn')}<span>${esc(t)}</span></p>`).join('');
    if (!list.length && !h.exerciseMin.length) {
      return `${alerts}<p class="lead">還沒有收到運動數據。照教學建立「HealthSpan 運動上傳」捷徑後，每天會自動帶入運動時段和分鐘數。</p><div class="btn-row"><a class="btn" href="setup.html">打開設定教學</a></div>`;
    }
    const logged = new Set(st.list.map((s) => s.date));
    return `${alerts}${h.exerciseMin.length ? '<div data-ex-min></div>' : ''}
      ${list.length ? `<div class="folds">${HS.fold('運動時段', `<ul class="hist plain">${list.slice(0, 20).map((x) => `<li><span><b>${esc(md(x.date))} ${HS.weekday(x.date)}　${esc(x.name || '運動')}</b><small>${HS.clock(x.start)}–${HS.clock(x.end)}・${logged.has(x.date) ? '有訓練紀錄' : '沒有訓練紀錄'}</small></span>${val(x.activeMin || spanMin(x), '分')}</li>`).join('')}</ul>`, { small: `最近 ${Math.min(20, list.length)} 次` })}</div>` : ''}`;
  }

  function title(st) {
    if (!st.total) return '記下第一次訓練，這裡就會開始統計';
    const n = st.thisWeek.length, gap = HS.daysSince(st.lastDate);
    if (n >= target()) return `這週練了 ${n} 次，達成計畫`;
    if (gap >= 10) return `已經 ${gap} 天沒有重訓，這週重新開始`;
    return n ? `這週練了 ${n} 次，再 ${target() - n} 次就達成` : '這週還沒開始練';
  }

  HS.views.training = {
    title: '訓練',
    render(root) {
      const st = stats();
      if (period == null) period = st.thisWeek.length ? 'week' : '4w';
      const last = HS.health && HS.health.data().received;
      const got = last && (last.exercise || last.workout);
      root.innerHTML = `
        ${HS.hero({
          title: HS.phrase(title(st)),
          sub: st.total ? `共 ${st.total} 次紀錄・最近一次 ${md(st.lastDate)}` : '記下動作、重量和次數，會自動算出每週次數、各肌群組數和進步幅度。',
          actions: `<div class="btn-row"><button type="button" class="btn primary" data-log>${icon('plus')}記錄訓練</button></div>`,
          plate: plate(st),
          cls: 'hero-heat',
        })}
        ${st.total ? HS.section('現在的狀況', '依紀錄即時計算', `${says(insights(st))}${HS.A.sections.training ? `<div class="folds">${HS.fold('AI 評語', `<p class="lead">${esc(HS.A.sections.training)}</p>`)}</div>` : ''}`) : ''}
        ${st.total ? HS.section('訓練紀錄', `共 ${st.total} 次，點開可以編輯或刪除`, `<div data-log-list>${logList(st)}</div>`) : ''}
        ${st.total ? HS.section('各肌群組數', `<span data-period-name>${period === 'week' ? '這週' : '近 4 週，每週平均'}</span>；色帶是每週目標`, `<div data-bullets>${bullets(st)}</div>`) : ''}
        ${st.total ? HS.section('每週次數', `近 12 週；虛線是計畫的每週 ${target()} 次`, '<div data-weeks></div>') : ''}
        ${st.liftSeries.length ? HS.section('主要動作進步', '估計最大重量，點開看趨勢', `<div class="rows">${st.liftSeries.map(liftRow).join('')}</div>`) : ''}
        ${HS.health ? HS.section('Apple Watch 運動', got ? `最後收到 ${md(got.slice(0, 10))}${HS.health.data().exerciseMin.length ? '；虛線是每天 30 分鐘' : ''}` : '尚未收到', watchBlock(st)) : ''}
        ${HS.foot('<p>訓練和睡眠紀錄會自動同步到你的私人數據倉庫；沒有網路時先存在這台裝置，連線後自動補傳。</p>')}`;

      root.onclick = (e) => {
        const p = e.target.closest('[data-period]');
        if (p) {
          period = p.dataset.period;
          root.querySelectorAll('[data-period]').forEach((b) => b.setAttribute('aria-pressed', String(b === p)));
          root.querySelector('[data-heat]').innerHTML = HS.figure.pair(heat(st));
          if (st.total) {
            root.querySelector('[data-bullets]').innerHTML = bullets(st);
            root.querySelector('[data-period-name]').textContent = period === 'week' ? '這週' : '近 4 週，每週平均';
          }
        }
        const lift = e.target.closest('[data-lift]');
        if (lift) liftDetail(lift.dataset.lift);
        const b = e.target.closest('[data-act]');
        if (!b) return;
        if (b.dataset.act === 'more') { shown += 100; root.querySelector('[data-log-list]').innerHTML = logList(st); }
        if (b.dataset.act === 'edit') HS.training.open(b.dataset.id);
        if (b.dataset.act === 'delete') {
          const s = HS.store.get('training', b.dataset.id);
          if (s && window.confirm(`刪除 ${fmtDate(s.date)} 的「${s.title || '訓練'}」紀錄？刪除後無法復原。`)) {
            HS.store.remove('training', s.id);
            HS.toast('已刪除');
          }
        }
      };

      HS.charts.bars(root.querySelector('[data-weeks]'), {
        items: st.weeks.map((w) => ({ label: md(w.start), tip: `${md(w.start)} 起的一週`, value: w.n, on: w.n >= target() })),
        target: target(), unit: ' 次', label: '每週訓練次數',
      });
      const exMin = HS.health ? HS.health.data().exerciseMin.slice(-14) : [];
      HS.charts.bars(root.querySelector('[data-ex-min]'), {
        items: exMin.map((x) => ({ label: md(x.date), tip: `${md(x.date)} ${HS.weekday(x.date)}`, value: x.min, on: x.min >= 30 })),
        target: 30, unit: ' 分鐘', label: '每天運動分鐘',
      });
    },
  };
})();
