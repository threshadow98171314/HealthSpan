/* 總覽：三大目標釘在人體圖上 → 今天做什麼 → 要留意的項目 → 整體評估 → 目標進度 → 建議 → 資料來源 */
(() => {
  'use strict';

  const HS = window.HS;
  const { D, A, RANK, esc, md, val, mark, icon } = HS;

  // 檢驗分類對應到人體圖上的器官
  const ORGAN_OF = { liver: 'liver', lipids: 'vessels', kidney: 'kidneys', vitals: 'heart', metabolic: 'pancreas', urine: 'bladder' };
  HS.ORGAN_OF = ORGAN_OF;

  // 每個目標挑一個代表數字：健康挑目前最需要注意的，其他用第一個指標
  function pins() {
    return A.overall.pillars.map((p) => {
      const list = p.metrics.map((key) => ({ key, l: HS.latestOf(key) })).filter((x) => x.l);
      const pick = p.key === 'health' ? list.slice().sort((a, b) => (RANK[b.l.s] || 0) - (RANK[a.l.s] || 0))[0] : list[0];
      if (!pick) return null;
      const organ = p.key === 'health' ? ORGAN_OF[(HS.DEF[pick.key] || {}).group] || 'heart' : null;
      const to = organ ? HS.figure.AT[organ] : p.key === 'strength' ? [-64, 138] : [-34, 188];
      return { p, ...pick, organ, to };
    }).filter(Boolean);
  }

  function plate() {
    const list = pins();
    const health = list.find((x) => x.organ);
    return `<div class="plate plate-goals">
      <svg class="plate-fig" viewBox="-92 0 184 362" preserveAspectRatio="xMidYMin slice" aria-hidden="true">${HS.figure.body()}${HS.figure.muscles('front', (m) => (m === 'knee' ? 0 : 1))}${health ? HS.figure.organ(health.organ, health.l.s) : ''}</svg>
      <svg class="plate-lines" aria-hidden="true"></svg>
      ${list.map(({ p, key, l, to, organ }) => `<button type="button" class="call c-${p.key}" data-goal="${p.key}" data-to="${to}"${organ ? '' : ' data-mirror'}>
        <span class="call-h">${esc(p.title)}</span>
        <span class="call-v">${val(HS.valueText(key, l), HS.unitOf(key))}</span>
        <span class="call-s">${mark(l.s)}${esc(HS.labelOf(key))}<span class="vh">，${HS.STATUS[l.s].label}</span></span>
      </button>`).join('')}
    </div>`;
  }

  // 今天要做什麼＋這週進度
  function today() {
    const week = HS.week();
    if (!week.length) return '';
    const now = week.find((d) => d.today);
    const st = HS.trainingStats();
    const trains = week.filter((d) => d.type === 'train');
    const done = week.filter((d) => d.done).length;
    const next = trains.find((d) => !d.done && !d.past);
    const gap = st.lastDate ? HS.daysSince(st.lastDate) : 0;
    const nextText = done >= HS.planTarget() ? '這週的重訓都完成了' : next ? `${next.today ? '今天' : next.day}練${next.short || next.title}` : '這週的訓練日已經過了，下週再接上';
    return `<section class="today"><div class="wrap">
      <div class="today-now">
        <p>今天・${md(Date.now())} ${HS.weekday(HS.todayStr())}</p>
        <h2>${esc(now.done ? '今天已經練了' : now.short || now.title)}</h2>
        ${now.minutes && !now.done ? `<p>約 ${esc(now.minutes)} 分鐘</p>` : ''}
      </div>
      <div class="today-week">
        ${HS.weekStrip(week)}
        <p><span class="ph"><b>重訓 ${done}／${HS.planTarget()} 次</b>，${esc(nextText)}${gap >= 8 ? '。' : ''}</span>${gap >= 8 ? `<span class="ph">距離上次訓練 ${gap} 天</span>` : ''}</p>
      </div>
      <div class="btn-row"><button type="button" class="btn primary" data-log>${icon('plus')}記錄訓練</button><a class="btn" href="#/plan">這週計畫</a></div>
    </div></section>`;
  }

  // 目標進度：從第一次量測走到目前階段的目標
  function goals(phase) {
    return `<div class="goals">${(phase.goals || []).map((g) => {
      const l = HS.latestOf(g.key);
      if (!l) return '';
      const from = l.first.v, now = l.v;
      const reached = g.dir === 'keep' ? now >= g.to : now <= g.to;
      const p = g.dir === 'keep' ? (reached ? 100 : 60) : Math.min(100, Math.max(0, ((from - now) / (from - g.to)) * 100));
      const digits = Math.max(HS.decimals(now), HS.decimals(g.to));
      return `<button type="button" class="goal" data-metric="${g.key}">
        <span class="goal-h"><b>${esc(HS.labelOf(g.key))}</b>${val(HS.fmtKey(g.key, now), HS.unitOf(g.key))}</span>
        <span class="goal-bar"><i style="width:${p.toFixed(0)}%"></i></span>
        <span class="goal-f"><span>${md(l.first.t)} ${esc(HS.fmtKey(g.key, from))}</span><span>${g.dir === 'keep' ? `維持 ${g.to} 以上` : `目標 ${esc(g.label || g.to)}${reached ? '，已達成' : `，還差 ${(now - g.to).toFixed(digits)}`}`}</span></span>
      </button>`;
    }).join('')}</div>`;
  }

  const roadmap = () => `<ol class="road">${A.plan.map((s, i) => `<li${i === 0 ? ' class="now" aria-current="step"' : ''}>
    <span class="road-t">${esc(s.period)}</span><b>${esc(s.phase)}</b><p>${esc(s.focus)}</p><p class="note">${s.targets.map(esc).join('、')}</p></li>`).join('')}</ol>`;

  function points() {
    const o = A.overall;
    return o.points ? `<div class="points">${o.points.map((x) => `<div><h3 class="sub-h">${esc(x.title)}</h3><p>${esc(x.text)}</p></div>`).join('')}</div>` : `<p class="lead">${esc(o.summary)}</p>`;
  }

  function sources() {
    const all = [
      ...D.bodyComposition.map((r) => ({ id: r.id, date: r.datetime.slice(0, 10), name: `${r.brand} ${r.model}・${r.location}` })),
      ...D.checkups.map((c) => ({ id: c.id, date: c.date, name: `${c.kind}・${c.location}` })),
    ];
    return `<ul class="src">${A.sources.map((src) => {
      const r = all.find((x) => x.id === src.id);
      return r ? `<li><span class="n">${esc(HS.fmtDate(r.date))}</span><div><b>${esc(r.name)}</b><p class="note">${esc(src.role)}・${esc(HS.ago(r.date))}。${esc(src.why)}</p></div></li>` : '';
    }).join('')}</ul>`;
  }

  HS.views.overview = {
    title: '總覽',
    render(root) {
      const o = A.overall;
      const body = HS.bodyRecords().pop(), lab = HS.checkups().pop();
      const list = HS.flagged();
      const phase = A.plan[0];
      root.innerHTML = `
        ${HS.hero({
          title: HS.phrase((A.titles && A.titles.overview) || o.headline),
          sub: esc([body && `身體組成 ${md(body.datetime)}`, lab && `${lab.kind} ${md(lab.date)}`].filter(Boolean).join('・')),
          plate: plate(),
        })}
        ${today()}
        ${HS.section(list.length ? `要留意的 ${list.length} 項` : '目前沒有要留意的項目', '依每一項最新的數值判讀，點一下看評語和趨勢', `<div class="rows two">${list.map(({ key }) => HS.metricRow(key)).join('')}</div>`)}
        ${HS.section('整體評估', `AI 分析・${md(A.asOf)}`, points())}
        ${HS.section(`現在是${esc(phase.phase)}`, `${esc(phase.period)}　${esc(phase.focus)}`, `${goals(phase)}${roadmap()}`)}
        ${HS.section('建議', '點開看細節', `<div class="folds">${A.recommendations.map((r) => HS.fold(esc(r.title), HS.bullets(r.items), { small: `${r.items.length} 項` })).join('')}</div>`)}
        ${HS.section('資料來源', '越舊的資料，判讀時權重越低', `<div class="folds">${HS.fold('這些分析用了哪些資料', sources(), { small: `${A.sources.length} 份` })}</div>`)}
        ${HS.foot()}`;
      HS.figure.wire(root.querySelector('.plate'));
    },
  };
})();
