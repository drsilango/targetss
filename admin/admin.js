// TargetSS admin website
import { getApi } from '../shared/api.js';
import { CONFIG, IS_DEMO } from '../shared/config.js';
import { esc, $, $$, toast, fmtDate, inr, pct, renderExplanation } from '../shared/render.js';
import { logo, demoBanner, modal, confirmBox, closeModals } from '../shared/ui.js';

const root = document.getElementById('root');
let api;
const S = { topics: [], session: null, qf: { topic: '', q: '', access: '' } };
// In demo mode the app is opened from this same folder, so the link works anywhere
const APP_LINK = IS_DEMO ? 'app/index.html' : CONFIG.APP_URL;
const XLSX_SRC = 'https://cdnjs.cloudflare.com/ajax/libs/xlsx/0.18.5/xlsx.full.min.js';

const I = (d) => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${d}</svg>`;
const NAV = [
  ['dashboard', 'Dashboard', I('<rect x="3" y="3" width="7" height="9" rx="1"/><rect x="14" y="3" width="7" height="5" rx="1"/><rect x="14" y="12" width="7" height="9" rx="1"/><rect x="3" y="16" width="7" height="5" rx="1"/>')],
  ['questions', 'Questions', I('<circle cx="12" cy="12" r="9"/><path d="M9.5 9a2.5 2.5 0 1 1 3.5 2.3c-.6.3-1 .9-1 1.6V14M12 17.5h.01"/>')],
  ['import', 'Import / Export', I('<path d="M12 3v12M7 10l5 5 5-5M4 21h16"/>')],
  ['mocks', 'Mock tests', I('<path d="M9 4h6M4 7h16v13H4z"/><path d="M8 12h8M8 16h5"/>')],
  ['notes', 'Notes', I('<path d="M5 3h10l4 4v14H5z"/><path d="M15 3v4h4M8 12h8M8 16h6"/>')],
  ['library', 'Library', I('<path d="M4 19V5a2 2 0 0 1 2-2h12v18H6a2 2 0 0 1-2-2zM8 7h6"/>')],
  ['topics', 'Topics', I('<path d="M4 6h16M4 12h16M4 18h10"/>')],
  ['sep'],
  ['students', 'Students', I('<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20a6.5 6.5 0 0 1 13 0M17 11a3 3 0 1 0 0-6M21.5 20a5 5 0 0 0-4-4.9"/>')],
  ['payments', 'Payments', I('<rect x="2.5" y="5" width="19" height="14" rx="2"/><path d="M2.5 10h19M6 15h4"/>')],
  ['plans', 'Plans and prices', I('<path d="M20.6 13.4 13.4 20.6a2 2 0 0 1-2.8 0L3 13V3h10l7.6 7.6a2 2 0 0 1 0 2.8z"/><circle cx="7.5" cy="7.5" r="1.5"/>')],
  ['setup', 'Setup and app link', I('<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/>')],
];

const topicName = (id) => S.topics.find((t) => t.id === id)?.name || id || '-';
const topicOptions = (sel = '', blank = 'Choose topic') =>
  `<option value="">${blank}</option>` + S.topics.map((t) => `<option value="${esc(t.id)}" ${t.id === sel ? 'selected' : ''}>${esc(t.name)}</option>`).join('');
const err = (e) => toast(e.message || String(e), 'err');
const words = (s) => String(s || '').trim().split(/\s+/).filter(Boolean).length;

function loadScript(src) {
  return new Promise((res, rej) => {
    if (document.querySelector(`script[src="${src}"]`)) return res();
    const s = document.createElement('script'); s.src = src; s.onload = res; s.onerror = () => rej(new Error('Could not load ' + src));
    document.head.appendChild(s);
  });
}

// =====================================================================
async function boot() {
  try { api = await getApi(); } catch (e) { root.innerHTML = `<div class="boot">Could not connect: ${esc(e.message)}</div>`; return; }
  api.onAuth(() => route());
  window.addEventListener('hashchange', route);
  route();
}

async function route() {
  closeModals();
  const session = await api.session();
  if (!session) return loginView();
  if (!session.profile?.is_admin) return notAdminView(session);
  S.session = session;
  S.topics = await api.topics();
  const view = (location.hash.replace(/^#\/?/, '').split('/')[0]) || 'dashboard';
  shell(view);
  const fn = VIEWS[view] || VIEWS.dashboard;
  try { await fn($('#view')); } catch (e) { console.error(e); $('#view').innerHTML = `<div class="card bad">Error: ${esc(e.message)}</div>`; }
}

function shell(active) {
  root.innerHTML = `${demoBanner()}<div class="shell">
    <nav class="side">${logo()}<div class="tag">ADMIN</div>
      ${NAV.map(([id, label, icon]) => id === 'sep' ? '<div class="sep"></div>'
        : `<a href="#/${id}" class="${id === active ? 'on' : ''}">${icon}${label}</a>`).join('')}
      <div class="foot">${esc(S.session.user.email)}<br><a href="#" id="signout" style="color:#5EEAD4;padding:0;display:inline">Sign out</a></div>
    </nav>
    <main class="main" id="view"></main></div>`;
  $('#signout').onclick = async (e) => { e.preventDefault(); await api.signOut(); };
}

function loginView() {
  root.innerHTML = `${demoBanner()}<div class="login-wrap"><div class="login">
    <div class="card">
      <div style="margin-bottom:18px">${logo('Admin console')}</div>
      <h2>Sign in</h2>
      <p class="muted small">For TargetSS staff. Students use the app.</p>
      <form id="lf" class="stack">
        <label class="f">Email<input name="email" type="email" required autocomplete="username"></label>
        <label class="f">Password<input name="password" type="password" required autocomplete="current-password"></label>
        <button class="btn primary block">Sign in</button>
        ${IS_DEMO ? '<p class="tiny muted" style="margin:0">Demo admin: <b>admin@targetss.in</b> / <b>admin123</b></p>' : '<a href="#" id="forgot" class="small">Forgot password?</a>'}
      </form>
    </div>
    <p class="small" style="text-align:center;color:#D1FAF4;margin-top:16px">Students: <a style="color:#fff;font-weight:700" href="${esc(APP_LINK)}">open the TargetSS app &rarr;</a></p>
  </div></div>`;
  $('#lf').onsubmit = async (e) => {
    e.preventDefault(); const f = new FormData(e.target);
    try { await api.signIn({ email: f.get('email'), password: f.get('password') }); route(); } catch (x) { err(x); }
  };
  const fg = $('#forgot');
  if (fg) fg.onclick = async (e) => {
    e.preventDefault(); const email = $('#lf [name=email]').value;
    if (!email) return toast('Type your email first', 'err');
    try { await api.resetPassword(email); toast('Reset link sent to ' + email); } catch (x) { err(x); }
  };
}

function notAdminView(session) {
  root.innerHTML = `<div class="login-wrap"><div class="login"><div class="card">
    ${logo('Admin console')}<h2 style="margin-top:16px">No admin access</h2>
    <p class="muted">${esc(session.user.email)} is signed in but is not an admin.</p>
    <p class="small muted">To make an account admin, run in Supabase SQL editor:<br><code>update profiles set is_admin = true where email = '${esc(session.user.email)}';</code></p>
    <div class="row"><button class="btn" id="so">Sign out</button><a class="btn primary" href="${esc(APP_LINK)}">Open student app</a></div>
  </div></div></div>`;
  $('#so').onclick = () => api.signOut();
}

const header = (title, sub = '', actions = '') =>
  `<div class="head"><div class="grow"><h1>${title}</h1>${sub ? `<div class="sub">${sub}</div>` : ''}</div>${actions}</div>`;

// =====================================================================
const VIEWS = {};

// ---------------------------------------------------------------- dashboard
VIEWS.dashboard = async (el) => {
  const [qs, users, pays, mocks, attempts] = await Promise.all([
    api.admin.list('questions'), api.admin.users(), api.admin.payments(), api.admin.list('mocks'), api.admin.attempts()]);
  const students = users.filter((u) => !u.is_admin);
  const activeSubs = students.filter((u) => u.subscription).length;
  const revenue = pays.reduce((a, p) => a + (p.amount_inr || 0), 0);
  const week = Date.now() - 7 * 86400000;
  const recentAttempts = attempts.filter((a) => new Date(a.created_at) > week);
  const active7 = new Set(recentAttempts.map((a) => a.user_id)).size;
  const byTopic = S.topics.map((t) => {
    const list = qs.filter((q) => q.topic_id === t.id && q.active !== false);
    return { t, n: list.length, free: list.filter((q) => q.is_free).length };
  });
  const maxN = Math.max(1, ...byTopic.map((x) => x.n));

  el.innerHTML = header('Dashboard', `TargetSS | ${esc(CONFIG.TAGLINE)}`,
    `<a class="btn" href="#/questions/new">+ New question</a><a class="btn primary" href="#/import">Import questions</a>`) + `
  <div class="stats">
    <div class="stat"><div class="l">Students</div><div class="n">${students.length}</div><div class="s">${active7} active in last 7 days</div></div>
    <div class="stat"><div class="l">Paid subscribers</div><div class="n">${activeSubs}</div><div class="s">${pct(activeSubs, students.length)}% of students</div></div>
    <div class="stat"><div class="l">Revenue (all time)</div><div class="n">${inr(revenue)}</div><div class="s">${pays.filter((p) => p.source !== 'admin').length} payments</div></div>
    <div class="stat"><div class="l">Questions</div><div class="n">${qs.length}</div><div class="s">${qs.filter((q) => q.is_free).length} free | ${S.topics.length} topics</div></div>
    <div class="stat"><div class="l">Mock tests</div><div class="n">${mocks.length}</div><div class="s">${mocks.filter((m) => m.published).length} published</div></div>
    <div class="stat"><div class="l">Attempts (7 days)</div><div class="n">${recentAttempts.length}</div><div class="s">${recentAttempts.reduce((a, x) => a + (x.total || 0), 0)} questions answered</div></div>
  </div>
  <div class="grid" style="grid-template-columns:1.3fr 1fr">
    <div class="card"><h3>Question bank by topic</h3>
      <table class="t"><thead><tr><th>Topic</th><th style="width:45%"></th><th>Total</th><th>Free</th></tr></thead><tbody>
      ${byTopic.map(({ t, n, free }) => `<tr><td><a href="#/questions" data-topic="${esc(t.id)}">${esc(t.name)}</a><div class="tiny faint">${esc(t.section)}</div></td>
        <td><div class="bar"><i style="width:${(n / maxN) * 100}%"></i></div></td><td><b>${n}</b></td><td>${free}</td></tr>`).join('')}
      </tbody></table></div>
    <div class="card"><h3>Newest students</h3>
      ${students.length ? `<table class="t"><tbody>${students.slice(0, 8).map((u) => `<tr><td><b>${esc(u.full_name || '-')}</b><div class="tiny muted">${esc(u.email)}</div></td>
        <td>${u.subscription ? '<span class="chip pro">PAID</span>' : '<span class="chip">FREE</span>'}</td><td class="tiny muted">${fmtDate(u.created_at)}</td></tr>`).join('')}</tbody></table>`
        : '<div class="empty">No students yet. Share the app link from <a href="#/setup">Setup</a>.</div>'}
    </div>
  </div>`;
  $$('[data-topic]', el).forEach((a) => a.onclick = () => { S.qf.topic = a.dataset.topic; });
};

// ---------------------------------------------------------------- questions
VIEWS.questions = async (el) => {
  const sub = location.hash.split('/')[2];
  let all = await api.admin.list('questions');
  const draw = () => {
    const { topic, q, access } = S.qf;
    const needle = q.toLowerCase();
    const rows = all.filter((x) => (!topic || x.topic_id === topic) && (!access || (access === 'free' ? x.is_free : !x.is_free))
      && (!needle || (x.stem + ' ' + x.explanation + ' ' + x.id).toLowerCase().includes(needle)));
    el.innerHTML = header('Questions', `${all.length} in bank | showing ${rows.length}`,
      `<button class="btn primary" id="new">+ New question</button>`) + `
    <div class="toolbar">
      <select id="ft">${topicOptions(topic, 'All topics')}</select>
      <select id="fa"><option value="">Free + Pro</option><option value="free" ${access === 'free' ? 'selected' : ''}>Free only</option><option value="pro" ${access === 'pro' ? 'selected' : ''}>Pro only</option></select>
      <input id="fq" placeholder="Search stem, explanation or ID" value="${esc(q)}" style="min-width:260px">
      <span class="grow"></span>
      <span id="bulk" class="row hidden"><span class="small muted" id="selc"></span>
        <button class="btn sm" data-bulk="free">Make free</button><button class="btn sm" data-bulk="pro">Make pro</button>
        <select id="bmove" class="sm" style="min-width:150px;padding:6px">${topicOptions('', 'Move to topic...')}</select>
        <button class="btn sm danger" data-bulk="del">Delete</button></span>
    </div>
    <div class="tbl"><table class="t"><thead><tr><th><input type="checkbox" id="all"></th><th>ID</th><th>Topic</th><th>Question</th><th>Ans</th><th>Access</th><th></th></tr></thead><tbody>
      ${rows.map((x) => `<tr><td><input type="checkbox" class="sel" value="${x.id}"></td><td class="muted">${x.id}</td>
        <td class="small">${esc(topicName(x.topic_id))}</td><td><div class="clip">${esc(x.stem)}</div>${x.explanation ? '' : '<span class="chip bad">no explanation</span>'} ${x.image_url ? '<span class="chip brand">image</span>' : ''}</td>
        <td><b>${x.answer}</b></td><td>${x.is_free ? '<span class="chip free">FREE</span>' : '<span class="chip pro">PRO</span>'}${x.active === false ? ' <span class="chip">hidden</span>' : ''}</td>
        <td><button class="btn sm" data-edit="${x.id}">Edit</button></td></tr>`).join('') || '<tr><td colspan="7" class="empty">No questions match.</td></tr>'}
    </tbody></table></div>`;
    $('#ft').onchange = (e) => { S.qf.topic = e.target.value; draw(); };
    $('#fa').onchange = (e) => { S.qf.access = e.target.value; draw(); };
    $('#fq').oninput = (e) => { S.qf.q = e.target.value; clearTimeout(draw.t); draw.t = setTimeout(() => { draw(); const i = $('#fq'); i.focus(); i.setSelectionRange(i.value.length, i.value.length); }, 250); };
    $('#new').onclick = () => editQuestion(null, reload);
    $$('[data-edit]', el).forEach((b) => b.onclick = () => editQuestion(all.find((x) => x.id == b.dataset.edit), reload));
    const sel = () => $$('.sel:checked', el).map((c) => +c.value);
    const upd = () => { const n = sel().length; $('#bulk').classList.toggle('hidden', !n); $('#selc').textContent = n + ' selected'; };
    $$('.sel', el).forEach((c) => c.onchange = upd);
    $('#all').onchange = (e) => { $$('.sel', el).forEach((c) => c.checked = e.target.checked); upd(); };
    $$('[data-bulk]', el).forEach((b) => b.onclick = async () => {
      const ids = sel(); const kind = b.dataset.bulk;
      try {
        if (kind === 'del') {
          if (!await confirmBox(`Delete ${ids.length} question(s)? This cannot be undone.`, { ok: 'Delete', danger: true })) return;
          for (const id of ids) await api.admin.remove('questions', id);
        } else await api.admin.upsert('questions', all.filter((x) => ids.includes(x.id)).map((x) => ({ ...x, is_free: kind === 'free' })));
        toast('Updated'); reload();
      } catch (x) { err(x); }
    });
    $('#bmove').onchange = async (e) => {
      if (!e.target.value) return;
      const ids = sel();
      try { await api.admin.upsert('questions', all.filter((x) => ids.includes(x.id)).map((x) => ({ ...x, topic_id: e.target.value }))); toast('Moved'); reload(); } catch (x) { err(x); }
    };
  };
  const reload = async () => { all = await api.admin.list('questions'); draw(); };
  draw();
  if (sub === 'new') { history.replaceState(null, '', '#/questions'); editQuestion(null, reload); }
};

function editQuestion(q, done) {
  const isNew = !q;
  q = q || { id: '', topic_id: S.qf.topic || S.topics[0]?.id || '', stem: '', option_1: '', option_2: '', option_3: '', option_4: '', answer: 1,
    explanation: '', image_url: '', difficulty: 'standard', source: '', is_free: false, active: true };
  const m = modal(`<div class="row" style="margin-bottom:14px"><h2 class="grow" style="margin:0">${isNew ? 'New question' : 'Edit question #' + q.id}</h2>
      <button class="btn ghost" data-close>Close</button></div>
    <div class="ed"><form class="pane stack" id="qf">
      <div class="row"><label class="f grow">Topic<select name="topic_id" required>${topicOptions(q.topic_id)}</select></label>
        <label class="f">Difficulty<select name="difficulty">${['easy', 'standard', 'hard'].map((d) => `<option ${d === q.difficulty ? 'selected' : ''}>${d}</option>`).join('')}</select></label></div>
      <label class="f">Stem <span class="faint" id="sw"></span><textarea name="stem" rows="6" required>${esc(q.stem)}</textarea></label>
      <div class="stack" style="gap:6px"><span class="small" style="font-weight:600;color:var(--ink-2)">Options (select the correct one)</span>
        ${[1, 2, 3, 4].map((i) => `<div class="opt-row"><input type="radio" name="answer" value="${i}" ${+q.answer === i ? 'checked' : ''} title="Correct answer">
          <input name="option_${i}" value="${esc(q['option_' + i])}" placeholder="Option ${i} (max 8 words)" required></div>`).join('')}</div>
      <label class="f">Explanation (IDR plain text or HTML)<textarea name="explanation" rows="12" style="font-family:ui-monospace,Menlo,monospace;font-size:.82rem">${esc(q.explanation)}</textarea></label>
      <label class="f">Image URL (optional)<input name="image_url" value="${esc(q.image_url || '')}" placeholder="https://..."></label>
      <label class="f">Source / reference<input name="source" value="${esc(q.source || '')}" placeholder="e.g. Blumgart 7e, NEET SS recall"></label>
      <div class="row"><label class="check"><input type="checkbox" name="is_free" ${q.is_free ? 'checked' : ''}> Free for all students</label>
        <label class="check"><input type="checkbox" name="active" ${q.active !== false ? 'checked' : ''}> Visible</label></div>
      <div class="row">${isNew ? '' : '<button type="button" class="btn danger" id="del">Delete</button>'}<span class="grow"></span>
        <button type="button" class="btn" data-close>Cancel</button><button class="btn primary">Save question</button></div>
    </form>
    <div class="pane"><div class="pill-tabs" style="margin-bottom:10px"><button class="on">Student preview</button></div><div class="preview" id="pv"></div></div></div>`, { wide: true });
  const f = $('#qf', m.el);
  const read = () => {
    const d = Object.fromEntries(new FormData(f));
    return { ...q, ...d, answer: +d.answer || 1, is_free: !!d.is_free, active: !!d.active, id: q.id };
  };
  const preview = () => {
    const d = read();
    $('#sw', m.el).textContent = `(${words(d.stem)} words)`;
    const long = [1, 2, 3, 4].filter((i) => words(d['option_' + i]) > 8);
    $('#pv', m.el).innerHTML = `<div class="qprev"><div class="tiny faint" style="margin-bottom:6px">${esc(topicName(d.topic_id))}</div>
      ${d.image_url ? `<img src="${esc(d.image_url)}" style="max-width:100%;border-radius:10px;margin-bottom:10px" alt="">` : ''}
      <div class="stem">${esc(d.stem) || '<span class="faint">Stem...</span>'}</div>
      ${[1, 2, 3, 4].map((i) => `<div class="o ${d.answer === i ? 'c' : ''}">${String.fromCharCode(64 + i)}. ${esc(d['option_' + i])}</div>`).join('')}
      ${long.length ? `<p class="tiny warn">Option ${long.join(', ')} is over 8 words.</p>` : ''}
      <div style="margin-top:14px">${renderExplanation(d.explanation)}</div>
      <p class="tiny faint" style="margin-top:8px">Explanation: ${words(d.explanation)} words</p></div>`;
  };
  f.addEventListener('input', preview); preview();
  f.onsubmit = async (e) => {
    e.preventDefault();
    try { await api.admin.upsert('questions', { ...read(), updated_at: new Date().toISOString() }); toast('Saved'); m.close(); done(); } catch (x) { err(x); }
  };
  const del = $('#del', m.el);
  if (del) del.onclick = async () => {
    if (!await confirmBox('Delete this question permanently?', { ok: 'Delete', danger: true })) return;
    try { await api.admin.remove('questions', q.id); toast('Deleted'); m.close(); done(); } catch (x) { err(x); }
  };
}

// ---------------------------------------------------------------- import / export
VIEWS.import = async (el) => {
  el.innerHTML = header('Import and export', 'Bring questions in from Excel (same columns as your QBace module sheets) or download the whole bank.') + `
  <div class="grid" style="grid-template-columns:1.4fr 1fr">
    <div class="card stack">
      <h3>Import questions</h3>
      <div class="row wrap"><label class="f grow">Put questions into topic (if the sheet has no topic column)<select id="itopic">${topicOptions(S.qf.topic)}</select></label>
        <label class="check" style="margin-top:20px"><input type="checkbox" id="ifree"> Mark as free</label></div>
      <div class="drop" id="drop"><b>Drop an .xlsx or .csv file here</b><div class="small muted">or click to choose</div><input type="file" id="file" accept=".xlsx,.xls,.csv" class="hidden"></div>
      <div id="ipv"></div>
    </div>
    <div class="stack">
      <div class="card"><h3>Columns read</h3>
        <p class="small muted">First sheet (or sheet named <b>Questions</b>). Header names are matched loosely.</p>
        <table class="t small"><tbody>
          <tr><td><b>question</b></td><td>stem</td></tr><tr><td><b>option_1 ... option_4</b></td><td>options</td></tr>
          <tr><td><b>answer</b></td><td>1-4 or A-D</td></tr><tr><td><b>explanation</b></td><td>IDR plain text or HTML</td></tr>
          <tr><td>image_link</td><td>optional image URL</td></tr><tr><td>topic</td><td>optional: topic id or name</td></tr>
          <tr><td>free</td><td>optional: yes / 1 / true</td></tr><tr><td>book_name / source</td><td>optional reference</td></tr>
        </tbody></table>
        <button class="btn sm" id="tpl" style="margin-top:10px">Download blank template</button></div>
      <div class="card"><h3>Export</h3><p class="small muted">Every question with its explanation, as Excel.</p>
        <button class="btn" id="exp">Download question bank (.xlsx)</button></div>
    </div></div>`;
  const drop = $('#drop'), file = $('#file');
  drop.onclick = () => file.click();
  drop.ondragover = (e) => { e.preventDefault(); drop.classList.add('over'); };
  drop.ondragleave = () => drop.classList.remove('over');
  drop.ondrop = (e) => { e.preventDefault(); drop.classList.remove('over'); if (e.dataTransfer.files[0]) parse(e.dataTransfer.files[0]); };
  file.onchange = () => file.files[0] && parse(file.files[0]);

  $('#tpl').onclick = async () => {
    await loadScript(XLSX_SRC);
    const ws = XLSX.utils.aoa_to_sheet([['question', 'option_1', 'option_2', 'option_3', 'option_4', 'answer', 'explanation', 'image_link', 'topic', 'free', 'book_name']]);
    const wb = XLSX.utils.book_new(); XLSX.utils.book_append_sheet(wb, ws, 'Questions'); XLSX.writeFile(wb, 'TargetSS_question_template.xlsx');
  };
  $('#exp').onclick = async () => {
    try {
      await loadScript(XLSX_SRC);
      const qs = await api.admin.list('questions');
      const ws = XLSX.utils.json_to_sheet(qs.map((q) => ({ id: q.id, topic: q.topic_id, question: q.stem, option_1: q.option_1, option_2: q.option_2,
        option_3: q.option_3, option_4: q.option_4, answer: q.answer, explanation: q.explanation, image_link: q.image_url, free: q.is_free ? 'yes' : '', book_name: q.source })));
      const wb = XLSX.utils.book_new(); XLSX.utils.book_append_sheet(wb, ws, 'Questions');
      XLSX.writeFile(wb, `TargetSS_question_bank_${new Date().toISOString().slice(0, 10)}.xlsx`);
    } catch (x) { err(x); }
  };

  async function parse(f) {
    try {
      await loadScript(XLSX_SRC);
      const wb = XLSX.read(await f.arrayBuffer());
      const sh = wb.Sheets['Questions'] || wb.Sheets[wb.SheetNames[0]];
      const raw = XLSX.utils.sheet_to_json(sh, { defval: '' });
      const norm = (k) => String(k).toLowerCase().replace(/[^a-z0-9]/g, '');
      const pick = (r, ...names) => { for (const k of Object.keys(r)) if (names.includes(norm(k))) return String(r[k]).trim(); return ''; };
      const defTopic = $('#itopic').value, defFree = $('#ifree').checked;
      const rows = raw.map((r, i) => {
        let ans = pick(r, 'answer', 'ans', 'correct', 'correctoption', 'key');
        if (/^[a-d]$/i.test(ans)) ans = 'abcd'.indexOf(ans.toLowerCase()) + 1;
        const tRaw = pick(r, 'topic', 'topicid', 'chapter');
        const t = S.topics.find((x) => x.id === tRaw || x.name.toLowerCase() === tRaw.toLowerCase());
        const freeRaw = pick(r, 'free', 'isfree');
        const q = {
          topic_id: t?.id || defTopic, stem: pick(r, 'question', 'stem', 'questiontext'),
          option_1: pick(r, 'option1', 'optiona', 'opta', 'a'), option_2: pick(r, 'option2', 'optionb', 'optb', 'b'),
          option_3: pick(r, 'option3', 'optionc', 'optc', 'c'), option_4: pick(r, 'option4', 'optiond', 'optd', 'd'),
          answer: +ans, explanation: pick(r, 'explanation', 'explain', 'solution'),
          image_url: pick(r, 'imagelink', 'imageurl', 'image'), source: pick(r, 'bookname', 'source', 'reference'),
          is_free: freeRaw ? /^(1|y|yes|true)$/i.test(freeRaw) : defFree, active: true, difficulty: 'standard',
        };
        const problems = [];
        if (!q.stem) problems.push('no question');
        if (![1, 2, 3, 4].every((k) => q['option_' + k])) problems.push('missing option');
        if (!(q.answer >= 1 && q.answer <= 4)) problems.push('answer not 1-4');
        if (!q.topic_id) problems.push('no topic');
        const warns = [];
        if (!q.explanation) warns.push('no explanation');
        if ([1, 2, 3, 4].some((k) => words(q['option_' + k]) > 8)) warns.push('option > 8 words');
        return { q, problems, warns, n: i + 2 };
      }).filter((r) => r.q.stem || r.q.option_1);
      const ok = rows.filter((r) => !r.problems.length);
      const dist = [1, 2, 3, 4].map((k) => ok.filter((r) => r.q.answer === k).length);
      $('#ipv').innerHTML = `<div class="row wrap" style="margin:6px 0"><b>${f.name}</b><span class="chip free">${ok.length} ready</span>
          ${rows.length - ok.length ? `<span class="chip bad">${rows.length - ok.length} with errors (skipped)</span>` : ''}
          <span class="small muted">Answer spread A-D: ${dist.join(' / ')}</span><span class="grow"></span>
          <button class="btn primary" id="go" ${ok.length ? '' : 'disabled'}>Import ${ok.length} questions</button></div>
        <div class="tbl" style="max-height:46vh"><table class="t"><thead><tr><th>Row</th><th>Topic</th><th>Question</th><th>Ans</th><th>Check</th></tr></thead><tbody>
        ${rows.map((r) => `<tr class="${r.problems.length ? 'errrow' : r.warns.length ? 'warnrow' : ''}"><td>${r.n}</td><td class="small">${esc(topicName(r.q.topic_id))}</td>
          <td><div class="clip">${esc(r.q.stem)}</div></td><td>${r.q.answer || '-'}</td><td class="small">${[...r.problems, ...r.warns].join(', ') || 'OK'}</td></tr>`).join('')}
        </tbody></table></div>`;
      const go = $('#go');
      if (go) go.onclick = async () => {
        go.disabled = true; go.textContent = 'Importing...';
        try {
          for (let i = 0; i < ok.length; i += 200) await api.admin.insert('questions', ok.slice(i, i + 200).map((r) => r.q));
          toast(`Imported ${ok.length} questions`); location.hash = '#/questions';
        } catch (x) { err(x); go.disabled = false; go.textContent = 'Retry import'; }
      };
    } catch (x) { err(x); }
  }
};

// ---------------------------------------------------------------- topics
VIEWS.topics = async (el) => {
  const [topics, qs] = await Promise.all([api.admin.list('topics', { order: 'sort' }), api.admin.list('questions')]);
  el.innerHTML = header('Topics', 'The chapters students practise by. IDs are short codes used in imports.', '<button class="btn primary" id="add">+ Add topic</button>') + `
  <div class="tbl"><table class="t"><thead><tr><th>Order</th><th>ID</th><th>Name</th><th>Section</th><th>Questions</th><th></th></tr></thead><tbody>
  ${topics.map((t) => `<tr><td>${t.sort}</td><td><code>${esc(t.id)}</code></td><td><b>${esc(t.name)}</b></td><td>${esc(t.section)}</td>
    <td>${qs.filter((q) => q.topic_id === t.id).length}</td><td><button class="btn sm" data-e="${esc(t.id)}">Edit</button></td></tr>`).join('')}
  </tbody></table></div>`;
  const edit = (t) => {
    const isNew = !t; t = t || { id: '', name: '', section: 'HPB', sort: topics.length + 1 };
    const m = modal(`<h2>${isNew ? 'Add topic' : 'Edit topic'}</h2><form class="stack" id="tf">
      <label class="f">ID (short code, no spaces)<input name="id" value="${esc(t.id)}" ${isNew ? '' : 'readonly'} required pattern="[a-z0-9_-]+"></label>
      <label class="f">Name<input name="name" value="${esc(t.name)}" required></label>
      <label class="f">Section<input name="section" value="${esc(t.section)}" list="secs"></label>
      <datalist id="secs">${[...new Set(topics.map((x) => x.section))].map((s) => `<option>${esc(s)}</option>`).join('')}</datalist>
      <label class="f">Order<input name="sort" type="number" value="${t.sort}"></label>
      <div class="row">${isNew ? '' : '<button type="button" class="btn danger" id="del">Delete</button>'}<span class="grow"></span><button type="button" class="btn" data-close>Cancel</button><button class="btn primary">Save</button></div></form>`);
    $('#tf', m.el).onsubmit = async (e) => {
      e.preventDefault(); const d = Object.fromEntries(new FormData(e.target)); d.sort = +d.sort || 0;
      try { await api.admin.upsert('topics', d); toast('Saved'); m.close(); route(); } catch (x) { err(x); }
    };
    const del = $('#del', m.el);
    if (del) del.onclick = async () => {
      const n = qs.filter((q) => q.topic_id === t.id).length;
      if (n) return toast(`Move its ${n} questions to another topic first`, 'err');
      if (!await confirmBox(`Delete topic "${t.name}"?`, { ok: 'Delete', danger: true })) return;
      try { await api.admin.remove('topics', t.id); m.close(); route(); } catch (x) { err(x); }
    };
  };
  $('#add').onclick = () => edit(null);
  $$('[data-e]', el).forEach((b) => b.onclick = () => edit(topics.find((t) => t.id === b.dataset.e)));
};

// ---------------------------------------------------------------- mocks
VIEWS.mocks = async (el) => {
  const [mocks, qs] = await Promise.all([api.admin.list('mocks', { order: 'id', asc: false }), api.admin.list('questions')]);
  el.innerHTML = header('Mock tests', 'NEET SS pattern: 150 questions in 3 time-bound sections of 50 minutes, +4 / -1.', '<button class="btn primary" id="add">+ New mock test</button>') + `
  <div class="tbl"><table class="t"><thead><tr><th>Title</th><th>Questions</th><th>Sections</th><th>Time</th><th>Marking</th><th>Status</th><th></th></tr></thead><tbody>
  ${mocks.map((m) => `<tr><td><b>${esc(m.title)}</b><div class="tiny muted">${esc(m.description)}</div></td><td>${m.question_ids.length}</td>
    <td>${m.sections}</td><td>${m.sections * m.minutes_per_section} min</td><td>+${m.marks_correct} / ${m.marks_wrong}</td>
    <td>${m.published ? '<span class="chip free">PUBLISHED</span>' : '<span class="chip">DRAFT</span>'} ${m.is_free ? '<span class="chip brand">FREE</span>' : ''}</td>
    <td><button class="btn sm" data-e="${m.id}">Edit</button></td></tr>`).join('') || '<tr><td colspan="7" class="empty">No mock tests yet.</td></tr>'}
  </tbody></table></div>`;
  $('#add').onclick = () => editMock(null, qs);
  $$('[data-e]', el).forEach((b) => b.onclick = () => editMock(mocks.find((m) => m.id == b.dataset.e), qs));
};

function editMock(mk, qs) {
  const isNew = !mk;
  mk = mk || { id: '', title: '', description: '', sections: 3, minutes_per_section: 50, marks_correct: 4, marks_wrong: -1, question_ids: [], is_free: false, published: false };
  let chosen = [...mk.question_ids];
  let ft = '';
  const m = modal(`<div class="row" style="margin-bottom:12px"><h2 class="grow" style="margin:0">${isNew ? 'New mock test' : 'Edit mock test'}</h2><button class="btn ghost" data-close>Close</button></div>
    <div class="ed"><form class="pane stack" id="mf">
      <label class="f">Title<input name="title" value="${esc(mk.title)}" required placeholder="Grand Test 1"></label>
      <label class="f">Description<input name="description" value="${esc(mk.description)}"></label>
      <div class="row"><label class="f grow">Sections<input name="sections" type="number" min="1" value="${mk.sections}"></label>
        <label class="f grow">Minutes / section<input name="minutes_per_section" type="number" min="1" value="${mk.minutes_per_section}"></label></div>
      <div class="row"><label class="f grow">Marks correct<input name="marks_correct" type="number" step="0.25" value="${mk.marks_correct}"></label>
        <label class="f grow">Marks wrong<input name="marks_wrong" type="number" step="0.25" value="${mk.marks_wrong}"></label></div>
      <button type="button" class="btn sm" id="neet" style="align-self:flex-start">Apply NEET SS pattern (3 x 50 min, +4/-1)</button>
      <div class="row"><label class="check"><input type="checkbox" name="is_free" ${mk.is_free ? 'checked' : ''}> Free test</label>
        <label class="check"><input type="checkbox" name="published" ${mk.published ? 'checked' : ''}> Published</label></div>
      <div class="card" style="padding:12px;box-shadow:none"><b id="cnt"></b><div class="small muted" id="secinfo"></div><div class="small warn" id="mw"></div></div>
      <div class="row">${isNew ? '' : '<button type="button" class="btn danger" id="del">Delete</button>'}<span class="grow"></span><button type="button" class="btn" data-close>Cancel</button><button class="btn primary">Save test</button></div>
    </form>
    <div class="pane stack">
      <div class="row"><select id="pt" class="grow">${topicOptions('', 'All topics')}</select>
        <input id="rn" type="number" min="1" value="10" style="width:80px"><button class="btn sm" id="rand">Add random</button><button class="btn sm ghost" id="clr">Clear</button></div>
      <div class="picker" id="pk"></div></div></div>`, { wide: true });
  const f = $('#mf', m.el);
  const info = () => {
    const d = Object.fromEntries(new FormData(f));
    const n = chosen.length, secs = Math.max(1, +d.sections || 1);
    $('#cnt', m.el).textContent = `${n} questions selected`;
    $('#secinfo', m.el).textContent = `${secs} section(s) of about ${Math.ceil(n / secs)} questions | ${secs * (+d.minutes_per_section || 0)} minutes total`;
    const pro = chosen.filter((id) => !qs.find((q) => q.id === id)?.is_free).length;
    $('#mw', m.el).textContent = d.is_free && pro ? `${pro} pro question(s) in a free test - free students will not be able to load them. Use free questions only.` : '';
  };
  const drawPicker = () => {
    const list = qs.filter((q) => !ft || q.topic_id === ft);
    $('#pk', m.el).innerHTML = list.map((q) => `<label><input type="checkbox" value="${q.id}" ${chosen.includes(q.id) ? 'checked' : ''}>
      <span><span class="faint">#${q.id} ${esc(topicName(q.topic_id))}</span> ${q.is_free ? '<span class="chip free">FREE</span>' : ''}<br>${esc(q.stem.slice(0, 140))}...</span></label>`).join('') || '<div class="empty">No questions</div>';
    $$('#pk input', m.el).forEach((c) => c.onchange = () => {
      const id = +c.value; chosen = c.checked ? [...chosen, id] : chosen.filter((x) => x !== id); info();
    });
  };
  $('#pt', m.el).onchange = (e) => { ft = e.target.value; drawPicker(); };
  $('#rand', m.el).onclick = () => {
    const pool = qs.filter((q) => (!ft || q.topic_id === ft) && !chosen.includes(q.id)).sort(() => Math.random() - 0.5);
    chosen = [...chosen, ...pool.slice(0, +$('#rn', m.el).value || 10).map((q) => q.id)]; drawPicker(); info();
  };
  $('#clr', m.el).onclick = () => { chosen = []; drawPicker(); info(); };
  $('#neet', m.el).onclick = () => { f.sections.value = 3; f.minutes_per_section.value = 50; f.marks_correct.value = 4; f.marks_wrong.value = -1; info(); };
  f.addEventListener('input', info);
  drawPicker(); info();
  f.onsubmit = async (e) => {
    e.preventDefault(); const d = Object.fromEntries(new FormData(f));
    if (!chosen.length) return toast('Pick at least one question', 'err');
    const row = { ...mk, title: d.title, description: d.description, sections: +d.sections, minutes_per_section: +d.minutes_per_section,
      marks_correct: +d.marks_correct, marks_wrong: +d.marks_wrong, is_free: !!d.is_free, published: !!d.published, question_ids: chosen };
    try { await api.admin.upsert('mocks', row); toast('Saved'); m.close(); route(); } catch (x) { err(x); }
  };
  const del = $('#del', m.el);
  if (del) del.onclick = async () => {
    if (!await confirmBox('Delete this mock test? Student results already saved are kept.', { ok: 'Delete', danger: true })) return;
    try { await api.admin.remove('mocks', mk.id); m.close(); route(); } catch (x) { err(x); }
  };
}

// ---------------------------------------------------------------- notes
VIEWS.notes = async (el) => {
  const notes = await api.admin.list('notes', { order: 'sort' });
  el.innerHTML = header('Notes', 'High-yield reading for students, formatted for phones.', '<button class="btn primary" id="add">+ New note</button>') + `
  <div class="tbl"><table class="t"><thead><tr><th>Title</th><th>Topic</th><th>Access</th><th>Status</th><th></th></tr></thead><tbody>
  ${notes.map((n) => `<tr><td><b>${esc(n.title)}</b></td><td>${esc(topicName(n.topic_id))}</td><td>${n.is_free ? '<span class="chip free">FREE</span>' : '<span class="chip pro">PRO</span>'}</td>
    <td>${n.published !== false ? 'Published' : 'Draft'}</td><td><button class="btn sm" data-e="${n.id}">Edit</button></td></tr>`).join('') || '<tr><td colspan="5" class="empty">No notes yet.</td></tr>'}
  </tbody></table></div>`;
  $('#add').onclick = () => editNote(null);
  $$('[data-e]', el).forEach((b) => b.onclick = () => editNote(notes.find((n) => n.id == b.dataset.e)));
};

function editNote(n) {
  const isNew = !n;
  n = n || { id: '', topic_id: S.topics[0]?.id || '', title: '', body_html: '<p class="lead">One-line summary.</p><h3>Heading</h3><ul><li>Key point</li></ul>', is_free: false, published: true, sort: 1 };
  const m = modal(`<div class="row" style="margin-bottom:12px"><h2 class="grow" style="margin:0">${isNew ? 'New note' : 'Edit note'}</h2><button class="btn ghost" data-close>Close</button></div>
    <form id="nf" class="stack">
      <div class="row wrap"><label class="f grow">Title<input name="title" value="${esc(n.title)}" required></label>
        <label class="f">Topic<select name="topic_id">${topicOptions(n.topic_id)}</select></label>
        <label class="f" style="width:90px">Order<input name="sort" type="number" value="${n.sort || 1}"></label></div>
      <div class="row"><label class="check"><input type="checkbox" name="is_free" ${n.is_free ? 'checked' : ''}> Free</label>
        <label class="check"><input type="checkbox" name="published" ${n.published !== false ? 'checked' : ''}> Published</label>
        <span class="grow"></span><div class="pill-tabs"><button type="button" class="on" data-mode="vis">Visual</button><button type="button" data-mode="html">HTML</button></div></div>
      <div class="rte-bar">
        <button type="button" class="btn sm" data-cmd="bold"><b>B</b></button><button type="button" class="btn sm" data-cmd="italic"><i>I</i></button>
        <button type="button" class="btn sm" data-cmd="h3">Heading</button><button type="button" class="btn sm" data-cmd="p">Paragraph</button>
        <button type="button" class="btn sm" data-cmd="insertUnorderedList">&bull; List</button><button type="button" class="btn sm" data-cmd="insertOrderedList">1. List</button>
        <button type="button" class="btn sm" data-cmd="table">+ Table</button><button type="button" class="btn sm" data-cmd="tip">+ Tip box</button>
        <button type="button" class="btn sm" data-cmd="img">+ Image</button></div>
      <div class="rte note-body" id="rte" contenteditable="true">${n.body_html}</div>
      <textarea id="src" class="hidden" rows="18" style="font-family:ui-monospace,monospace;font-size:.8rem"></textarea>
      <div class="row">${isNew ? '' : '<button type="button" class="btn danger" id="del">Delete</button>'}<span class="grow"></span><button type="button" class="btn" data-close>Cancel</button><button class="btn primary">Save note</button></div>
    </form>`, { wide: true });
  const rte = $('#rte', m.el), src = $('#src', m.el);
  let mode = 'vis';
  const html = () => mode === 'vis' ? rte.innerHTML : src.value;
  $$('[data-mode]', m.el).forEach((b) => b.onclick = () => {
    if (b.dataset.mode === mode) return;
    if (b.dataset.mode === 'html') { src.value = rte.innerHTML; } else { rte.innerHTML = src.value; }
    mode = b.dataset.mode; rte.classList.toggle('hidden', mode !== 'vis'); src.classList.toggle('hidden', mode !== 'html');
    $$('[data-mode]', m.el).forEach((x) => x.classList.toggle('on', x === b));
  });
  $$('[data-cmd]', m.el).forEach((b) => b.onmousedown = (e) => {
    e.preventDefault(); if (mode !== 'vis') return;
    const c = b.dataset.cmd;
    if (c === 'h3' || c === 'p') document.execCommand('formatBlock', false, c);
    else if (c === 'table') document.execCommand('insertHTML', false, '<table><thead><tr><th>Feature</th><th>Detail</th></tr></thead><tbody><tr><td>...</td><td>...</td></tr><tr><td>...</td><td>...</td></tr></tbody></table><p></p>');
    else if (c === 'tip') document.execCommand('insertHTML', false, '<div class="tip"><b>Exam edge:</b> ...</div><p></p>');
    else if (c === 'img') { const u = prompt('Image URL'); if (u) document.execCommand('insertHTML', false, `<img src="${esc(u)}" alt="">`); }
    else document.execCommand(c);
  });
  $('#nf', m.el).onsubmit = async (e) => {
    e.preventDefault(); const d = Object.fromEntries(new FormData(e.target));
    try {
      await api.admin.upsert('notes', { ...n, title: d.title, topic_id: d.topic_id, sort: +d.sort || 1, is_free: !!d.is_free, published: !!d.published,
        body_html: html(), updated_at: new Date().toISOString() });
      toast('Saved'); m.close(); route();
    } catch (x) { err(x); }
  };
  const del = $('#del', m.el);
  if (del) del.onclick = async () => {
    if (!await confirmBox('Delete this note?', { ok: 'Delete', danger: true })) return;
    try { await api.admin.remove('notes', n.id); m.close(); route(); } catch (x) { err(x); }
  };
}

// ---------------------------------------------------------------- library
VIEWS.library = async (el) => {
  const items = await api.admin.list('library_items', { order: 'sort' });
  el.innerHTML = header('Library', 'Your HPB series tools, podcasts and videos - students open them from the app.', '<button class="btn primary" id="add">+ Add item</button>') + `
  <div class="tbl"><table class="t"><thead><tr><th>Title</th><th>Type</th><th>Topic</th><th>Link</th><th>Access</th><th></th></tr></thead><tbody>
  ${items.map((i) => `<tr><td><b>${esc(i.title)}</b><div class="tiny muted">${esc(i.description)}</div></td><td>${esc(i.kind)}</td><td>${esc(topicName(i.topic_id))}</td>
    <td class="small"><a href="${esc(i.url)}" target="_blank" rel="noopener">${esc(i.url.slice(0, 40))}</a></td><td>${i.is_free ? '<span class="chip free">FREE</span>' : '<span class="chip pro">PRO</span>'}</td>
    <td><button class="btn sm" data-e="${i.id}">Edit</button></td></tr>`).join('') || '<tr><td colspan="6" class="empty">Nothing yet. Add your HPB series tools and podcast links here.</td></tr>'}
  </tbody></table></div>`;
  const edit = (it) => {
    const isNew = !it; it = it || { id: '', title: '', url: '', kind: 'tool', topic_id: '', description: '', is_free: false, sort: items.length + 1 };
    const m = modal(`<h2>${isNew ? 'Add library item' : 'Edit library item'}</h2><form class="stack" id="lf">
      <label class="f">Title<input name="title" value="${esc(it.title)}" required></label>
      <label class="f">Link (URL)<input name="url" value="${esc(it.url)}" required placeholder="https://..."></label>
      <div class="row"><label class="f grow">Type<select name="kind">${['tool', 'podcast', 'video', 'link'].map((k) => `<option ${k === it.kind ? 'selected' : ''}>${k}</option>`).join('')}</select></label>
        <label class="f grow">Topic<select name="topic_id">${topicOptions(it.topic_id, 'General')}</select></label></div>
      <label class="f">Short description<input name="description" value="${esc(it.description)}"></label>
      <div class="row"><label class="check"><input type="checkbox" name="is_free" ${it.is_free ? 'checked' : ''}> Free</label><label class="f" style="width:90px">Order<input name="sort" type="number" value="${it.sort}"></label></div>
      <div class="row">${isNew ? '' : '<button type="button" class="btn danger" id="del">Delete</button>'}<span class="grow"></span><button type="button" class="btn" data-close>Cancel</button><button class="btn primary">Save</button></div></form>`);
    $('#lf', m.el).onsubmit = async (e) => {
      e.preventDefault(); const d = Object.fromEntries(new FormData(e.target));
      try { await api.admin.upsert('library_items', { ...it, ...d, topic_id: d.topic_id || null, is_free: !!d.is_free, sort: +d.sort || 0 }); m.close(); route(); } catch (x) { err(x); }
    };
    const del = $('#del', m.el);
    if (del) del.onclick = async () => { if (await confirmBox('Delete this item?', { ok: 'Delete', danger: true })) { await api.admin.remove('library_items', it.id); m.close(); route(); } };
  };
  $('#add').onclick = () => edit(null);
  $$('[data-e]', el).forEach((b) => b.onclick = () => edit(items.find((i) => i.id == b.dataset.e)));
};

// ---------------------------------------------------------------- plans
VIEWS.plans = async (el) => {
  const plans = await api.admin.list('plans', { order: 'sort' });
  el.innerHTML = header('Plans and prices', 'What students see on the Upgrade screen. Prices in rupees; Razorpay charges this amount.', '<button class="btn primary" id="add">+ Add plan</button>') + `
  <div class="grid" style="grid-template-columns:repeat(auto-fill,minmax(240px,1fr))">
  ${plans.map((p) => `<div class="card"><div class="row"><h3 class="grow" style="margin:0">${esc(p.name)}</h3>${p.active ? '<span class="chip free">ACTIVE</span>' : '<span class="chip">HIDDEN</span>'}</div>
    <div style="font-size:1.8rem;font-weight:800;margin:8px 0">${inr(p.price_inr)}</div><div class="small muted">${p.duration_days} days | <code>${esc(p.id)}</code></div>
    <p class="small" style="margin-top:8px">${esc(p.features).split(' | ').join('<br>')}</p><button class="btn sm" data-e="${esc(p.id)}">Edit</button></div>`).join('')}
  </div>${IS_DEMO ? '<p class="small muted" style="margin-top:14px">These are placeholder prices - set your own before launch.</p>' : ''}`;
  const edit = (p) => {
    const isNew = !p; p = p || { id: '', name: '', price_inr: 0, duration_days: 30, features: '', active: true, sort: plans.length + 1 };
    const m = modal(`<h2>${isNew ? 'Add plan' : 'Edit plan'}</h2><form class="stack" id="pf">
      <label class="f">Plan ID (short code)<input name="id" value="${esc(p.id)}" ${isNew ? '' : 'readonly'} required pattern="[a-z0-9_-]+"></label>
      <label class="f">Name<input name="name" value="${esc(p.name)}" required></label>
      <div class="row"><label class="f grow">Price (INR)<input name="price_inr" type="number" min="1" value="${p.price_inr}" required></label>
        <label class="f grow">Duration (days)<input name="duration_days" type="number" min="1" value="${p.duration_days}" required></label></div>
      <label class="f">Features (separate with " | ")<input name="features" value="${esc(p.features)}"></label>
      <div class="row"><label class="check"><input type="checkbox" name="active" ${p.active ? 'checked' : ''}> Show to students</label><label class="f" style="width:90px">Order<input name="sort" type="number" value="${p.sort}"></label></div>
      <div class="row"><span class="grow"></span><button type="button" class="btn" data-close>Cancel</button><button class="btn primary">Save</button></div></form>`);
    $('#pf', m.el).onsubmit = async (e) => {
      e.preventDefault(); const d = Object.fromEntries(new FormData(e.target));
      try { await api.admin.upsert('plans', { ...d, price_inr: +d.price_inr, duration_days: +d.duration_days, sort: +d.sort || 0, active: !!d.active }); m.close(); route(); } catch (x) { err(x); }
    };
  };
  $('#add').onclick = () => edit(null);
  $$('[data-e]', el).forEach((b) => b.onclick = () => edit(plans.find((p) => p.id === b.dataset.e)));
};

// ---------------------------------------------------------------- students
VIEWS.students = async (el) => {
  const [users, plans, attempts] = await Promise.all([api.admin.users(), api.admin.list('plans', { order: 'sort' }), api.admin.attempts()]);
  let q = '', only = '';
  const draw = () => {
    const rows = users.filter((u) => (!q || (u.email + ' ' + (u.full_name || '') + ' ' + (u.phone || '')).toLowerCase().includes(q))
      && (!only || (only === 'paid' ? u.subscription : !u.subscription)));
    el.innerHTML = header('Students', `${users.filter((u) => !u.is_admin).length} students | ${users.filter((u) => u.subscription).length} on a paid plan`) + `
    <div class="toolbar"><input id="s" placeholder="Search name, email, phone" value="${esc(q)}" style="min-width:260px">
      <select id="o"><option value="">Everyone</option><option value="paid" ${only === 'paid' ? 'selected' : ''}>Paid</option><option value="free" ${only === 'free' ? 'selected' : ''}>Free</option></select></div>
    <div class="tbl"><table class="t"><thead><tr><th>Student</th><th>Phone</th><th>Joined</th><th>Plan</th><th>Questions done</th><th>Paid</th><th></th></tr></thead><tbody>
    ${rows.map((u) => {
      const mine = attempts.filter((a) => a.user_id === u.id);
      const done = mine.reduce((a, x) => a + (x.total || 0), 0), corr = mine.reduce((a, x) => a + (x.correct || 0), 0);
      return `<tr><td><b>${esc(u.full_name || '-')}</b> ${u.is_admin ? '<span class="chip brand">ADMIN</span>' : ''}<div class="tiny muted">${esc(u.email)}</div></td>
        <td class="small">${esc(u.phone || '')}</td><td class="small">${fmtDate(u.created_at)}</td>
        <td>${u.subscription ? `<span class="chip pro">${esc(plans.find((p) => p.id === u.subscription.plan_id)?.name || 'Paid')}</span><div class="tiny muted">till ${fmtDate(u.subscription.ends_at)}</div>` : '<span class="chip">FREE</span>'}</td>
        <td class="small">${done}${done ? ` <span class="faint">(${pct(corr, done)}%)</span>` : ''}</td><td class="small">${inr(u.paid_total)}</td>
        <td>${u.subscription ? `<button class="btn sm danger" data-rv="${u.id}">End plan</button>` : `<button class="btn sm" data-g="${u.id}">Give plan</button>`}</td></tr>`;
    }).join('') || '<tr><td colspan="7" class="empty">No students found.</td></tr>'}
    </tbody></table></div>`;
    $('#s').oninput = (e) => { q = e.target.value.toLowerCase(); clearTimeout(draw.t); draw.t = setTimeout(() => { draw(); const i = $('#s'); i.focus(); i.setSelectionRange(i.value.length, i.value.length); }, 250); };
    $('#o').onchange = (e) => { only = e.target.value; draw(); };
    $$('[data-g]', el).forEach((b) => b.onclick = () => {
      const u = users.find((x) => x.id === b.dataset.g);
      const m = modal(`<h2>Give a plan</h2><p class="muted small">${esc(u.full_name || '')} ${esc(u.email)} - no payment is taken (e.g. scholarship, offline payment).</p>
        <form class="stack" id="gf"><label class="f">Plan<select name="plan">${plans.map((p) => `<option value="${esc(p.id)}" data-d="${p.duration_days}">${esc(p.name)} (${p.duration_days} days)</option>`).join('')}</select></label>
        <label class="f">Days<input name="days" type="number" min="1" value="${plans[0]?.duration_days || 30}"></label>
        <div class="row"><span class="grow"></span><button type="button" class="btn" data-close>Cancel</button><button class="btn primary">Give plan</button></div></form>`);
      const f = $('#gf', m.el);
      f.plan.onchange = () => { f.days.value = f.plan.selectedOptions[0].dataset.d; };
      f.onsubmit = async (e) => { e.preventDefault(); try { await api.admin.grant(u.id, f.plan.value, +f.days.value); toast('Plan given'); m.close(); route(); } catch (x) { err(x); } };
    });
    $$('[data-rv]', el).forEach((b) => b.onclick = async () => {
      if (!await confirmBox('End this student\'s plan now? They lose access to pro content immediately.', { ok: 'End plan', danger: true })) return;
      try { await api.admin.revoke(b.dataset.rv); toast('Plan ended'); route(); } catch (x) { err(x); }
    });
  };
  draw();
};

// ---------------------------------------------------------------- payments
VIEWS.payments = async (el) => {
  const pays = await api.admin.payments();
  const plans = await api.admin.list('plans');
  const total = pays.reduce((a, p) => a + (p.amount_inr || 0), 0);
  const month = pays.filter((p) => new Date(p.created_at) > new Date(Date.now() - 30 * 86400000)).reduce((a, p) => a + (p.amount_inr || 0), 0);
  el.innerHTML = header('Payments', 'Every plan purchase (Razorpay) and every plan given by an admin.') + `
  <div class="stats"><div class="stat"><div class="l">All time</div><div class="n">${inr(total)}</div></div>
    <div class="stat"><div class="l">Last 30 days</div><div class="n">${inr(month)}</div></div>
    <div class="stat"><div class="l">Transactions</div><div class="n">${pays.length}</div></div></div>
  <div class="tbl"><table class="t"><thead><tr><th>Date</th><th>Student</th><th>Plan</th><th>Amount</th><th>Valid till</th><th>Source</th><th>Payment ID</th></tr></thead><tbody>
  ${pays.map((p) => `<tr><td class="small">${fmtDate(p.created_at)}</td><td><b>${esc(p.full_name || '-')}</b><div class="tiny muted">${esc(p.email || '')}</div></td>
    <td>${esc(plans.find((x) => x.id === p.plan_id)?.name || p.plan_id)}</td><td><b>${inr(p.amount_inr)}</b></td><td class="small">${fmtDate(p.ends_at)}</td>
    <td>${p.source === 'admin' ? '<span class="chip brand">ADMIN</span>' : '<span class="chip free">RAZORPAY</span>'}</td><td class="tiny muted">${esc(p.razorpay_payment_id || '')}</td></tr>`).join('') || '<tr><td colspan="7" class="empty">No payments yet.</td></tr>'}
  </tbody></table></div>`;
};

// ---------------------------------------------------------------- setup
VIEWS.setup = async (el) => {
  el.innerHTML = header('Setup and app link') + `
  <div class="grid" style="grid-template-columns:1fr 1fr">
    <div class="card stack"><h3>Student app</h3>
      <p class="small muted">Students open this link on their phone and tap <b>Install</b> (Android/Chrome) or <b>Share &rarr; Add to Home Screen</b> (iPhone). It then works like an app, with its own icon.</p>
      <div class="row"><input readonly value="${esc(APP_LINK)}" id="al"><button class="btn" id="cp">Copy</button><a class="btn primary" href="${esc(APP_LINK)}" target="_blank">Open</a></div>
    </div>
    <div class="card stack"><h3>Connection</h3>
      ${IS_DEMO ? `<p><span class="chip pro">DEMO MODE</span></p><p class="small muted">Everything is stored in this browser only. To go live: create a Supabase project, run <code>supabase/schema.sql</code> and <code>supabase/seed.sql</code>, then paste the project URL and anon key into <code>shared/config.js</code>. Full steps are in <code>SETUP.md</code>.</p>
        <button class="btn danger sm" id="reset" style="align-self:flex-start">Reset demo data</button>`
        : `<p><span class="chip free">LIVE</span> Connected to <code>${esc(CONFIG.SUPABASE_URL)}</code></p><p class="small muted">Payments use the Razorpay keys stored as Supabase function secrets.</p>`}
    </div>
    <div class="card stack" style="grid-column:1/-1"><h3>Writing explanations (IDR plain text)</h3>
      <pre style="background:var(--bg);padding:14px;border-radius:10px;font-size:.8rem;overflow:auto;margin:0">IDENTIFY
Concept: what the question tests
Clues:
- clue one
- clue two
Decisive clue: the one clue that settles it

Feature | Answer (answer) | Look-alike
Row label | value | contrasting value

DECIDE
Why X is correct:
- short bullet

Other options | Why it fails | What would make it right
Option text | reason | condition

REMEMBER
Exam edge: ...
Memory hook: "..."
Trap: ...
Avoid it: ...</pre>
      <p class="small muted">Keep a blank line between blocks so each table stays separate from the next section.</p></div>
  </div>`;
  $('#cp').onclick = () => { navigator.clipboard?.writeText($('#al').value); toast('Link copied'); };
  const r = $('#reset');
  if (r) r.onclick = async () => { if (await confirmBox('Reset all demo data in this browser to the starter content?', { ok: 'Reset', danger: true })) api.reset(); };
};

boot();
