/* 訓練紀錄表單：新增／編輯；重量可選 kg、lbs 或機台刻度，支援「兩邊各」與「空槓」寫法，草稿自動保存 */
(() => {
  'use strict';

  const HS = window.HS;
  const { esc, icon } = HS;
  const LB = 0.45359237;

  const MUSCLES = {
    chest: '胸', back: '背', shoulders: '肩', biceps: '二頭', triceps: '三頭', quads: '腿（股四頭）',
    hamstrings: '腿後側', glutes: '臀', calves: '小腿', core: '核心', cardio: '有氧', other: '其他',
  };
  const LIBRARY = {
    chest: ['槓鈴臥推', '啞鈴臥推', '上斜啞鈴臥推', '機械胸推', '蝴蝶機夾胸', '雙槓撐體'],
    back: ['引體向上', '滑輪下拉', '槓鈴划船', '單手啞鈴划船', '坐姿划船', '硬舉'],
    shoulders: ['啞鈴肩推', '機械肩推', '側平舉', '反向飛鳥', '臉拉'],
    biceps: ['啞鈴彎舉', '錘式彎舉', '繩索彎舉'],
    triceps: ['繩索下壓', '過頭三頭伸展'],
    quads: ['槓鈴深蹲', '腿推', '哈克深蹲', '保加利亞分腿蹲', '腿伸屈'],
    hamstrings: ['羅馬尼亞硬舉', '坐姿腿彎舉', '俯臥腿彎舉'],
    glutes: ['臀推', '髖外展機'],
    calves: ['站姿提踵', '坐姿提踵'],
    core: ['棒式', '懸垂舉腿', '繩索捲腹'],
    cardio: ['跑步機', '飛輪', '划船機', '橢圓機', '爬樓梯機', '快走'],
  };
  const UNITS = [['kg', 'kg'], ['lbs', 'lbs'], ['', '機台刻度（沒有單位）']];
  const MODES = [['', '一般'], ['side', '兩邊各（每邊掛片）'], ['bar', '空槓＋兩邊各']];
  const TITLES = ['胸・肩・三頭', '背・二頭', '腿', '上半身', '下半身', '全身', '有氧'];

  // 動作名稱 → 肌群：先用內建清單，再用你過去紀錄裡的動作（例如健身房的機台名稱）
  function knownExercises() {
    const map = {};
    for (const [m, names] of Object.entries(LIBRARY)) for (const n of names) map[n] = m;
    for (const s of HS.store.list('training').slice().reverse()) for (const ex of s.exercises) map[ex.name] = ex.muscle;
    return map;
  }

  // 每組的公斤數（分析用）：機台刻度沒有單位時回傳 null
  function kgOf(set) {
    if (set.kg != null && set.w == null) return set.kg; // 舊格式
    if (set.w == null || !set.unit) return null;
    return Math.round(set.w * (set.perSide ? 2 : 1) * (set.unit === 'lbs' ? LB : 1) * 10) / 10;
  }
  const loadText = (set) => (set.w == null && set.bar ? '空槓'
    : `${set.bar ? '空槓+' : ''}${set.perSide ? '兩邊各' : ''}${set.w ?? ''}${set.unit || ''}`);

  const num = (v) => (v === '' || v == null || Number.isNaN(Number(v)) ? null : Number(v));
  const modeOf = (set) => (set.bar ? 'bar' : set.perSide ? 'side' : '');

  // 舊格式 {kg, reps} 轉成 {w, unit, reps}
  function normalize(ex) {
    const sets = ex.sets.map((s) => (s.w === undefined && s.kg != null ? { w: s.kg, unit: 'kg', reps: s.reps } : { ...s }));
    const first = sets.find((s) => s.w != null) || sets[0] || {};
    return { ...ex, sets: sets.length ? sets : [{ w: null, reps: null }], unit: first.unit ?? 'kg', mode: modeOf(first) };
  }
  // 這個動作上次用的單位與記法：選了練過的動作就自動帶入，不用每次重選
  function lastSetup(name) {
    for (const s of HS.store.list('training')) {
      const ex = s.exercises.find((e) => e.name === name);
      if (ex && ex.muscle !== 'cardio') { const n = normalize(ex); return { muscle: ex.muscle, unit: n.unit, mode: n.mode }; }
    }
    return null;
  }
  const emptySet = (prev) => (prev ? { ...prev } : { w: null, reps: null });
  const emptyExercise = () => ({ name: '', muscle: 'chest', unit: 'kg', mode: '', sets: [emptySet()] });
  const blank = () => ({ date: HS.todayStr(), title: '', durationMin: null, notes: '', exercises: [emptyExercise()] });

  function setRow(ex, i, j) {
    const s = ex.sets[j];
    const cardio = ex.muscle === 'cardio';
    const [a, b] = columns(ex);
    const cell = ([field, label, mode]) => `<input type="number" step="any" min="0" inputmode="${mode}" aria-label="第 ${j + 1} 組 ${esc(label)}" data-ex="${i}" data-set="${j}" data-field="${field}" value="${s[field] ?? ''}">`;
    return `<div class="set-row"><span class="n">${j + 1}</span>${cell(a)}<span aria-hidden="true">${cardio ? '' : '×'}</span>${cell(b)}
      <button type="button" class="round" data-act="del-set" data-ex="${i}" data-set="${j}" aria-label="刪除第 ${j + 1} 組">${icon('x')}</button></div>`;
  }
  // 每組兩欄的意義：[欄位, 標題, 鍵盤]
  function columns(ex) {
    if (ex.muscle === 'cardio') return [['min', '分鐘', 'numeric'], ['km', '公里（可空白）', 'decimal']];
    return [['w', `${ex.mode ? '每邊' : '重量'}（${ex.unit || '刻度'}）`, 'decimal'], ['reps', '次數', 'numeric']];
  }

  const options = (list, cur) => list.map(([v, l]) => `<option value="${v}"${v === cur ? ' selected' : ''}>${esc(l)}</option>`).join('');
  const hint = (ex) => { const last = ex.name && HS.lastLift(ex.name.trim()); return last ? `上次 ${HS.md(last.date)}：${last.text}` : ''; };

  function exerciseCard(ex, i) {
    const cardio = ex.muscle === 'cardio';
    const [a, b] = columns(ex);
    return `<div class="ex-card" data-card="${i}">
      <div class="ex-head"><label for="hs-ex-${i}">動作 ${i + 1}</label><button type="button" class="round" data-act="del-ex" data-ex="${i}" aria-label="刪除動作 ${i + 1}">${icon('trash')}</button></div>
      <input id="hs-ex-${i}" list="hs-exercise-lib" placeholder="輸入或選擇動作" data-ex="${i}" data-field="name" value="${esc(ex.name)}">
      <p class="note" data-hint>${esc(hint(ex))}</p>
      <div class="ex-opts">
        <label class="field"><span>肌群</span><select data-ex="${i}" data-field="muscle">${options(Object.entries(MUSCLES), ex.muscle)}</select></label>
        ${cardio ? '' : `<label class="field"><span>單位</span><select data-ex="${i}" data-field="unit">${options(UNITS, ex.unit)}</select></label>
        <label class="field full"><span>重量怎麼記</span><select data-ex="${i}" data-field="mode">${options(MODES, ex.mode)}</select></label>`}
      </div>
      <div class="set-row set-head" aria-hidden="true"><span>組</span><span>${esc(a[1])}</span><span></span><span>${esc(b[1])}</span><span></span></div>
      ${ex.sets.map((_, j) => setRow(ex, i, j)).join('')}
      <button type="button" class="btn small" data-act="add-set" data-ex="${i}">${icon('plus')}新增一組</button>
    </div>`;
  }

  function body(state, lib) {
    return `<form id="hs-training-form" novalidate>
      <div class="form-grid">
        <label class="field"><span>日期</span><input type="date" required data-field="date" value="${esc(state.date)}"></label>
        <label class="field"><span>時長（分鐘）</span><input type="number" min="0" inputmode="numeric" data-field="durationMin" value="${state.durationMin ?? ''}"></label>
        <label class="field full"><span>訓練主題</span><input list="hs-title-lib" placeholder="例如：胸・肩・三頭" data-field="title" value="${esc(state.title)}"></label>
      </div>
      <div id="hs-ex-list">${state.exercises.map(exerciseCard).join('')}</div>
      <button type="button" class="btn add-ex" data-act="add-ex">${icon('plus')}新增動作</button>
      <label class="field"><span>備註</span><textarea data-field="notes" placeholder="狀態、疲勞、疼痛等">${esc(state.notes || '')}</textarea></label>
      <datalist id="hs-exercise-lib">${Object.keys(lib).map((n) => `<option value="${esc(n)}"></option>`).join('')}</datalist>
      <datalist id="hs-title-lib">${TITLES.map((t) => `<option value="${esc(t)}"></option>`).join('')}</datalist>
    </form>`;
  }

  // 儲存前整理：套用單位與記法、計算公斤數、去掉空白組與沒有名稱的動作
  function clean(state) {
    const exercises = state.exercises.map((ex) => {
      const sets = ex.sets.map((s) => {
        if (ex.muscle === 'cardio') return { min: s.min ?? null, km: s.km ?? null };
        const set = { ...s, unit: s.unit ?? ex.unit };
        delete set.perSide; delete set.bar; delete set.kg;
        if (ex.mode === 'side' || ex.mode === 'bar') set.perSide = true;
        if (ex.mode === 'bar') set.bar = true;
        set.load = loadText(set);
        const kg = kgOf(set);
        if (kg != null) set.kg = kg;
        return set;
      }).filter((s) => Object.entries(s).some(([k, v]) => ['w', 'reps', 'min', 'km'].includes(k) && v != null && v !== 0));
      const out = { name: ex.name.trim(), muscle: ex.muscle, sets };
      if (ex.category) out.category = ex.category;
      if (ex.note) out.note = ex.note;
      return out;
    }).filter((ex) => ex.name && ex.sets.length);
    return { ...state, title: (state.title || '').trim(), notes: (state.notes || '').trim(), exercises };
  }

  function open(id) {
    const editing = id ? HS.store.get('training', id) : null;
    const draft = !editing && HS.store.draft.get('training');
    const lib = knownExercises();
    const base = editing ? JSON.parse(JSON.stringify(editing)) : (draft || blank());
    const state = { ...base, exercises: base.exercises.map(normalize) };
    const persist = () => { if (!editing) HS.store.draft.set('training', state); };

    const sheet = HS.openSheet({
      title: editing ? '編輯訓練紀錄' : '記錄訓練',
      body: body(state, lib),
      dismissible: false,
      tall: true,
      foot: `${!editing ? '<button type="button" class="btn" data-act="discard">清空</button>' : ''}<button type="button" class="btn" data-close>取消</button><button type="button" class="btn primary" data-act="save">儲存</button>`,
    });
    if (draft) HS.toast('已恢復上次未儲存的內容');
    const root = sheet.el;
    const list = () => root.querySelector('#hs-ex-list');
    const redraw = () => { list().innerHTML = state.exercises.map(exerciseCard).join(''); persist(); };
    const redrawCard = (i) => {
      const card = root.querySelector(`[data-card="${i}"]`);
      card.outerHTML = exerciseCard(state.exercises[i], i);
    };

    root.addEventListener('input', (e) => {
      const t = e.target;
      const field = t.dataset.field;
      if (!field) return;
      if (t.dataset.set != null) {
        state.exercises[t.dataset.ex].sets[t.dataset.set][field] = num(t.value);
      } else if (t.dataset.ex != null) {
        const i = Number(t.dataset.ex);
        const ex = state.exercises[i];
        ex[field] = t.value;
        const known = field === 'name' && lib[t.value.trim()];
        if (known) {
          // 還沒填數字時才帶入上次的單位與記法，避免改到已經填好的內容
          const blankSets = ex.sets.every((s) => s.w == null && s.reps == null && s.min == null);
          Object.assign(ex, { muscle: known }, blankSets ? lastSetup(t.value.trim()) || {} : {});
          redrawCard(i);
          root.querySelector(`[data-card="${i}"] input[data-field="name"]`).focus();
        } else if (field === 'name') {
          root.querySelector(`[data-card="${i}"] [data-hint]`).textContent = '';
        }
        // 改單位會套用到這個動作的每一組
        if (field === 'unit') ex.sets.forEach((s) => { s.unit = t.value; });
        if (field === 'muscle' || field === 'unit' || field === 'mode') redrawCard(i);
      } else {
        state[field] = field === 'durationMin' ? num(t.value) : t.value;
      }
      persist();
    });

    root.addEventListener('click', (e) => {
      const b = e.target.closest('[data-act]');
      if (!b) return;
      const i = Number(b.dataset.ex);
      switch (b.dataset.act) {
        case 'add-ex':
          state.exercises.push(emptyExercise());
          redraw();
          list().lastElementChild.querySelector('input').focus();
          break;
        case 'del-ex':
          state.exercises.splice(i, 1);
          if (!state.exercises.length) state.exercises.push(emptyExercise());
          redraw();
          break;
        case 'add-set': {
          const sets = state.exercises[i].sets;
          sets.push(emptySet(sets[sets.length - 1]));
          redraw();
          break;
        }
        case 'del-set':
          state.exercises[i].sets.splice(Number(b.dataset.set), 1);
          if (!state.exercises[i].sets.length) state.exercises[i].sets.push(emptySet());
          redraw();
          break;
        case 'discard':
          if (!window.confirm('清空目前填寫的內容？')) return;
          Object.assign(state, blank());
          HS.store.draft.clear('training');
          root.querySelector('.sheet-body').innerHTML = body(state, lib);
          break;
        case 'save': {
          const rec = clean(state);
          if (!rec.date) { HS.toast('請填日期'); return; }
          if (!rec.exercises.length) { HS.toast('請至少填一個動作與一組數據'); return; }
          if (!HS.store.save('training', rec)) return;
          HS.store.draft.clear('training');
          sheet.close();
          HS.toast(editing ? '已更新訓練紀錄' : '已儲存訓練紀錄');
          break;
        }
        default:
      }
    });
  }

  HS.training = { MUSCLES, LIBRARY, open, kgOf, loadText };
})();
