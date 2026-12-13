// Small shared UI pieces: logo, modal, confirm box
import { esc } from './render.js';
import { CONFIG, IS_DEMO } from './config.js';

export const LOGO_SVG = `<svg viewBox="0 0 24 24" fill="none" aria-hidden="true">
  <circle cx="12" cy="12" r="9" stroke="#fff" stroke-width="2"/>
  <circle cx="12" cy="12" r="5" stroke="#fff" stroke-width="2"/>
  <circle cx="12" cy="12" r="1.6" fill="#FBBF24"/>
  <path d="M15.5 8.5 21 3M18 3h3v3" stroke="#FBBF24" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>`;

export const logo = (sub = '') => `<div class="logo"><div class="mark">${LOGO_SVG}</div>
  <div><div class="word">Target<span>SS</span></div>${sub ? `<div class="tiny faint" style="font-weight:600;margin-top:-2px">${esc(sub)}</div>` : ''}</div></div>`;

export const demoBanner = () => IS_DEMO
  ? `<div class="demo-banner"><b>Demo mode</b> - data is saved only in this browser. Connect Supabase in <code>shared/config.js</code> to go live.</div>` : '';

export function modal(html, { wide = false, onClose } = {}) {
  const wrap = document.createElement('div');
  wrap.className = 'modal-bg';
  wrap.innerHTML = `<div class="modal ${wide ? 'wide' : ''}" role="dialog">${html}</div>`;
  const onKey = (e) => { if (e.key === 'Escape' && wrap.isConnected && wrap === document.querySelector('.modal-bg:last-of-type')) close(); };
  const close = () => { document.removeEventListener('keydown', onKey); if (wrap.isConnected) { wrap.remove(); onClose && onClose(); } };
  document.addEventListener('keydown', onKey);
  wrap.addEventListener('mousedown', (e) => { if (e.target === wrap) close(); });
  wrap.querySelectorAll('[data-close]').forEach((b) => b.addEventListener('click', close));
  document.body.appendChild(wrap);
  return { el: wrap.firstElementChild, close };
}

export function confirmBox(message, { ok = 'Confirm', danger = false } = {}) {
  return new Promise((resolve) => {
    const m = modal(`<h3>Please confirm</h3><p class="muted">${esc(message)}</p>
      <div class="row" style="justify-content:flex-end;margin-top:16px">
        <button class="btn" data-no>Cancel</button>
        <button class="btn ${danger ? 'danger' : 'primary'}" data-yes>${esc(ok)}</button></div>`,
      { onClose: () => resolve(false) });
    m.el.querySelector('[data-no]').onclick = () => { m.close(); };
    m.el.querySelector('[data-yes]').onclick = () => { resolve(true); m.close(); };
  });
}

export const closeModals = () => document.querySelectorAll('.modal-bg').forEach((m) => m.remove());
export const appName = CONFIG.APP_NAME;
