/* 每週計畫：以週為單位的訓練與飲食安排（Claude 草稿，和本人討論後更新），並對照本週實際執行狀況 */
(() => {
  'use strict';

  const HS = window.HS;
  const { esc, chip } = HS;
  const DAY = 864e5;
  const TYPE = { train: ['重訓', 'good'], cardio: ['有氧', 'info'], move: ['活動', 'info'], rest: ['休息', 'info'] };
  const MUSCLE_ORDER = ['chest', 'back', 'shoulders', 'quads', 'hamstrings', 'glutes', 'biceps', 'triceps', 'core'];

  // 實際組數和目標區間比較；下限為 0 的肌群是「可選」
  function vsTarget(n, [lo, hi]) {
    if (n >= lo && n <= hi * 1.3) return 'good';
    if (n > hi * 1.3) return 'fair';
    return n >= lo * 0.6 ? 'fair' : n > 0 ? 'warn' : 'bad';
  }
  HS.vsTarget = vsTarget;
  HS.planTarget = () => (HS.A.weeklyPlan && HS.A.weeklyPlan.sessionsPerWeek) || 4;

  // 步數（Apple Watch 匯入後才會出現）；今天還沒過完，不列入平均
  function stepsCard() {
    const list = HS.health ? HS.health.data().steps.filter((x) => x.date !== HS.todayStr() && HS.daysSince(x.date) <= 7) : [];
    if (!list.length) return '';
    const avg = Math.round(list.reduce((a, x) => a + x.n, 0) / list.length);
    return `<div class="card metric" style="margin-top:14px">
      <div class="metric-top"><span class="metric-name">近 ${list.length} 天平均步數</span>${chip(avg >= 8000 ? 'good' : avg >= 6000 ? 'fair' : 'warn')}</div>
      <div class="metric-value"><b class="num">${HS.fmtNum(avg)}</b><span class="unit">步 / 天，目標 8,000</span></div></div>`;
  }

  function progressSection(p) {
    const st = HS.trainingStats ? HS.trainingStats() : null;
    if (!st) return '';
    const monday = st.weekStart(Date.now());
    const week = st.weekSets(monday);
    const sessionsThisWeek = st.list.filter((s) => HS.time(s.date) >= monday).length;
    const M = HS.training.MUSCLES;
    const rows = MUSCLE_ORDER.map((m) => {
      const t = p.muscleTargets[m];
      if (!t) return '';
      const n = week.byMuscle[m] || 0;
      const avg = st.avgSetsByMuscle8[m] || 0;
      return `<tr><th scope="row">${esc(M[m])}</th><td>${t[0]}–${t[1]}${t[0] === 0 ? '（可選）' : ''}</td><td>${n} ${chip(vsTarget(n, t))}</td><td>${avg.toFixed(1)} ${chip(vsTarget(avg, t))}</td></tr>`;
    }).join('');
    const target = HS.planTarget();
    return `<section class="section">
      <div class="section-head"><h2>執行狀況</h2><span class="sub">本週從 ${HS.md(monday)}（一）起算；組數依訓練紀錄自動計算</span></div>
      <div class="grid g3">
        <div class="card metric"><div class="metric-top"><span class="metric-name">本週重訓次數</span>${chip(HS.grade('weeklySessions', sessionsThisWeek))}</div>
          <div class="metric-value"><b class="num">${sessionsThisWeek}</b><span class="unit">/ ${target} 次</span></div></div>
        <div class="card metric"><div class="metric-top"><span class="metric-name">近 8 週平均</span>${chip(HS.grade('weeklySessions', Math.round(st.avgSessions8)))}</div>
          <div class="metric-value"><b class="num">${st.avgSessions8.toFixed(1)}</b><span class="unit">次 / 週</span></div></div>
        <div class="card metric"><div class="metric-top"><span class="metric-name">最近一次訓練</span></div>
          <div class="metric-value"><b class="num">${st.lastDate ? esc(HS.ago(st.lastDate)) : '—'}</b></div>
          <div class="metric-meta">${st.lastDate ? esc(HS.fmtDate(st.lastDate)) : ''}</div></div>
      </div>
      ${stepsCard()}
      <div class="card" style="margin-top:14px"><div class="table-wrap"><table>
        <thead><tr><th scope="col">肌群</th><th scope="col">每週目標組數</th><th scope="col">本週</th><th scope="col">近 8 週平均</th></tr></thead>
        <tbody>${rows}</tbody>
      </table></div></div>
    </section>`;
  }

  function dayCard(d) {
    const [label, s] = TYPE[d.type] || TYPE.rest;
    return `<div class="card">
      <div class="card-head"><h3>${esc(d.day)}｜${esc(d.title)}</h3>${chip(s, label)}</div>
      ${d.minutes ? `<div class="metric-meta" style="margin-bottom:8px">約 ${esc(d.minutes)} 分鐘</div>` : ''}
      <ul class="plan-list">${d.items.map((i) => `<li>${esc(i)}</li>`).join('')}</ul>
    </div>`;
  }

  function macroCard(title, x) {
    return `<div class="card metric">
      <div class="metric-top"><span class="metric-name">${esc(title)}</span></div>
      <div class="metric-value"><b class="num">${HS.fmtNum(x.kcal)}</b><span class="unit">kcal</span></div>
      <div class="metric-meta">蛋白質 ${x.protein} g・碳水 ${x.carbs} g・脂肪 ${x.fat} g</div>
    </div>`;
  }

  HS.views.plan = {
    title: '每週計畫',
    render(root) {
      const p = HS.A.weeklyPlan;
      if (!p) {
        root.innerHTML = '<header class="page-head"><div><h1>每週計畫</h1></div></header><div class="card empty"><h3>還沒有計畫</h3><p>請 Claude 依你的數據產生每週計畫。</p></div>';
        return;
      }
      const n = p.nutrition;
      root.innerHTML = `
        <header class="page-head">
          <div>
            <h1>每週計畫</h1>
            <div class="sub">${esc(p.phase)}｜更新 ${esc(HS.fmtDate(p.updatedAt))}</div>
          </div>
          ${chip('fair', p.status)}
        </header>

        <section class="card hero">
          <div class="ai">${esc(p.summary)}</div>
          ${p.ramp ? `<p class="metric-meta" style="margin:10px 0 0">${esc(p.ramp)}</p>` : ''}
        </section>

        ${progressSection(p)}

        <section class="section">
          <div class="section-head"><h2>訓練安排</h2><span class="sub">組數 × 次數；動作以你常用的機台為主</span></div>
          <div class="grid g2">${p.days.map(dayCard).join('')}</div>
          <div class="card" style="margin-top:14px;display:grid;gap:10px">
            <div class="ai">${esc(p.progression)}</div>
            ${p.legsNote ? `<div class="ai">${esc(p.legsNote)}</div>` : ''}
            ${p.cramps ? `<div class="ai">${esc(p.cramps)}</div>` : ''}
          </div>
        </section>

        <section class="section">
          <div class="section-head"><h2>飲食安排</h2><span class="sub">${esc(n.note)}</span></div>
          <div class="grid g2">${macroCard('訓練日', n.trainingDay)}${macroCard('休息日／有氧日', n.restDay)}</div>
          <div class="card" style="margin-top:14px"><div class="table-wrap"><table class="kv">
            <thead><tr><th scope="col">時段</th><th scope="col" style="text-align:left">範例</th><th scope="col">蛋白質</th></tr></thead>
            <tbody>${n.meals.map((m) => `<tr><th scope="row">${esc(m.time)}</th><td style="text-align:left;white-space:normal">${esc(m.example)}</td><td>${esc(m.protein)}</td></tr>`).join('')}</tbody>
          </table></div></div>
          <div class="card reco" style="margin-top:14px"><h3>飲食原則</h3><ul>${n.principles.map((x) => `<li>${esc(x)}</li>`).join('')}</ul></div>
        </section>

        <section class="section grid g2">
          <div class="card reco"><h3>每週檢查清單</h3><ul>${p.checklist.map((x) => `<li>${esc(x)}</li>`).join('')}</ul></div>
          <div class="card reco"><h3>還想了解</h3><ul>${p.questions.map((x) => `<li>${esc(x)}</li>`).join('')}</ul>
            <p class="metric-meta" style="margin:10px 0 0">在對話中回答 Claude，計畫會依你的回覆更新。</p></div>
        </section>

        <p class="disclaimer">${esc(HS.A.disclaimer)}</p>`;
    },
  };
})();
