/* 項目細節：點任何一個指標時打開。數值、判讀區間、趨勢、AI 評語、歷次紀錄都在這裡 */
(() => {
  'use strict';

  const HS = window.HS;
  const { A, esc, fmt, fmtKey, unitOf, labelOf } = HS;

  // 報告上印的理想範圍
  function rangeText(key, rg) {
    if (!rg) return null;
    if (rg.text) return rg.text;
    const d = HS.digitsOf(key);
    if (rg.min != null && rg.max != null) return `${fmt(rg.min, d)}–${fmt(rg.max, d)}`;
    if (rg.ref != null) return `參考值 ${fmt(rg.ref, d)}`;
    if (rg.above != null) return `> ${fmt(rg.above, d)}`;
    if (rg.below != null) return `< ${fmt(rg.below, d)}`;
    if (rg.min != null) return `≥ ${fmt(rg.min, d)}`;
    return null;
  }
  HS.rangeText = rangeText;

  const fact = (label, text) => (text ? `<div><dt>${esc(label)}</dt><dd>${esc(text)}</dd></div>` : '');

  HS.detail = (key) => {
    const list = HS.history(key);
    if (!list.length) return;
    const l = HS.latestOf(key);
    const c = A.criteria[key];
    const unit = unitOf(key);
    const nums = list.filter((x) => x.v != null);
    const rec = HS.bodyRecords().filter((r) => r.idealRanges && r.idealRanges[key]).pop();
    const age = key === 'metabolicAge' ? HS.bodyRecords().pop().ageAtTest - l.v : 0;
    const sheet = HS.openSheet({
      title: labelOf(key),
      body: `
        <div class="dt-top">
          ${l.text != null ? `<span class="dt-text">${esc(l.text)}</span>` : `<span class="dt-val">${HS.val(HS.valueText(key, l), unit)}</span>`}
          ${HS.state(l.s, l.s === 'info' ? '待確認' : null)}
        </div>
        <p class="dt-sub">${HS.dots([HS.fmtDate(l.date), l.source, HS.changeText(key, l, l.prev, true), age ? `比實際年齡${age > 0 ? '年輕' : '大'} ${Math.abs(age)} 歲` : ''])}</p>
        ${l.v != null ? HS.rangeFull(key, l.v, l.prev ? l.prev.v : null) : ''}
        ${A.comments[key] ? `<h3>AI 評語</h3><p>${esc(A.comments[key])}</p>` : ''}
        ${nums.length > 1 ? '<h3>趨勢</h3><div data-line></div>' : ''}
        <dl class="facts">
          ${fact('目標', c && c.target)}
          ${fact('報告理想範圍', rec && rangeText(key, rec.idealRanges[key]))}
          ${fact('檢驗參考值', l.ref)}
          ${fact('報告列印', l.printed && `${l.printed} ${l.printedUnit || ''}`)}
        </dl>
        <h3>歷次紀錄</h3>
        <ul class="hist">${list.slice().reverse().map((x) => `<li>${HS.mark(x.s)}<span><b>${esc(HS.fmtDate(x.date))}</b><small>${esc(x.source)}</small></span>${x.text != null ? `<span class="row-text">${esc(x.text)}</span>` : HS.val(HS.valueText(key, x), unit)}</li>`).join('')}</ul>`,
    });
    if (nums.length > 1) HS.charts.line(sheet.el.querySelector('[data-line]'), { points: nums, zones: c && !c.relativeTo ? c.zones : null, unit, fmt: (v) => fmtKey(key, v), label: labelOf(key) });
  };

  // 三大目標：總覽人體圖上的標籤打開這裡
  HS.goalDetail = (key) => {
    const p = A.overall.pillars.find((x) => x.key === key);
    if (!p) return;
    HS.openSheet({
      title: p.title,
      body: `<div class="dt-top">${HS.state(p.status)}</div><p class="dt-lead">${esc(p.text)}</p><div class="rows">${p.metrics.map((k) => HS.metricRow(k)).join('')}</div>`,
    });
  };

})();
