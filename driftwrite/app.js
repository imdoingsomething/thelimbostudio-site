import { Doc, hidden, renderText } from './model.js';

const SHOWN = 5, PINS = 3, KEY = 'driftwrite_web_v1', PAD = '  ';
const $ = (id) => document.getElementById(id);
const stage = $('stage'), flowEl = $('flow'), pinsEl = $('pins'), edit = $('edit'), input = $('input');

let saved = null;
try { saved = JSON.parse(localStorage.getItem(KEY)); } catch { /* storage blocked or corrupt: start empty */ }
let doc = new Doc(PINS, saved);
let composing = '', imeOpen = false, editing = false;

const ctx = document.createElement('canvas').getContext('2d');
const fits = (s) => {
  const cs = getComputedStyle(flowEl);
  ctx.font = `${cs.fontWeight} ${cs.fontSize} ${cs.fontFamily}`;
  return ctx.measureText(s).width <= flowEl.clientWidth - 2;
};

function save() {
  try { localStorage.setItem(KEY, JSON.stringify(doc.lines)); $('status').textContent = ''; }
  catch { $('status').textContent = 'not saving: browser storage is unavailable'; }
}

function el(tag, cls, text) {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text !== undefined) e.textContent = text;
  return e;
}
function button(label, title, fn) {
  const b = el('button', '', label);
  b.type = 'button'; b.title = title;
  b.addEventListener('click', (e) => { e.stopPropagation(); fn(); });
  return b;
}
function controls(l) {
  const c = el('span', 'ctl');
  if (l.pinSlot === null) c.append(button('pin', 'pin this line', () => act(() => doc.pin(l))));
  for (let s = 1; s <= PINS; s++) c.append(button(String(s), `pin into slot ${s}`, () => act(() => doc.pin(l, s))));
  c.append(button('×', 'delete', () => act(() => doc.delete(l))));
  return c;
}
function act(fn) { fn(); doc.updateSeals(SHOWN); save(); render(); if (!editing) input.focus(); }

function render() {
  if (editing) return renderEdit();
  const flow = doc.flow().slice(-SHOWN);
  flowEl.replaceChildren(...flow.map((l, i) => {
    const age = flow.length - 1 - i;
    const row = el('div', 'row');
    row.style.opacity = 1 - age / SHOWN;
    const isActive = l === doc.active;
    row.append(el('span', 'txt', l.text + (isActive ? composing : '')));
    if (isActive) row.append(el('span', 'caret'));
    if (l.text.trim()) row.append(controls(l));
    return row;
  }));
  pinsEl.replaceChildren(...[...doc.pins()].sort((a, b) => a[0] - b[0]).map(([slot, l]) => {
    const p = el('div', 'pin');
    p.append(el('b', '', String(slot)), el('span', 'txt', l.text), controls(l));
    return p;
  }));
  $('hint').hidden = doc.hasContent() || composing !== '';
}

function renderEdit() {
  const pinned = [...doc.pins().values()].sort((a, b) => a.pinSlot - b.pinSlot);
  edit.replaceChildren(...[...pinned, ...doc.lines.filter((l) => l.pinSlot === null)].map((l) => {
    const row = el('div', hidden(l) ? 'pin' : 'row');
    const field = el('input');
    field.value = l.text;
    field.setAttribute('aria-label', l.pinName || 'line');
    field.addEventListener('input', () => { l.text = field.value; save(); });
    row.append(el('b', '', l.pinSlot ?? ''), field, controls(l));
    return row;
  }));
}

function toggleEdit(on = !editing) {
  editing = on;
  stage.hidden = on; edit.hidden = !on;
  $('editBtn').textContent = on ? 'exit view' : 'edit view';
  render();
  if (!on) input.focus();
}

function reset() { input.value = PAD; input.setSelectionRange(PAD.length, PAD.length); }

// Phones send no usable key events, so read what changed in a padded textarea.
function consume(inputType) {
  if (inputType?.startsWith('delete')) doc.backspace();
  else doc.insertText(input.value.replaceAll(PAD, ''), fits);
  composing = '';
  reset();
  act(() => {});
}
input.addEventListener('compositionstart', () => { imeOpen = true; });
input.addEventListener('compositionend', () => { imeOpen = false; consume(); });
input.addEventListener('input', (e) => {
  if (imeOpen) { composing = input.value.slice(PAD.length); render(); } else consume(e.inputType);
});

addEventListener('keydown', (e) => {
  const mod = e.ctrlKey || e.metaKey, k = e.key.toLowerCase();
  if (mod && k === 'e') { e.preventDefault(); toggleEdit(); }
  else if (mod && k === 'p') { e.preventDefault(); act(() => doc.pin()); }
  else if (e.key === 'Escape' && editing) toggleEdit(false);
});
stage.addEventListener('click', () => input.focus());

function download(ext) {
  const blob = new Blob([renderText(doc.blocks(), ext === 'md')], { type: 'text/plain;charset=utf-8' });
  const a = el('a');
  const d = new Date(), p = (n) => String(n).padStart(2, '0');
  a.href = URL.createObjectURL(blob);
  a.download = `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}.${ext}`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}
$('md').addEventListener('click', () => download('md'));
$('txt').addEventListener('click', () => download('txt'));
$('editBtn').addEventListener('click', () => toggleEdit());
$('new').addEventListener('click', () => {
  if (doc.hasContent() && !confirm('Clear this page? Download it first if you want to keep it.')) return;
  doc = new Doc(PINS); save(); toggleEdit(false);
});

let resizeTimer;
addEventListener('resize', () => {
  clearTimeout(resizeTimer);
  resizeTimer = setTimeout(() => { doc.reflow(fits); act(() => {}); }, 150);
});

document.fonts.ready.then(() => { doc.reflow(fits); reset(); act(() => {}); });
