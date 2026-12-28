/* 訓練：紀錄列表（編輯／刪除）、每週頻率、各肌群組數、主要動作進步、自動分析 */
(() => {
  'use strict';

  const HS = window.HS;
  const { esc, chip, icon, fmtDate, fmtNum } = HS;
  const DAY = 864e5;
  const MAJOR = ['chest', 'back', 'shoulders', 'quads', 'hamstrings', 'glutes', 'biceps', 'triceps'];
  const WEEKDAY = '日一二三四五六';
  const M = () => HS.training.MUSCLES;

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
    // 近 8 週平均（給每週計畫比較用）
    const last56 = list.filter((s) => age(s) < 56);
    const avg8 = last56.map(summary).reduce(add, zero());
    return {
      list, total: list.length, week: last7.length, weekStatus: HS.grade('weeklySessions', last7.length),
      lastDate: list[0] && list[0].date,
      last7: last7.map(summary).reduce(add, zero()), prev7: prev7.map(summary).reduce(add, zero()),
      weeks, liftSeries,
      avgSessions8: last56.length / 8,
      avgSetsByMuscle8: Object.fromEntries(Object.entries(avg8.byMuscle).map(([m, n]) => [m, n / 8])),
      weekSets: (start) => list.filter((s) => HS.time(s.date) >= start && HS.time(s.date) < start + 7 * DAY).map(summary).reduce(add, zero()),
      weekStart,
    };
  }
  HS.trainingStats = stats;

  // 依紀錄即時計算的分析（規則式）；較完整的評估請 Claude 重新分析
  function insights(st) {
    if (!st.total) return [];
    const out = [{ s: st.weekStatus, text: `近 7 天訓練 ${st.week} 次；每週計畫是 ${target()} 次。` }];
    const gap = HS.daysSince(st.lastDate);
    if (gap >= 8) out.push({ s: gap >= 14 ? 'warn' : 'fair', text: `距離上次訓練已經 ${gap} 天。` });
    const targets = muscleTargets();
    const low = Object.entries(targets).filter(([m, [lo]]) => lo > 0 && (st.last7.byMuscle[m] || 0) < lo).map(([m]) => M()[m]);
    if (st.week && low.length) out.push({ s: 'fair', text: `近 7 天還沒達到每週目標組數的肌群：${low.join('、')}。` });
    const high = Object.entries(targets).filter(([m, [, hi]]) => (st.last7.byMuscle[m] || 0) > Math.max(hi * 1.3, 20)).map(([m]) => `${M()[m]} ${st.last7.byMuscle[m]} 組`);
    if (high.length) out.push({ s: 'fair', text: `${high.join('、')}，明顯超過目標，留意恢復與關節負擔。` });
    if (st.prev7.volume > 0 && st.last7.volume > 0) {
      const r = st.last7.volume / st.prev7.volume - 1;
      out.push({ s: r < -0.3 ? 'fair' : 'good', text: `近 7 天訓練量 ${fmtNum(st.last7.volume)} kg，比前 7 天 ${r >= 0 ? '多' : '少'} ${Math.abs(Math.round(r * 100))}%。` });
    }
    // 手錶記到、但那天沒有重訓紀錄的運動，視為有氧
    const logged = new Set(st.list.map((s) => s.date));
    const watchMin = watchSessions().filter((x) => HS.daysSince(x.date) < 7 && !logged.has(x.date)).reduce((a, x) => a + (x.activeMin || spanMin(x)), 0);
    const cardio = st.last7.cardioMin + watchMin;
    out.push({ s: cardio >= 60 ? 'good' : 'fair', text: `近 7 天有氧 ${cardio} 分鐘${watchMin ? `（其中 ${watchMin} 分鐘來自 Apple Watch）` : ''}；為了提升 HDL、降低血壓，建議每週 60–135 分鐘。` });
    for (const [name, pts, unit] of st.liftSeries.slice(0, 4)) {
      if (pts.length < 2) continue;
      const d = pts[pts.length - 1].v - pts[0].v;
      const u = unit.startsWith('kg') ? 'kg' : '';
      out.push({ s: d >= 0 ? 'good' : 'fair', text: `${name}：估計 1RM ${pts[pts.length - 1].v}${u ? ` ${u}` : `（${unit}）`}，比 ${fmtDate(pts[0].date)} ${d >= 0 ? '進步' : '下降'} ${Math.abs(d).toFixed(1)}${u ? ` ${u}` : ''}。` });
    }
    return out;
  }

  // 連續相同的組合併顯示，例如「空槓+兩邊各25lbs × 12 × 3 組」
  function setText(ex) {
    if (isCardio(ex)) return ex.sets.map((x) => `${x.min || 0} 分鐘${x.km ? `／${x.km} km` : ''}`).join('、');
    const label = (x) => `${x.load || (x.w != null ? `${x.w}${x.unit || ''}` : x.kg != null ? `${x.kg}kg` : '自體重')} × ${x.reps || 0}`;
    const groups = [];
    for (const x of ex.sets) {
      const l = label(x);
      if (groups.length && groups[groups.length - 1][0] === l) groups[groups.length - 1][1]++;
      else groups.push([l, 1]);
    }
    return groups.map(([l, n]) => (n > 1 ? `${l} × ${n} 組` : l)).join('、');
  }

  // ---------- Apple Watch ----------
  const watchSessions = () => (HS.health ? HS.health.sessions() : []);
  const spanMin = (x) => Math.round((Date.parse(x.end) - Date.parse(x.start)) / 60000);
  const clock = (iso) => { const d = new Date(iso); return `${HS.pad2(d.getHours())}:${HS.pad2(d.getMinutes())}`; };

  function watchSection(st) {
    if (!HS.health) return '';
    const h = HS.health.data();
    const status = HS.health.status();
    const list = watchSessions();
    const last = h.received.exercise || h.received.workout;
    const head = `<div class="section-head"><h2>Apple Watch 運動</h2><span class="sub">${status.busy ? '正在整理匯入檔…' : last ? `最後收到 ${esc(fmtDate(last.slice(0, 10)))}` : '尚未收到'}</span></div>
      ${[status.error, ...h.problems].filter(Boolean).map((t) => `<p class="gate-err">${esc(t)}</p>`).join('')}`;
    if (!list.length && !h.exerciseMin.length) {
      return `<section class="section">${head}<div class="card empty">
        <h3>還沒有 Apple Watch 運動數據</h3>
        <p>照「捷徑設定教學」建立「HealthSpan 運動上傳」後，每天會自動帶入運動時段與運動分鐘。</p>
        <a class="btn" href="setup.html">打開設定教學</a>
      </div></section>`;
    }
    const logged = new Set(st.list.map((s) => s.date));
    const rows = list.slice(0, 20).map((x) => `<tr>
      <th scope="row">${esc(fmtDate(x.date))}（${WEEKDAY[HS.parseDate(x.date).getDay()]}）</th>
      <td>${esc(x.name || '運動')}</td><td>${clock(x.start)}–${clock(x.end)}</td><td>${spanMin(x)}</td><td>${x.activeMin || '—'}</td>
      <td>${logged.has(x.date) ? '有' : '<span class="muted">沒有</span>'}</td></tr>`).join('');
    return `<section class="section">${head}
      <div class="grid g2">
        <div class="card"><div class="card-head"><h3>每天運動分鐘</h3><span class="muted">最近 14 天，Apple 預設目標 30 分鐘</span></div>
          <div class="chart short"><canvas id="aw-exercise" role="img" aria-label="每天運動分鐘長條圖"></canvas></div></div>
        <div class="card"><div class="card-head"><h3>運動時段</h3><span class="muted">由手錶的運動分鐘推算</span></div>
          ${rows ? `<div class="table-wrap"><table>
            <thead><tr><th scope="col">日期</th><th scope="col">類型</th><th scope="col">時間</th><th scope="col">全長 分</th><th scope="col">運動 分</th><th scope="col">訓練紀錄</th></tr></thead>
            <tbody>${rows}</tbody></table></div>` : '<p class="muted">還沒有連續 10 分鐘以上的運動。</p>'}</div>
      </div>
    </section>`;
  }

  function sessionCard(s) {
    const x = summary(s);
    const wd = WEEKDAY[HS.parseDate(s.date).getDay()];
    // 同一天手錶記到最長的一次運動，當作這次訓練的實際時間
    const watch = watchSessions().filter((y) => y.date === s.date).sort((a, b) => spanMin(b) - spanMin(a))[0];
    const meta = [`${fmtDate(s.date)}（${wd}）`, s.durationMin ? `${s.durationMin} 分鐘` : '', watch ? `Apple Watch ${clock(watch.start)}–${clock(watch.end)}` : '', `${x.sets} 組`, x.volume ? `${fmtNum(x.volume)} kg` : '', x.cardioMin ? `有氧 ${x.cardioMin} 分鐘` : ''].filter(Boolean).join('・');
    return `<div class="card log-item">
      <div class="log-head">
        <div><h3>${esc(s.title || '訓練')}</h3><div class="log-meta">${esc(meta)}</div></div>
        ${s.readonly ? '' : `<div class="btn-row">
          <button type="button" class="btn small" data-act="edit" data-id="${esc(s.id)}">${icon('edit')}編輯</button>
          <button type="button" class="btn small danger" data-act="delete" data-id="${esc(s.id)}">${icon('trash')}刪除</button>
        </div>`}
      </div>
      <div class="log-body">
        ${s.exercises.map((ex) => `<div><strong>${esc(ex.name)}</strong> <span class="muted">${esc(M()[ex.muscle] || '')}</span>　${esc(setText(ex))}${ex.note ? `<span class="muted">（${esc(ex.note)}）</span>` : ''}${ex.inferred ? `<div class="muted" style="font-size:12px">推定：${esc(ex.inferred)}${ex.originalName ? `（原寫「${esc(ex.originalName)}」）` : ''}</div>` : ''}</div>`).join('')}
        ${s.notes ? `<div class="muted">備註：${esc(s.notes)}</div>` : ''}
      </div>
    </div>`;
  }

  // 每週目標組數：以「每週計畫」為準，沒有計畫時用一般建議 10–20 組
  const target = () => (HS.planTarget ? HS.planTarget() : 4);
  function muscleTargets() {
    const p = HS.A.weeklyPlan;
    return p && p.muscleTargets ? p.muscleTargets : Object.fromEntries(MAJOR.map((m) => [m, [10, 20]]));
  }

  function muscleBars(st) {
    return Object.entries(muscleTargets()).map(([m, t]) => {
      const n = st.last7.byMuscle[m] || 0;
      const s = HS.vsTarget ? HS.vsTarget(n, t) : HS.grade('weeklySets', n);
      return `<div class="metric-row" style="padding:7px 0;border-bottom:1px solid var(--line-2)">
        <span>${esc(M()[m])} <span class="muted">目標 ${t[0]}–${t[1]}${t[0] === 0 ? '（可選）' : ''}</span></span>
        <span class="num">${n} 組 ${chip(s)}</span>
      </div>`;
    }).join('');
  }

  const STORAGE_NOTE = '紀錄會自動同步到你的私人 GitHub 數據倉庫，手機和電腦看到的是同一份；沒有網路時會先存在裝置，連線後自動補傳。';

  HS.views.training = {
    title: '訓練',
    render(root) {
      const st = stats();
      const ins = insights(st);
      root.innerHTML = `
        <header class="page-head">
          <div>
            <h1>訓練</h1>
            <div class="sub">${st.total ? `共 ${st.total} 筆・最近一次 ${esc(fmtDate(st.lastDate))}（${esc(HS.ago(st.lastDate))}）` : '尚無紀錄'}</div>
          </div>
          <button type="button" class="btn primary desktop-only" data-act="new">${icon('plus')}記錄訓練</button>
        </header>

        <section class="card hero">
          ${HS.sectionComment('training')}
          ${ins.length ? `<div class="section-head" style="margin:16px 0 8px"><h3>自動分析</h3><span class="sub">依紀錄即時計算</span></div>
            <ul class="mini-list">${ins.map((i) => `<li style="justify-content:flex-start;align-items:flex-start">${chip(i.s)}<span style="color:var(--ink)">${esc(i.text)}</span></li>`).join('')}</ul>` : ''}
          <p class="metric-meta" style="margin:12px 0 0">${STORAGE_NOTE}</p>
        </section>

        ${st.total ? `
        <section class="section grid g2">
          <div class="card">
            <div class="card-head"><h3>每週訓練次數</h3><span class="muted">近 12 週，計畫每週 ${target()} 次</span></div>
            <div class="chart short"><canvas id="tr-weeks" role="img" aria-label="近 12 週每週訓練次數長條圖"></canvas></div>
          </div>
          <div class="card">
            <div class="card-head"><h3>近 7 天各肌群組數</h3><span class="muted">以主要肌群計算，目標見每週計畫</span></div>
            ${muscleBars(st)}
          </div>
        </section>
        ${st.liftSeries.length ? `<section class="section">
          <div class="section-head"><h2>主要動作進步</h2><span class="sub">估計 1RM（Epley 公式，採 12 下以內的組）；機台沒有標單位時用刻度數字比較</span></div>
          <div class="grid g2">${st.liftSeries.map(([name, , unit], i) => `<div class="card"><div class="card-head"><h3>${esc(name)}</h3><span class="muted">${esc(unit)}</span></div><div class="chart short"><canvas data-lift="${i}" role="img" aria-label="${esc(name)}估計 1RM 趨勢"></canvas></div></div>`).join('')}</div>
        </section>` : ''}` : ''}

        ${watchSection(st)}

        <section class="section">
          <div class="section-head"><h2>紀錄</h2></div>
          ${st.total ? `<div class="log">${st.list.map(sessionCard).join('')}</div>` : `<div class="card empty">
            <h3>還沒有訓練紀錄</h3>
            <p>每次訓練後記下動作、重量與次數，這裡會自動統計每週頻率、各肌群組數與主要動作的進步，並一起納入整體分析。</p>
            <button type="button" class="btn primary" data-act="new">${icon('plus')}記錄第一次訓練</button>
          </div>`}
        </section>

        <button type="button" class="fab" data-act="new">${icon('plus')}記錄訓練</button>`;

      root.onclick = (e) => {
        const b = e.target.closest('[data-act]');
        if (!b) return;
        if (b.dataset.act === 'new') HS.training.open();
        if (b.dataset.act === 'edit') HS.training.open(b.dataset.id);
        if (b.dataset.act === 'delete') {
          const s = HS.store.get('training', b.dataset.id);
          if (s && window.confirm(`刪除 ${fmtDate(s.date)} 的「${s.title || '訓練'}」紀錄？刪除後無法復原。`)) {
            HS.store.remove('training', s.id);
            HS.toast('已刪除');
          }
        }
      };

      const exMin = HS.health ? HS.health.data().exerciseMin.slice(-14) : [];
      if (HS.charts.ok && exMin.length && root.querySelector('#aw-exercise')) {
        HS.charts.bars(root.querySelector('#aw-exercise'), {
          labels: exMin.map((x) => HS.md(HS.time(x.date))),
          values: exMin.map((x) => x.min),
          statuses: exMin.map((x) => (x.min >= 30 ? 'good' : x.min >= 15 ? 'fair' : 'warn')),
          format: (v) => `${v} 分鐘`,
        });
      }
      if (!HS.charts.ok || !st.total) return;
      const c = HS.A.criteria.weeklySessions;
      HS.charts.bars(root.querySelector('#tr-weeks'), {
        labels: st.weeks.map((w) => `${HS.md(w.start)} 週`),
        values: st.weeks.map((w) => w.n),
        statuses: st.weeks.map((w) => HS.grade('weeklySessions', w.n)),
        zones: c.zones,
        format: (v) => `${v} 次`,
      });
      root.querySelectorAll('canvas[data-lift]').forEach((cv) => {
        const [name, pts, unit] = st.liftSeries[Number(cv.dataset.lift)];
        HS.charts.trend(cv, { key: 'e1rm', label: `${name} 估計 1RM`, unit: unit.startsWith('kg') ? 'kg' : `（${unit}）`, points: pts });
      });
    },
  };
})();
