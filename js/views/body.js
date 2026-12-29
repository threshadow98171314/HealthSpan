/* 身體組成：五個部位（肌肉／脂肪）→ 四個重點數字 → 半年變化 → 所有指標 → 原始報告數據 */
(() => {
  'use strict';

  const HS = window.HS;
  const { D, A, esc, fmt, fmtKey, md, val, mark } = HS;
  const SEG = D.segmentLabels;
  const SEG_ORDER = ['trunk', 'leftArm', 'rightArm', 'leftLeg', 'rightLeg'];
  // 標籤引線指到的位置（人體圖座標；畫面左側是身體右側）
  const AT = { trunk: [-20, 108], rightArm: [-74, 186], leftArm: [74, 186], rightLeg: [-28, 268], leftLeg: [28, 268] };
  const KEYS = ['bodyFatPercent', 'muscleMassKg', 'visceralFat', 'weightKg'];
  const GROUPS = [
    ['體重與體脂', ['bodyFatPercent', 'visceralFat', 'weightKg', 'bmi', 'fatMassKg']],
    ['肌肉與骨骼', ['muscleMassKg', 'smmKg', 'smi', 'legMuscleScore', 'fatFreeMassKg', 'proteinKg', 'boneMassKg', 'smmPercent']],
    ['水分與細胞', ['phaseAngle', 'tbwPercent', 'ecwPercent', 'tbwKg', 'icwKg', 'ecwKg']],
    ['代謝', ['metabolicAge', 'bmrKcal', 'bmrKj', 'fatDistribution']],
  ];
  const signed = (n) => (n > 0 ? `+${n}` : String(n));
  let mode = 'muscle';

  // ---------- 部位圖 ----------
  function plateInner(r) {
    const s = r.segments, muscle = mode === 'muscle';
    const score = (k) => (muscle ? s.muscleScore[k] : s.fatScore[k]);
    const amount = (k) => (muscle ? Math.min(1, Math.max(0.3, 0.55 + score(k) * 0.15)).toFixed(2) : (s.fatPercent[k] / 2).toFixed(1));
    return `<svg class="plate-fig" viewBox="-92 0 184 436" aria-hidden="true">${HS.figure.segments(mode, amount)}</svg>
      <svg class="plate-lines" aria-hidden="true"></svg>
      ${SEG_ORDER.map((k) => {
        const st = HS.grade(muscle ? 'muscleScore' : 'fatScore', score(k));
        return `<div class="call c-${k}" data-to="${AT[k]}"><span class="call-h">${mark(st)}${esc(SEG[k])}<span class="vh">，${HS.STATUS[st].label}</span></span>
          <span class="call-v">${val(fmt((muscle ? s.muscleKg : s.fatKg)[k], 1), 'kg')}</span>
          <span class="call-s">${muscle ? `評分 ${signed(score(k))}` : `${fmt(s.fatPercent[k], 1)}%<span class="wide">評分 ${signed(score(k))}</span>`}</span></div>`;
      }).join('')}`;
  }
  const plateNote = () => (mode === 'muscle' ? '越亮代表肌肉評分越高；±1 以內是標準，+2 以上偏多' : '白框越厚代表體脂率越高');
  const plate = (r) => `<div class="body-plate">
    <div class="seg" role="group" aria-label="選擇看肌肉或脂肪">${[['muscle', '肌肉'], ['fat', '脂肪']].map(([k, l]) => `<button type="button" data-mode="${k}" aria-pressed="${mode === k}">${l}</button>`).join('')}</div>
    <div class="plate plate-seg">${plateInner(r)}</div>
    <p class="plate-note">${plateNote()}</p></div>`;

  // ---------- 重點數字 ----------
  function tile(key) {
    const l = HS.latestOf(key);
    if (!l) return '';
    const nums = HS.history(key);
    return `<button type="button" class="tile" data-metric="${key}">
      <span class="tile-h">${l.s ? mark(l.s) : ''}${esc(HS.labelOf(key))}<span class="vh">${l.s ? `，${HS.STATUS[l.s].label}` : ''}</span></span>
      ${val(fmtKey(key, l.v), HS.unitOf(key))}
      <small>${l.count > 1 ? esc(HS.changeText(key, l, l.first)) : esc(md(l.t))}</small>
      ${HS.spark(nums, 150, 40)}
    </button>`;
  }

  // ---------- 體重由什麼組成 ----------
  function composition(records) {
    const parts = [['肌肉量', 'muscleMassKg', 1], ['體脂肪量', 'fatMassKg', 3], ['推定骨量', 'boneMassKg', 0]];
    const max = Math.max(...records.map((r) => r.metrics.weightKg));
    return `<div>
      <p class="legend">${parts.map(([l, , i]) => `<span><i class="st-${i}"></i>${l}</span>`).join('')}</p>
      <ul class="comp">${records.map((r) => `<li>
        <p><b>${md(r.datetime)}</b> <small>${esc(r.location)}</small>${val(fmtKey('weightKg', r.metrics.weightKg), 'kg')}</p>
        <div class="comp-bar" style="width:${((r.metrics.weightKg / max) * 100).toFixed(1)}%">${parts.map(([l, k, i]) => (r.metrics[k] == null ? '' : `<span class="st-${i}" style="flex-grow:${r.metrics[k]}" title="${l} ${fmtKey(k, r.metrics[k])} kg">${i ? fmtKey(k, r.metrics[k]) : ''}</span>`)).join('')}</div>
      </li>`).join('')}</ul></div>`;
  }

  // ---------- 原始報告數據 ----------
  const table = (head, rows) => `<div class="table-wrap" tabindex="0"><table><thead><tr>${head}</tr></thead><tbody>${rows}</tbody></table></div>`;
  const heads = (records, first, model) => `<th scope="col">${first}</th>${records.map((r) => `<th scope="col">${esc(HS.fmtDate(r.datetime))}<span class="rg">${esc(r.location)}${model ? `・${esc(r.model)}` : ''}</span></th>`).join('')}`;

  function segmentTable(records) {
    const rows = (field) => SEG_ORDER.map((k) => `<tr><th scope="row">${esc(SEG[k])}</th>${records.map((r) => {
      const s = r.segments, score = field === 'muscle' ? s.muscleScore[k] : s.fatScore[k];
      const text = field === 'muscle' ? `${fmt(s.muscleKg[k], 1)} kg` : `${fmt(s.fatKg[k], 1)} kg・${fmt(s.fatPercent[k], 1)}%`;
      return `<td>${text}<span class="rg">評分 ${signed(score)}</span></td>`;
    }).join('')}</tr>`).join('');
    return `<h3 class="sub-h">肌肉量</h3>${table(heads(records, '部位'), rows('muscle'))}<h3 class="sub-h">體脂肪</h3>${table(heads(records, '部位'), rows('fat'))}<p class="note">${esc(D.segmentScoreScale)}</p>`;
  }

  function fullTable(records) {
    const meta = [
      ['測量時間', (r) => esc(r.datetime)],
      ['測量時年齡', (r) => `${r.ageAtTest} 歲`],
      ['身高', (r) => `${fmt(r.heightCm, 1)} cm`],
      ['衣物扣重', (r) => `${fmt(r.clothesDeductionKg, 1)} kg`],
      ['體型判定', (r) => esc(r.bodyType || '—')],
    ].map(([label, f]) => `<tr><th scope="row">${label}</th>${records.map((r) => `<td>${f(r)}</td>`).join('')}</tr>`).join('');
    const metrics = D.metricDefinitions.filter((d) => records.some((r) => r.metrics[d.key] != null)).map((d) => `<tr>
      <th scope="row">${esc(d.zh)}${d.unit ? `<span class="rg">${esc(d.unit)}</span>` : ''}</th>
      ${records.map((r) => {
        const v = r.metrics[d.key];
        const rg = HS.rangeText(d.key, r.idealRanges && r.idealRanges[d.key]);
        return `<td>${v == null ? '—' : esc(fmtKey(d.key, v))}${rg ? `<span class="rg">${esc(rg)}</span>` : ''}</td>`;
      }).join('')}</tr>`).join('');
    return `${table(heads(records, '項目', true), meta + metrics)}<p class="note">數字下方的小字是報告上印的理想範圍。</p>`;
  }

  const biaTables = (records) => records.map((r) => {
    const f = r.bia.frequenciesKHz;
    const rows = r.bia.rows.map((x) => `<tr><th scope="row">${esc(x.site)}</th>${f.map((_, i) => `<td>${fmt(x.r[i], 1)}</td><td>${fmt(x.x[i], 1)}</td>`).join('')}<td>${fmt(x.phaseAngle, 1)}</td></tr>`).join('');
    return `<h3 class="sub-h">${esc(HS.fmtDate(r.datetime))}・${esc(r.location)}</h3>${table(`<th scope="col">部位</th>${f.map((k) => `<th scope="col">${k}kHz R</th><th scope="col">${k}kHz X</th>`).join('')}<th scope="col">相位角</th>`, rows)}<p class="note">${esc(r.bia.note)}</p>`;
  }).join('');

  const notes = (records) => records.filter((r) => r.notes && r.notes.length).map((r) => `<h3 class="sub-h">${esc(HS.fmtDate(r.datetime))}・${esc(r.location)}</h3>${HS.bullets(r.notes)}`).join('');

  function group([title, keys], i) {
    const list = keys.filter((k) => HS.latestOf(k));
    if (!list.length) return '';
    const states = list.map((k) => HS.latestOf(k).s);
    const flags = HS.flagText(states);
    return HS.fold(`${mark(HS.worst(states))}${esc(title)}`, `<div class="rows">${list.map((k) => HS.metricRow(k)).join('')}</div>`, { small: `${list.length} 項${flags ? `・${flags}` : ''}`, open: i === 0 });
  }

  HS.views.body = {
    title: '身體組成',
    render(root) {
      const records = HS.bodyRecords();
      const r = records[records.length - 1];
      root.innerHTML = `
        ${HS.hero({
          title: HS.phrase((A.titles && A.titles.body) || HS.firstSentence(A.sections.segments)),
          sub: esc(`${HS.fmtDate(r.datetime)}・${r.location}・${r.brand} ${r.model}`),
          plate: plate(r),
          cls: 'hero-seg',
        })}
        ${HS.section('重點數字', `和 ${md(records[0].datetime)} 第一次量測相比`, `<div class="tiles">${KEYS.map(tile).join('')}</div>`)}
        ${HS.section('體重裡少了什麼', `${records.length} 次量測`, `${composition(records)}<p class="lead">${esc(A.sections.bodyTrend)}</p>`)}
        ${HS.section('所有指標', '點一項看評語、判讀區間和趨勢', `<div class="folds">${GROUPS.map(group).join('')}</div>`)}
        ${HS.section('各部位', '', `<p class="lead">${esc(A.sections.segments)}</p><div class="folds">${HS.fold('各部位歷次數據', segmentTable(records))}</div>`)}
        ${HS.section('原始報告', '可以對照紙本核對', `<div class="folds">
          ${HS.fold('完整數據表', fullTable(records), { small: `${records.length} 份` })}
          ${HS.fold('BIA 阻抗數據', biaTables(records))}
          ${HS.fold('報告備註', notes(records))}</div>`)}
        ${HS.foot()}`;
      HS.figure.wire(root.querySelector('.plate'));

      root.onclick = (e) => {
        const b = e.target.closest('[data-mode]');
        if (!b) return;
        mode = b.dataset.mode;
        root.querySelectorAll('[data-mode]').forEach((x) => x.setAttribute('aria-pressed', String(x === b)));
        root.querySelector('.plate').innerHTML = plateInner(r);
        root.querySelector('.plate-note').textContent = plateNote();
        HS.figure.wire(root.querySelector('.plate'));
      };
    },
  };
})();
