// Shared UI helpers and the IDR explanation renderer.

export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) =>
  ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

export const $ = (sel, root = document) => root.querySelector(sel);
export const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];

export function toast(msg, kind = 'ok') {
  let box = document.getElementById('toasts');
  if (!box) { box = document.createElement('div'); box.id = 'toasts'; document.body.appendChild(box); }
  const t = document.createElement('div');
  t.className = 'toast ' + kind; t.textContent = msg;
  box.appendChild(t);
  setTimeout(() => t.classList.add('show'), 10);
  setTimeout(() => { t.classList.remove('show'); setTimeout(() => t.remove(), 300); }, 3200);
}

export const fmtTime = (s) => {
  s = Math.max(0, Math.round(s));
  const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), r = s % 60;
  return (h ? h + ':' + String(m).padStart(2, '0') : m) + ':' + String(r).padStart(2, '0');
};
export const fmtDate = (d) => d ? new Date(d).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' }) : '';
export const inr = (n) => '₹' + Number(n || 0).toLocaleString('en-IN');
export const pct = (a, b) => b ? Math.round((a / b) * 100) : 0;

// Speed colour for average seconds per question (QBace rule: <=60 green, <=70 amber, >70 red)
export const speedClass = (sec) => sec <= 60 ? 'good' : sec <= 70 ? 'warn' : 'bad';

// ---------------------------------------------------------------------
// IDR explanation renderer.
// Plain-text markup:
//   IDENTIFY / DECIDE / REMEMBER  on their own line  -> coloured section
//   "- text"                                           -> bullet
//   "Decisive clue: ..."                               -> highlighted box
//   "Label: text"                                      -> bold label
//   A block (lines between blank lines) where every line has " | " -> table,
//   first line = header. A header cell containing "(answer)" marks the answer column.
// Anything that already looks like HTML is shown as-is.
// ---------------------------------------------------------------------
export function renderExplanation(text) {
  if (!text) return '<p class="muted">No explanation yet.</p>';
  if (/^\s*</.test(text)) return text; // HTML explanation (e.g. pasted from an editor)

  const blocks = String(text).replace(/\r/g, '').split(/\n\s*\n/);
  let out = '', open = false;
  const openSection = (name) => {
    if (open) out += '</section>';
    out += `<section class="idr idr-${name.toLowerCase()}"><div class="idr-banner">${name}</div>`;
    open = true;
  };

  for (const block of blocks) {
    const lines = block.split('\n').map((l) => l.trimEnd()).filter((l) => l.trim());
    if (!lines.length) continue;

    if (lines.length >= 2 && lines.every((l) => l.includes(' | '))) {
      out += renderTable(lines);
      continue;
    }
    let list = [];
    const flush = () => { if (list.length) { out += '<ul>' + list.map((x) => `<li>${inline(x)}</li>`).join('') + '</ul>'; list = []; } };
    for (const raw of lines) {
      const l = raw.trim();
      if (/^(IDENTIFY|DECIDE|REMEMBER)$/i.test(l)) { flush(); openSection(l.toUpperCase()); continue; }
      if (/^[-*•] /.test(l)) { list.push(l.slice(2)); continue; }
      flush();
      const m = l.match(/^([A-Z][A-Za-z0-9 ,'()/-]{1,60}?):\s*(.*)$/);
      if (m && /^decisive clue$/i.test(m[1])) { out += `<div class="idr-decisive"><b>Decisive clue</b>${inline(m[2])}</div>`; continue; }
      if (m && !m[2]) { out += `<p class="idr-sub">${inline(m[1])}</p>`; continue; }
      if (m) { out += `<p><b>${esc(m[1])}:</b> ${inline(m[2])}</p>`; continue; }
      out += `<p>${inline(l)}</p>`;
    }
    flush();
  }
  if (open) out += '</section>';
  return `<div class="idr-wrap">${out}</div>`;
}

function inline(s) {
  return esc(s).replace(/\*\*(.+?)\*\*/g, '<b>$1</b>').replace(/-&gt;/g, '→');
}

function renderTable(lines) {
  const rows = lines.map((l) => l.split(' | ').map((c) => c.trim()));
  const head = rows[0];
  const ansCol = head.findIndex((h) => /\(answer\)/i.test(h));
  const isOptions = /other options/i.test(head[0]);
  const th = head.map((h, i) => `<th class="${i === ansCol ? 'ans' : ''}">${inline(h.replace(/\s*\(answer\)/i, ''))}${i === ansCol ? ' <span class="tick">&#10003;</span>' : ''}</th>`).join('');
  const body = rows.slice(1).map((r) => '<tr>' + r.map((c, i) =>
    `<td class="${i === 0 ? 'k' : ''}${i === ansCol ? ' ans' : ''}">${inline(c)}</td>`).join('') + '</tr>').join('');
  return `<div class="idr-table-wrap"><table class="idr-table ${isOptions ? 'opts' : ''}"><thead><tr>${th}</tr></thead><tbody>${body}</tbody></table></div>`;
}
