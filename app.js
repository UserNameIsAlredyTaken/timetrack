'use strict';

const DAY_HOURS = 24;
const STORE_KEY = 'timetrack.v1';
const DEFAULT_ID = 'default';
const PALETTE = [
  '#e5534b', '#f08c3a', '#e8b72f', '#57ab5a', '#2fa59a', '#3d8bd9',
  '#6c6fdc', '#a35bd6', '#d65ba8', '#8b6f5c', '#6e7781', '#2d3436',
];

// ---------- Данные ----------

function initialState() {
  return {
    defaultCat: { id: DEFAULT_ID, name: 'Прочее', color: '#b8b5ad' },
    categories: [
      { id: uid(), name: 'Работа', color: '#3d8bd9' },
      { id: uid(), name: 'Спорт', color: '#57ab5a' },
      { id: uid(), name: 'Отдых', color: '#e8b72f' },
      { id: uid(), name: 'Дорога', color: '#a35bd6' },
    ],
    entries: [],
  };
}

function load() {
  try {
    const s = JSON.parse(localStorage.getItem(STORE_KEY));
    if (s && Array.isArray(s.entries) && Array.isArray(s.categories) && s.defaultCat) return s;
  } catch (e) { /* пусто или повреждено */ }
  return initialState();
}

function save() {
  try { localStorage.setItem(STORE_KEY, JSON.stringify(state)); } catch (e) { /* нет места */ }
}

function uid() {
  return Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
}

let state = load();

function allCats() { return [...state.categories, state.defaultCat]; }
function catById(id) { return allCats().find(c => c.id === id) || state.defaultCat; }

// ---------- Даты ----------

function iso(d) {
  const y = d.getFullYear(), m = String(d.getMonth() + 1).padStart(2, '0'), day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}
function parse(s) { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); }
function today() { return iso(new Date()); }
function addDays(s, n) { const d = parse(s); d.setDate(d.getDate() + n); return iso(d); }
function weekStart(s) { const d = parse(s); const wd = (d.getDay() + 6) % 7; d.setDate(d.getDate() - wd); return iso(d); }

const MONTHS = ['янв', 'фев', 'мар', 'апр', 'мая', 'июн', 'июл', 'авг', 'сен', 'окт', 'ноя', 'дек'];
const WDAYS = ['Вс', 'Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб'];

function dayLabel(s) {
  const t = today();
  if (s === t) return 'Сегодня';
  if (s === addDays(t, -1)) return 'Вчера';
  const d = parse(s);
  const base = `${WDAYS[d.getDay()]}, ${d.getDate()} ${MONTHS[d.getMonth()]}`;
  return d.getFullYear() === new Date().getFullYear() ? base : `${base} ${d.getFullYear()}`;
}
function weekLabel(ws) {
  const a = parse(ws), b = parse(addDays(ws, 6));
  return a.getMonth() === b.getMonth()
    ? `${a.getDate()}–${b.getDate()} ${MONTHS[b.getMonth()]}`
    : `${a.getDate()} ${MONTHS[a.getMonth()]} – ${b.getDate()} ${MONTHS[b.getMonth()]}`;
}

// ---------- Форматирование ----------

function fmtH(h) {
  const total = Math.round(h * 60);
  const hh = Math.floor(total / 60), mm = total % 60;
  if (!mm) return `${hh} ч`;
  if (!hh) return `${mm} мин`;
  return `${hh} ч ${mm} мин`;
}
function fmtP(x) { return `${Math.round(x * 100)}%`; }

function esc(s) {
  return String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

const $ = sel => document.querySelector(sel);

// ---------- Подсчёты ----------

function firstDate() {
  let min = null;
  for (const e of state.entries) if (!min || e.date < min) min = e.date;
  return min;
}

// Часы по категориям за день; остаток до суток уходит в категорию по умолчанию.
// Дни до первой записи и после сегодня не считаются.
function dayTotals(date, first = firstDate()) {
  const t = {};
  let sum = 0;
  for (const e of state.entries) {
    if (e.date !== date) continue;
    t[e.catId] = (t[e.catId] || 0) + e.hours;
    sum += e.hours;
  }
  const counted = first && date >= first && date <= today();
  if (counted && sum < DAY_HOURS) t[DEFAULT_ID] = (t[DEFAULT_ID] || 0) + DAY_HOURS - sum;
  return { totals: t, logged: sum, counted };
}

function merge(into, add) {
  for (const k in add) into[k] = (into[k] || 0) + add[k];
  return into;
}

function sortedParts(totals) {
  const sum = Object.values(totals).reduce((a, b) => a + b, 0);
  const parts = Object.entries(totals)
    .filter(([, h]) => h > 0)
    .map(([id, h]) => ({ cat: catById(id), h, p: sum ? h / sum : 0 }))
    .sort((a, b) => (a.cat.id === DEFAULT_ID) - (b.cat.id === DEFAULT_ID) || b.h - a.h);
  return { parts, sum };
}

function barHTML(parts, scale) {
  return parts.map(x => `<i style="width:${(x.h / scale) * 100}%;background:${x.cat.color}"></i>`).join('');
}

// ---------- Экран добавления ----------

let selCat = null;
let entryDate = today();
let dateTouched = false;

function renderAdd() {
  if (!dateTouched) entryDate = today();
  if (selCat && !state.categories.some(c => c.id === selCat)) selCat = null;

  const chip = $('#date-chip');
  $('#date-label').textContent = dayLabel(entryDate);
  chip.classList.toggle('past', entryDate !== today());
  $('#date-input').value = entryDate;
  $('#date-input').max = today();

  const { logged } = dayTotals(entryDate);
  $('#day-sum').textContent = `${fmtH(logged)} из ${DAY_HOURS}`;
  // Каждая запись отдельным куском, в порядке добавления.
  const dayEntries = state.entries.filter(e => e.date === entryDate).sort((a, b) => a.createdAt - b.createdAt);
  $('#day-strip').innerHTML = barHTML(dayEntries.map(e => ({ cat: catById(e.catId), h: e.hours })), Math.max(DAY_HOURS, logged));

  const grid = $('#cat-grid');
  grid.innerHTML = state.categories.map(c =>
    `<button type="button" class="cat-tile${c.id === selCat ? ' sel' : ''}" data-id="${c.id}" style="--c:${c.color}">${esc(c.name)}</button>`
  ).join('') + (state.categories.length ? '' : `<button type="button" class="cat-tile empty" data-new>+ Добавить категорию</button>`);

  const hours = $('#hours');
  const cat = selCat && catById(selCat);
  hours.classList.toggle('off', !cat);
  hours.classList.toggle('on', !!cat);
  hours.style.setProperty('--c', cat ? cat.color : '');

  $('#day-next').disabled = entryDate >= today();
  syncPrecise();
  fitHoursBox();

  // Записи выбранного дня — в том же порядке, что и на шкале.
  $('#day-list-sum').textContent = dayEntries.length ? fmtH(logged) : '';
  $('#day-list').innerHTML = dayEntries.length
    ? `<div class="card">${dayEntries.map(e => {
        const c = catById(e.catId);
        return `<button type="button" class="row" data-id="${e.id}">
          <span class="dot" style="--c:${c.color}"></span>
          <span class="name">${esc(c.name)}</span>
          <span class="val">${fmtH(e.hours)}</span></button>`;
      }).join('')}</div>`
    : `<div class="day-empty">За этот день записей нет</div>`;
}

$('#day-list').addEventListener('click', e => {
  const b = e.target.closest('.row');
  if (b) openEntrySheet(b.dataset.id);
});

// ---------- Переключение дней ----------

function setEntryDate(d) {
  entryDate = d > today() ? today() : d;
  dateTouched = entryDate !== today();
  renderAdd();
}

// Сдвиг на step дней с анимацией: старый день уезжает, новый приезжает с другой стороны.
function stepDay(step) {
  const next = addDays(entryDate, step);
  const pager = $('#add-pager');
  if (step > 0 && next > today()) { bounce(pager, -1); return; }
  pager.style.transition = 'transform .14s ease-in, opacity .14s';
  pager.style.transform = `translateX(${-step * 40}%)`;
  pager.style.opacity = '0';
  setTimeout(() => {
    setEntryDate(next);
    pager.style.transition = 'none';
    pager.style.transform = `translateX(${step * 40}%)`;
    pager.offsetWidth; // зафиксировать стартовую позицию
    pager.style.transition = 'transform .2s ease-out, opacity .2s';
    pager.style.transform = '';
    pager.style.opacity = '';
  }, 140);
}

function bounce(pager, dir) {
  pager.style.transition = 'transform .12s ease-out';
  pager.style.transform = `translateX(${dir * 24}px)`;
  setTimeout(() => { pager.style.transition = 'transform .25s ease-out'; pager.style.transform = ''; }, 120);
}

$('#day-prev').addEventListener('click', () => stepDay(-1));
$('#day-next').addEventListener('click', () => stepDay(1));

// Свайп по экрану: вправо — предыдущий день, влево — следующий.
(() => {
  const view = $('#view-add');
  const pager = $('#add-pager');
  let x0 = 0, y0 = 0, dx = 0, mode = null;

  view.addEventListener('touchstart', e => {
    if (e.touches.length !== 1 || e.target.closest('input')) { mode = 'skip'; return; }
    x0 = e.touches[0].clientX; y0 = e.touches[0].clientY; dx = 0; mode = null;
  }, { passive: true });

  view.addEventListener('touchmove', e => {
    if (mode === 'skip' || mode === 'v') return;
    const mx = e.touches[0].clientX - x0, my = e.touches[0].clientY - y0;
    if (!mode) {
      if (Math.abs(mx) < 10 && Math.abs(my) < 10) return;
      mode = Math.abs(mx) > Math.abs(my) ? 'h' : 'v';
      if (mode === 'v') return;
    }
    dx = mx;
    // В будущее не листаем — тянется с сопротивлением.
    const atEnd = dx < 0 && entryDate >= today();
    pager.style.transition = 'none';
    pager.style.transform = `translateX(${atEnd ? dx / 4 : dx}px)`;
  }, { passive: true });

  const end = () => {
    if (mode !== 'h') { mode = null; return; }
    mode = null;
    const threshold = Math.min(80, view.clientWidth * 0.2);
    if (Math.abs(dx) > threshold && !(dx < 0 && entryDate >= today())) {
      stepDay(dx > 0 ? -1 : 1);
    } else {
      pager.style.transition = 'transform .2s ease-out';
      pager.style.transform = '';
    }
  };
  view.addEventListener('touchend', end);
  view.addEventListener('touchcancel', end);
})();

$('#cat-grid').addEventListener('click', e => {
  const b = e.target.closest('button');
  if (!b) return;
  if (b.dataset.new !== undefined) return openCatSheet(null);
  selCat = selCat === b.dataset.id ? null : b.dataset.id;
  renderAdd();
});

$('#hours').addEventListener('click', e => {
  const b = e.target.closest('button');
  if (b && selCat) addEntry(Number(b.dataset.h));
});

$('#date-input').addEventListener('change', e => {
  if (!e.target.value) return;
  setEntryDate(e.target.value);
});

// Точное время: часы одной кнопкой, полчаса одной кнопкой, а поля можно поправить руками.
const PRECISE_HOURS = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 12];
$('#precise-hours').innerHTML = PRECISE_HOURS.map(h => `<button type="button" data-ph="${h}">${h}</button>`).join('');

function preciseValue() {
  return (Number($('#precise-h').value) || 0) + (Number($('#precise-m').value) || 0) / 60;
}

function syncPrecise() {
  const hv = $('#precise-h').value, mv = $('#precise-m').value;
  document.querySelectorAll('#precise-hours button').forEach(b =>
    b.classList.toggle('sel', hv !== '' && Number(hv) === Number(b.dataset.ph)));
  $('#precise-half').classList.toggle('sel', Number(mv) === 30);
  const h = preciseValue();
  const add = $('#precise-add');
  add.disabled = h <= 0;
  add.textContent = h > 0 ? `+ ${fmtH(Math.min(h, 24))}` : 'Добавить';
  const cat = selCat && catById(selCat);
  $('#precise-panel').style.setProperty('--c', cat ? cat.color : 'var(--accent)');
}

// Высота коробки = высота видимой половины, чтобы переход между ними был плавным.
function fitHoursBox() {
  const box = $('#hours-box');
  const shown = box.classList.contains('precise-open') ? $('#precise-panel') : $('#hours');
  if (!shown.offsetHeight) return; // экран скрыт — посчитаем, когда покажется
  box.style.height = `${shown.offsetHeight + 8}px`; // + padding коробки
}

function setPrecise(open) {
  $('#hours-box').classList.toggle('precise-open', open);
  $('#precise-panel').setAttribute('aria-hidden', String(!open));
  $('#hours').setAttribute('aria-hidden', String(open));
  $('#precise-toggle').textContent = open ? 'обычные 1–8' : 'точнее';
  syncPrecise();
  fitHoursBox();
}

$('#precise-toggle').addEventListener('click', () => {
  setPrecise(!$('#hours-box').classList.contains('precise-open'));
});
window.addEventListener('resize', fitHoursBox);
fitHoursBox();

$('#precise-hours').addEventListener('click', e => {
  const b = e.target.closest('button');
  if (!b) return;
  $('#precise-h').value = b.dataset.ph;
  syncPrecise();
});

$('#precise-half').addEventListener('click', () => {
  const m = $('#precise-m');
  m.value = Number(m.value) === 30 ? '' : 30;
  if ($('#precise-h').value === '') $('#precise-h').value = 0;
  syncPrecise();
});

$('#precise-h').addEventListener('input', syncPrecise);
$('#precise-m').addEventListener('input', syncPrecise);

$('#precise-add').addEventListener('click', () => {
  const h = preciseValue();
  if (!selCat) return toast('Сначала выберите категорию');
  if (h <= 0) return;
  $('#precise-h').value = '';
  $('#precise-m').value = '';
  setPrecise(false);
  addEntry(Math.min(h, 24));
});

function addEntry(hours) {
  const entry = { id: uid(), catId: selCat, hours, date: entryDate, createdAt: Date.now() };
  state.entries.push(entry);
  save();
  if (navigator.vibrate) navigator.vibrate(10);
  const cat = catById(selCat);
  selCat = null;
  renderAdd();
  toast(`+${fmtH(hours)} · ${cat.name}`, 'Отменить', () => {
    state.entries = state.entries.filter(x => x.id !== entry.id);
    save();
    renderAll();
  });
}

// ---------- Список записей ----------

function renderList() {
  const list = $('#list');
  if (!state.entries.length) {
    list.innerHTML = `<div class="empty-state">Пока нет записей</div>`;
    return;
  }
  const byDate = {};
  for (const e of state.entries) (byDate[e.date] ||= []).push(e);
  list.innerHTML = Object.keys(byDate).sort().reverse().map(d => {
    const items = byDate[d].sort((a, b) => b.createdAt - a.createdAt);
    const sum = items.reduce((a, e) => a + e.hours, 0);
    return `<div class="day-group">
      <div class="day-head"><span>${dayLabel(d)}</span><span>${fmtH(sum)}</span></div>
      <div class="card">${items.map(e => {
        const c = catById(e.catId);
        return `<button type="button" class="row" data-id="${e.id}">
          <span class="dot" style="--c:${c.color}"></span>
          <span class="name">${esc(c.name)}</span>
          <span class="val">${fmtH(e.hours)}</span></button>`;
      }).join('')}</div></div>`;
  }).join('');
}

$('#list').addEventListener('click', e => {
  const b = e.target.closest('.row');
  if (b) openEntrySheet(b.dataset.id);
});

// ---------- Статистика ----------

const MONTHS_FULL = ['январь', 'февраль', 'март', 'апрель', 'май', 'июнь', 'июль', 'август', 'сентябрь', 'октябрь', 'ноябрь', 'декабрь'];

let statsTab = 'dist';        // dist — распределение, trend — динамика
let distPeriod = 'week';      // day | week | month | all | custom
let distAnchor = today();     // любой день внутри показываемого дня/недели/месяца
let customFrom = addDays(today(), -29);
let customTo = today();
let trendGrain = 'week';      // day | week | month
let trendOpen = null;         // категория, раскрытая в динамике

function monthStart(s) { return s.slice(0, 8) + '01'; }
function addMonths(s, n) { const d = parse(monthStart(s)); d.setMonth(d.getMonth() + n); return iso(d); }
function monthEnd(s) { return addDays(addMonths(s, 1), -1); }
function fmtDate(s) {
  const d = parse(s);
  const base = `${d.getDate()} ${MONTHS[d.getMonth()]}`;
  return d.getFullYear() === new Date().getFullYear() ? base : `${base} ${d.getFullYear()}`;
}
// Короткий формат для подписей на графиках: «3,5 ч», «40 мин».
function fmtShort(h) {
  if (h > 0 && h < 1) return `${Math.round(h * 60)} мин`;
  return `${String(Math.round(h * 10) / 10).replace('.', ',')} ч`;
}

// Часы по категориям для каждой даты, чтобы не перебирать все записи на каждый день.
function entriesByDate() {
  const m = new Map();
  for (const e of state.entries) {
    const t = m.get(e.date) || {};
    t[e.catId] = (t[e.catId] || 0) + e.hours;
    m.set(e.date, t);
  }
  return m;
}

// Сумма по категориям за [from, to] по тому же правилу, что dayTotals:
// остаток суток уходит в категорию по умолчанию, считаются дни с первой записи по сегодня.
function rangeTotals(idx, from, to, first) {
  const totals = {};
  let days = 0, logged = 0;
  const hi = to > today() ? today() : to;
  for (let d = from < first ? first : from; d <= hi; d = addDays(d, 1)) {
    const t = idx.get(d) || {};
    let sum = 0;
    for (const k in t) { totals[k] = (totals[k] || 0) + t[k]; sum += t[k]; }
    if (sum < DAY_HOURS) totals[DEFAULT_ID] = (totals[DEFAULT_ID] || 0) + DAY_HOURS - sum;
    logged += sum;
    days++;
  }
  return { totals, days, logged };
}

function renderStats() {
  const el = $('#stats');
  document.querySelectorAll('#stats-tabs button').forEach(b => b.classList.toggle('on', b.dataset.tab === statsTab));
  const first = firstDate();
  if (!first) {
    el.innerHTML = `<div class="empty-state">Статистика появится после первой записи</div>`;
    return;
  }
  if (statsTab === 'dist') renderDist(el, first);
  else renderTrend(el, first);
}

// ----- Распределение -----

function distRange(first) {
  const t = today();
  if (distPeriod === 'day') {
    return { from: distAnchor, to: distAnchor, label: dayLabel(distAnchor), prev: distAnchor > first, next: distAnchor < t };
  }
  if (distPeriod === 'week') {
    const ws = weekStart(distAnchor), we = addDays(ws, 6);
    return { from: ws, to: we, label: weekLabel(ws), prev: ws > first, next: we < t };
  }
  if (distPeriod === 'month') {
    const ms = monthStart(distAnchor), me = monthEnd(ms), d = parse(ms);
    const label = d.getFullYear() === new Date().getFullYear()
      ? MONTHS_FULL[d.getMonth()] : `${MONTHS_FULL[d.getMonth()]} ${d.getFullYear()}`;
    return { from: ms, to: me, label, prev: ms > first, next: me < t };
  }
  if (distPeriod === 'all') return { from: first, to: t, label: `${fmtDate(first)} – сегодня` };
  const [from, to] = customFrom <= customTo ? [customFrom, customTo] : [customTo, customFrom];
  return { from, to, custom: true };
}

function stepDist(step) {
  if (distPeriod === 'day') distAnchor = addDays(distAnchor, step);
  else if (distPeriod === 'week') distAnchor = addDays(distAnchor, 7 * step);
  else if (distPeriod === 'month') distAnchor = addMonths(distAnchor, step);
  if (distAnchor > today()) distAnchor = today();
  renderStats();
}

function donutSVG(parts, sum) {
  const gap = parts.length > 1 ? 0.5 : 0;
  let off = 0;
  const segs = parts.map(x => {
    const len = (x.h / sum) * 100;
    const dash = Math.max(len - gap, 0.01);
    const s = `<circle r="15.915" cx="21" cy="21" fill="none" stroke-width="5.5" style="stroke:${x.cat.color}"
      stroke-dasharray="${dash} ${100 - dash}" stroke-dashoffset="${-off}"/>`;
    off += len;
    return s;
  }).join('');
  return `<svg class="donut" viewBox="0 0 42 42" aria-hidden="true">
    <circle r="15.915" cx="21" cy="21" fill="none" stroke-width="5.5" style="stroke:var(--soft)"/>${segs}</svg>`;
}

// Столбики «по дням» (или по неделям для длинных периодов); каждый столбик — доли суток.
function columnsHTML(idx, r, first, order) {
  const span = Math.round((parse(r.to) - parse(r.from)) / 864e5) + 1;
  const weekly = span > 62;
  const cols = [];
  if (weekly) {
    for (let s = weekStart(r.from); s <= r.to; s = addDays(s, 7)) {
      const from = s < r.from ? r.from : s, to = addDays(s, 6) > r.to ? r.to : addDays(s, 6);
      cols.push({ from, to, label: `${parse(s).getDate()}.${String(parse(s).getMonth() + 1).padStart(2, '0')}`, attr: `data-col-week="${s}"` });
    }
  } else {
    for (let d = r.from; d <= r.to; d = addDays(d, 1)) {
      const label = span <= 7 ? WDAYS[parse(d).getDay()] : String(parse(d).getDate());
      cols.push({ from: d, to: d, label, attr: `data-col-day="${d}"` });
    }
  }
  const step = Math.ceil(cols.length / 8);
  return `<div class="cols${cols.length > 16 ? ' dense' : ''}">${cols.map((c, i) => {
    const { totals, days } = rangeTotals(idx, c.from, c.to, first);
    const sum = Object.values(totals).reduce((a, b) => a + b, 0);
    const scale = Math.max(DAY_HOURS * days, sum);
    const segs = days ? order.filter(id => totals[id] > 0)
      .map(id => `<i style="height:${(totals[id] / scale) * 100}%;background:${catById(id).color}"></i>`).join('') : '';
    const label = i % step === 0 || cols.length <= 8 ? esc(c.label) : '';
    return `<button type="button" class="col${days ? '' : ' empty'}" ${c.attr} ${days ? '' : 'disabled'}>
      <span class="stack">${segs}</span><span class="xl">${label}</span></button>`;
  }).join('')}</div>`;
}

function renderDist(el, first) {
  const r = distRange(first);
  const idx = entriesByDate();
  const { totals, days, logged } = rangeTotals(idx, r.from, r.to, first);
  const { parts, sum } = sortedParts(totals);

  const periods = [['day', 'День'], ['week', 'Неделя'], ['month', 'Месяц'], ['all', 'Всё'], ['custom', 'Период']];
  const nav = r.custom
    ? `<div class="range-inputs">
        <label>с <input type="date" data-custom="from" value="${r.from}" max="${today()}"></label>
        <label>по <input type="date" data-custom="to" value="${r.to}" max="${today()}"></label>
      </div>`
    : `<div class="week-nav">
        ${r.prev === undefined ? '<span></span>' : `<button type="button" data-step="-1" ${r.prev ? '' : 'disabled'} aria-label="Назад">‹</button>`}
        <span class="label">${r.label}</span>
        ${r.next === undefined ? '<span></span>' : `<button type="button" data-step="1" ${r.next ? '' : 'disabled'} aria-label="Вперёд">›</button>`}
      </div>`;

  const body = !days
    ? `<div class="stat-card"><div class="muted">Нет данных за этот период</div></div>`
    : `<div class="stat-card">
        <div class="donut-wrap">
          ${donutSVG(parts, sum)}
          <div class="donut-center">
            <b>${days === 1 ? fmtShort(logged) : `${days} ${plural(days, 'день', 'дня', 'дней')}`}</b>
            <span>${days === 1 ? `записано из ${DAY_HOURS}` : `записано ${fmtP(logged / (DAY_HOURS * days))}`}</span>
          </div>
        </div>
        <div class="dist-legend">${parts.map(x => `
          <button type="button" class="lrow" data-legend-cat="${x.cat.id}">
            <span class="dot" style="--c:${x.cat.color}"></span>
            <span class="name">${esc(x.cat.name)}${days > 1 ? `<small>${fmtH(x.h / days)} в день</small>` : ''}</span>
            <span class="h">${fmtH(x.h)}</span>
            <span class="p">${fmtP(x.p)}</span>
          </button>`).join('')}
        </div>
      </div>
      ${r.from !== r.to ? `<div class="stat-card">
        <h3>${Math.round((parse(r.to) - parse(r.from)) / 864e5) + 1 > 62 ? 'По неделям' : 'По дням'}</h3>
        ${columnsHTML(idx, r, first, parts.map(x => x.cat.id))}
      </div>` : ''}`;

  el.innerHTML = `
    <div class="seg wide period">${periods.map(([k, t]) =>
      `<button type="button" data-period="${k}" class="${k === distPeriod ? 'on' : ''}">${t}</button>`).join('')}</div>
    ${nav}
    ${body}`;
}

function plural(n, one, few, many) {
  const m10 = n % 10, m100 = n % 100;
  if (m10 === 1 && m100 !== 11) return one;
  if (m10 >= 2 && m10 <= 4 && (m100 < 12 || m100 > 14)) return few;
  return many;
}

// ----- Динамика -----

function trendBuckets(first) {
  const t = today();
  const out = [];
  if (trendGrain === 'day') {
    for (let i = 29; i >= 0; i--) {
      const d = addDays(t, -i);
      out.push({ from: d, to: d, label: String(parse(d).getDate()), title: fmtDate(d) });
    }
  } else if (trendGrain === 'week') {
    const ws = weekStart(t);
    for (let i = 11; i >= 0; i--) {
      const s = addDays(ws, -7 * i), d = parse(s);
      out.push({ from: s, to: addDays(s, 6), label: `${d.getDate()}.${String(d.getMonth() + 1).padStart(2, '0')}`, title: weekLabel(s) });
    }
  } else {
    const ms = monthStart(t);
    for (let i = 11; i >= 0; i--) {
      const s = addMonths(ms, -i);
      out.push({ from: s, to: monthEnd(s), label: MONTHS[parse(s).getMonth()], title: MONTHS_FULL[parse(s).getMonth()] });
    }
  }
  return out.filter(b => b.to >= first);
}

function renderTrend(el, first) {
  const idx = entriesByDate();
  const buckets = trendBuckets(first);
  const total = {};
  for (const b of buckets) {
    const { totals, days } = rangeTotals(idx, b.from, b.to, first);
    b.avg = {};
    for (const k in totals) {
      b.avg[k] = totals[k] / days;
      total[k] = (total[k] || 0) + totals[k];
    }
  }
  const cats = sortedParts(total).parts.map(x => x.cat);
  const grains = [['day', 'Дни'], ['week', 'Недели'], ['month', 'Месяцы']];
  const caption = { day: 'последние 30 дней', week: 'последние 12 недель', month: 'последние 12 месяцев' }[trendGrain];

  el.innerHTML = `
    <div class="seg wide period">${grains.map(([k, t]) =>
      `<button type="button" data-grain="${k}" class="${k === trendGrain ? 'on' : ''}">${t}</button>`).join('')}</div>
    <p class="caption">Часов в день в среднем, ${caption}. Нажмите на категорию, чтобы раскрыть график.</p>
    <div class="stat-card trend">${cats.map(c => {
      const vals = buckets.map(b => b.avg[c.id] || 0);
      const max = Math.max(...vals) || 1;
      const last = vals[vals.length - 1], prev = vals[vals.length - 2];
      const diff = prev === undefined ? 0 : last - prev;
      const delta = Math.abs(diff) >= 1 / 60 ? `${diff > 0 ? '↑' : '↓'} ${fmtShort(Math.abs(diff))}` : '';
      const open = trendOpen === c.id;
      return `<button type="button" class="trend-row${open ? ' open' : ''}" data-trend-cat="${c.id}" style="--c:${c.color}">
        <span class="tr-head">
          <span class="dot"></span><span class="name">${esc(c.name)}</span>
          <span class="tr-delta">${delta}</span>
          <span class="tr-val">${fmtShort(last)}</span>
        </span>
        ${open ? trendDetail(buckets, vals, max) : `<span class="spark">${vals.map(v =>
          `<i style="height:${Math.max((v / max) * 100, 3)}%"></i>`).join('')}</span>`}
      </button>`;
    }).join('')}</div>`;

  const openRow = el.querySelector('.trend-row.open');
  if (openRow) openRow.scrollIntoView({ block: 'nearest' });
}

function trendDetail(buckets, vals, max) {
  const showVals = buckets.length <= 12;
  const step = Math.ceil(buckets.length / 8);
  return `<span class="tdetail">
    <span class="tmax">ч/день, макс ${fmtShort(max)}</span>
    <span class="tbars">${buckets.map((b, i) => `
      <span class="tcol" title="${esc(b.title)}: ${fmtH(vals[i])} в день">
        ${showVals ? `<span class="tv">${vals[i] >= 0.05 ? String(Math.round(vals[i] * 10) / 10).replace('.', ',') : ''}</span>` : ''}
        <span class="tbar"><i style="height:${Math.max((vals[i] / max) * 100, 2)}%"></i></span>
        <span class="xl">${i % step === 0 ? esc(b.label) : ''}</span>
      </span>`).join('')}</span>
  </span>`;
}

// ----- События -----

$('#stats').addEventListener('click', e => {
  const t = e.target;
  const period = t.closest('[data-period]');
  if (period) { distPeriod = period.dataset.period; return renderStats(); }
  const step = t.closest('[data-step]');
  if (step) return stepDist(Number(step.dataset.step));
  const day = t.closest('[data-col-day]');
  if (day) { distPeriod = 'day'; distAnchor = day.dataset.colDay; return renderStats(); }
  const week = t.closest('[data-col-week]');
  if (week) { distPeriod = 'week'; distAnchor = week.dataset.colWeek; return renderStats(); }
  const legend = t.closest('[data-legend-cat]');
  if (legend) { statsTab = 'trend'; trendOpen = legend.dataset.legendCat; return renderStats(); }
  const grain = t.closest('[data-grain]');
  if (grain) { trendGrain = grain.dataset.grain; return renderStats(); }
  const row = t.closest('[data-trend-cat]');
  if (row) { trendOpen = trendOpen === row.dataset.trendCat ? null : row.dataset.trendCat; return renderStats(); }
});

$('#stats').addEventListener('change', e => {
  const inp = e.target.closest('[data-custom]');
  if (!inp || !inp.value) return;
  if (inp.dataset.custom === 'from') customFrom = inp.value;
  else customTo = inp.value;
  renderStats();
});

$('#stats-tabs').addEventListener('click', e => {
  const b = e.target.closest('button');
  if (!b) return;
  statsTab = b.dataset.tab;
  renderStats();
  window.scrollTo(0, 0);
});

// ---------- Категории ----------

function renderCats() {
  const counts = {};
  for (const e of state.entries) counts[e.catId] = (counts[e.catId] || 0) + 1;
  const row = (c, extra = '') => `<button type="button" class="row" data-id="${c.id}">
    <span class="dot" style="--c:${c.color}"></span>
    <span class="name">${esc(c.name)}</span>${extra}
    <span class="val">${counts[c.id] ? counts[c.id] : ''}</span></button>`;
  $('#cat-list').innerHTML = `
    <div class="card">${state.categories.map(c => row(c)).join('') || '<div class="row muted">Нет категорий</div>'}</div>
    <div class="card" style="margin-top:12px">${row(state.defaultCat, '<span class="tag">по умолчанию</span>')}</div>`;
}

$('#cat-list').addEventListener('click', e => {
  const b = e.target.closest('.row[data-id]');
  if (b) openCatSheet(b.dataset.id);
});
$('#cat-new').addEventListener('click', () => openCatSheet(null));

// ---------- Шторки ----------

function openSheet(html, bind) {
  // Свежий контейнер на каждое открытие, чтобы обработчики прошлых шторок не копились.
  const sheet = $('#sheet');
  const body = document.createElement('div');
  body.innerHTML = html;
  sheet.replaceChildren(body);
  sheet.hidden = false;
  $('#sheet-backdrop').hidden = false;
  bind(body);
}
function closeSheet() {
  $('#sheet').hidden = true;
  $('#sheet-backdrop').hidden = true;
  $('#sheet').innerHTML = '';
}
$('#sheet-backdrop').addEventListener('click', closeSheet);

function openEntrySheet(id) {
  const entry = state.entries.find(e => e.id === id);
  if (!entry) return;
  let catId = entry.catId;
  let hours = entry.hours;

  const cats = catById(catId).id === DEFAULT_ID ? allCats() : state.categories;
  openSheet(`
    <h2>Запись</h2>
    <label class="f">Категория</label>
    <div class="chips">${cats.map(c =>
      `<button type="button" class="chip${c.id === catId ? ' sel' : ''}" data-cat="${c.id}" style="--c:${c.color}">
        <span class="dot"></span>${esc(c.name)}</button>`).join('')}</div>
    <label class="f">Часы</label>
    <div class="hours">${[1, 2, 3, 4, 5, 6, 7, 8].map(h => `<button type="button" data-h="${h}">${h}</button>`).join('')}</div>
    <div class="time-row">
      <input type="number" inputmode="numeric" min="0" max="24" data-t="h" aria-label="Часы"> ч
      <input type="number" inputmode="numeric" min="0" max="59" step="5" data-t="m" aria-label="Минуты"> мин
    </div>
    <label class="f">Дата</label>
    <input class="text" type="date" data-t="date" value="${entry.date}" max="${today()}">
    <div class="actions">
      <button type="button" class="btn danger" data-act="del">Удалить</button>
      <button type="button" class="btn" data-act="save">Сохранить</button>
    </div>`, sheet => {
    const hIn = sheet.querySelector('[data-t="h"]');
    const mIn = sheet.querySelector('[data-t="m"]');
    const sync = () => {
      const total = Math.round(hours * 60);
      hIn.value = Math.floor(total / 60);
      mIn.value = total % 60;
      sheet.querySelectorAll('.hours button').forEach(b => b.classList.toggle('sel', Number(b.dataset.h) === hours));
    };
    sync();

    sheet.addEventListener('click', e => {
      const chip = e.target.closest('[data-cat]');
      if (chip) {
        catId = chip.dataset.cat;
        sheet.querySelectorAll('.chip').forEach(c => c.classList.toggle('sel', c === chip));
      }
      const hb = e.target.closest('.hours button');
      if (hb) { hours = Number(hb.dataset.h); sync(); }
      const act = e.target.closest('[data-act]');
      if (act?.dataset.act === 'del') {
        const idx = state.entries.indexOf(entry);
        state.entries.splice(idx, 1);
        save();
        closeSheet();
        renderAll();
        toast('Запись удалена', 'Вернуть', () => {
          state.entries.splice(idx, 0, entry);
          save();
          renderAll();
        });
      } else if (act?.dataset.act === 'save') {
        if (hours <= 0) return;
        const date = sheet.querySelector('[data-t="date"]').value;
        entry.catId = catId;
        entry.hours = hours;
        if (date) entry.date = date;
        save();
        closeSheet();
        renderAll();
      }
    });
    const onTime = () => {
      hours = (Number(hIn.value) || 0) + (Number(mIn.value) || 0) / 60;
      sheet.querySelectorAll('.hours button').forEach(b => b.classList.toggle('sel', Number(b.dataset.h) === hours));
    };
    hIn.addEventListener('input', onTime);
    mIn.addEventListener('input', onTime);
  });
}

function openCatSheet(id) {
  const isDefault = id === DEFAULT_ID;
  const existing = id ? catById(id) : null;
  let color = existing ? existing.color : PALETTE.find(p => !state.categories.some(c => c.color === p)) || PALETTE[0];

  openSheet(`
    <h2>${existing ? (isDefault ? 'Категория по умолчанию' : 'Категория') : 'Новая категория'}</h2>
    ${isDefault ? '<p class="muted" style="margin-top:-8px;font-size:14px">Сюда уходит остаток суток до ' + DAY_HOURS + ' часов.</p>' : ''}
    <label class="f">Название</label>
    <input class="text" type="text" maxlength="40" data-t="name" value="${existing ? esc(existing.name) : ''}" placeholder="Например, Учёба">
    <label class="f">Цвет</label>
    <div class="swatches">
      ${PALETTE.map(p => `<button type="button" class="swatch" data-color="${p}" style="--c:${p}" aria-label="${p}"></button>`).join('')}
    </div>
    <div class="time-row">
      <span>Свой цвет</span>
      <span class="swatch custom" style="width:36px"><input type="color" data-t="color" value="${color}"></span>
    </div>
    <div class="actions">
      ${existing && !isDefault ? '<button type="button" class="btn danger" data-act="del">Удалить</button>' : ''}
      <button type="button" class="btn" data-act="save">${existing ? 'Сохранить' : 'Создать'}</button>
    </div>`, sheet => {
    const nameIn = sheet.querySelector('[data-t="name"]');
    const sync = () => sheet.querySelectorAll('.swatch[data-color]').forEach(s =>
      s.classList.toggle('sel', s.dataset.color.toLowerCase() === color.toLowerCase()));
    sync();
    if (!existing) setTimeout(() => nameIn.focus(), 250);

    sheet.querySelector('[data-t="color"]').addEventListener('input', e => { color = e.target.value; sync(); });
    sheet.addEventListener('click', e => {
      const sw = e.target.closest('.swatch[data-color]');
      if (sw) { color = sw.dataset.color; sync(); }
      const act = e.target.closest('[data-act]');
      if (act?.dataset.act === 'save') {
        const name = nameIn.value.trim();
        if (!name) return nameIn.focus();
        if (existing) Object.assign(existing, { name, color });
        else state.categories.push({ id: uid(), name, color });
        save();
        closeSheet();
        renderAll();
      } else if (act?.dataset.act === 'del') {
        const n = state.entries.filter(x => x.catId === id).length;
        const msg = n
          ? `Удалить «${existing.name}»? ${n} зап. перейдут в «${state.defaultCat.name}».`
          : `Удалить «${existing.name}»?`;
        if (!confirm(msg)) return;
        state.entries.forEach(x => { if (x.catId === id) x.catId = DEFAULT_ID; });
        state.categories = state.categories.filter(c => c.id !== id);
        save();
        closeSheet();
        renderAll();
      }
    });
  });
}

// ---------- Тост ----------

let toastTimer;
function toast(text, actionLabel, action) {
  const t = $('#toast');
  t.innerHTML = `<span>${esc(text)}</span>${actionLabel ? `<button type="button">${esc(actionLabel)}</button>` : ''}`;
  t.hidden = false;
  if (actionLabel) t.querySelector('button').onclick = () => { action(); t.hidden = true; };
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { t.hidden = true; }, 4000);
}

// ---------- Резервная копия ----------

$('#export').addEventListener('click', () => {
  const blob = new Blob([JSON.stringify(state, null, 2)], { type: 'application/json' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = `timetrack-${today()}.json`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
});

$('#import').addEventListener('change', async e => {
  const file = e.target.files[0];
  e.target.value = '';
  if (!file) return;
  try {
    const s = JSON.parse(await file.text());
    if (!s || !Array.isArray(s.entries) || !Array.isArray(s.categories) || !s.defaultCat) throw new Error();
    if (!confirm('Заменить текущие данные данными из файла?')) return;
    state = s;
    save();
    renderAll();
    toast('Данные загружены');
  } catch (err) {
    toast('Не удалось прочитать файл');
  }
});

// ---------- Навигация ----------

function renderAll() {
  renderAdd();
  renderList();
  renderStats();
  renderCats();
}

document.querySelector('.tabs').addEventListener('click', e => {
  const b = e.target.closest('button');
  if (!b) return;
  document.querySelectorAll('.tabs button').forEach(x => x.classList.toggle('on', x === b));
  document.querySelectorAll('.view').forEach(v => v.classList.toggle('active', v.id === `view-${b.dataset.view}`));
  if (b.dataset.view === 'add') { dateTouched = false; selCat = null; }
  if (b.dataset.view === 'stats') distAnchor = today();
  renderAll();
  window.scrollTo(0, 0);
});

// Вернулись в приложение (например, на следующий день) — дата снова «сегодня».
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible') { dateTouched = false; renderAll(); }
});

renderAll();

if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => navigator.serviceWorker.register('sw.js').catch(() => {}));
}
