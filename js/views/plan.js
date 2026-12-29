/* 每週計畫：七天一覽（點一天看內容）→ 當天動作和上次重量 → 飲食 → 檢查清單 */
(() => {
  'use strict';

  const HS = window.HS;
  const { esc, md, val, mark, icon } = HS;
  const DAY = 864e5;
  const KIND = { cardio: ['快走', 'walk'], move: ['走路', 'walk'], rest: ['休息', 'sleep'] };
  let picked = null; // 目前選的星期（0＝週一）
  let food = null; // 飲食顯示訓練日或休息日

  // 實際組數和目標區間比較；下限為 0 的肌群是「可選」
  HS.vsTarget = (n, [lo, hi]) => {
    if (n >= lo && n <= hi * 1.3) return 'good';
    if (n > hi * 1.3) return 'fair';
    return n >= lo * 0.6 ? 'fair' : n > 0 ? 'warn' : 'bad';
  };
  HS.planTarget = () => (HS.A.weeklyPlan && HS.A.weeklyPlan.sessionsPerWeek) || 4;

  // 這週七天：計畫內容＋是否已經練了
  HS.week = () => {
    const p = HS.A.weeklyPlan;
    if (!p) return [];
    const monday = HS.trainingStats().weekStart(Date.now());
    const logged = new Set(HS.store.list('training').map((s) => s.date));
    const now = HS.todayStr();
    return p.days.map((d, i) => {
      const date = HS.dateStr(new Date(monday + i * DAY + DAY / 2));
      return { ...d, i, date, label: '一二三四五六日'[i], done: logged.has(date), today: date === now, past: date < now };
    });
  };

  // 總覽用的小週曆
  HS.weekStrip = (week) => `<ol class="strip">${week.map((d) => `<li class="k-${d.type}${d.done ? ' done' : ''}${d.today ? ' now' : ''}"><span>${d.label}</span><i>${d.done ? '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M3.5 8.4l3 3 6-6.6"/></svg>' : ''}</i><span class="vh">${esc(d.short || d.title)}${d.done ? '，已完成' : ''}${d.today ? '，今天' : ''}</span></li>`).join('')}</ol>`;

  // 訓練日的小人體圖：依當天各肌群的組數決定亮度
  function dayLevel(d) {
    const sets = {};
    for (const e of d.exercises || []) sets[e.muscle] = (sets[e.muscle] || 0) + e.sets;
    return HS.muscleLevel((m) => ({ n: sets[m] || 0, full: 6 }));
  }

  function weekPlate(week) {
    const cols = week.map((d) => `minmax(0, ${d.type === 'train' ? 1.95 : 1}fr)`).join(' '); // 訓練日加寬，放得下正面和背面
    return `<div class="wk" style="grid-template-columns:${cols}" role="group" aria-label="這週七天，點一天看內容">${week.map((d) => {
      const train = d.type === 'train';
      const [tag, ic] = KIND[d.type] || KIND.rest;
      return `<button type="button" class="wd${train ? ' train' : ''}${d.today ? ' now' : ''}" data-day="${d.i}" aria-pressed="${d.i === picked}">
        <span class="wd-l">${d.label}</span><span class="wd-d n">${d.date.slice(8).replace(/^0/, '')}</span>
        <span class="wd-p">${train ? HS.figure.pair(dayLevel(d)) : icon(ic)}</span>
        <span class="wd-t">${esc(train ? d.short || '重訓' : tag)}</span>${d.today ? '<span class="vh">，今天</span>' : ''}
      </button>`;
    }).join('')}</div>`;
  }

  function exerciseRow(e) {
    const last = e.ref ? HS.lastLift(e.ref, e.refMuscle) : null;
    const name = `<b>${esc(e.name)}${e.optional ? '<em>建議</em>' : ''}</b>`;
    const small = [e.code, last ? `上次 ${md(last.date)}　${last.text}` : ''].filter(Boolean).join('・');
    return `<li class="ex"><span class="row-name">${name}${small ? `<small>${esc(small)}</small>` : ''}</span><span class="ex-do"><span class="n">${e.sets}</span> 組 <span class="n">${esc(e.reps)}</span> 下</span></li>`;
  }

  function daySection(d) {
    const meta = HS.dots([md(d.date), d.time, d.minutes && `約 ${d.minutes} 分鐘`]);
    const content = d.exercises
      ? `${d.warmup ? `<p class="note"><b>熱身</b>　${esc(d.warmup)}</p>` : ''}<ul class="exs">${d.exercises.map(exerciseRow).join('')}</ul>${d.extra ? `<p class="note">${esc(d.extra)}</p>` : ''}
        <div class="btn-row"><button type="button" class="btn primary" data-log>${icon('plus')}記錄訓練</button></div>`
      : HS.bullets(d.items);
    return HS.section(`${esc(d.day)}：${esc(d.type === 'train' ? d.short || d.title : d.title)}`, meta, content, { id: 'day' });
  }

  function progress(p) {
    const st = HS.trainingStats();
    const week = HS.week();
    const done = week.filter((d) => d.done).length;
    const steps = HS.health ? HS.health.data().steps.filter((x) => x.date !== HS.todayStr() && HS.daysSince(x.date) <= 7) : [];
    const avg = steps.length ? Math.round(steps.reduce((a, x) => a + x.n, 0) / steps.length) : null;
    const tile = (label, v, unit, s, small) => `<div class="tile"><span class="tile-h">${mark(s)}${label}</span>${val(v, unit)}<small>${small}</small></div>`;
    const target = HS.planTarget();
    return `<div class="tiles">
      ${tile('這週重訓', `${done}/${target}`, '次', done >= target ? 'good' : week.some((d) => d.type === 'train' && !d.past) ? 'info' : 'warn', done >= target ? '達成計畫' : '週一到週日')}
      ${tile('近 8 週平均', st.avgSessions8.toFixed(1), '次／週', HS.grade('weeklySessions', Math.round(st.avgSessions8)), `目標 ${target} 次`)}
      ${tile('最近一次', st.lastDate ? String(HS.daysSince(st.lastDate)) : '—', st.lastDate ? '天前' : '', st.lastDate ? (HS.daysSince(st.lastDate) >= 14 ? 'warn' : HS.daysSince(st.lastDate) >= 8 ? 'fair' : 'good') : 'info', st.lastDate ? HS.fmtDate(st.lastDate) : '還沒有紀錄')}
      ${avg == null ? `<div class="tile"><span class="tile-h">${mark('info')}每天步數</span><span class="none">尚無數據</span><small>手錶接上後會顯示</small></div>` : tile('每天步數', HS.fmtNum(avg), '步', avg >= 8000 ? 'good' : avg >= 6000 ? 'fair' : 'warn', `近 ${steps.length} 天平均，目標 8,000`)}
    </div>`;
  }

  function foodBlock(n) {
    const x = food === 'train' ? n.trainingDay : n.restDay;
    const parts = [['蛋白質', x.protein, 4, 1], ['碳水', x.carbs, 4, 2], ['脂肪', x.fat, 9, 3]];
    const total = parts.reduce((a, [, g, k]) => a + g * k, 0);
    return `<div class="seg" role="group" aria-label="選擇哪一天">${[['train', '訓練日'], ['rest', '休息日']].map(([k, l]) => `<button type="button" data-food="${k}" aria-pressed="${food === k}">${l}</button>`).join('')}</div>
      <p class="food-k">${val(HS.fmtNum(x.kcal), 'kcal')}</p>
      <div class="stackbar" aria-hidden="true">${parts.map(([, g, k, i]) => `<i class="st-${i}" style="flex-grow:${((g * k) / total).toFixed(3)}"></i>`).join('')}</div>
      <ul class="macro">${parts.map(([l, g, , i]) => `<li><span><i class="st-${i}"></i>${l}</span>${val(g, 'g')}</li>`).join('')}</ul>`;
  }

  HS.views.plan = {
    title: '每週計畫',
    render(root) {
      const p = HS.A.weeklyPlan;
      if (!p) {
        root.innerHTML = `${HS.hero({ title: '還沒有計畫', sub: '請 Claude 依你的數據產生每週計畫。' })}${HS.foot()}`;
        return;
      }
      const n = p.nutrition;
      const week = HS.week();
      const now = week.find((d) => d.today);
      // 預設看今天；今天沒有要重訓時，看這週下一個訓練日
      if (picked == null) picked = (now.type === 'train' ? now : week.find((d) => d.type === 'train' && !d.past) || now).i;
      if (food == null) food = now.type === 'train' ? 'train' : 'rest';
      const tips = [['怎麼加重量', p.progression], ['剛恢復的前兩週', p.ramp], ['腿要不要練', p.legsNote], ['預防抽筋', p.cramps]].filter(([, t]) => t);
      root.innerHTML = `
        ${HS.hero({
          title: HS.phrase((HS.A.titles && HS.A.titles.plan) || `每週重訓 ${p.sessionsPerWeek} 次`),
          sub: esc(p.phase.split('：')[0]),
          plate: weekPlate(week),
          cls: 'hero-week',
        })}
        <div data-day-body>${daySection(week[picked])}</div>
        ${HS.section('執行狀況', '依訓練紀錄自動計算', progress(p))}
        ${HS.section('吃多少', '訓練日多吃一點碳水', `<div class="food" data-food-body>${foodBlock(n)}</div>
          <p class="lead">${esc(n.note)}</p>
          <div><h3 class="sub-h">一天怎麼吃</h3><ul class="meals">${n.meals.map((m) => `<li><b>${esc(m.time)}</b><p>${esc(m.example)}</p><span>蛋白質 ${esc(m.protein)}</span></li>`).join('')}</ul></div>
          <div class="folds">${HS.fold('外食和飲食原則', HS.bullets(n.principles), { small: `${n.principles.length} 項` })}</div>`)}
        ${HS.section('重訓的提醒', `更新 ${md(p.updatedAt)}`, `<div class="folds">${tips.map(([t, x]) => HS.fold(t, `<p class="lead">${esc(x)}</p>`)).join('')}</div>`)}
        ${HS.section('每週檢查', '', `${HS.bullets(p.checklist)}${p.questions && p.questions.length ? `<div class="folds">${HS.fold('我還想知道的事', `${HS.bullets(p.questions)}<p class="note">在對話中回答 Claude，計畫會跟著更新。</p>`, { small: `${p.questions.length} 個` })}</div>` : ''}`)}
        ${HS.foot()}`;

      root.onclick = (e) => {
        const d = e.target.closest('[data-day]');
        if (d) {
          picked = Number(d.dataset.day);
          root.querySelectorAll('[data-day]').forEach((b) => b.setAttribute('aria-pressed', String(b === d)));
          root.querySelector('[data-day-body]').innerHTML = daySection(HS.week()[picked]);
        }
        const f = e.target.closest('[data-food]');
        if (f) {
          food = f.dataset.food;
          root.querySelector('[data-food-body]').innerHTML = foodBlock(n);
          root.querySelector(`[data-food="${food}"]`).focus({ preventScroll: true });
        }
      };
    },
  };
})();
