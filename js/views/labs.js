/* 血液與健檢：器官圖 → 要留意的項目 → 分類看全部 → 報告 */
(() => {
  'use strict';

  const HS = window.HS;
  const { D, A, esc, md, mark } = HS;
  // 健檢報告裡的體重、BMI 沿用身體組成的欄位定義，歸在生命徵象
  const EXTRA = { vitals: ['bmi', 'weightKg'] };
  // 人體圖上的六個標籤：左邊三個、右邊三個
  const CALLS = [['lipids', '血管・血脂'], ['liver', '肝臟'], ['kidney', '腎臟・尿酸'], ['vitals', '心臟・血壓'], ['metabolic', '胰臟・血糖'], ['urine', '膀胱・尿液']];

  const groupKeys = (g) => D.labDefinitions.filter((d) => d.group === g).map((d) => d.key).concat(EXTRA[g] || []).filter((k) => HS.labSeries(k).length);

  // 每一類的最差狀態和要留意的項數
  function groupState(g, keys = groupKeys(g)) {
    const list = keys.map((k) => HS.latestOf(k)).filter((l) => l && l.s);
    const states = list.map((l) => l.s);
    return { keys, s: HS.worst(states), flags: HS.flagText(states) };
  }

  // 心臟只看血壓和脈搏，不含腰圍、BMI
  const organState = (g) => groupState(g, g === 'vitals' ? ['systolicBP', 'diastolicBP', 'pulse'].filter((k) => HS.latestOf(k)) : undefined);

  function plate() {
    const states = Object.fromEntries(Object.entries(HS.ORGAN_OF).map(([g, o]) => [o, organState(g).s]));
    return `<div class="plate plate-organs">
      <svg class="plate-fig" viewBox="-92 0 184 250" preserveAspectRatio="xMidYMin meet" aria-hidden="true">${HS.figure.body()}${HS.figure.organs((o) => states[o])}</svg>
      <svg class="plate-lines" aria-hidden="true"></svg>
      ${CALLS.map(([g, name], i) => {
        const x = organState(g);
        return x.keys.length ? `<button type="button" class="call ${i < 3 ? 'left' : 'right'} r${(i % 3) + 1}" data-group="${g}" data-to="${HS.figure.AT[HS.ORGAN_OF[g]]}">
          <span class="call-h">${mark(x.s)}${name}</span><span class="call-s">${x.flags ? x.flags.split('、')[0] : '良好'}</span></button>` : '';
      }).join('')}
    </div>`;
  }

  function group(g) {
    const x = groupState(g.key);
    if (!x.keys.length) return '';
    return HS.fold(`${mark(x.s)}${esc(g.zh)}`, `${A.sections[g.key] ? `<p class="lead">${esc(A.sections[g.key])}</p>` : ''}<div class="rows">${x.keys.map((k) => HS.metricRow(k)).join('')}</div>`,
      { small: `${x.keys.length} 項${x.flags ? `・${x.flags}` : ''}`, attr: ` id="lab-${g.key}"` });
  }

  function report(r) {
    const facts = [['日期', `${HS.fmtDate(r.date)}（${HS.ago(r.date)}）`], ['日期說明', r.dateNote], ['目的', r.purpose], ['來源', r.source], ['項目', `${r.results.length} 項`]].filter(([, v]) => v);
    return HS.fold(`${md(r.date)}　${esc(r.kind)}`, `<dl class="facts">${facts.map(([k, v]) => `<div><dt>${k}</dt><dd>${esc(v)}</dd></div>`).join('')}</dl>
      ${r.doctorSummary ? `<p class="lead">醫師總評：${esc(r.doctorSummary)}</p>` : ''}${r.notes && r.notes.length ? HS.bullets(r.notes) : ''}`, { small: esc(r.location.split('（')[0]) });
  }

  HS.views.labs = {
    title: '血液與健檢',
    render(root) {
      const reports = HS.checkups();
      const keys = D.labGroups.flatMap((g) => groupKeys(g.key));
      const flagged = HS.flagged(keys);
      root.innerHTML = `
        ${HS.hero({
          title: HS.phrase(flagged.length ? `${keys.length} 項檢查，${flagged.length} 項要留意` : `${keys.length} 項檢查都良好`),
          sub: `最新一次 ${esc(md(reports[reports.length - 1].date))}・同一項驗過多次，以最新的為準`,
          plate: plate(),
          cls: 'hero-organs',
        })}
        ${flagged.length ? HS.section('要留意的項目', '點一下看評語、判讀區間和趨勢', `<div class="rows">${flagged.map(({ key }) => HS.metricRow(key, { note: true })).join('')}</div>`) : ''}
        ${HS.section('分類看全部', `${keys.length} 項`, `<div class="folds">${D.labGroups.map(group).join('')}</div>`)}
        ${HS.section('報告', `${reports.length} 份，新到舊`, `<div class="folds">${reports.slice().reverse().map(report).join('')}</div>`)}
        ${HS.foot()}`;
      HS.figure.wire(root.querySelector('.plate'));

      // 點器官：打開那一類並捲到那裡
      root.onclick = (e) => {
        const b = e.target.closest('[data-group]');
        if (!b) return;
        const d = root.querySelector(`#lab-${b.dataset.group}`);
        d.open = true;
        d.scrollIntoView({ behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth', block: 'start' });
        d.querySelector('summary').focus({ preventScroll: true });
      };
    },
  };
})();
