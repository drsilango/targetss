// TargetSS data layer. One interface, two backends:
//   live  - Supabase (auth, Postgres with row-level security, edge functions for Razorpay)
//   demo  - localStorage in this browser, seeded with the starter content
import { CONFIG, IS_DEMO } from './config.js';

const TABLES = ['topics', 'questions', 'mocks', 'notes', 'library_items', 'plans'];

function loadScript(src) {
  return new Promise((res, rej) => {
    if (document.querySelector(`script[src="${src}"]`)) return res();
    const s = document.createElement('script');
    s.src = src; s.onload = res; s.onerror = () => rej(new Error('Could not load ' + src));
    document.head.appendChild(s);
  });
}

// =====================================================================
// LIVE (Supabase)
// =====================================================================
async function makeLive() {
  await loadScript('https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/dist/umd/supabase.min.js');
  const sb = window.supabase.createClient(CONFIG.SUPABASE_URL, CONFIG.SUPABASE_ANON_KEY, {
    auth: { persistSession: true, autoRefreshToken: true },
  });
  const must = ({ data, error }) => { if (error) throw new Error(error.message); return data; };
  const uid = async () => (await sb.auth.getUser()).data.user?.id;

  const api = {
    mode: 'live', sb,
    async session() {
      const { data: { session } } = await sb.auth.getSession();
      if (!session) return null;
      const profile = (await sb.from('profiles').select('*').eq('id', session.user.id).maybeSingle()).data;
      return { user: { id: session.user.id, email: session.user.email }, profile: profile || {} };
    },
    onAuth(cb) { sb.auth.onAuthStateChange(() => cb()); },
    async signUp({ email, password, full_name, phone }) {
      must(await sb.auth.signUp({ email, password, options: { data: { full_name, phone },
        emailRedirectTo: location.href.split('#')[0] } }));
    },
    async signIn({ email, password }) { must(await sb.auth.signInWithPassword({ email, password })); },
    async signOut() { await sb.auth.signOut(); },
    async resetPassword(email) {
      must(await sb.auth.resetPasswordForEmail(email, { redirectTo: location.href.split('#')[0] }));
    },
    async updateProfile(patch) {
      const { full_name, phone, college, target_year } = patch;
      must(await sb.from('profiles').update({ full_name, phone, college, target_year }).eq('id', await uid()));
    },

    async topics() { return must(await sb.from('topics').select('*').order('sort')); },
    async topicCounts() {
      const rows = must(await sb.rpc('topic_counts'));
      return Object.fromEntries(rows.map((r) => [r.topic_id, { total: +r.total, free: +r.free }]));
    },
    async questions({ topic_id, topic_ids, ids } = {}) {
      let qy = sb.from('questions').select('*').eq('active', true).order('id');
      if (topic_id) qy = qy.eq('topic_id', topic_id);
      if (topic_ids?.length) qy = qy.in('topic_id', topic_ids);
      if (ids?.length) qy = qy.in('id', ids);
      return must(await qy);
    },
    async notes() { return must(await sb.from('notes').select('id,topic_id,title,is_free,sort').eq('published', true).order('sort')); },
    async note(id) { return must(await sb.from('notes').select('*').eq('id', id).maybeSingle()); },
    async notesCatalog() { return must(await sb.rpc('notes_catalog')); },  // titles incl. locked ones
    async library() { return must(await sb.from('library_items').select('*').order('sort')); },
    async mockCatalog() { return must(await sb.rpc('mock_catalog')); },
    async mock(id) {
      const m = must(await sb.from('mocks').select('*').eq('id', id).maybeSingle());
      if (!m) return null;
      const qs = await api.questions({ ids: m.question_ids });
      const byId = Object.fromEntries(qs.map((q) => [q.id, q]));
      m.questions = m.question_ids.map((i) => byId[i]).filter(Boolean);
      return m;
    },
    async plans() { return must(await sb.from('plans').select('*').eq('active', true).order('sort')); },
    async mySubscription() {
      const id = await uid(); if (!id) return null;
      const rows = must(await sb.from('subscriptions').select('*, plans(name)').eq('user_id', id)
        .gt('ends_at', new Date().toISOString()).order('ends_at', { ascending: false }).limit(1));
      return rows[0] || null;
    },
    async saveAttempt(a) { must(await sb.from('attempts').insert({ ...a, user_id: await uid() })); },
    async attempts(limit = 200) {
      return must(await sb.from('attempts').select('*').eq('user_id', await uid())
        .order('created_at', { ascending: false }).limit(limit));
    },
    async bookmarks() { return must(await sb.from('bookmarks').select('question_id')).map((r) => r.question_id); },
    async toggleBookmark(qid, on) {
      const user_id = await uid();
      if (on) must(await sb.from('bookmarks').upsert({ user_id, question_id: qid }));
      else must(await sb.from('bookmarks').delete().eq('user_id', user_id).eq('question_id', qid));
    },

    // Razorpay checkout through the two edge functions
    async checkout(plan, { name, email, phone } = {}) {
      await loadScript('https://checkout.razorpay.com/v1/checkout.js');
      const { data: order, error } = await sb.functions.invoke('create-order', { body: { plan_id: plan.id } });
      if (error || order?.error) throw new Error(order?.error || error.message);
      return new Promise((resolve, reject) => {
        const rzp = new window.Razorpay({
          key: order.key_id, order_id: order.order_id, amount: order.amount, currency: 'INR',
          name: CONFIG.APP_NAME, description: plan.name + ' plan',
          prefill: { name, email: email || order.email, contact: phone },
          theme: { color: '#0F766E' },
          handler: async (resp) => {
            const { data, error } = await sb.functions.invoke('verify-payment', { body: resp });
            if (error || data?.error) reject(new Error(data?.error || error.message)); else resolve(data);
          },
          modal: { ondismiss: () => reject(new Error('Payment cancelled')) },
        });
        rzp.open();
      });
    },

    // ----- admin -----
    async isAdmin() { const s = await api.session(); return !!s?.profile?.is_admin; },
    admin: {
      async list(table, { order = 'id', asc = true } = {}) {
        return must(await sb.from(table).select('*').order(order, { ascending: asc }));
      },
      async upsert(table, rows) {
        const arr = Array.isArray(rows) ? rows : [rows];
        const clean = arr.map((r) => { const c = { ...r }; if (c.id === '' || c.id == null) delete c.id; delete c.questions; return c; });
        return must(await sb.from(table).upsert(clean).select());
      },
      async insert(table, rows) {
        const arr = (Array.isArray(rows) ? rows : [rows]).map((r) => { const c = { ...r }; delete c.id; return c; });
        return must(await sb.from(table).insert(arr).select());
      },
      async remove(table, id) { must(await sb.from(table).delete().eq('id', id)); },
      async users() {
        const profiles = must(await sb.from('profiles').select('*').order('created_at', { ascending: false }));
        const subs = must(await sb.from('subscriptions').select('*').order('ends_at', { ascending: false }));
        return mergeUsers(profiles, subs);
      },
      async payments() {
        const subs = must(await sb.from('subscriptions').select('*').order('created_at', { ascending: false }));
        const profiles = must(await sb.from('profiles').select('id,email,full_name'));
        const byId = Object.fromEntries(profiles.map((p) => [p.id, p]));
        return subs.map((s) => ({ ...s, email: byId[s.user_id]?.email, full_name: byId[s.user_id]?.full_name }));
      },
      async grant(user_id, plan_id, days) {
        const start = new Date(), end = new Date(Date.now() + days * 86400000);
        must(await sb.from('subscriptions').insert({ user_id, plan_id, starts_at: start.toISOString(),
          ends_at: end.toISOString(), amount_inr: 0, source: 'admin' }));
      },
      async revoke(user_id) {
        must(await sb.from('subscriptions').update({ ends_at: new Date().toISOString() })
          .eq('user_id', user_id).gt('ends_at', new Date().toISOString()));
      },
      async attempts() { return must(await sb.from('attempts').select('user_id,mode,total,correct,time_s,created_at').order('created_at', { ascending: false }).limit(2000)); },
      async setAdmin(user_id, on) { must(await sb.rpc('set_admin', { target: user_id, make_admin: !!on })); },
    },
  };
  return api;
}

function mergeUsers(profiles, subs) {
  const now = Date.now();
  return profiles.map((p) => {
    const mine = subs.filter((s) => s.user_id === p.id);
    const active = mine.find((s) => new Date(s.starts_at) <= now && new Date(s.ends_at) > now);
    return { ...p, subscription: active || null, paid_total: mine.reduce((a, s) => a + (s.amount_inr || 0), 0) };
  });
}

// =====================================================================
// DEMO (localStorage)
// =====================================================================
const KEY = 'tss_demo_v1';
const SKEY = 'tss_demo_session';

async function makeDemo() {
  const SEED = await import('./seed.js');   // loaded only in demo mode
  const store = {
    get() {
      let db = null;
      try { db = JSON.parse(localStorage.getItem(KEY) || 'null'); } catch { db = null; }
      if (!db) db = store.fresh();
      return db;
    },
    fresh() {
      return {
        topics: structuredClone(SEED.TOPICS), plans: structuredClone(SEED.PLANS),
        questions: SEED.QUESTIONS.map((q) => ({ active: true, image_url: '', source: '', ...q })),
        notes: structuredClone(SEED.NOTES), library_items: structuredClone(SEED.LIBRARY),
        mocks: structuredClone(SEED.MOCKS),
        users: [{ id: 'u-admin', email: 'admin@targetss.in', password: 'admin123', full_name: 'TargetSS Admin',
                  phone: '', college: '', target_year: null, is_admin: true, created_at: new Date().toISOString() }],
        subscriptions: [], attempts: [], bookmarks: [],
      };
    },
    save(db) { try { localStorage.setItem(KEY, JSON.stringify(db)); } catch (e) { console.warn(e); } },
  };
  let mem = null;
  const db = () => (mem = store.get());
  const commit = () => store.save(mem);
  const listeners = [];
  const sid = () => { try { return localStorage.getItem(SKEY); } catch { return null; } };
  const me = () => db().users.find((u) => u.id === sid()) || null;
  const nextId = (arr) => arr.reduce((m, r) => Math.max(m, +r.id || 0), 0) + 1;
  const hasSub = (u) => !!u && db().subscriptions.some((s) => s.user_id === u.id && new Date(s.starts_at) <= Date.now() && new Date(s.ends_at) > Date.now());
  const canSee = (row, u) => u && (u.is_admin || row.is_free || hasSub(u));
  const delay = (v) => new Promise((r) => setTimeout(() => r(v), 60));
  const notify = () => listeners.forEach((f) => f());

  const api = {
    mode: 'demo',
    reset() { localStorage.removeItem(KEY); localStorage.removeItem(SKEY); location.reload(); },
    async session() {
      const u = me(); if (!u) return null;
      const { password, ...profile } = u;
      return delay({ user: { id: u.id, email: u.email }, profile });
    },
    onAuth(cb) { listeners.push(cb); },
    async signUp({ email, password, full_name, phone }) {
      const d = db(); email = (email || '').trim().toLowerCase();
      if (!email || !password) throw new Error('Email and password are required.');
      if (password.length < 6) throw new Error('Password must be at least 6 characters.');
      if (d.users.some((u) => u.email === email)) throw new Error('An account with this email already exists.');
      const u = { id: 'u-' + Math.random().toString(36).slice(2, 10), email, password, full_name: full_name || '',
        phone: phone || '', college: '', target_year: null, is_admin: false, created_at: new Date().toISOString() };
      d.users.push(u); commit(); localStorage.setItem(SKEY, u.id); notify();
    },
    async signIn({ email, password }) {
      const u = db().users.find((x) => x.email === (email || '').trim().toLowerCase() && x.password === password);
      if (!u) throw new Error('Wrong email or password.');
      localStorage.setItem(SKEY, u.id); notify();
    },
    async signOut() { localStorage.removeItem(SKEY); notify(); },
    async resetPassword() { throw new Error('Password reset emails work once Supabase is connected.'); },
    async updateProfile(patch) {
      const u = me(); if (!u) return;
      ['full_name', 'phone', 'college', 'target_year'].forEach((k) => { if (k in patch) u[k] = patch[k]; });
      commit();
    },

    async topics() { return delay([...db().topics].sort((a, b) => a.sort - b.sort)); },
    async topicCounts() {
      const out = {};
      db().questions.filter((q) => q.active !== false).forEach((q) => {
        out[q.topic_id] ??= { total: 0, free: 0 }; out[q.topic_id].total++; if (q.is_free) out[q.topic_id].free++;
      });
      return delay(out);
    },
    async questions({ topic_id, topic_ids, ids } = {}) {
      const u = me();
      return delay(db().questions.filter((q) => q.active !== false && canSee(q, u)
        && (!topic_id || q.topic_id === topic_id) && (!topic_ids?.length || topic_ids.includes(q.topic_id))
        && (!ids?.length || ids.includes(q.id))).sort((a, b) => a.id - b.id));
    },
    async notes() { const u = me(); return delay(db().notes.filter((n) => n.published !== false && canSee(n, u)).sort((a, b) => a.sort - b.sort)); },
    async notesCatalog() { return delay(db().notes.filter((n) => n.published !== false).map(({ body_html, ...n }) => n)); },
    async note(id) { const u = me(); const n = db().notes.find((x) => x.id == id); return delay(n && canSee(n, u) ? n : null); },
    async library() { const u = me(); return delay(db().library_items.filter((l) => canSee(l, u)).sort((a, b) => a.sort - b.sort)); },
    async mockCatalog() {
      return delay(db().mocks.filter((m) => m.published).sort((a, b) => b.id - a.id).map((m) => ({
        id: m.id, title: m.title, description: m.description, sections: m.sections,
        minutes_per_section: m.minutes_per_section, n_questions: m.question_ids.length, is_free: m.is_free })));
    },
    async mock(id) {
      const u = me(); const m = db().mocks.find((x) => x.id == id);
      if (!m || !canSee(m, u)) return null;
      const byId = Object.fromEntries(db().questions.map((q) => [q.id, q]));
      return delay({ ...m, questions: m.question_ids.map((i) => byId[i]).filter(Boolean) });
    },
    async plans() { return delay(db().plans.filter((p) => p.active).sort((a, b) => a.sort - b.sort)); },
    async mySubscription() {
      const u = me(); if (!u) return null;
      const s = db().subscriptions.filter((x) => x.user_id === u.id && new Date(x.ends_at) > Date.now())
        .sort((a, b) => new Date(b.ends_at) - new Date(a.ends_at))[0];
      if (!s) return null;
      return delay({ ...s, plans: { name: db().plans.find((p) => p.id === s.plan_id)?.name } });
    },
    async saveAttempt(a) {
      const u = me(); if (!u) return;
      db().attempts.push({ id: 'a-' + Date.now(), user_id: u.id, created_at: new Date().toISOString(), ...a }); commit();
    },
    async attempts(limit = 200) {
      const u = me(); if (!u) return [];
      return delay(db().attempts.filter((a) => a.user_id === u.id).sort((a, b) => new Date(b.created_at) - new Date(a.created_at)).slice(0, limit));
    },
    async bookmarks() { const u = me(); return delay(db().bookmarks.filter((b) => b.user_id === u?.id).map((b) => b.question_id)); },
    async toggleBookmark(qid, on) {
      const u = me(); const d = db();
      d.bookmarks = d.bookmarks.filter((b) => !(b.user_id === u.id && b.question_id === qid));
      if (on) d.bookmarks.push({ user_id: u.id, question_id: qid });
      commit();
    },
    async checkout(plan) {
      // Demo: no money moves. Simulates a successful Razorpay payment.
      const u = me(); const d = db();
      const cur = d.subscriptions.filter((s) => s.user_id === u.id && new Date(s.ends_at) > Date.now())
        .sort((a, b) => new Date(b.ends_at) - new Date(a.ends_at))[0];
      const start = cur ? new Date(cur.ends_at) : new Date();
      const end = new Date(start.getTime() + plan.duration_days * 86400000);
      d.subscriptions.push({ id: 's-' + Date.now(), user_id: u.id, plan_id: plan.id, starts_at: start.toISOString(),
        ends_at: end.toISOString(), amount_inr: plan.price_inr, razorpay_payment_id: 'demo_' + Date.now(),
        source: 'razorpay', created_at: new Date().toISOString() });
      commit();
      return delay({ ok: true, ends_at: end.toISOString() });
    },

    async isAdmin() { return !!me()?.is_admin; },
    admin: {
      async list(table, { order = 'id', asc = true } = {}) {
        const rows = [...(db()[table] || [])];
        rows.sort((a, b) => (a[order] > b[order] ? 1 : a[order] < b[order] ? -1 : 0) * (asc ? 1 : -1));
        return delay(structuredClone(rows));
      },
      async upsert(table, rows) {
        const d = db(); const arr = Array.isArray(rows) ? rows : [rows]; const out = [];
        for (const r0 of arr) {
          const r = { ...r0 }; delete r.questions;
          const textKey = table === 'topics' || table === 'plans';
          if (!textKey && (r.id === '' || r.id == null)) r.id = nextId(d[table]);
          const i = d[table].findIndex((x) => x.id == r.id);
          if (i >= 0) d[table][i] = { ...d[table][i], ...r }; else d[table].push(r);
          out.push(r);
        }
        commit(); return delay(out);
      },
      async insert(table, rows) {
        return api.admin.upsert(table, (Array.isArray(rows) ? rows : [rows]).map((r) => ({ ...r, id: null })));
      },
      async remove(table, id) { const d = db(); d[table] = d[table].filter((x) => x.id != id); commit(); },
      async users() {
        const d = db();
        return delay(mergeUsers(d.users.map(({ password, ...u }) => u).sort((a, b) => b.created_at.localeCompare(a.created_at)), d.subscriptions));
      },
      async payments() {
        const d = db();
        return delay(d.subscriptions.map((s) => { const u = d.users.find((x) => x.id === s.user_id) || {};
          return { ...s, email: u.email, full_name: u.full_name }; }).sort((a, b) => b.created_at.localeCompare(a.created_at)));
      },
      async grant(user_id, plan_id, days) {
        db().subscriptions.push({ id: 's-' + Date.now(), user_id, plan_id, starts_at: new Date().toISOString(),
          ends_at: new Date(Date.now() + days * 86400000).toISOString(), amount_inr: 0, source: 'admin',
          created_at: new Date().toISOString() }); commit();
      },
      async revoke(user_id) {
        db().subscriptions.forEach((s) => { if (s.user_id === user_id && new Date(s.ends_at) > Date.now()) s.ends_at = new Date().toISOString(); });
        commit();
      },
      async attempts() { return delay(structuredClone(db().attempts)); },
      async setAdmin(user_id, on) { const u = db().users.find((x) => x.id === user_id); if (u) { u.is_admin = !!on; commit(); } },
    },
  };
  return api;
}

let _api = null;
export async function getApi() {
  if (_api) return _api;
  _api = IS_DEMO ? await makeDemo() : await makeLive();
  return _api;
}
export { TABLES };
