// Port of driftwrite/model.py from the desktop app. Keep the two in step.
export const SOFT = 'soft', CUT = 'cut', HARD = 'hard';
const JOIN = { soft: ' ', cut: '', hard: '\n' };
let nextId = 1;

export const line = (o = {}) => ({
  text: '', end: null, pinSlot: null, retired: false, pinName: '', pinSeq: 0, sealed: false, ...o, id: nextId++,
});
export const hidden = (l) => l.pinSlot !== null || l.retired;

export function wrapPieces(text, fits) {
  const pieces = [];
  let cur = '';
  text.split(' ').forEach((word, i) => {
    const trial = i === 0 ? word : cur + ' ' + word;
    if (fits(trial)) { cur = trial; return; }
    if (cur) pieces.push([cur, SOFT]);
    let rest = Array.from(word); // code points, so emoji are never split
    while (!fits(rest.join('')) && rest.length > 1) {
      let k = 1;
      while (k < rest.length && fits(rest.slice(0, k + 1).join(''))) k++;
      pieces.push([rest.slice(0, k).join(''), CUT]);
      rest = rest.slice(k);
    }
    cur = rest.join('');
  });
  pieces.push([cur, null]);
  return pieces;
}

export class Doc {
  constructor(pinSlots = 3, saved = null) {
    this.pinSlots = pinSlots;
    this.lines = saved && saved.length ? saved.map((l) => line(l)) : [line()];
    this.seq = Math.max(0, ...this.lines.map((l) => l.pinSeq));
  }
  get active() { return this.lines[this.lines.length - 1]; }
  flow() { return this.lines.filter((l) => !hidden(l)); }
  pins() { return new Map(this.lines.filter((l) => l.pinSlot !== null).map((l) => [l.pinSlot, l])); }
  hasContent() { return this.lines.some((l) => l.text.trim()); }

  insertText(s, fits) {
    for (let ch of s) {
      if (ch === '\r' || ch === '\n') { this.enter(); continue; }
      if (ch === '\t') ch = ' ';
      if (/[\p{Cc}\p{Zl}\p{Zp}]/u.test(ch)) continue;
      this.active.text += ch;
      if (!fits(this.active.text)) this.wrapActive(fits);
    }
  }
  wrapActive(fits) {
    const pieces = wrapPieces(this.active.text, fits);
    if (pieces.length === 1) return;
    for (const [text, end] of pieces.slice(0, -1)) this.lines.splice(this.lines.length - 1, 0, line({ text, end }));
    this.active.text = pieces[pieces.length - 1][0];
  }
  enter() { this.active.end = HARD; this.lines.push(line()); }
  updateSeals(shown) {
    this.flow().reverse().forEach((l, age) => { if (age >= shown) l.sealed = true; });
  }
  backspace() {
    const a = this.active;
    if (a.text) { a.text = Array.from(a.text).slice(0, -1).join(''); return true; }
    const flow = this.flow();
    if (flow.length < 2 || flow[flow.length - 2].sealed) return false;
    const prev = flow[flow.length - 2];
    a.text = prev.text + (prev.end === SOFT ? ' ' : '');
    this.lines.splice(this.lines.indexOf(prev), 1);
    return true;
  }

  pinTarget() {
    if (this.active.text.trim()) return this.active;
    return this.flow().slice(0, -1).reverse().find((l) => l.text.trim()) || null;
  }
  pin(target = null, slot = null) {
    const l = target || this.pinTarget();
    if (!l) return null;
    if (l === this.active) this.enter();
    const pins = this.pins();
    const old = l.pinSlot;
    if (slot === null) {
      if (old !== null) return l;
      for (let s = 1; s <= this.pinSlots && slot === null; s++) if (!pins.has(s)) slot = s;
      if (slot === null) slot = [...pins.keys()].reduce((a, b) => (pins.get(b).pinSeq < pins.get(a).pinSeq ? b : a));
    }
    slot = Math.max(1, Math.min(this.pinSlots, slot));
    const other = pins.get(slot);
    if (other === l) return l;
    if (other) {
      if (old !== null) { other.pinSlot = old; other.pinName = `Pin ${old}`; } else this.retire(other);
    }
    Object.assign(l, { pinSlot: slot, retired: false, pinName: `Pin ${slot}`, pinSeq: ++this.seq });
    return l;
  }
  retire(l) { l.pinSlot = null; l.retired = true; }
  delete(l) {
    if (l === this.active) { l.text = ''; return; }
    this.lines.splice(this.lines.indexOf(l), 1);
  }

  reflow(fits) {
    const out = [];
    let chain = [];
    const flush = () => {
      if (!chain.length) return;
      const last = chain[chain.length - 1];
      const text = chain.map((l, i) => l.text + (i < chain.length - 1 ? JOIN[l.end] : '')).join('');
      const pieces = wrapPieces(text, fits);
      const sealed = chain.some((l) => l.sealed);
      for (const [p, end] of pieces.slice(0, -1)) out.push(line({ text: p, end, sealed }));
      last.text = pieces[pieces.length - 1][0];
      out.push(last);
      chain = [];
    };
    for (const l of this.lines) {
      if (hidden(l)) { flush(); out.push(l); continue; }
      chain.push(l);
      if (l.end !== SOFT && l.end !== CUT) flush();
    }
    flush();
    this.lines = out;
  }

  blocks() {
    const out = [];
    let cur = '';
    for (const l of this.lines) {
      if (hidden(l)) {
        if (cur) { out.push(['line', cur]); cur = ''; }
        out.push(['pin', l.pinName || 'Pin', l.text]);
        continue;
      }
      cur += l.text;
      if (l.end === HARD || l.end === null) { out.push(['line', cur]); cur = ''; } else cur += JOIN[l.end];
    }
    if (cur) out.push(['line', cur]);
    while (out.length && out[out.length - 1][0] === 'line' && !out[out.length - 1][1].trim()) out.pop();
    return out;
  }
}

export function renderText(blocks, md) {
  const text = blocks.map((b) => {
    if (b[0] === 'line') return b[1] + '\n';
    if (md) return `\n> [!pin] ${b[1]}\n${b[2].split('\n').map((t) => '> ' + t).join('\n')}\n\n`;
    return `[${b[1]}] ${b[2]}\n`;
  }).join('');
  return md ? text.replace(/\n{3,}/g, '\n\n') : text;
}
