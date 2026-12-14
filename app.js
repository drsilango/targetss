// TargetSS student app (installable PWA)
import { getApi } from './shared/api.js';
import { CONFIG, IS_DEMO } from './shared/config.js';
import { esc, $, $$, toast, fmtTime, fmtDate, inr, pct, speedClass, renderExplanation } from './shared/render.js';
import { logo, demoBanner, confirmBox, modal, closeModals } from './shared/ui.js';

const app = document.getElementById('app');
let api;
const S = { session: null, sub: null, topics: [], counts: {}, attempts: [], bookmarks: [] };
let runner = null;            // active practice/drill/mock session
let tick = null;              // timer interval

const I = (d) => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${d}</svg>`;
const IC = {
  home: I('<path d="M3 11l9-7 9 7v9a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z"/>'),
  qb: I('<rect x="4" y="3" width="16" height="18" rx="2"/><path d="M8 8h8M8 12h8M8 16h5"/>'),
  test: I('<circle cx="12" cy="13" r="8"/><path d="M12 9v4l2.5 2.5M9 2h6"/>'),
  notes: I('<path d="M5 3h10l4 4v14H5z"/><path d="M15 3v4h4M8 12h8M8 16h6"/>'),
  me: I('<circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/>'),
  bolt: I('<path d="M13 2 4 14h7l-1 8 9-12h-7z"/>'),
  lib: I('<path d="M4 19V5a2 2 0 0 1 2-2h12v18H6a2 2 0 0 1-2-2zM8 7h6"/>'),
  star: I('<path d="m12 3 2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1L3.2 9.5l6.1-.9z"/>'),
};
const tabs = (on) => `<nav class="tabs">${[['home', 'Home', IC.home], ['practice', 'Practice', IC.qb], ['tests', 'Tests', IC.test], ['notes', 'Notes', IC.notes], ['account', 'Me', IC.me]]
  .map(([id, l, ic]) => `<a href="#/${id}" class="${on === id ? 'on' : ''}">${ic}${l}</a>`).join('')}</nav>`;
const top = (title, back = '') => `<div class="top">${back ? `<button class="back" onclick="location.hash='${back}'" aria-label="Back">&larr;</button>` : ''}<h2 class="grow">${title}</h2></div>`;
const err = (e) => toast(e.message || String(e), 'err');
const isPro = () => !!S.sub;
const topicName = (id) => S.topics.find((t) => t.id === id)?.name || id;
const L = ['A', 'B', 'C', 'D'];
const stopTimer = () => { clearInterval(tick); tick = null; };

// =====================================================================
async function boot() {
  if ('serviceWorker' in navigator && location.protocol === 'https:' && window.top === window.self) {
    navigator.serviceWorker.register('sw.js').catch(() => {});
  }
  try { api = await getApi(); } catch (e) { app.innerHTML = `<div class="pg"><div class="card">Could not connect. Check your internet and try again.<br><span class="small muted">${esc(e.message)}</span></div></div>`; return; }
  api.onAuth(() => refresh().then(route));
  window.addEventListener('hashchange', () => { if (runner && !location.hash.startsWith('#/run')) leaveRunner(); route(); });
  document.addEventListener('tss-installable', () => { const b = $('#installBtn'); if (b) b.classList.remove('hidden'); });
  await refresh();
  route();
}

async function refresh() {
  S.session = await api.session();
  if (!S.session) return;
  const [sub, topics, counts, attempts, bookmarks] = await Promise.all([
    api.mySubscription(), api.topics(), api.topicCounts(), api.attempts(), api.bookmarks()]);
  Object.assign(S, { sub, topics, counts, attempts, bookmarks });
}

function route() {
  closeModals();
  if (!S.session) return authView();
  const [view, arg] = location.hash.replace(/^#\/?/, '').split('/');
  if (view === 'run' && runner) return runner.render();
  const fn = VIEWS[view] || VIEWS.home;
  stopTimer();
  Promise.resolve(fn(arg)).catch((e) => { console.error(e); app.innerHTML = top('Something went wrong', '#/home') + `<div class="pg"><div class="card">${esc(e.message)}</div></div>` + tabs(''); });
  window.scrollTo(0, 0);
}

// =====================================================================
function authView(mode = 'in') {
  app.innerHTML = `${demoBanner()}<div class="auth"><div class="brand">${logo()}
      <h1>Crack MCh GI Surgery.</h1><p>NEET SS questions with IDR explanations, timed drills and grand tests.</p></div>
    <div class="card"><div class="seg"><button data-m="in" class="${mode === 'in' ? 'on' : ''}">Sign in</button><button data-m="up" class="${mode === 'up' ? 'on' : ''}">Create account</button></div>
      <form id="af" class="stack">
        ${mode === 'up' ? `<label class="f">Full name<input name="full_name" required autocomplete="name"></label>
          <label class="f">Mobile number<input name="phone" type="tel" inputmode="tel" autocomplete="tel" placeholder="10-digit mobile"></label>` : ''}
        <label class="f">Email<input name="email" type="email" required autocomplete="username"></label>
        <label class="f">Password${mode === 'up' ? ' <span class="faint" style="font-weight:500">(at least 6 characters)</span>' : ''}<input name="password" type="password" required minlength="6" autocomplete="${mode === 'up' ? 'new-password' : 'current-password'}"></label>
        ${mode === 'up' ? `<label class="f">Confirm password<input name="password2" type="password" required minlength="6" autocomplete="new-password"></label>
          <div id="pwmsg" class="tiny" style="margin-top:-6px;min-height:1em"></div>` : ''}
        <label class="check small"><input type="checkbox" id="showpw"> Show password</label>
        <button class="btn primary block">${mode === 'up' ? 'Create free account' : 'Sign in'}</button>
        ${mode === 'in' ? '<a href="#" id="forgot" class="small" style="text-align:center">Forgot password?</a>' : '<p class="tiny muted" style="margin:0;text-align:center">Free account includes sample questions, a mini test and free notes.</p>'}
      </form></div>
    <div class="feat"><div><b>IDR explanations</b>Identify, Decide, Remember</div><div><b>60-second drills</b>Train exam speed</div>
      <div><b>NEET SS grand tests</b>Timed sections, +4 / -1</div><div><b>HPB-first</b>Written by a transplant surgeon</div></div>${legalFooter()}</div>`;
  $$('[data-m]').forEach((b) => b.onclick = () => authView(b.dataset.m));
  wirePasswordChecks($('#af'), mode === 'up');
  $('#af').onsubmit = async (e) => {
    e.preventDefault(); const f = Object.fromEntries(new FormData(e.target));
    if (mode === 'up') {
      const problem = passwordProblem(f.password, f.password2);
      if (problem) { toast(problem, 'err'); return; }
      delete f.password2;
    }
    const btn = e.target.querySelector('button.primary'); btn.disabled = true;
    try {
      if (mode === 'up') {
        await api.signUp(f);
        if (api.mode === 'live' && !(await api.session())) { toast('Check your email to confirm your account, then sign in.'); authView('in'); return; }
      } else await api.signIn(f);
      await refresh(); location.hash = '#/home'; route();
    } catch (x) { err(x); btn.disabled = false; }
  };
  const fg = $('#forgot');
  if (fg) fg.onclick = async (e) => {
    e.preventDefault(); const email = $('#af [name=email]').value;
    if (!email) return toast('Type your email first', 'err');
    try { await api.resetPassword(email); toast('Password reset link sent'); } catch (x) { err(x); }
  };
}

// Password checks for Create account: both entries must match and be at least 6 characters
function passwordProblem(a, b) {
  if (!a || a.length < 6) return 'Password must be at least 6 characters.';
  if (a !== b) return 'The two passwords do not match.';
  return '';
}
function wirePasswordChecks(form, up) {
  const pw = form.querySelector('[name=password]'), pw2 = form.querySelector('[name=password2]'), msg = form.querySelector('#pwmsg');
  const show = form.querySelector('#showpw');
  if (show) show.onchange = () => [pw, pw2].forEach((i) => i && (i.type = show.checked ? 'text' : 'password'));
  if (!up || !pw2) return;
  const check = () => {
    if (!pw2.value) { msg.textContent = ''; return; }
    const ok = pw.value === pw2.value && pw.value.length >= 6;
    msg.textContent = pw.value.length < 6 ? 'Password must be at least 6 characters.' : ok ? 'Passwords match.' : 'Passwords do not match.';
    msg.className = 'tiny ' + (ok ? 'good' : 'bad');
  };
  pw.addEventListener('input', check); pw2.addEventListener('input', check);
}

// =====================================================================
// Analytics from saved attempts
function stats() {
  const det = S.attempts.flatMap((a) => (a.details || []).map((d) => ({ ...d, mode: a.mode })));
  const answered = det.filter((d) => d.chosen);
  const correct = answered.filter((d) => d.correct).length;
  const timed = det.filter((d) => d.mode !== 'practice' && d.t);
  const avgT = timed.length ? timed.reduce((a, d) => a + d.t, 0) / timed.length : 0;
  const seen = new Set(answered.map((d) => d.q));
  const totalQ = Object.values(S.counts).reduce((a, c) => a + c.total, 0);
  const byTopic = {};
  answered.forEach((d) => { const t = (byTopic[d.topic] ??= { n: 0, c: 0, seen: new Set() }); t.n++; if (d.correct) t.c++; t.seen.add(d.q); });
  return { answered: answered.length, correct, acc: pct(correct, answered.length), avgT, coverage: pct(seen.size, totalQ), seen: seen.size, totalQ, byTopic };
}

const VIEWS = {};

// Business and policy links (needed for Razorpay website approval)
function legalFooter() {
  const L = (f, t) => `<a href="legal/${f}" target="_blank" rel="noopener">${t}</a>`;
  return `<div class="legal-foot">${L('about.html', 'About and pricing')} ${L('terms.html', 'Terms')} ${L('privacy.html', 'Privacy')}
    ${L('refund.html', 'Refunds')} ${L('delivery.html', 'Delivery')} ${L('contact.html', 'Contact')}
    <div>&copy; 2026 Crossroads learning solutions, Chennai</div></div>`;
}

VIEWS.home = () => {
  const st = stats();
  const name = (S.session.profile.full_name || '').split(' ')[0] || 'Doctor';
  const weak = Object.entries(st.byTopic).filter(([, v]) => v.n >= 3).sort((a, b) => a[1].c / a[1].n - b[1].c / b[1].n).slice(0, 3);
  app.innerHTML = `${demoBanner()}<div class="pg">
    <div class="row" style="margin-bottom:14px">${logo(CONFIG.TAGLINE)}<span class="grow"></span>${isPro() ? '<span class="chip pro">PRO</span>' : '<a class="chip" href="#/plans">FREE</a>'}</div>
    <div class="hero"><div class="muted small">Welcome back</div><h1>Dr. ${esc(name)}</h1>
      <div class="muted small">Ready for NEET SS at 70% of the bank covered with 70% correct.</div>
      <div class="kpis"><div class="kpi"><b>${st.coverage}%</b><span>Bank covered</span></div>
        <div class="kpi"><b>${st.answered ? st.acc + '%' : '-'}</b><span>Accuracy</span></div>
        <div class="kpi"><b>${st.avgT ? Math.round(st.avgT) + 's' : '-'}</b><span>Sec / question</span></div></div></div>
    ${!isPro() ? `<a class="upsell" href="#/plans" style="margin-top:14px"><div class="grow"><b>Unlock the full GI surgery bank</b><div class="small muted">All questions, grand tests, notes and library</div></div><span class="btn accent sm">Upgrade</span></a>` : ''}
    <div id="installSlot"></div>
    <div class="sec-h"><h3>Study</h3></div>
    <div class="tiles">
      <a class="tile" href="#/practice"><div class="ic t1">${IC.qb}</div><b>Question bank</b><span>Topic-wise with explanations</span></a>
      <a class="tile" href="#/drill"><div class="ic t2">${IC.bolt}</div><b>Timed drill</b><span>${CONFIG.DRILL_SECONDS_PER_Q} s per question</span></a>
      <a class="tile" href="#/tests"><div class="ic t3">${IC.test}</div><b>Grand tests</b><span>NEET SS pattern, +4 / -1</span></a>
      <a class="tile" href="#/library"><div class="ic t4">${IC.lib}</div><b>Library</b><span>HPB tools and podcasts</span></a>
    </div>
    ${weak.length ? `<div class="sec-h"><h3>Work on these</h3></div><div class="list">${weak.map(([t, v]) => `<a class="item" href="#/practice/${esc(t)}"><div class="grow"><div class="t">${esc(topicName(t))}</div>
      <div class="s">${pct(v.c, v.n)}% correct over ${v.n} answers</div><div class="bar ${pct(v.c, v.n) < 50 ? 'bad' : 'warn'}"><i style="width:${pct(v.c, v.n)}%"></i></div></div><span class="chev">&rsaquo;</span></a>`).join('')}</div>` : ''}
    <div class="sec-h"><h3>Recent activity</h3><a href="#/history" class="small">All</a></div>
    <div class="list">${S.attempts.slice(0, 4).map(attemptItem).join('') || '<div class="empty-s small">Nothing yet - start with a topic in the question bank.</div>'}</div>
  </div>${tabs('home')}`;
  installCard($('#installSlot'));
};

function attemptItem(a) {
  const label = { practice: 'Practice', drill: 'Drill', mock: 'Test' }[a.mode] || a.mode;
  const avg = a.attempted ? a.time_s / Math.max(1, a.total) : 0;
  return `<div class="item"><span class="chip ${a.mode === 'mock' ? 'brand' : ''}">${label}</span><div class="grow"><div class="t" style="font-size:.88rem">${esc(a.title || '')}</div>
    <div class="s">${a.correct}/${a.total} correct${a.mode === 'mock' ? ` | score ${a.score}` : ''}${a.mode !== 'practice' && avg ? ` | <span class="speed ${speedClass(avg)}">${Math.round(avg)} s/q</span>` : ''} | ${fmtDate(a.created_at)}</div></div></div>`;
}

function installCard(slot) {
  if (!slot) return;
  const standalone = matchMedia('(display-mode: standalone)').matches || navigator.standalone;
  if (standalone) return;
  const ios = /iphone|ipad|ipod/i.test(navigator.userAgent);
  slot.innerHTML = `<div class="install" style="margin-top:14px"><div class="grow"><b class="small">Install TargetSS on your phone</b>
    <div class="tiny muted">${ios ? 'Tap Share, then "Add to Home Screen".' : 'Opens full-screen like an app, with its own icon.'}</div></div>
    ${ios ? '' : `<button class="btn sm primary ${window.__installEvt ? '' : 'hidden'}" id="installBtn">Install</button>`}</div>`;
  const b = $('#installBtn');
  if (b) b.onclick = async () => { const e = window.__installEvt; if (!e) return; e.prompt(); await e.userChoice; window.__installEvt = null; slot.innerHTML = ''; };
}

VIEWS.history = () => {
  app.innerHTML = top('My activity', '#/home') + `<div class="pg"><div class="list">${S.attempts.map(attemptItem).join('') || '<div class="empty-s">No attempts yet.</div>'}</div></div>${tabs('home')}`;
};

// ---------------------------------------------------------------- practice
VIEWS.practice = async (topicId) => {
  if (topicId) return startPractice(topicId);
  const st = stats();
  const sections = [...new Set(S.topics.map((t) => t.section))];
  app.innerHTML = top('Question bank') + `<div class="pg">
    <a class="item" href="#/bookmarks" style="margin-bottom:14px"><span style="color:var(--accent)">${IC.star}</span><div class="grow"><div class="t">Bookmarked questions</div><div class="s">${S.bookmarks.length} saved</div></div><span class="chev">&rsaquo;</span></a>
    ${sections.map((sec) => `<div class="sec-h"><h3>${esc(sec)}</h3></div><div class="list">${S.topics.filter((t) => t.section === sec).map((t) => {
      const c = S.counts[t.id] || { total: 0, free: 0 }; const avail = isPro() ? c.total : c.free;
      const mine = st.byTopic[t.id]; const done = mine ? mine.seen.size : 0;
      return `<a class="item" href="#/practice/${esc(t.id)}"><div class="grow"><div class="t">${esc(t.name)}</div>
        <div class="s">${done}/${c.total} done${mine ? ` | ${pct(mine.c, mine.n)}% correct` : ''}${!isPro() && c.total > c.free ? ` | ${c.free} free` : ''}</div>
        <div class="bar"><i style="width:${pct(done, c.total)}%"></i></div></div>${!avail ? '<span class="lock">&#128274;</span>' : '<span class="chev">&rsaquo;</span>'}</a>`;
    }).join('')}</div>`).join('')}
  </div>${tabs('practice')}`;
};

async function startPractice(topicId) {
  const qs = await api.questions({ topic_id: topicId });
  const c = S.counts[topicId] || { total: 0 };
  if (!qs.length) {
    app.innerHTML = top(esc(topicName(topicId)), '#/practice') + `<div class="pg"><div class="empty-s">${c.total ? 'These questions are part of TargetSS Pro.' : 'No questions in this topic yet.'}</div>
      ${c.total ? '<a class="btn primary block" href="#/plans">See plans</a>' : ''}</div>${tabs('practice')}`;
    return;
  }
  const done = new Set(S.attempts.flatMap((a) => (a.details || []).filter((d) => d.chosen).map((d) => d.q)));
  const order = [...qs.filter((q) => !done.has(q.id)), ...qs.filter((q) => done.has(q.id))];
  beginRunner(practiceRunner(order, topicId, c.total - qs.length));
}

function practiceRunner(qs, topicId, locked) {
  const r = { kind: 'practice', qs, i: 0, ans: {}, t0: Date.now(), times: {}, shownAt: Date.now(), title: topicName(topicId), ref: topicId, locked };
  r.render = () => {
    const q = r.qs[r.i]; const chosen = r.ans[q.id];
    const bm = S.bookmarks.includes(q.id);
    app.innerHTML = top(esc(r.title), '#/practice') + `<div class="pg full">
      <div class="qhead"><span>Question ${r.i + 1} of ${r.qs.length}</span>${q.is_free && !isPro() ? '<span class="chip free">FREE</span>' : ''}
        <span class="timer">${Object.keys(r.ans).length} answered</span></div>
      <div class="stem">${esc(q.stem)}${q.image_url ? `<img src="${esc(q.image_url)}" alt="">` : ''}</div>
      <div class="opts">${[1, 2, 3, 4].map((k) => {
        let cls = ''; if (chosen) cls = k === q.answer ? 'right' : k === chosen ? 'wrong' : '';
        return `<button class="opt ${cls}" data-k="${k}" ${chosen ? 'disabled' : ''}><span class="k">${L[k - 1]}</span><span>${esc(q['option_' + k])}</span></button>`;
      }).join('')}</div>
      ${chosen ? `<div class="verdict ${chosen === q.answer ? 'ok' : 'no'}">${chosen === q.answer ? 'Correct' : `Incorrect - answer is ${L[q.answer - 1]}`}</div>${renderExplanation(q.explanation)}` : ''}
      ${r.i === r.qs.length - 1 && r.locked > 0 && !isPro() ? `<a class="upsell" href="#/plans" style="margin-top:14px"><div class="grow"><b>${r.locked} more questions in this topic</b><div class="small muted">Unlock with TargetSS Pro</div></div></a>` : ''}
    </div>
    <div class="dock"><button class="icon-btn ${bm ? 'on' : ''}" id="bm" title="Bookmark">${IC.star}</button>
      <button class="btn" id="prev" ${r.i === 0 ? 'disabled' : ''}>Previous</button>
      ${r.i < r.qs.length - 1 ? '<button class="btn primary" id="next">Next</button>' : '<button class="btn primary" id="end">Finish</button>'}</div>`;
    $$('.opt').forEach((b) => b.onclick = () => {
      r.ans[q.id] = +b.dataset.k; r.times[q.id] = Math.round((Date.now() - r.shownAt) / 1000); r.render();
    });
    $('#prev').onclick = () => { r.i--; r.shownAt = Date.now(); r.render(); };
    const nx = $('#next'); if (nx) nx.onclick = () => { r.i++; r.shownAt = Date.now(); r.render(); window.scrollTo(0, 0); };
    const en = $('#end'); if (en) en.onclick = () => finishRunner(r);
    $('#bm').onclick = () => toggleBm(q.id).then(() => r.render());
  };
  r.onLeave = () => { if (Object.keys(r.ans).length) saveRun(r); };
  return r;
}

async function toggleBm(id) {
  const on = !S.bookmarks.includes(id);
  try { await api.toggleBookmark(id, on); S.bookmarks = on ? [...S.bookmarks, id] : S.bookmarks.filter((x) => x !== id); toast(on ? 'Bookmarked' : 'Removed'); } catch (x) { err(x); }
}

VIEWS.bookmarks = async () => {
  const qs = S.bookmarks.length ? await api.questions({ ids: S.bookmarks }) : [];
  if (!qs.length) { app.innerHTML = top('Bookmarks', '#/practice') + `<div class="pg"><div class="empty-s">Tap the star on any question to save it here.</div></div>${tabs('practice')}`; return; }
  const r = practiceRunner(qs, null, 0); r.title = 'Bookmarks'; r.ref = 'bookmarks';
  beginRunner(r);
};

// ---------------------------------------------------------------- drill
VIEWS.drill = () => {
  let pick = new Set(), n = 10;
  const draw = () => {
    app.innerHTML = top('Timed drill', '#/home') + `<div class="pg">
      <div class="card"><h3>${CONFIG.DRILL_SECONDS_PER_Q} seconds a question</h3><p class="small muted">Small practices, great gains. No explanations until you finish - like the exam. Your speed is shown per question: green at ${CONFIG.DRILL_SECONDS_PER_Q} s or less, amber up to 70 s, red beyond.</p></div>
      <div class="sec-h"><h3>Topics</h3><a href="#" id="allt" class="small">${pick.size === S.topics.length ? 'Clear' : 'Select all'}</a></div>
      <div class="chips">${S.topics.map((t) => `<button data-t="${esc(t.id)}" class="${pick.has(t.id) ? 'on' : ''}">${esc(t.name)}</button>`).join('')}</div>
      <div class="sec-h"><h3>Questions</h3></div>
      <div class="chips">${[10, 15, 20].map((x) => `<button data-n="${x}" class="${n === x ? 'on' : ''}">${x}</button>`).join('')}</div>
      <button class="btn primary block" id="go" style="margin-top:22px">Start drill</button>
      ${!isPro() ? '<p class="tiny muted" style="text-align:center;margin-top:8px">Free plan drills use the free questions only.</p>' : ''}
    </div>${tabs('home')}`;
    $$('[data-t]').forEach((b) => b.onclick = () => { pick.has(b.dataset.t) ? pick.delete(b.dataset.t) : pick.add(b.dataset.t); draw(); });
    $$('[data-n]').forEach((b) => b.onclick = () => { n = +b.dataset.n; draw(); });
    $('#allt').onclick = (e) => { e.preventDefault(); pick = pick.size === S.topics.length ? new Set() : new Set(S.topics.map((t) => t.id)); draw(); };
    $('#go').onclick = async () => {
      const ids = [...pick];
      const pool = await api.questions(ids.length ? { topic_ids: ids } : {});
      if (!pool.length) return toast('No questions available for these topics', 'err');
      const qs = pool.sort(() => Math.random() - 0.5).slice(0, n);
      beginRunner(timedRunner({ kind: 'drill', qs, title: `Drill: ${ids.length === 1 ? topicName(ids[0]) : ids.length ? ids.length + ' topics' : 'All topics'}`,
        ref: ids.join(','), sections: [{ from: 0, to: qs.length, secs: qs.length * CONFIG.DRILL_SECONDS_PER_Q }], marks: [1, 0] }));
    };
  };
  draw();
};

// ---------------------------------------------------------------- tests (mocks)
VIEWS.tests = async (id) => {
  if (id) return testIntro(id);
  const cat = await api.mockCatalog();
  const done = (mid) => S.attempts.filter((a) => a.mode === 'mock' && a.ref == mid);
  app.innerHTML = top('Grand tests') + `<div class="pg">
    <div class="card" style="margin-bottom:14px"><b>NEET SS pattern</b><p class="small muted" style="margin:4px 0 0">Time-bound sections - when a section's time ends it locks and the next opens. +4 for correct, -1 for wrong, 0 for unattempted.</p></div>
    <div class="list">${cat.map((m) => {
      const locked = !m.is_free && !isPro(); const prev = done(m.id);
      return `<a class="item" href="${locked ? '#/plans' : '#/tests/' + m.id}"><div class="grow"><div class="t">${esc(m.title)} ${m.is_free ? '<span class="chip free">FREE</span>' : ''}</div>
        <div class="s">${m.n_questions} questions | ${m.sections} section${m.sections > 1 ? 's' : ''} | ${m.sections * m.minutes_per_section} min${prev.length ? ` | best ${Math.max(...prev.map((a) => +a.score))}` : ''}</div></div>
        ${locked ? '<span class="lock">&#128274;</span>' : '<span class="chev">&rsaquo;</span>'}</a>`;
    }).join('') || '<div class="empty-s">No tests published yet.</div>'}</div>
    <div class="sec-h"><h3>Quick drill</h3></div><a class="item" href="#/drill"><span style="color:var(--warn)">${IC.bolt}</span><div class="grow"><div class="t">Build a timed drill</div><div class="s">Pick topics, 10-20 questions</div></div><span class="chev">&rsaquo;</span></a>
  </div>${tabs('tests')}`;
};

async function testIntro(id) {
  const m = await api.mock(id);
  if (!m) { location.hash = '#/plans'; return; }
  const saved = loadMockState(id);
  const n = m.questions.length, secs = Math.max(1, m.sections), per = Math.ceil(n / secs);
  app.innerHTML = top(esc(m.title), '#/tests') + `<div class="pg">
    <div class="card stack"><h3 style="margin:0">${esc(m.title)}</h3><p class="small muted" style="margin:0">${esc(m.description || '')}</p>
      <div class="mini-stats"><div><b>${n}</b><span>Questions</span></div><div><b>${secs}</b><span>Sections</span></div><div><b>${m.minutes_per_section}</b><span>Min / section</span></div><div><b>+${m.marks_correct}/${m.marks_wrong}</b><span>Marking</span></div></div>
      <ul class="small muted" style="margin:0;padding-left:1.1em"><li>Each section has about ${per} questions and its own ${m.minutes_per_section}-minute timer.</li>
        <li>You cannot go back to a section once it is submitted or its time ends.</li><li>Use <b>Mark for review</b> to flag questions; marked answers still count.</li>
        <li>If the app closes, the test resumes where you left off (the clock keeps running).</li></ul></div>
    <button class="btn primary block" id="go" style="margin-top:16px">${saved ? 'Resume test' : 'Start test'}</button>
    ${saved ? '<button class="btn block" id="restart" style="margin-top:8px">Start again</button>' : ''}
  </div>`;
  const start = (state) => {
    const sections = []; for (let s = 0; s < secs; s++) sections.push({ from: s * per, to: Math.min(n, (s + 1) * per), secs: m.minutes_per_section * 60 });
    beginRunner(timedRunner({ kind: 'mock', qs: m.questions, title: m.title, ref: String(m.id), sections: sections.filter((s) => s.to > s.from),
      marks: [+m.marks_correct, +m.marks_wrong], state }));
  };
  $('#go').onclick = () => start(saved);
  const rs = $('#restart'); if (rs) rs.onclick = () => { clearMockState(id); start(null); };
}

const MKEY = (id) => 'tss_mock_' + id;
function loadMockState(id) { try { return JSON.parse(localStorage.getItem(MKEY(id)) || 'null'); } catch { return null; } }
function saveMockState(r) { if (r.kind !== 'mock') return; try { localStorage.setItem(MKEY(r.ref), JSON.stringify({ ans: r.ans, mark: [...r.mark], seen: [...r.seen], times: r.times, sec: r.sec, i: r.i, secStart: r.secStart })); } catch {} }
function clearMockState(id) { try { localStorage.removeItem(MKEY(id)); } catch {} }

// ---------------------------------------------------------------- timed runner (drill + mock)
function timedRunner({ kind, qs, title, ref, sections, marks, state }) {
  const r = { kind, qs, title, ref, sections, marks, ans: {}, mark: new Set(), seen: new Set(), times: {}, sec: 0, i: 0, secStart: Date.now(), shownAt: Date.now(), showPal: false };
  if (state) Object.assign(r, { ans: state.ans, mark: new Set(state.mark), seen: new Set(state.seen), times: state.times, sec: state.sec, i: state.i, secStart: state.secStart });
  const cur = () => r.sections[r.sec];
  const left = () => cur().secs - (Date.now() - r.secStart) / 1000;
  const logTime = () => { const q = r.qs[r.i]; if (q) r.times[q.id] = (r.times[q.id] || 0) + (Date.now() - r.shownAt) / 1000; r.shownAt = Date.now(); };
  const go = (i) => { logTime(); r.i = i; r.showPal = false; r.render(); window.scrollTo(0, 0); };
  const nextSection = async (auto) => {
    logTime();
    if (r.sec >= r.sections.length - 1) return submit(auto);
    r.sec++; r.secStart = Date.now(); r.i = cur().from; r.shownAt = Date.now();
    toast(auto ? 'Time up - next section opened' : 'Section ' + (r.sec + 1) + ' started');
    saveMockState(r); r.render();
  };
  const submit = (auto) => { if (!auto) logTime(); stopTimer(); if (kind === 'mock') clearMockState(ref); finishRunner(r); };

  r.render = () => {
    // Skip sections whose time already ran out (e.g. resumed later)
    while (left() <= 0 && r.sec < r.sections.length - 1) { r.secStart += cur().secs * 1000; r.sec++; r.i = cur().from; }
    if (left() <= 0) return submit(true);
    const q = r.qs[r.i]; r.seen.add(q.id);
    const s = cur(); const multi = r.sections.length > 1;
    app.innerHTML = `<div class="top"><button class="back" id="quit" aria-label="Exit">&times;</button><h2 class="grow" style="font-size:.95rem">${esc(title)}</h2>
        <button class="btn sm" id="pal">Questions</button></div>
      <div class="pg full">
      ${multi ? `<div class="sec-tabs">${r.sections.map((x, k) => `<span class="${k === r.sec ? 'on' : k < r.sec ? 'done' : ''}">Section ${k + 1}</span>`).join('')}</div>` : ''}
      <div class="qhead"><span>Q ${r.i - s.from + 1} of ${s.to - s.from}${multi ? ` (section ${r.sec + 1})` : ''}</span><span class="timer" id="tm"></span></div>
      ${r.showPal ? paletteHtml() : `
      <div class="stem">${esc(q.stem)}${q.image_url ? `<img src="${esc(q.image_url)}" alt="">` : ''}</div>
      <div class="opts">${[1, 2, 3, 4].map((k) => `<button class="opt ${r.ans[q.id] === k ? 'sel' : ''}" data-k="${k}"><span class="k">${L[k - 1]}</span><span>${esc(q['option_' + k])}</span></button>`).join('')}</div>
      <div class="row" style="margin-top:12px"><button class="btn sm ${r.mark.has(q.id) ? 'accent' : ''}" id="mk">${r.mark.has(q.id) ? 'Marked for review' : 'Mark for review'}</button>
        ${r.ans[q.id] ? '<button class="btn sm ghost" id="clr">Clear answer</button>' : ''}</div>`}
      </div>
      <div class="dock"><button class="btn" id="prev" ${r.i <= s.from ? 'disabled' : ''}>Previous</button>
        ${r.i < s.to - 1 ? '<button class="btn primary" id="next">Save and next</button>'
          : `<button class="btn primary" id="endsec">${r.sec < r.sections.length - 1 ? 'Submit section' : 'Submit test'}</button>`}</div>`;
    const t = () => { const l = left(); const el = $('#tm'); if (el) { el.textContent = fmtTime(l); el.classList.toggle('low', l < 60); } if (l <= 0) { stopTimer(); nextSection(true); } };
    stopTimer(); t(); tick = setInterval(t, 1000);
    $$('.opt').forEach((b) => b.onclick = () => { r.ans[q.id] = +b.dataset.k; saveMockState(r); $$('.opt').forEach((x) => x.classList.toggle('sel', x === b)); if (!$('#clr')) r.render(); });
    const mk = $('#mk'); if (mk) mk.onclick = () => { r.mark.has(q.id) ? r.mark.delete(q.id) : r.mark.add(q.id); saveMockState(r); r.render(); };
    const cl = $('#clr'); if (cl) cl.onclick = () => { delete r.ans[q.id]; saveMockState(r); r.render(); };
    $('#prev').onclick = () => go(r.i - 1);
    const nx = $('#next'); if (nx) nx.onclick = () => { go(r.i + 1); saveMockState(r); };
    const es = $('#endsec'); if (es) es.onclick = async () => {
      const unans = r.qs.slice(s.from, s.to).filter((x) => !r.ans[x.id]).length;
      const last = r.sec >= r.sections.length - 1;
      if (await confirmBox(`${unans ? unans + ' question(s) unanswered. ' : ''}${last ? 'Submit the test now?' : 'Submit this section? You cannot come back to it.'}`, { ok: last ? 'Submit test' : 'Submit section' })) nextSection(false);
    };
    $('#pal').onclick = () => { r.showPal = !r.showPal; r.render(); };
    $('#quit').onclick = async () => {
      if (await confirmBox(kind === 'mock' ? 'Leave the test? Your answers are saved and the clock keeps running.' : 'Quit this drill? It will not be saved.', { ok: 'Leave', danger: true })) {
        r.onLeave = null; runner = null; stopTimer(); location.hash = kind === 'mock' ? '#/tests' : '#/home';
      }
    };
    $$('[data-go]').forEach((b) => b.onclick = () => go(+b.dataset.go));
  };
  function paletteHtml() {
    const s = cur();
    return `<div class="card"><div class="legend"><span><i style="background:#16A34A"></i>Answered</span><span><i style="background:#FEE2E2"></i>Not answered</span>
      <span><i style="background:#EDE9FE"></i>Marked</span><span><i style="background:#7C3AED"></i>Answered + marked</span><span><i></i>Not visited</span></div>
      <div class="palette">${r.qs.slice(s.from, s.to).map((x, k) => {
        const a = r.ans[x.id], mk = r.mark.has(x.id), sn = r.seen.has(x.id);
        const cls = a && mk ? 'ansmark' : a ? 'ans' : mk ? 'mark' : sn ? 'seen' : '';
        return `<button class="${cls} ${s.from + k === r.i ? 'cur' : ''}" data-go="${s.from + k}">${k + 1}</button>`;
      }).join('')}</div>
      <p class="small muted" style="margin:12px 0 0">${r.qs.slice(s.from, s.to).filter((x) => r.ans[x.id]).length} of ${s.to - s.from} answered in this section.</p></div>`;
  }
  r.onLeave = () => { stopTimer(); };
  return r;
}

// ---------------------------------------------------------------- runner lifecycle, results
function beginRunner(r) { runner = r; if (location.hash !== '#/run') location.hash = '#/run'; else r.render(); }
function leaveRunner() { const r = runner; runner = null; stopTimer(); if (r?.onLeave) r.onLeave(); }

function buildAttempt(r) {
  const details = r.qs.map((q) => ({ q: q.id, topic: q.topic_id, chosen: r.ans[q.id] || 0, correct: r.ans[q.id] === q.answer, t: Math.round(r.times[q.id] || 0) }));
  const attempted = details.filter((d) => d.chosen).length, correct = details.filter((d) => d.correct).length;
  const wrong = attempted - correct;
  const [mc, mw] = r.marks || [1, 0];
  const total = r.kind === 'practice' ? attempted : r.qs.length;
  return { mode: r.kind, ref: String(r.ref || ''), title: r.title, total, attempted, correct,
    score: r.kind === 'mock' ? correct * mc + wrong * mw : correct,
    time_s: Math.round(Object.values(r.times).reduce((a, b) => a + b, 0)),
    details: r.kind === 'practice' ? details.filter((d) => d.chosen) : details };
}
async function saveRun(r) {
  const a = buildAttempt(r);
  if (!a.attempted && r.kind === 'practice') return a;
  try { await api.saveAttempt(a); S.attempts = await api.attempts(); } catch (x) { err(x); }
  return a;
}

async function finishRunner(r) {
  runner = null; stopTimer();
  const a = await saveRun(r);
  if (r.kind === 'practice') { toast(`Saved: ${a.correct}/${a.attempted} correct`); location.hash = r.ref === 'bookmarks' ? '#/practice' : '#/practice'; return; }
  showResult(r, a);
}

function showResult(r, a) {
  const n = r.qs.length, wrong = a.attempted - a.correct, unatt = n - a.attempted;
  const max = r.kind === 'mock' ? n * r.marks[0] : n;
  const avg = n ? a.time_s / n : 0;
  const byT = {};
  a.details.forEach((d) => { const t = (byT[d.topic] ??= { n: 0, c: 0 }); t.n++; if (d.correct) t.c++; });
  let filter = 'all';
  const draw = () => {
    const list = r.qs.map((q, k) => ({ q, d: a.details[k] })).filter(({ d }) => filter === 'all' || (filter === 'wrong' ? d.chosen && !d.correct : filter === 'skip' ? !d.chosen : d.correct));
    app.innerHTML = top('Result', r.kind === 'mock' ? '#/tests' : '#/home') + `<div class="pg">
      <div class="card" style="text-align:center"><div class="small muted">${esc(r.title)}</div>
        <div class="score-ring" style="--p:${Math.max(0, pct(a.score, max))}"><div><div><b>${a.score}</b><span class="small muted">of ${max}</span></div></div></div>
        <div class="mini-stats"><div><b class="good">${a.correct}</b><span>Correct</span></div><div><b class="bad">${wrong}</b><span>Wrong</span></div>
          <div><b>${unatt}</b><span>Skipped</span></div><div><b class="speed ${speedClass(avg)}">${Math.round(avg)}s</b><span>Per question</span></div></div>
        <p class="small muted" style="margin:12px 0 0">Accuracy ${pct(a.correct, a.attempted)}% of attempted | total time ${fmtTime(a.time_s)}${r.kind === 'mock' && r.marks[1] ? ` | negative marks ${wrong * r.marks[1]}` : ''}</p></div>
      <div class="sec-h"><h3>By topic</h3></div>
      <div class="card">${Object.entries(byT).map(([t, v]) => `<div style="margin-bottom:10px"><div class="row small"><b class="grow">${esc(topicName(t))}</b><span>${v.c}/${v.n}</span></div>
        <div class="bar ${pct(v.c, v.n) < 50 ? 'bad' : pct(v.c, v.n) < 70 ? 'warn' : ''}"><i style="width:${pct(v.c, v.n)}%"></i></div></div>`).join('')}</div>
      <div class="sec-h"><h3>Review</h3></div>
      <div class="chips" style="margin-bottom:12px">${[['all', 'All'], ['wrong', 'Wrong'], ['skip', 'Skipped'], ['right', 'Correct']].map(([k, l]) => `<button data-f="${k}" class="${filter === k ? 'on' : ''}">${l}</button>`).join('')}</div>
      ${list.map(({ q, d }) => `<details class="rev"><summary><span class="dot ${d.chosen ? (d.correct ? 'ok' : 'no') : 'na'}"></span>
        <div class="grow small"><b>Q${r.qs.indexOf(q) + 1}.</b> ${esc(q.stem.slice(0, 110))}...<div class="tiny muted">${d.chosen ? `You: ${L[d.chosen - 1]} | ` : 'Skipped | '}Answer: ${L[q.answer - 1]} | ${d.t}s</div></div></summary>
        <div class="body"><div class="stem" style="font-size:.92rem">${esc(q.stem)}${q.image_url ? `<img src="${esc(q.image_url)}" alt="">` : ''}</div>
        <div class="opts" style="margin-bottom:12px">${[1, 2, 3, 4].map((k) => `<div class="opt ${k === q.answer ? 'right' : k === d.chosen ? 'wrong' : ''}"><span class="k">${L[k - 1]}</span><span>${esc(q['option_' + k])}</span></div>`).join('')}</div>
        ${renderExplanation(q.explanation)}</div></details>`).join('') || '<div class="empty-s small">Nothing here.</div>'}
      <a class="btn primary block" href="${r.kind === 'mock' ? '#/tests' : '#/drill'}" style="margin-top:14px">${r.kind === 'mock' ? 'Back to tests' : 'Another drill'}</a>
    </div>${tabs(r.kind === 'mock' ? 'tests' : 'home')}`;
    $$('[data-f]').forEach((b) => b.onclick = () => { filter = b.dataset.f; draw(); });
  };
  history.replaceState(null, '', '#/result');
  draw();
}
VIEWS.result = () => { location.hash = '#/home'; };

// ---------------------------------------------------------------- notes, library
VIEWS.notes = async () => {
  const cat = await api.notesCatalog();
  const groups = S.topics.map((t) => ({ t, list: cat.filter((n) => n.topic_id === t.id) })).filter((g) => g.list.length);
  app.innerHTML = top('High-yield notes') + `<div class="pg">${groups.map(({ t, list }) => `<div class="sec-h"><h3>${esc(t.name)}</h3></div><div class="list">
    ${list.map((n) => { const locked = !n.is_free && !isPro(); return `<a class="item" href="${locked ? '#/plans' : '#/note/' + n.id}"><div class="grow"><div class="t">${esc(n.title)}</div>
      <div class="s">${n.is_free ? 'Free' : 'Pro'}</div></div>${locked ? '<span class="lock">&#128274;</span>' : '<span class="chev">&rsaquo;</span>'}</a>`; }).join('')}</div>`).join('')
    || '<div class="empty-s">Notes are on the way.</div>'}
    <div class="sec-h"><h3>More</h3></div><a class="item" href="#/library"><span style="color:#BE185D">${IC.lib}</span><div class="grow"><div class="t">Library</div><div class="s">HPB tools, podcasts and videos</div></div><span class="chev">&rsaquo;</span></a>
  </div>${tabs('notes')}`;
};

VIEWS.note = async (id) => {
  const n = await api.note(id);
  if (!n) { location.hash = '#/plans'; return; }
  app.innerHTML = top(esc(topicName(n.topic_id)), '#/notes') + `<div class="pg"><h1 style="font-size:1.35rem">${esc(n.title)}</h1><div class="note-body">${n.body_html}</div></div>${tabs('notes')}`;
};

VIEWS.library = async () => {
  const items = await api.library();
  const kinds = { tool: 'Interactive tool', podcast: 'Podcast', video: 'Video', link: 'Link' };
  app.innerHTML = top('Library', '#/home') + `<div class="pg"><div class="list">${items.map((i) => `<a class="item" href="${esc(i.url)}" target="_blank" rel="noopener">
      <span class="chip brand">${esc(kinds[i.kind] || i.kind)}</span><div class="grow"><div class="t">${esc(i.title)}</div><div class="s">${esc(i.description || topicName(i.topic_id) || '')}</div></div><span class="chev">&nearr;</span></a>`).join('')
    || `<div class="empty-s">${isPro() ? 'The library is being filled - check back soon.' : 'Library tools and podcasts are part of TargetSS Pro.'}</div>${!isPro() ? '<a class="btn primary block" href="#/plans">See plans</a>' : ''}`}</div></div>${tabs('home')}`;
};

// ---------------------------------------------------------------- plans and account
VIEWS.plans = async () => {
  const plans = await api.plans();
  const best = plans.length > 1 ? plans[plans.length - 1].id : '';
  app.innerHTML = top('TargetSS Pro', '#/home') + `<div class="pg">
    ${S.sub ? `<div class="card" style="margin-bottom:14px;border-color:#86D39A;background:#F0FDF4"><b>You are on ${esc(S.sub.plans?.name || 'Pro')}</b><div class="small muted">Valid till ${fmtDate(S.sub.ends_at)}. Buying again extends it.</div></div>` : ''}
    <p class="muted small">Full GI surgery question bank with IDR explanations, unlimited drills, every grand test, all notes and the library.</p>
    <div class="stack">${plans.map((p) => `<div class="plan ${p.id === best ? 'best' : ''}">${p.id === best ? '<span class="badge">BEST VALUE</span>' : ''}
      <div class="row"><b class="grow">${esc(p.name)}</b><span class="small muted">${p.duration_days} days</span></div>
      <div class="price">${inr(p.price_inr)}</div><ul>${String(p.features || '').split(' | ').filter(Boolean).map((f) => `<li>${esc(f)}</li>`).join('')}</ul>
      <button class="btn ${p.id === best ? 'primary' : ''} block" data-buy="${esc(p.id)}">Choose ${esc(p.name)}</button></div>`).join('')}</div>
    <p class="tiny muted" style="text-align:center;margin-top:14px">${api.mode === 'demo' ? 'Demo mode: no payment is taken.' : 'Secure payment by Razorpay - UPI, cards, net banking.'}</p>
  </div>${tabs('account')}`;
  $$('[data-buy]').forEach((b) => b.onclick = async () => {
    const p = plans.find((x) => x.id === b.dataset.buy); b.disabled = true; b.textContent = 'Opening payment...';
    try {
      await api.checkout(p, { name: S.session.profile.full_name, email: S.session.user.email, phone: S.session.profile.phone });
      await refresh(); toast('Payment successful - Pro unlocked'); location.hash = '#/home';
    } catch (x) { err(x); b.disabled = false; b.textContent = 'Choose ' + p.name; }
  });
};

VIEWS.account = () => {
  const p = S.session.profile;
  app.innerHTML = top('My account') + `<div class="pg">
    <div class="card" style="margin-bottom:14px"><div class="row"><div class="grow"><b>${esc(p.full_name || 'Student')}</b><div class="small muted">${esc(S.session.user.email)}</div></div>
      ${S.sub ? '<span class="chip pro">PRO</span>' : '<span class="chip">FREE</span>'}</div>
      <div class="small" style="margin-top:10px">${S.sub ? `${esc(S.sub.plans?.name || 'Pro')} - valid till <b>${fmtDate(S.sub.ends_at)}</b>` : 'Free plan'}</div>
      <a class="btn ${S.sub ? '' : 'accent'} block" href="#/plans" style="margin-top:12px">${S.sub ? 'Extend plan' : 'Upgrade to Pro'}</a></div>
    <div id="installSlot"></div>
    <form id="pf" class="card stack" style="margin-top:14px"><h3 style="margin:0">Profile</h3>
      <label class="f">Full name<input name="full_name" value="${esc(p.full_name || '')}"></label>
      <label class="f">Mobile<input name="phone" type="tel" value="${esc(p.phone || '')}"></label>
      <label class="f">MS / DNB college<input name="college" value="${esc(p.college || '')}"></label>
      <label class="f">Target NEET SS year<input name="target_year" type="number" min="2025" max="2035" value="${esc(p.target_year || '')}"></label>
      <button class="btn primary">Save</button></form>
    <div class="list" style="margin-top:14px">
      <a class="item" href="#/history"><div class="grow"><div class="t">My activity</div><div class="s">${S.attempts.length} sessions</div></div><span class="chev">&rsaquo;</span></a>
      <a class="item" href="#/bookmarks"><div class="grow"><div class="t">Bookmarks</div><div class="s">${S.bookmarks.length} saved</div></div><span class="chev">&rsaquo;</span></a>
      ${CONFIG.SUPPORT_WHATSAPP ? `<a class="item" href="https://wa.me/${esc(CONFIG.SUPPORT_WHATSAPP)}" target="_blank" rel="noopener"><div class="grow"><div class="t">WhatsApp support</div></div><span class="chev">&nearr;</span></a>` : ''}
      ${CONFIG.SUPPORT_EMAIL ? `<a class="item" href="mailto:${esc(CONFIG.SUPPORT_EMAIL)}"><div class="grow"><div class="t">Email support</div><div class="s">${esc(CONFIG.SUPPORT_EMAIL)}</div></div><span class="chev">&rsaquo;</span></a>` : ''}
    </div>
    <button class="btn danger block" id="so" style="margin-top:16px">Sign out</button>
    ${legalFooter()}
  </div>${tabs('account')}`;
  installCard($('#installSlot'));
  $('#pf').onsubmit = async (e) => {
    e.preventDefault(); const d = Object.fromEntries(new FormData(e.target)); d.target_year = d.target_year ? +d.target_year : null;
    try { await api.updateProfile(d); await refresh(); toast('Saved'); } catch (x) { err(x); }
  };
  $('#so').onclick = async () => { if (await confirmBox('Sign out of TargetSS?', { ok: 'Sign out' })) { await api.signOut(); S.session = null; location.hash = ''; route(); } };
};

boot();
