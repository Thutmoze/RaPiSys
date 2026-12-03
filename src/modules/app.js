/**
 * RaPiSys — frontend modules entry
 * --------------------------------
 * Additive layer on top of the legacy main.js (untouched):
 *   - hash router + left navigation rail (Overview = the original dashboard)
 *   - first-run setup wizard (storage / retention / SMTP)
 *   - Hardware page: fan, thermal history, power (Pi 5)
 *
 * Everything reuses the existing design tokens (.card, --accent-*, glass).
 */

import { initOverviewLayout, reloadOverviewLayout, setToast as setLayoutToast, setGlyphs as setLayoutGlyphs, OVERVIEW_WIDGETS } from './layout.js';
import { eyeLogoImg } from './brand.js';
import { initNodeSwitcher } from './node-switcher.js';
import { currentNode, isRemoteNode } from './node-context.js';
import { createTermLog } from './term-log.js';
import { createAptProgress } from './apt-progress.js';
import { releaseNotesHtml } from './release-notes.js';
import { poll } from './poll.js';
import { NET_PALETTE, autoNetColors } from './net-colors.js';
import { openModal, modalId } from './modal.js';

const API = window.location.port === '5173' ? 'http://localhost:3001/api' : '/api';

// ---------------------------------------------------------------------------
// Tiny helpers
// ---------------------------------------------------------------------------

const $ = (sel, root = document) => root.querySelector(sel);
// Reusable live/connection status capsule (matches the header indicator).
// Module-scope so every renderer (Hardware Case, Settings Case, Remote Access) can use it.
const statusPill = (state, label) => {
  const cls = state === 'live' ? '' : (state === 'off' ? ' off' : ' warn');
  return `<span class="status-pill${cls}"><span class="status-pill-dot"></span>${label}</span>`;
};

// Append a line to a streamed-log <pre>, capping the DOM to the last LOG_CAP
// lines so very chatty installers (hundreds of lines) don't grow the node
// unboundedly and freeze the tab. Keeps the newest output and autoscrolls.
const LOG_CAP = 300;
function appendCappedLog(logEl, line) {
  if (!logEl) return;
  logEl.textContent += line + '\n';
  // Trim from the front only occasionally (every ~50 lines over cap) to avoid
  // doing a split/slice on every single append.
  const nl = logEl.textContent.length - logEl.textContent.replace(/\n/g, '').length;
  if (nl > LOG_CAP + 50) {
    const lines = logEl.textContent.split('\n');
    logEl.textContent = lines.slice(lines.length - LOG_CAP).join('\n');
  }
  logEl.scrollTop = logEl.scrollHeight;
}

// Shared inline glyphs (module scope so rapisysConfirm + all renderers can use them).
const EDIT_ICON = '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 20h9"/><path d="M16.5 3.5a2.12 2.12 0 0 1 3 3L7 19l-4 1 1-4z"/></svg>';
const TEST_ICON = '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M22 2 11 13M22 2l-7 20-4-9-9-4 20-7z"/></svg>';
const TRASH_ICON = '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 6h18M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/></svg>';
const SAVE_ICON = '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M19 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11l5 5v11a2 2 0 0 1-2 2z"/><path d="M17 21v-8H7v8M7 3v5h8"/></svg>';
const INSTALL_ICON = '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><path d="M7 10l5 5 5-5"/><path d="M12 15V3"/></svg>';
const CANCEL_ICON = '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M18 6 6 18M6 6l12 12"/></svg>';
const INSTALL_UP_ICON = '<svg viewBox="0 0 24 24" width="26" height="26" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><path d="M7 9l5-5 5 5"/><path d="M12 4v12"/></svg>';
const RESTART_ICON = '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M23 4v6h-6"/><path d="M20.49 15a9 9 0 1 1-2.12-9.36L23 10"/></svg>';
const WARN_CIRCLE_ICON = '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="12" cy="12" r="10"/><path d="M12 8v4M12 16h.01"/></svg>';
const CHECK_ICON = '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M20 6 9 17l-5-5"/></svg>';
const WARN_ICON = '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M10.29 3.86 1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"/><path d="M12 9v4M12 17h.01"/></svg>';
const SPIN_ICON = '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M21 12a9 9 0 1 1-6.22-8.56"/></svg>';
const DETECT_ICON = '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 7V5a2 2 0 0 1 2-2h2"/><path d="M17 3h2a2 2 0 0 1 2 2v2"/><path d="M21 17v2a2 2 0 0 1-2 2h-2"/><path d="M7 21H5a2 2 0 0 1-2-2v-2"/><circle cx="11" cy="11" r="3"/><path d="m13.5 13.5 2 2"/></svg>';
const CONNECT_ICON = '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M9 17H7A5 5 0 0 1 7 7h2"/><path d="M15 7h2a5 5 0 1 1 0 10h-2"/><line x1="8" y1="12" x2="16" y2="12"/></svg>';
const LOGOUT_ICON = '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/><polyline points="16 17 21 12 16 7"/><line x1="21" y1="12" x2="9" y2="12"/></svg>';
const el = (tag, cls, html) => {
  const n = document.createElement(tag);
  if (cls) n.className = cls;
  if (html !== undefined) n.innerHTML = html;
  return n;
};

// ---- date / time formatting preference --------------------------------------
// Stored in localStorage (mirrored from Settings → Preferences). Affects all
// timestamp rendering across the app via rapisysFmtTime / rapisysFmtDate.
const RAPISYS_DATEFMT_KEY = 'rapisys.dateFormat';   // 'auto'|'iso'|'us'|'eu'|'long'
const RAPISYS_TIMEFMT_KEY = 'rapisys.timeFormat';   // 'auto'|'24'|'12'
function rapisysDateFmtPref() {
  return {
    date: localStorage.getItem(RAPISYS_DATEFMT_KEY) || 'auto',
    time: localStorage.getItem(RAPISYS_TIMEFMT_KEY) || 'auto',
  };
}
function rapisysHour12() {
  const t = rapisysDateFmtPref().time;
  if (t === '12') return true;
  if (t === '24') return false;
  return undefined;   // 'auto' → locale default
}
// Date+time (used for log timestamps). dateOnly omits the time part.
function rapisysFmtTime(ts, { dateOnly = false } = {}) {
  if (!ts) return '—';
  const d = new Date(ts);
  const pref = rapisysDateFmtPref();
  const pad = (n) => String(n).padStart(2, '0');
  const Y = d.getFullYear(), M = pad(d.getMonth() + 1), D = pad(d.getDate());
  const h12 = rapisysHour12();
  const timeStr = h12 === undefined
    ? d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
    : d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', hour12: h12 });
  let dateStr;
  switch (pref.date) {
    case 'iso': dateStr = `${Y}-${M}-${D}`; break;
    case 'us': dateStr = `${M}/${D}/${Y}`; break;
    case 'eu': dateStr = `${D}/${M}/${Y}`; break;
    case 'long': dateStr = d.toLocaleDateString([], { month: 'short', day: 'numeric', year: 'numeric' }); break;
    default: dateStr = d.toLocaleDateString([], { month: 'short', day: 'numeric' }); break;   // 'auto'
  }
  return dateOnly ? dateStr : `${dateStr} ${timeStr}`;
}
const rapisysFmtDate = (ts) => rapisysFmtTime(ts, { dateOnly: true });

async function api(path, opts = {}, retried = false) {
  const headers = { 'Content-Type': 'application/json', ...(opts.headers || {}) };
  const res = await fetch(`${API}${path}`, { ...opts, headers, credentials: 'same-origin',
    body: opts.body ? JSON.stringify(opts.body) : undefined });
  if (res.status === 401 && !retried && !loginSnoozed) {
    // Admin action from an unauthenticated browser: show the login modal once,
    // then retry the original call. If the user dismisses it, loginSnoozed stops
    // further background 401s from re-popping it.
    const ok = await showLogin();
    if (ok) return api(path, opts, true);
  }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || `HTTP ${res.status}`);
  return data;
}

// ---------------------------------------------------------------------------
// App-native confirm dialog (replaces window.confirm's browser chrome)
// ---------------------------------------------------------------------------

const escNodeName = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

function rapisysConfirm(message, { danger = false, confirmLabel = 'Confirm', cancelLabel = 'Cancel', html = false, confirmIcon = null, cls = '', onMount = null } = {}) {
  return new Promise((resolve) => {
    const ov = el('div', 'wizard-overlay rconfirm-overlay');
    const msgId = modalId('rconfirm-msg');
    ov.innerHTML = `
      <div class="wizard card rconfirm ${cls}">
        <div class="rconfirm-msg" id="${msgId}"></div>
        <div class="wz-row rconfirm-row">
          <button class="action-btn ${danger ? 'rconfirm-danger' : 'wz-primary'}" data-rc="ok"></button>
          <button class="action-btn set-btn-cancel" data-rc="cancel">${CANCEL_ICON}<span>${cancelLabel}</span></button>
        </div>
      </div>`;
    // html:true is only ever passed our own escaped strings (names run
    // through esc()); never raw user input.
    if (html) ov.querySelector('.rconfirm-msg').innerHTML = message;
    else ov.querySelector('.rconfirm-msg').textContent = message;
    // Viewing a peer: say plainly which machine this acts on.
    const viewing = currentNode();
    if (viewing) {
      ov.querySelector('.rconfirm-msg').insertAdjacentHTML('afterend',
        `<p class="rconfirm-node">Runs on <span class="node-chip"><span class="ns-dot"></span>${escNodeName(viewing.name)}</span>, not on the node serving this page.</p>`);
    }
    ov.querySelector('[data-rc=ok]').innerHTML = (confirmIcon || (danger ? TRASH_ICON : CHECK_ICON)) + '<span>' + confirmLabel + '</span>';
    const close = openModal(ov, ov.querySelector('.rconfirm'), { labelledBy: msgId });
    // Interactive content (e.g. expandable rows) wires itself up here.
    if (onMount) onMount(ov.querySelector('.rconfirm-msg'));
    const done = (v) => { close(); resolve(v); };
    ov.querySelector('[data-rc=ok]').onclick = () => done(true);
    ov.querySelector('[data-rc=cancel]').onclick = () => done(false);
    ov.addEventListener('keydown', (e) => { if (e.key === 'Escape') done(false); });
    ov.addEventListener('click', (e) => { if (e.target === ov) done(false); });
    setTimeout(() => ov.querySelector('[data-rc=cancel]').focus(), 40);
  });
}

// ---------------------------------------------------------------------------
// Custom dropdowns: native <select> popups are OS/browser-rendered and
// refuse dark theming in several browsers (white flash). We render our
// own popup and keep the hidden native select as the source of truth so
// existing form code (select.value, change events) works unchanged.
// ---------------------------------------------------------------------------

function enhanceSelects(root) {
  // Portaled dropdown lists live on <body> and outlive their <select> when a
  // page re-renders. Prune any whose owning wrap has left the DOM, so they
  // don't pile up and intercept clicks (the stale, absolutely-positioned list
  // sits over the live one and swallows the mouse event).
  document.querySelectorAll('body > .rsel-list').forEach((l) => {
    if (!l._owner || !l._owner.isConnected) l.remove();
  });

  // Already-enhanced selects: re-sync the button label, since code that sets
  // .value directly (e.g. loading a rule into the form to edit it) fires no
  // change event.
  root.querySelectorAll('select[data-rsel]').forEach((sel) => {
    const lab = sel.parentNode.querySelector('.rsel-label');
    if (lab) lab.textContent = sel.options[sel.selectedIndex]?.text ?? '';
  });

  root.querySelectorAll('select:not([data-rsel])').forEach((sel) => {
    sel.dataset.rsel = '1';
    const wrap = el('div', 'rsel');
    sel.parentNode.insertBefore(wrap, sel);
    wrap.appendChild(sel);                    // stays in DOM, hidden by CSS

    const btn = el('button', 'rsel-btn');
    btn.type = 'button';
    const labelOf = () => sel.options[sel.selectedIndex]?.text ?? '';
    btn.innerHTML = `<span class="rsel-label"></span><svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2"><path d="m6 9 6 6 6-6"/></svg>`;
    const labEl = btn.querySelector('.rsel-label');
    labEl.textContent = labelOf();
    wrap.appendChild(btn);

    // The list is PORTALED to <body>: glass cards each create a stacking
    // context, so an absolutely-positioned list inside one card paints
    // BELOW the next card no matter its z-index.
    const list = el('div', 'rsel-list');
    list.hidden = true;
    const filter = el('input', 'rsel-filter');
    filter.placeholder = 'Type to filter…';
    const items = el('div', 'rsel-items');
    list.appendChild(filter); list.appendChild(items);
    list._owner = wrap;                       // back-reference for orphan pruning
    document.body.appendChild(list);

    function renderItems(q = '') {
      items.innerHTML = '';
      const needle = q.trim().toLowerCase();
      [...sel.options].forEach((o, i) => {
        if (needle && !o.text.toLowerCase().includes(needle)) return;
        const item = el('button', 'rsel-item' + (i === sel.selectedIndex ? ' sel' : ''));
        item.type = 'button';
        item.textContent = o.text;
        item.onclick = (ev) => {
          ev.stopPropagation();
          sel.selectedIndex = i;
          sel.dispatchEvent(new Event('change', { bubbles: true }));
          labEl.textContent = labelOf();
          close();
        };
        items.appendChild(item);
      });
      if (!items.children.length) items.innerHTML = '<div class="rsel-none">No matches</div>';
    }
    function position() {
      const r = btn.getBoundingClientRect();
      // Let the list grow wider than the button to fit long option text, but
      // never overflow the viewport. min-width keeps it at least button-width.
      list.style.left = `${r.left}px`;
      list.style.minWidth = `${r.width}px`;
      list.style.width = 'max-content';
      list.style.maxWidth = `${Math.max(r.width, window.innerWidth - r.left - 16)}px`;
      const below = window.innerHeight - r.bottom;
      // NB: reset the unused edge to 'auto' (not ''), else the stylesheet's
      // top: calc(100% + 4px) stays in force and, combined with an explicit
      // bottom, stretches/crushes the list to a sliver.
      if (below < 260 && r.top > 260) { list.style.top = 'auto'; list.style.bottom = `${window.innerHeight - r.top + 4}px`; }
      else { list.style.bottom = 'auto'; list.style.top = `${r.bottom + 4}px`; }
    }
    // Page-wide listeners exist only while this list is open. Pages rebuild
    // their selects on every render; listeners added per select and never
    // removed piled up, each running on every click, key and scroll.
    const onDocClick = (e) => { if (!wrap.contains(e.target) && !list.contains(e.target)) close(); };
    const onKey = (e) => { if (e.key === 'Escape') close(); };
    const onMove = () => position();
    const listen = (on) => {
      const m = on ? 'addEventListener' : 'removeEventListener';
      document[m]('click', onDocClick);
      document[m]('keydown', onKey);
      window[m]('scroll', onMove, true);
      window[m]('resize', onMove);
    };
    const close = () => { list.hidden = true; btn.classList.remove('open'); filter.value = ''; listen(false); };
    btn.onclick = () => {
      if (list.hidden) {
        renderItems(); position(); list.hidden = false; btn.classList.add('open');
        listen(true);
        filter.style.display = sel.options.length > 8 ? '' : 'none';
        if (sel.options.length > 8) setTimeout(() => filter.focus(), 30);
      } else close();
    };
    filter.addEventListener('input', () => renderItems(filter.value));
    sel.addEventListener('change', () => { labEl.textContent = labelOf(); });
  });
}

// ---------------------------------------------------------------------------
// Login modal (full-control mode): username + password + authenticator code
// ---------------------------------------------------------------------------

let loginPromise = null;
// Once the user dismisses the login modal, background 401s stop auto-popping it
// (the nav-rail lock icon still opens it on demand). Reset on a successful sign-in.
let loginSnoozed = false;
// The legacy dashboard (main.js) polls /api/stats with plain fetch. In full
// mode a signed-out browser gets 401 there: it asks for the sign-in dialog
// through this hook, once, unless the visitor already dismissed it.
window.rapisysRequestLogin = () => (loginSnoozed ? Promise.resolve(false) : showLogin());
function showLogin() {
  if (loginPromise) return loginPromise;       // one modal at a time
  loginPromise = new Promise((resolve) => {
    const ov = el('div', 'wizard-overlay');
    const insecure = location.protocol !== 'https:'
      && location.hostname !== 'localhost' && location.hostname !== '127.0.0.1';
    const titleId = modalId('login-title'), leadId = modalId('login-lead');
    ov.innerHTML = `
      <div class="wizard card login-card">
        <h2 id="${titleId}"><span class="wz-cyan">Ra</span><span class="wz-purple">Pi</span>Sys admin</h2>
        <p class="wz-lead" id="${leadId}">This action requires the administrator account.</p>
        ${insecure ? `
        <div class="wz-https-gate" data-lg="gate">
          <p class="wz-hint">⚠ This connection is <b>not encrypted</b>. Signing in here would send your password in clear text, so login is disabled over plain HTTP.</p>
          <div class="wz-row" data-lg="gateactions"><span data-lg="gatemsg">Checking for a secure address…</span></div>
        </div>` : ''}
        <div class="wz-form" data-lg="form" ${insecure ? 'hidden' : ''}>
          <label>Username
            <span class="lg-ifield">
              <svg class="lg-ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="8" r="4"/><path d="M4 20c0-4 3.6-6 8-6s8 2 8 6"/></svg>
              <input data-lg="user" autocomplete="username">
            </span>
          </label>
          <label>Password
            <span class="lg-ifield">
              <svg class="lg-ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="4" y="11" width="16" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/></svg>
              <input data-lg="pass" type="password" autocomplete="current-password">
            </span>
          </label>
          <label data-lg="codewrap">Authenticator code
            <span class="lg-ifield">
              <svg class="lg-ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3l7 3v5c0 4.5-3 7.6-7 9-4-1.4-7-4.5-7-9V6z"/><path d="M9 12l2 2 4-4"/></svg>
              <input data-lg="code" inputmode="numeric" maxlength="6" placeholder="123456" autocomplete="one-time-code">
            </span>
          </label>
          <div class="wz-row">
            <button class="action-btn wz-primary" data-lg="go"><svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M15 3h4a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2h-4"/><polyline points="10 17 15 12 10 7"/><line x1="15" x2="3" y1="12" y2="12"/></svg><span>Sign in</span></button>
            <button class="action-btn set-btn-cancel" data-lg="cancel">${CANCEL_ICON}<span>Cancel</span></button>
            <span data-lg="status"></span>
          </div>
        </div>
      </div>`;
    const close = openModal(ov, ov.querySelector('.login-card'), { labelledBy: titleId, describedBy: leadId });
    const done = (ok) => { close(); loginPromise = null; loginSnoozed = !ok; resolve(ok); };

    // Over plain HTTP: figure out whether HTTPS is available and guide the user
    // to the secure URL (or to enabling HTTPS) instead of accepting a password.
    if (insecure) {
      const acts = $('[data-lg=gateactions]', ov);
      const msg = $('[data-lg=gatemsg]', ov);
      api('/tls/status').then((st) => {
        if (st.enabled && st.listening) {
          const url = `https://${location.hostname}:${st.port}/`;
          acts.innerHTML = `<a class="action-btn wz-primary" href="${url}" style="text-decoration:none">Go to secure address →</a><button class="action-btn set-btn-cancel" data-lg="cancel2">Cancel</button>`;
          msg.remove?.();
          $('[data-lg=cancel2]', ov).onclick = () => done(false);
        } else {
          // HTTPS not enabled yet — this requires admin, which requires login,
          // which requires HTTPS: a deadlock only resolvable from a trusted path.
          acts.innerHTML = `<button class="action-btn set-btn-cancel" data-lg="cancel2">Close</button>`;
          msg.outerHTML = '<p class="wz-hint">HTTPS isn\'t enabled yet. Enable it from a secure/local session (or run the deploy step), then sign in over HTTPS. A password is never accepted over plain HTTP.</p>';
          $('[data-lg=cancel2]', ov).onclick = () => done(false);
        }
      }).catch(() => {
        acts.innerHTML = `<button class="action-btn set-btn-cancel" data-lg="cancel2">Close</button>`;
        $('[data-lg=cancel2]', ov).onclick = () => done(false);
      });
      ov.addEventListener('keydown', (e) => { if (e.key === 'Escape') done(false); });
      return;
    }

    // MFA is per-admin choice: hide the code field when it's disabled.
    api('/auth/me').then((me) => {
      if (me.mfaEnabled === false) $('[data-lg=codewrap]', ov).hidden = true;
    }).catch(() => {});
    $('[data-lg=cancel]', ov).onclick = () => done(false);
    const submit = async () => {
      const stat = $('[data-lg=status]', ov);
      stat.classList.remove('wz-status-ok', 'wz-status-err');
      stat.textContent = 'Signing in…';
      try {
        const res = await fetch(`${API}/auth/login`, {
          method: 'POST', credentials: 'same-origin',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            username: $('[data-lg=user]', ov).value.trim(),
            password: $('[data-lg=pass]', ov).value,
            code: $('[data-lg=code]', ov).value.trim(),
          }),
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(data.error || 'login failed');
        setStatus(stat, true, '✓');
        refreshAuthBadge();
        done(true);
      } catch (err) { setStatus(stat, false, `✗ ${err.message}`); }
    };
    $('[data-lg=go]', ov).onclick = submit;
    ov.addEventListener('keydown', (e) => { if (e.key === 'Enter') submit(); if (e.key === 'Escape') done(false); });
    setTimeout(() => $('[data-lg=user]', ov).focus(), 50);
  });
  return loginPromise;
}

// auth badge in the nav rail (lock icon: state + login/logout)
async function refreshAuthBadge() {
  let me = { mode: 'monitor', authenticated: false };
  try { me = await api('/auth/me'); } catch { /* server older */ }
  const btn = $('.nav-auth');
  if (!btn) return;
  btn.dataset.mode = me.mode;
  btn.dataset.authed = me.authenticated ? '1' : '0';
  btn.title = me.mode === 'monitor'
    ? 'Monitor-only mode'
    : (me.authenticated ? `Signed in as ${me.username} — click to sign out` : 'Read-only — click to sign in');
  btn.classList.toggle('authed', me.authenticated);
  btn.classList.toggle('monitor', me.mode === 'monitor');
}

/** Style an inline status span: bold green on success, bold red on error. */
function setStatus(el, ok, msg) {
  if (!el) return;
  el.textContent = msg;
  el.classList.remove('wz-status-ok', 'wz-status-err');
  el.classList.add(ok ? 'wz-status-ok' : 'wz-status-err');
}

// ---------------------------------------------------------------------------
// Database location check (setup wizard + Settings → Storage)
// ---------------------------------------------------------------------------
// Checks the directory as it is typed and warns before two mistakes: putting
// the database on a network share (it freezes RaPiSys), and pointing at a
// folder that already holds a database (the relocate would otherwise have to
// guess between overwriting it and switching to its older history). The
// relocate endpoint refuses (409) unless these answers are sent.
function wireStorageCheck({ input, box, goBtn }) {
  const escH = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const mb = (b) => (b == null ? '—' : b >= 1e9 ? `${(b / 1e9).toFixed(2)} GB` : `${(b / 1048576).toFixed(1)} MB`);
  const day = (ts) => (ts ? rapisysFmtTime(ts, { dateOnly: true }) : null);
  const span = (f) => (f.from && f.to ? `${day(f.from)} to ${day(f.to)}` : 'unknown');
  const OK = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><path d="M20 6 9 17l-5-5"/></svg>';
  let check = null, checkedFor = null, ack = false, choice = 'replace', seq = 0, timer = null;
  const grp = `stc-${Math.random().toString(36).slice(2, 8)}`;

  const blocked = () => !!(check && check.network && !ack);
  function render() {
    if (!check || !input.value.trim()) { box.innerHTML = ''; if (goBtn) goBtn.disabled = false; return; }
    const parts = [];
    if (check.sameAsCurrent) {
      parts.push(`<div class="st-check-ok">${OK}<span>This is where the database already is.</span></div>`);
    }
    if (check.network) {
      parts.push(`<div class="st-warn"><div class="st-warn-h">${WARN_ICON}This is a network share (${escH(check.fsType)})</div>
        RaPiSys reads its database synchronously. On a share, every slow read freezes the whole dashboard, sometimes for minutes, and a large history makes it worse.
        Keep the database on this Pi and back it up to the share instead (Settings → Storage → Back up database to NAS).
        <label class="st-ack"><input type="checkbox" data-stc="ack" ${ack ? 'checked' : ''}> Use the share anyway. I understand RaPiSys may stop responding while the share is slow.</label></div>`);
    }
    if (check.existing) {
      const e = check.existing, c = check.current || {};
      const written = rapisysFmtTime(e.mtime);
      parts.push(`<div class="st-warn"><div class="st-warn-h">${WARN_ICON}A database already exists in ${escH(check.dir)}</div>
        <div class="st-facts"><span>Size</span><span>${mb(e.size)}</span><span>Last written</span><span>${escH(written)}</span>
          <span>History</span><span>${escH(span(e))}</span><span>Current database</span><span>${mb(c.size)}, history ${escH(span(c))}</span></div>
        <label class="st-choice ${choice === 'replace' ? 'on' : ''}"><input type="radio" name="${grp}" data-stc="replace" ${choice === 'replace' ? 'checked' : ''}>
          <span><b>Copy the current database here<span class="st-rec">Recommended</span></b>The existing file is kept, renamed to <code>rapisys.db.replaced-&lt;date&gt;</code>.</span></label>
        <label class="st-choice ${choice === 'adopt' ? 'on' : ''}"><input type="radio" name="${grp}" data-stc="adopt" ${choice === 'adopt' ? 'checked' : ''}>
          <span><b>Switch to the existing database</b>RaPiSys continues from that file's history. Everything recorded since ${escH(written)} stays behind in the current file and is not carried over.</span></label></div>`);
    }
    if (!parts.length) {
      parts.push(`<div class="st-check-ok">${OK}<span>${escH(check.fsType)} storage. No database here yet; the current one will be copied over.</span></div>`);
    }
    box.innerHTML = parts.join('');
    const a = box.querySelector('[data-stc=ack]');
    if (a) a.onchange = () => { ack = a.checked; render(); };
    box.querySelectorAll('[data-stc=replace], [data-stc=adopt]').forEach((r) => r.onchange = () => { choice = r.dataset.stc; render(); });
    if (goBtn) goBtn.disabled = blocked();
  }
  async function run() {
    const dir = input.value.trim();
    if (!dir || !dir.startsWith('/')) { check = null; checkedFor = dir; render(); return; }
    if (dir === checkedFor && check) return;
    const my = ++seq;
    box.innerHTML = '<div class="st-check-busy">Checking…</div>';
    try {
      const r = await api('/setup/storage/check', { method: 'POST', body: { dbDir: dir } });
      if (my !== seq) return;
      if (r.dir !== check?.dir) { ack = false; choice = 'replace'; }
      check = r; checkedFor = dir;
    } catch (err) {
      if (my !== seq) return;
      check = null; checkedFor = null;
      box.innerHTML = `<div class="st-check-busy">${escH(err.message)}</div>`;
      return;
    }
    render();
  }
  input.addEventListener('input', () => { clearTimeout(timer); timer = setTimeout(run, 400); });
  if (input.value.trim()) run();

  return {
    /** Up-to-date answers for POST /setup/storage, or null while a warning is unanswered. */
    async answers() {
      clearTimeout(timer);
      await run();
      if (blocked()) return null;
      return { allowNetwork: !!check?.network, ...(check?.existing ? { existing: choice } : {}) };
    },
  };
}

function toast(type, title, message) {
  // Reuse the legacy toast system if present.
  if (window.showToast) return window.showToast(type, title, message);
  console.log(`[${type}] ${title}: ${message}`);
}

// ---------------------------------------------------------------------------
// Minimal canvas line chart for historical series (Smoothie is streaming-only)
// ---------------------------------------------------------------------------

function drawSeries(canvas, points, { color = '#00d4ff', unit = '' } = {}) {
  const dpr = window.devicePixelRatio || 1;
  const w = canvas.clientWidth, h = canvas.clientHeight;
  canvas.width = w * dpr; canvas.height = h * dpr;
  const ctx = canvas.getContext('2d');
  ctx.scale(dpr, dpr);
  ctx.clearRect(0, 0, w, h);
  if (!points.length) {
    ctx.fillStyle = 'rgba(255,255,255,0.35)';
    ctx.font = '12px Inter, sans-serif';
    ctx.fillText('Collecting data…', 12, h / 2);
    return;
  }
  const xs = points.map((p) => p.ts);
  const ys = points.map((p) => p.value);
  const lows = points.map((p) => p.vmin ?? p.value);
  const highs = points.map((p) => p.vmax ?? p.value);
  const x0 = Math.min(...xs), x1 = Math.max(...xs);
  let y0 = Math.min(...lows), y1 = Math.max(...highs);
  if (y0 === y1) { y0 -= 1; y1 += 1; }
  const pad = (y1 - y0) * 0.15; y0 -= pad; y1 += pad;
  const X = (t) => ((t - x0) / (x1 - x0 || 1)) * (w - 44) + 36;
  const Y = (v) => h - 18 - ((v - y0) / (y1 - y0)) * (h - 30);

  // grid + labels
  ctx.strokeStyle = 'rgba(255,255,255,0.06)';
  ctx.fillStyle = 'rgba(255,255,255,0.4)';
  ctx.font = '10px Inter, sans-serif';
  for (let i = 0; i <= 3; i++) {
    const v = y0 + ((y1 - y0) * i) / 3;
    const y = Y(v);
    ctx.beginPath(); ctx.moveTo(36, y); ctx.lineTo(w - 8, y); ctx.stroke();
    ctx.fillText(`${Math.round(v * 10) / 10}${unit}`, 2, y + 3);
  }
  // min/max band (downsampled tiers)
  ctx.beginPath();
  points.forEach((p, i) => { const f = i ? 'lineTo' : 'moveTo'; ctx[f](X(p.ts), Y(p.vmax ?? p.value)); });
  [...points].reverse().forEach((p) => ctx.lineTo(X(p.ts), Y(p.vmin ?? p.value)));
  ctx.closePath();
  ctx.fillStyle = color + '22';
  ctx.fill();
  // main line
  ctx.beginPath();
  points.forEach((p, i) => { const f = i ? 'lineTo' : 'moveTo'; ctx[f](X(p.ts), Y(p.value)); });
  ctx.strokeStyle = color; ctx.lineWidth = 1.8; ctx.stroke();
  // time labels
  const spanMs = x1 - x0;
  const fmt = (t) => spanMs > 12 * 3600e3
    ? new Date(t).toLocaleDateString([], { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' })
    : new Date(t).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  ctx.fillStyle = 'rgba(255,255,255,0.4)';
  ctx.fillText(fmt(x0), 36, h - 4);
  const lastLabel = fmt(x1);
  ctx.fillText(lastLabel, w - 8 - ctx.measureText(lastLabel).width, h - 4);
}

// ---------------------------------------------------------------------------
// Router + navigation rail
// ---------------------------------------------------------------------------

export const ICONS = {
  overview: '<rect x="3" y="3" width="7" height="9" rx="1.5"/><rect x="14" y="3" width="7" height="5" rx="1.5"/><rect x="14" y="12" width="7" height="9" rx="1.5"/><rect x="3" y="16" width="7" height="5" rx="1.5"/>',
  hardware: '<rect x="4" y="4" width="16" height="16" rx="2"/><rect x="9" y="9" width="6" height="6"/><path d="M9 1v3M15 1v3M9 20v3M15 20v3M1 9h3M1 15h3M20 9h3M20 15h3"/>',
  sessions: '<path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M23 21v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75"/>',
  network: '<path d="M5 12.55a11 11 0 0 1 14.08 0M1.42 9a16 16 0 0 1 21.16 0M8.53 16.11a6 6 0 0 1 6.95 0"/><circle cx="12" cy="20" r="1"/>',
  reports: '<path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><path d="M14 2v6h6M16 13H8M16 17H8M10 9H8"/>',
  updates: '<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/>',
  inventory: '<path d="M21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16z"/><path d="M3.27 6.96 12 12.01l8.73-5.05M12 22.08V12"/>',
  disk: '<path fill="currentColor" stroke="none" fill-rule="evenodd" d="M21.9,6.8 21.6,6.8 21.2,7.1 18.2,12.3 18.0,12.2 17.1,12.3 16.4,12.7 15.5,13.6 15.1,14.2 13.8,15.5 13.1,15.9 11.9,16.4 10.9,16.5 10.7,16.7 10.8,17.3 11.4,18.1 12.1,18.1 12.8,17.9 12.9,18.0 12.2,18.7 12.6,19.2 14.1,20.1 14.9,19.5 15.6,18.5 15.7,18.7 15.2,20.8 17.4,21.6 17.4,20.5 17.6,20.4 18.2,21.9 19.3,21.9 19.5,21.5 18.8,19.7 18.8,18.2 19.9,15.0 19.9,13.9 19.4,12.8 22.4,7.6 22.4,7.2ZM7.9,6.7 7.1,7.0 6.6,7.5 6.2,8.3 6.2,9.0 6.6,9.8 7.1,10.3 7.9,10.7 8.7,10.7 9.6,10.2 10.0,9.7 10.2,9.1 10.2,8.2 9.8,7.3 9.3,6.9 8.7,6.7ZM2.0,2.2 1.6,2.8 1.6,18.4 1.7,18.7 2.4,19.2 11.5,19.2 10.2,17.7 9.9,17.0 9.9,16.4 10.3,15.9 11.8,15.7 12.9,15.3 13.7,14.7 14.9,13.5 14.9,2.7 14.7,2.5 14.3,2.1 2.2,2.1ZM3.0,16.8 3.6,16.8 4.1,17.3 4.0,18.0 3.5,18.3 3.0,18.3 2.6,17.9 2.6,17.2ZM8.0,12.1 8.3,12.4 5.6,15.6 4.9,16.1 4.1,15.3ZM7.4,3.5 9.6,3.6 10.2,3.9 11.3,4.5 12.7,6.0 13.3,7.7 13.3,9.6 13.0,10.7 12.5,11.6 11.2,12.9 10.2,13.5 9.0,13.8 8.3,13.8 8.2,13.7 9.0,12.6 9.0,12.1 8.3,11.3 7.6,11.3 5.6,13.0 5.0,12.7 4.2,11.8 3.4,10.5 3.1,9.4 3.2,7.4 3.4,6.8 4.2,5.5 5.5,4.3 6.3,3.9ZM13.1,2.9 13.6,3.0 14.0,3.5 13.9,4.1 13.3,4.5 12.8,4.4 12.5,4.1 12.4,3.8 12.5,3.3 12.8,3.0ZM3.2,2.9 3.6,3.0 4.1,3.4 4.1,4.0 3.4,4.5 2.9,4.4 2.6,4.0 2.7,3.2Z"/>',
  alerts: '<path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9"/><path d="M13.73 21a2 2 0 0 1-3.46 0"/>',
  settings: '<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"/>',
  // --- additional library glyphs (System, Performance, Health, Overview) ---
  // system: stacked server/units with status dots — distinct from the chip-style
  // 'hardware' glyph; reads as "the machine / the stack".
  system: '<rect x="3" y="4" width="18" height="7" rx="1.5"/><rect x="3" y="13" width="18" height="7" rx="1.5"/><line x1="7" y1="7.5" x2="7" y2="7.5"/><circle cx="7" cy="7.5" r="0.6"/><circle cx="7" cy="16.5" r="0.6"/><line x1="11" y1="7.5" x2="17" y2="7.5"/><line x1="11" y1="16.5" x2="17" y2="16.5"/>',
  // performance: circular speedometer with needle + tick marks.
  performance: '<circle cx="12" cy="12" r="9"/><path d="M12 12l4.5-4.5"/><circle cx="12" cy="12" r="1.4"/><line x1="12" y1="3.5" x2="12" y2="5.2"/><line x1="20.5" y1="12" x2="18.8" y2="12"/><line x1="3.5" y1="12" x2="5.2" y2="12"/><line x1="5.3" y1="5.3" x2="6.5" y2="6.5"/><line x1="18.7" y1="5.3" x2="17.5" y2="6.5"/>',
  // health: a heart with a heartbeat line running through it — vitals.
  health: '<path d="M20.8 8.6c0-2.3-1.9-4.1-4.2-4.1-1.6 0-3 .9-3.7 2.2-.7-1.3-2.1-2.2-3.7-2.2C6.9 4.5 5 6.3 5 8.6c0 4.6 7.8 9.4 7.8 9.4S20.8 13.2 20.8 8.6z"/><path d="M6.8 11.2h2.4l1.3-2.4 1.7 4.3 1.2-1.9H17.4"/>',
  // overview: a refined dashboard — a framed panel with a header bar and tiles.
  overview2: '<rect x="3" y="4" width="18" height="16" rx="2"/><line x1="3" y1="9" x2="21" y2="9"/><line x1="8" y1="13" x2="8" y2="17"/><line x1="12" y1="12" x2="12" y2="17"/><line x1="16" y1="14" x2="16" y2="17"/>',
};

// Shared page chrome: a large section title that reuses the page's nav-rail
// glyph (ICONS[id]) so every page header matches its menu item, plus an
// optional tab bar for pages with a primary + secondary view.
function pageHeader(id, title) {
  return `<div class="card-header page-head">
    <div class="card-icon page-icon">
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"
           stroke-linecap="round" stroke-linejoin="round">${ICONS[id] || ''}</svg>
    </div>
    <span class="card-title page-title">${title}</span>
  </div>`;
}
// tabs: [{ id, label }]; first is active. Panes are matched by data-pane=id.
function pageTabs(tabs) {
  return `<div class="page-tabs">${tabs.map((t, i) =>
    `<button class="page-tab${i === 0 ? ' page-tab-active' : ''}" data-tab="${t.id}">${t.icon ? `<svg class="page-tab-ic" viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round">${t.icon}</svg>` : ''}${t.label}</button>`).join('')}</div>`;
}
// Wire a tab bar within `host`: shows the matching [data-pane], hides others,
// and calls onShow(tabId) when a tab is opened (for lazy loading).
function wirePageTabs(host, onShow) {
  host.querySelectorAll('[data-tab]').forEach((t) => {
    t.onclick = () => {
      // hide any open portaled dropdown belonging to the pane we're leaving
      document.querySelectorAll('body > .rsel-list').forEach((l) => { l.hidden = true; });
      host.querySelectorAll('[data-tab]').forEach((x) => x.classList.toggle('page-tab-active', x === t));
      host.querySelectorAll('[data-pane]').forEach((p) => { p.style.display = p.dataset.pane === t.dataset.tab ? '' : 'none'; });
      if (onShow) onShow(t.dataset.tab);
    };
  });
}

const PAGES = [
  { id: 'overview', label: 'Overview' },
  { id: 'hardware', label: 'Hardware' },
  { id: 'sessions', label: 'Sessions' },
  { id: 'network', label: 'Network' },
  { id: 'reports', label: 'Reports' },
  { id: 'updates', label: 'Updates' },
  { id: 'inventory', label: 'Inventory' },
  { id: 'disk', label: 'Disk' },
  { id: 'alerts', label: 'Alerts' },
  { id: 'settings', label: 'Settings' },
];

const pageRenderers = {}; // id -> { mount(el), unmount() }
let activePage = null;
let activeRenderer = null;

function buildNav() {
  const rail = el('nav', 'nav-rail');
  rail.setAttribute('aria-label', 'RaPiSys pages');

  // Brand: Eye-of-Horus logo beside a text column (wordmark + system name/Live).
  // The logo top-aligns with the top of the wordmark. When the rail is collapsed,
  // every .nav-label hides and only the logo remains.
  const brand = el('div', 'nav-brand');
  // The capsule names the node being viewed and managed (it follows the node
  // switcher) next to the live status. It sits on its own row: beside the logo
  // there is too little width for a name. The collapsed rail hides it and
  // shows the name as a small badge under the logo instead.
  const brandLink = el('a', 'nav-brand-link', `
    <span class="nav-brand-logo">${eyeLogoImg()}</span>
    <span class="nav-node-badge" data-node-name></span>
    <span class="nav-label nav-brand-text">
      <span class="nav-brand-name"><span class="wz-cyan">Ra</span><span class="brand-pi">Pi</span><span class="wz-cyan">Sys</span></span>
    </span>`);
  brandLink.href = '#/overview';
  brandLink.title = 'RaPiSys';
  brand.appendChild(brandLink);
  brand.appendChild(el('div', 'nav-label nav-brand-meta', `
    <span class="status-indicator">
      <span class="pulse"></span>
      <span class="status-node" id="hostname" data-node-name></span>
      <span class="status-sep"></span>
      <span class="status-text">Live</span>
    </span>`));
  rail.appendChild(brand);

  // Collapse toggle (state persisted in localStorage; this is the Pi-served app).
  const collapsed = localStorage.getItem('rapisys.navCollapsed') === '1';
  if (collapsed) document.body.classList.add('nav-collapsed');
  const toggle = el('button', 'nav-item nav-toggle', `
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9"
         stroke-linecap="round" stroke-linejoin="round"><path d="M4 6h16M4 12h16M4 18h16"/></svg>
    <span class="nav-label">Collapse</span>`);
  toggle.title = 'Collapse / expand menu';
  toggle.addEventListener('click', () => {
    const now = document.body.classList.toggle('nav-collapsed');
    localStorage.setItem('rapisys.navCollapsed', now ? '1' : '0');
  });
  rail.appendChild(toggle);

  for (const p of PAGES) {
    const btn = el('button', 'nav-item', `
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"
           stroke-linecap="round" stroke-linejoin="round">${ICONS[p.id] || ''}</svg>
      <span class="nav-label">${p.label}</span>`);
    btn.dataset.page = p.id;
    btn.title = p.label + (p.soon ? ' (coming soon)' : '');
    if (p.id === 'updates') btn.insertAdjacentHTML('beforeend', '<span class="nav-reboot-dot" hidden title="Reboot required to finish installing updates"></span>');
    if (p.soon) btn.classList.add('nav-soon');
    btn.addEventListener('click', () => { window.location.hash = `#/${p.id}`; });
    rail.appendChild(btn);
  }
  const authBtn = el('button', 'nav-item nav-auth', `
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"
         stroke-linecap="round" stroke-linejoin="round">
      <rect x="3" y="11" width="18" height="11" rx="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/></svg>
    <span class="nav-label">Admin</span>`);
  authBtn.style.marginTop = 'auto';
  authBtn.addEventListener('click', async () => {
    const me = await api('/auth/me').catch(() => null);
    if (!me || me.mode === 'monitor') {
      toast('info', 'Monitor-only mode', 'Control features are disabled on this RaPiSys.');
      return;
    }
    if (me.authenticated) {
      if (await rapisysConfirm('Sign out of the admin session?', { confirmLabel: 'Sign out' })) {
        await api('/auth/logout', { method: 'POST', body: {} }).catch(() => {});
        refreshAuthBadge();
      }
    } else {
      await showLogin();
    }
  });
  rail.appendChild(authBtn);
  // Global "checking now" indicator: a small spinner in the nav rail, visible on
  // any page while a background auto-check is running. Polls every 15s.
  const checkInd = el('div', 'nav-checking', `
    <span class="up-spinner-sm"></span><span class="nav-label">Checking…</span>`);
  checkInd.title = 'An automatic update check is running';
  checkInd.style.display = 'none';
  rail.appendChild(checkInd);
  startGlobalCheckPoll(checkInd);
  document.body.appendChild(rail);
  return rail;
}

// Poll the auto-check schedule for a running background check; toggle the nav
// indicator. Lightweight (one tiny GET) and shared across all pages.
let _globalCheckTimer = null;
function startGlobalCheckPoll(indEl) {
  if (_globalCheckTimer) clearInterval(_globalCheckTimer);
  let n = 0;
  const tick = async () => {
    try {
      const c = await api('/updates/schedule');
      indEl.style.display = c?._running?.running ? 'flex' : 'none';
    } catch { /* leave as-is on error */ }
    // Reboot-required dot: the server caches the host scan, so this is cheap.
    if (n++ % 4 === 0) api('/updates/reboot-status').then(setNavRebootDot).catch(() => {});
  };
  tick();
  _globalCheckTimer = poll(tick, 15000);
}

// Orange dot on the Updates nav item while a reboot is needed to finish
// installing updates. Fed by the global poll and by the Updates page.
function setNavRebootDot(status) {
  const dot = document.querySelector('.nav-item[data-page="updates"] .nav-reboot-dot');
  if (dot) dot.hidden = status?.level !== 'reboot';
}

// ---------------------------------------------------------------------------
// Host agent banner: shown at the top of every page when the agent of the node
// being viewed runs other code than this dashboard ships ("stale": a deploy
// that skipped the agent) or does not answer ("down"). /api/health/agent
// follows the node switcher. Checked on load, on node change, every 5 min.
// ---------------------------------------------------------------------------
const agentBanner = (() => {
  const slot = el('div', 'agent-banner-slot');
  let status = null;
  let timer = null;

  async function copyText(txt) {
    // navigator.clipboard only exists in secure contexts; plain-HTTP LAN falls back.
    try {
      if (navigator.clipboard && window.isSecureContext) { await navigator.clipboard.writeText(txt); return true; }
      const ta = document.createElement('textarea');
      ta.value = txt; ta.style.position = 'fixed'; ta.style.opacity = '0';
      document.body.appendChild(ta); ta.focus(); ta.select();
      const ok = document.execCommand('copy');
      ta.remove();
      return ok;
    } catch { return false; }
  }

  function render() {
    const st = status?.state;
    if (st !== 'stale' && st !== 'down') { slot.innerHTML = ''; return; }
    const stale = st === 'stale';
    const node = escNodeName(status.node || 'this Pi');
    const cmd = stale ? 'cd ~/RaPiSys && sudo ./deploy.sh upgrade' : 'sudo systemctl restart rapisys-agent';
    slot.innerHTML = `<div class="up-banner agent-banner ${stale ? 'up-banner-warn' : 'up-banner-fail'}">
        <div class="up-banner-icon">${WARN_ICON}</div>
        <div class="up-banner-text">
          <div class="up-banner-title">${stale ? `Host agent on ${node} is out of date` : `Host agent on ${node} is not responding`}</div>
          <div class="up-banner-desc">${stale
            ? '<span class="agent-why">The dashboard was updated but the host agent still runs older code, so actions that go through it (updates, fan, NAS, DNS) can fail with “operation not allowed”. </span>Update it on the Pi:'
            : '<span class="agent-why">Actions that need host access (updates, fan, NAS, DNS) will fail until it is back. </span>Restart it on the Pi:'}
            <div class="agent-cmd"><code>${escNodeName(cmd)}</code><button type="button" data-ab="copy">Copy</button></div>
          </div>
        </div>
        <div class="up-banner-actions"><button type="button" class="set-btn set-btn-detect" data-ab="check">${DETECT_ICON}<span>Check again</span></button></div>
      </div>`;
    slot.querySelector('[data-ab=copy]').onclick = async (e) => {
      const b = e.currentTarget;
      b.textContent = (await copyText(cmd)) ? 'Copied' : 'Copy failed';
      setTimeout(() => { b.textContent = 'Copy'; }, 1500);
    };
    slot.querySelector('[data-ab=check]').onclick = async (e) => {
      const b = e.currentTarget;
      b.disabled = true; b.querySelector('span').textContent = 'Checking…';
      await check();
      if (status?.state === 'ok') toast('success', 'Host agent', `The agent on ${status.node || 'this Pi'} is up to date`);
    };
  }

  /** Keep the banner at the top of whichever page is showing. */
  function place() {
    const host = document.querySelector('.rapisys-page') || (activePage === 'overview' ? $('.container') : null);
    if (host && slot.parentElement !== host) host.prepend(slot);
  }

  async function check() {
    try { status = await api('/health/agent'); } catch { status = null; }
    render();
    place();
  }

  function start() {
    check();
    clearInterval(timer);
    timer = poll(check, 300e3);
  }

  return { start, check, place };
})();

function route() {
  const id = (window.location.hash.replace(/^#\//, '') || 'overview').split('?')[0];
  const page = PAGES.find((p) => p.id === id) ? id : 'overview';
  if (page === activePage) return;
  // teardown
  activeRenderer?.unmount?.();
  activeRenderer = null;
  $('.rapisys-page')?.remove();
  // Portaled dropdown lists live on <body>, outside the page host, so they
  // survive the host being torn down. Remove them all on navigation — every
  // page rebuilds its own selects on mount.
  document.querySelectorAll('body > .rsel-list').forEach((l) => l.remove());

  const legacy = $('.container');
  document.querySelectorAll('.nav-item').forEach((n) =>
    n.classList.toggle('active', n.dataset.page === page));

  if (page === 'overview') {
    if (legacy) legacy.style.display = '';
    document.body.classList.remove('rapisys-subpage');
    // F6: apply any saved layout (order/visibility) to the native dashboard.
    initOverviewLayout();
  } else {
    if (legacy) legacy.style.display = 'none';
    document.body.classList.add('rapisys-subpage');
    const host = el('main', 'rapisys-page container');
    document.body.appendChild(host);
    const renderer = pageRenderers[page] || comingSoonPage(page);
    renderer.mount(host);
    enhanceSelects(host);
    activeRenderer = renderer;
  }
  activePage = page;
  nodeSwitcher?.place();
  agentBanner.place();
}

// The node switcher picked another node. Requests already follow it
// (node-context.js); remount the current page so it reloads from that node,
// staying on the same page and, where possible, the same inner tab.
let nodeSwitcher = null;
window.addEventListener('rapisys:nodechange', () => {
  const tab = document.querySelector('.rapisys-page .page-tab-active')?.dataset.tab;
  if (activePage !== 'overview') {
    activePage = null;
    route();
    if (tab) document.querySelector(`.rapisys-page [data-tab="${tab}"]`)?.click();
  } else {
    // Each node has its own dashboards and widget layout.
    reloadOverviewLayout();
  }
  setNavRebootDot(null);
  if (_globalCheckTimer) startGlobalCheckPoll(document.querySelector('.nav-checking'));
  containerBells.load();
  agentBanner.check();
});

function comingSoonPage(id) {
  return {
    mount(host) {
      const label = PAGES.find((p) => p.id === id)?.label || id;
      host.appendChild(el('div', 'card soon-card', `
        <div class="card-header"><span class="card-title">${label}</span></div>
        <div class="card-body"><p class="soon-text">This section ships in an upcoming RaPiSys phase.</p></div>`));
    },
    unmount() {},
  };
}

// ---------------------------------------------------------------------------
// Hardware page
// ---------------------------------------------------------------------------

pageRenderers.hardware = (() => {
  let timer = null;
  let range = localStorage.getItem('hwRange') || '24h';

  async function refreshLive(host) {
    let hw;
    try { hw = await api('/hardware'); } catch { return; }
    const set = (sel, val) => { const n = $(sel, host); if (n) n.textContent = val; };

    // Fan
    set('[data-hw=rpm]', hw.fan.present ? `${hw.fan.rpm.toLocaleString()} RPM` : 'No cooler detected');
    set('[data-hw=mode]', hw.fan.present ? hw.fan.mode : '—');
    const dutyBar = $('[data-hw=dutybar]', host);
    if (dutyBar) dutyBar.style.width = `${hw.fan.present ? hw.fan.dutyPercent : 0}%`;
    set('[data-hw=duty]', hw.fan.present ? `${hw.fan.dutyPercent}%` : '—');
    if (hw.fan.present) pageRenderers.hardware._syncSlider?.(hw.fan.dutyPercent);

    // Thermal
    set('[data-hw=temp]', hw.thermal.cpuTemp !== null ? `${hw.thermal.cpuTemp.toFixed(1)}°C` : '—');
    const thr = hw.thermal.throttle;
    set('[data-hw=throttle]', !thr.available ? 'n/a'
      : thr.active.length ? thr.active.join(', ') : 'none');
    $('[data-hw=throttle]', host)?.classList.toggle('hw-bad', thr.active.length > 0);

    // Power
    set('[data-hw=freq]', hw.power.cpuFreqMhz ? `${hw.power.cpuFreqMhz} MHz` : '—');
    set('[data-hw=corev]', hw.power.coreVolts ? `${hw.power.coreVolts.toFixed(3)} V` : '—');
    set('[data-hw=supply]', hw.power.supply5v ? `${hw.power.supply5v.toFixed(2)} V` : '—');
    set('[data-hw=watts]', hw.power.watts ? `${hw.power.watts.toFixed(1)} W` : '—');
    const uv = $('[data-hw=undervolt]', host);
    if (uv) {
      uv.textContent = hw.power.undervoltageNow ? 'UNDERVOLTAGE'
        : hw.power.undervoltageOccurred ? 'occurred since boot' : 'ok';
      uv.classList.toggle('hw-bad', hw.power.undervoltageNow);
      uv.classList.toggle('hw-warn', !hw.power.undervoltageNow && hw.power.undervoltageOccurred);
    }
  }

  async function refreshHistory(host) {
    try {
      const data = await api(`/history?metric=temp.cpu&range=${range}`);
      const canvas = $('[data-hw=tempchart]', host);
      if (canvas) drawSeries(canvas, data.points, { color: '#f97316', unit: '°' });
    } catch { /* chart stays empty */ }
  }

  async function setFan(body) {
    try {
      await api('/hardware/fan', { method: 'POST', body });
      toast('success', 'Fan', body.mode === 'auto' ? 'Automatic control restored' : `Duty set to ${body.dutyPercent}%`);
    } catch (err) {
      toast('error', 'Fan control', err.message);
    }
  }


  // Gated Case (Pironman) card — hidden unless enabled + installed.
  const PIR_FAN_MODES = ['Always On', 'Performance', 'Cool', 'Balanced', 'Quiet'];
  let pirCardWired = false;
  async function refreshPironmanCard(host) {
    const card = $('[data-pir-hw]', host);
    if (!card) return;
    let d = null;
    try { d = await api('/pironman/status'); } catch { card.style.display = 'none'; return; }
    if (!d || d.installed !== true) { card.style.display = 'none'; return; }
    card.style.display = '';

    const fan = d.fan || {}, rgb = d.rgb || {}, disp = d.display || {};
    const set = (sel, val) => { const n = $(sel, card); if (n) n.textContent = val; };
    const badge = $('[data-pir=badge]', card);
    if (badge) badge.innerHTML = d.apiReachable ? statusPill('live', 'Live') : (d.serviceActive === false ? statusPill('off', 'Stopped') : statusPill('warn', 'File'));
    set('[data-pir=device]', (d.model || 'Pironman') + (d.version ? ' · v' + d.version : ''));
    set('[data-pir=rgb]', rgb.enable ? 'On' : 'Off');
    set('[data-pir=rgbstyle]', rgb.enable ? `${String(rgb.style || '—').replace('_', ' ')} · ${rgb.color || '—'}` : '—');
    const swatch = $('[data-pir=rgbswatch]', card);
    if (swatch) {
      const col = rgb.enable && /^#?[0-9a-fA-F]{6}$/.test(String(rgb.color || '')) ? (String(rgb.color).startsWith('#') ? rgb.color : '#' + rgb.color) : null;
      if (col) { swatch.style.background = col; swatch.style.display = ''; }
      else { swatch.style.display = 'none'; }
    }
    set('[data-pir=rgbbs]', rgb.enable ? `${rgb.brightness ?? 0}% / ${rgb.speed ?? 0}%` : '—');

    // Fan-mode cycle button: show current mode, click advances to the next.
    const fanBtn = $('[data-pir=fanmode]', card);
    const fanIdx = Number.isInteger(fan.mode) ? fan.mode : 0;
    if (fanBtn) { fanBtn.dataset.idx = String(fanIdx); const v = $('[data-pir=fanmodev]', fanBtn); if (v) v.textContent = PIR_FAN_MODES[fanIdx] || '—'; }

    // Fan-LED segmented
    const seg = $('[data-pir-seg=fanled]', card);
    if (seg && !seg.dataset.built) {
      seg.innerHTML = ['off', 'follow', 'on'].map((v) => `<button data-v="${v}">${v[0].toUpperCase() + v.slice(1)}</button>`).join('');
      seg.dataset.built = '1';
    }
    if (seg) seg.querySelectorAll('button').forEach((b) => b.classList.toggle('on', (fan.led || 'follow') === b.dataset.v));

    if (pirCardWired) return;   // wire interactions once
    pirCardWired = true;
    const apply = async (patch, label) => {
      try { await api('/pironman/config', { method: 'POST', body: patch }); toast('success', 'Case', label); refreshPironmanCard(host); }
      catch (e) { toast('error', 'Case', e.message); }
    };
    if (fanBtn) fanBtn.addEventListener('click', () => { const next = ((Number(fanBtn.dataset.idx) || 0) + 1) % PIR_FAN_MODES.length; apply({ gpio_fan_mode: next }, 'Fan mode: ' + PIR_FAN_MODES[next]); });
    if (seg) seg.addEventListener('click', (e) => { const b = e.target.closest('button'); if (b) apply({ gpio_fan_led: b.dataset.v }, 'Fan LED: ' + b.dataset.v); });
  }

  return {
    mount(host) {
      host.innerHTML = `
      <div class="page-lead">${pageHeader('hardware', 'Hardware')}</div>
      <div class="rapisys-grid">
        <div class="card">
          <div class="card-header">
            <div class="card-icon temp-icon"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 2v8M12 18a4 4 0 1 0 0-8 4 4 0 0 0 0 8z"/></svg></div>
            <span class="card-title">Active Cooling</span>
          </div>
          <div class="card-body">
            <div class="hw-big" data-hw="rpm">—</div>
            <div class="hw-row"><span>Duty cycle</span><span data-hw="duty">—</span></div>
            <div class="hw-bar"><div class="hw-bar-fill" data-hw="dutybar"></div></div>
            <div class="hw-row"><span>Mode</span><span class="hw-mode" data-hw="mode">—</span></div>
            <div class="hw-controls hw-fan-controls">
              <button class="action-btn hw-fan-btn" data-fan="auto">Auto</button>
              <input type="range" min="0" max="100" value="50" data-fan="slider" aria-label="Manual fan duty">
              <button class="action-btn hw-fan-btn" data-fan="apply"><span>Set</span><span data-fan="pct">50</span><span>%</span></button>
            </div>
            <p class="hw-hint">Manual control requires the RaPiSys host agent.</p>
          </div>
        </div>

        <div class="card">
          <div class="card-header">
            <div class="card-icon cpu-icon"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M14 14.76V3.5a2.5 2.5 0 0 0-5 0v11.26a4.5 4.5 0 1 0 5 0z"/></svg></div>
            <span class="card-title">Thermal</span>
            <select class="hw-range" data-hw="range" aria-label="History range">
              <option value="1h">1h</option><option value="6h">6h</option>
              <option value="24h">24h</option><option value="7d">7d</option><option value="30d">30d</option>
            </select>
          </div>
          <div class="card-body">
            <div class="hw-big" data-hw="temp">—</div>
            <canvas class="hw-chart" data-hw="tempchart" height="120"></canvas>
            <div class="hw-row"><span>Throttling</span><span data-hw="throttle">—</span></div>
            <p class="hw-hint">GPU shares the SoC sensor on Pi 5.</p>
          </div>
        </div>

        <div class="card">
          <div class="card-header">
            <div class="card-icon memory-icon"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M13 2 3 14h9l-1 8 10-12h-9l1-8z"/></svg></div>
            <span class="card-title">Power</span>
          </div>
          <div class="card-body">
            <div class="hw-row"><span>CPU frequency</span><span data-hw="freq">—</span></div>
            <div class="hw-row"><span>Core voltage</span><span data-hw="corev">—</span></div>
            <div class="hw-row"><span>5V supply (PMIC)</span><span data-hw="supply">—</span></div>
            <div class="hw-row"><span>Board power</span><span data-hw="watts">—</span></div>
            <div class="hw-row"><span>Undervoltage</span><span data-hw="undervolt">—</span></div>
          </div>
        </div>
        <div class="card" data-pir-hw style="display:none">
          <div class="card-header">
            <div class="card-icon" style="background:rgba(37,201,221,.12)"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="4" y="3" width="16" height="18" rx="2"/><path d="M8 7h2M8 11h2M8 15h2"/><circle cx="15.5" cy="9" r="1.6"/></svg></div>
            <span class="card-title">Case</span>
            <span class="hw-mode" data-pir="badge" style="margin-left:auto"></span>
          </div>
          <div class="card-body">
            <div class="hw-row"><span>Device</span><span data-pir="device">—</span></div>
            <div class="hw-row"><span>Fan mode</span><button class="pir-cycle" data-pir="fanmode" aria-label="Case fan mode (click to change)"><span class="pir-cycle-arr">‹</span><span class="pir-cycle-v" data-pir="fanmodev">—</span><span class="pir-cycle-arr">›</span></button></div>
            <div class="hw-row"><span>Fan LED</span><span class="pir-seg" data-pir-seg="fanled"></span></div>
            <div class="hw-row"><span>RGB</span><span data-pir="rgb">—</span></div>
            <div class="hw-row"><span>Style / colour</span><span class="pir-style"><span class="pir-swatch" data-pir="rgbswatch"></span><span data-pir="rgbstyle">—</span></span></div>
            <div class="hw-row"><span>Brightness / speed</span><span data-pir="rgbbs">—</span></div>
            <p class="hw-hint">Fan mode &amp; LED apply via the host agent. <a class="net-link" href="#/settings?tab=pironman">Adjust RGB &amp; display in Settings → Case ↗</a></p>
          </div>
        </div>
      </div>`;

      $('[data-hw=range]', host).value = range;
      $('[data-hw=range]', host).addEventListener('change', (e) => {
        range = e.target.value; localStorage.setItem('hwRange', range); refreshHistory(host);
      });
      const slider = $('[data-fan=slider]', host);
      const pctEl = $('[data-fan=pct]', host);
      slider.addEventListener('input', (e) => {
        slider.dataset.touched = Date.now();   // pause auto-mirror while dragging
        pctEl.textContent = e.target.value;
      });
      // In auto mode the slider mirrors the live duty so the knob tracks the
      // governor; paused for 8s after the user last moved it.
      pageRenderers.hardware._syncSlider = (dutyPercent) => {
        if (document.activeElement === slider) return;
        if (Date.now() - Number(slider.dataset.touched || 0) < 8000) return;
        slider.value = Math.round(dutyPercent);
        pctEl.textContent = Math.round(dutyPercent);
      };
      $('[data-fan=auto]', host).addEventListener('click', async () => {
        await setFan({ mode: 'auto' });
        slider.dataset.touched = 0;            // allow immediate mirroring
        refreshLive(host);
      });
      $('[data-fan=apply]', host).addEventListener('click', () =>
        setFan({ dutyPercent: Number(slider.value) }));

      refreshLive(host); refreshHistory(host);
      refreshPironmanCard(host);
      timer = poll(() => Promise.all([refreshLive(host), refreshPironmanCard(host)]), 3000);
      this._histTimer = poll(() => refreshHistory(host), 30000);
    },
    unmount() {
      clearInterval(timer);
      clearInterval(this._histTimer);
    },
  };
})();

// ---------------------------------------------------------------------------
// Sessions page
// ---------------------------------------------------------------------------

pageRenderers.sessions = (() => {
  let timer = null;
  let term = null, termFit = null, termWs = null, termResizeObs = null;   // SSH terminal state
  let vncRfb = null;                                                       // VNC client state
  let histOffset = 0, histTotal = 0;                                      // Login History pager state
  const HIST_LIMIT = 50;

  function teardownTerm() {
    try { termWs && termWs.close(); } catch { /* */ }
    try { termResizeObs && termResizeObs.disconnect(); } catch { /* */ }
    try { term && term.dispose(); } catch { /* */ }
    termWs = null; term = null; termFit = null; termResizeObs = null;
  }
  function teardownVnc() {
    try { vncRfb && vncRfb.disconnect(); } catch { /* */ }
    vncRfb = null;
  }

  // Open an in-browser SSH terminal (xterm.js ↔ WebSocket ↔ host sshd).
  async function openTerminal(host) {
    const wrap = $('[data-sess=termwrap]', host);
    if (!wrap) return;
    // The browser bridges are WebSockets on the node serving this page; they
    // are not relayed, so they would open a session on the wrong machine.
    if (isRemoteNode()) {
      wrap.innerHTML = `<p class="sess-empty">In-browser SSH reaches only the node serving this page. Open ${escNodeName(currentNode().name)}'s dashboard directly to use it.</p>`;
      return;
    }
    let cfg;
    try { cfg = await api('/remote/config'); } catch { wrap.innerHTML = '<p class="sess-empty">Could not load remote-access config.</p>'; return; }
    if (!cfg.enabled || !cfg.ssh.enabled) {
      wrap.innerHTML = '<p class="sess-empty">In-browser SSH is disabled. Enable it in Settings → Remote Access.</p>';
      return;
    }
    if (!cfg.sshKeyConfigured || !cfg.ssh.username) {
      wrap.innerHTML = '<p class="sess-empty">SSH key or username not configured. Finish setup in Settings → Remote Access.</p>';
      return;
    }
    wrap.innerHTML = '<div class="rt-toolbar"><span class="rt-status" data-rt="status">Connecting…</span><span style="flex:1"></span><button class="set-btn rt-btn" data-rt="fs">⛶ Fullscreen</button><button class="set-btn rt-btn" data-rt="popout">⧉ New Window</button></div><div class="rt-term" data-rt="term"></div>';
    const [{ Terminal }, { FitAddon }] = await Promise.all([
      import('@xterm/xterm'), import('@xterm/addon-fit'),
    ]);
    await import('@xterm/xterm/css/xterm.css');
    const statusEl = $('[data-rt=status]', host);
    term = new Terminal({ cursorBlink: true, fontSize: 13, fontFamily: 'ui-monospace, monospace',
      theme: { background: '#0a0a0a', foreground: '#e8e8f0', cursor: '#00d4ff' } });
    termFit = new FitAddon();
    term.loadAddon(termFit);
    term.open($('[data-rt=term]', host));
    try { termFit.fit(); } catch { /* */ }

    const proto = location.protocol === 'https:' ? 'wss' : 'ws';
    termWs = new WebSocket(`${proto}://${location.host}/api/remote/ws/ssh`);
    termWs.binaryType = 'arraybuffer';
    termWs.onopen = () => {
      if (statusEl) { statusEl.textContent = 'Connected'; statusEl.className = 'rt-status rt-ok'; }
      sendResize();
    };
    termWs.onmessage = (e) => {
      const data = typeof e.data === 'string' ? e.data : new Uint8Array(e.data);
      term.write(data);
    };
    termWs.onclose = () => { if (statusEl) { statusEl.textContent = 'Disconnected'; statusEl.className = 'rt-status rt-off'; } };
    termWs.onerror = () => { if (statusEl) { statusEl.textContent = 'Connection error'; statusEl.className = 'rt-status rt-off'; } };
    term.onData((d) => { if (termWs && termWs.readyState === 1) termWs.send(d); });
    const sendResize = () => {
      try { termFit.fit(); } catch { /* */ }
      if (termWs && termWs.readyState === 1) termWs.send(JSON.stringify({ type: 'resize', cols: term.cols, rows: term.rows }));
    };
    termResizeObs = new ResizeObserver(() => sendResize());
    termResizeObs.observe($('[data-rt=term]', host));

    // Fullscreen the terminal pane (native Fullscreen API).
    const fsBtn = $('[data-rt=fs]', host);
    if (fsBtn) fsBtn.onclick = () => {
      const el2 = wrap;
      if (!document.fullscreenElement) { el2.requestFullscreen?.().then(() => setTimeout(sendResize, 100)).catch(() => {}); el2.classList.add('rt-fs'); }
      else { document.exitFullscreen?.(); el2.classList.remove('rt-fs'); }
    };
    document.addEventListener('fullscreenchange', () => {
      if (!document.fullscreenElement) wrap.classList.remove('rt-fs');
      setTimeout(sendResize, 120);
    });

    // Pop the terminal out into its own browser window (own SSH session).
    const poBtn = $('[data-rt=popout]', host);
    if (poBtn) poBtn.onclick = () => {
      const w = window.open(`${location.origin}/#/sessions?pop=terminal`, 'rapisys-terminal',
        'width=960,height=600,menubar=no,toolbar=no,location=no,status=no');
      if (w) { try { w.focus(); } catch { /* */ } }
      else toast('info', 'Terminal', 'Popup blocked — allow popups for this site');
    };
  }

  // Open an in-browser VNC desktop (noVNC ↔ WebSocket ↔ host VNC server).
  async function openDesktop(host) {
    const wrap = $('[data-sess=vncwrap]', host);
    if (!wrap) return;
    // The browser bridges are WebSockets on the node serving this page; they
    // are not relayed, so they would open a session on the wrong machine.
    if (isRemoteNode()) {
      wrap.innerHTML = `<p class="sess-empty">In-browser VNC reaches only the node serving this page. Open ${escNodeName(currentNode().name)}'s dashboard directly to use it.</p>`;
      return;
    }
    let cfg;
    try { cfg = await api('/remote/config'); } catch { wrap.innerHTML = '<p class="sess-empty">Could not load remote-access config.</p>'; return; }
    if (!cfg.enabled || !cfg.vnc.enabled) {
      wrap.innerHTML = '<p class="sess-empty">In-browser VNC is disabled. Enable it in Settings → Remote Access.</p>';
      return;
    }
    wrap.innerHTML = '<div class="rt-toolbar"><span class="rt-status" data-rt="vstatus">Connecting…</span><span style="flex:1"></span><button class="set-btn rt-btn" data-rt="vfs">⛶ Fullscreen</button><button class="set-btn rt-btn" data-rt="vpopout">⧉ New Window</button></div><div class="rt-vnc" data-rt="vnc"></div>';
    const statusEl = $('[data-rt=vstatus]', host);
    const RFB = (await import('@novnc/novnc')).default;
    const proto = location.protocol === 'https:' ? 'wss' : 'ws';
    try {
      // The bridge presents a plain (already-authenticated) RFB stream — it
      // terminates wayvnc's VeNCrypt/TLS + login upstream — so noVNC connects
      // with no credentials of its own.
      vncRfb = new RFB($('[data-rt=vnc]', host), `${proto}://${location.host}/api/remote/ws/vnc`);
      vncRfb.scaleViewport = true;
      vncRfb.addEventListener('connect', () => { if (statusEl) { statusEl.textContent = 'Connected'; statusEl.className = 'rt-status rt-ok'; } });
      vncRfb.addEventListener('disconnect', (e) => {
        if (statusEl) {
          const clean = e.detail?.clean;
          statusEl.textContent = clean ? 'Disconnected' : 'Disconnected — check VNC login/settings';
          statusEl.className = 'rt-status rt-off';
        }
      });
      vncRfb.addEventListener('securityfailure', (e) => { if (statusEl) { statusEl.textContent = 'Auth failed: ' + (e.detail?.reason || ''); statusEl.className = 'rt-status rt-off'; } });
      const vfsBtn = $('[data-rt=vfs]', host);
      if (vfsBtn) vfsBtn.onclick = () => {
        if (!document.fullscreenElement) { wrap.requestFullscreen?.().catch(() => {}); wrap.classList.add('rt-fs'); }
        else { document.exitFullscreen?.(); wrap.classList.remove('rt-fs'); }
      };
      const vpoBtn = $('[data-rt=vpopout]', host);
      if (vpoBtn) vpoBtn.onclick = () => {
        const w = window.open(`${location.origin}/#/sessions?pop=desktop`, 'rapisys-desktop',
          'width=1100,height=720,menubar=no,toolbar=no,location=no,status=no');
        if (w) { try { w.focus(); } catch { /* */ } }
        else toast('info', 'Desktop', 'Popup blocked — allow popups for this site');
      };
    } catch (err) {
      wrap.innerHTML = `<p class="sess-empty">VNC error: ${esc(err.message)}</p>`;
    }
  }

  const fmtDur = (ms) => {
    if (ms == null) return '—';
    const m = Math.floor(ms / 60000), h = Math.floor(m / 60), d = Math.floor(h / 24);
    return d ? `${d}d ${h % 24}h` : h ? `${h}h ${m % 60}m` : `${m}m`;
  };
  const fmtTime = (ts) => rapisysFmtTime(ts);
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  async function refresh(host) {
    let snap;
    try { snap = await api('/sessions'); } catch { return; }
    const now = Date.now();

    const row4 = (cells) => `<div class="sess-row">${cells.map((c) => `<span>${c}</span>`).join('')}</div>`;
    const sshHtml = snap.ssh.length
      ? snap.ssh.map((s) => row4([
          `<b>${esc(s.username)}</b> <span class="sess-tty">${esc(s.meta?.tty || '')}</span>`,
          esc(s.source), fmtDur(now - s.startedAt),
          s.meta?.sessionId
            ? `<button class="inv-act inv-act-danger sess-kick" data-kick="${esc(s.meta.sessionId)}" data-who="${esc(s.username)}@${esc(s.source)}" title="Disconnect ${esc(s.username)}@${esc(s.source)}"><svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M18.36 6.64a9 9 0 1 1-12.73 0"/><line x1="12" y1="2" x2="12" y2="12"/></svg></button>`
            : (s.idleMs != null ? `idle ${fmtDur(s.idleMs)}` : '—'),
        ])).join('')
      : '<p class="sess-empty">No active SSH sessions</p>';

    const vncHtml = snap.vnc.length
      ? snap.vnc.map((s) => row4([
          `<b>${esc(s.meta?.server || 'VNC')}</b>`, esc(s.source),
          'connected', `port ${s.meta?.peerPort ?? ''}`,
        ])).join('')
      : '<p class="sess-empty">No active VNC connections</p>';

    const ts = snap.tailscale;
    const onlinePeers = (ts.peers || []).filter((p) => p.online);
    const tsHtml = !ts.installed
      ? '<p class="sess-empty">Tailscale not detected on this Pi</p>'
      : (onlinePeers.length ? onlinePeers.map((p) => row4([
          `<span class="sess-dot on"></span> <b>${esc(p.username)}</b>`,
          esc(p.source), esc(p.os),
          'active now',
        ])).join('') : '<p class="sess-empty">No active Tailscale sessions</p>');

    const consoleHtml = (snap.console || []).length
      ? snap.console.map((s) => row4([
          `<b>${esc(s.username)}</b> <span class="sess-tty">${esc(s.meta?.tty || '')}</span>`,
          'physical console', s.startedAt ? fmtDur(now - s.startedAt) : '—',
          s.idleMs != null ? `idle ${fmtDur(s.idleMs)}` : '—',
        ])).join('')
      : '<p class="sess-empty">No local console sessions</p>';
    $('[data-sess=ssh]', host).innerHTML = sshHtml;
    if ($('[data-sess=console]', host)) $('[data-sess=console]', host).innerHTML = consoleHtml;
    $('[data-sess=vnc]', host).innerHTML = vncHtml;
    $('[data-sess=ts]', host).innerHTML = tsHtml;
    // animate the type glyph when that type has live sessions
    const setActive = (type, on) => { const h = $(`[data-sess-head=${type}]`, host); if (h) h.classList.toggle('sess-h-live', on); };
    setActive('ssh', snap.ssh.length > 0);
    setActive('console', (snap.console || []).length > 0);
    setActive('vnc', snap.vnc.length > 0);
    setActive('ts', onlinePeers.length > 0);
    host.querySelectorAll('[data-kick]').forEach((b) => b.onclick = async () => {
      if (!await rapisysConfirm(`Disconnect ${b.dataset.who}? Their session ends immediately.`,
        { danger: true, confirmLabel: 'Disconnect' })) return;
      try {
        await api(`/sessions/${b.dataset.kick}/terminate`, { method: 'POST', body: {} });
        toast('success', 'Sessions', `Disconnected ${b.dataset.who}`);
        refresh(host);
      } catch (err) { toast('error', 'Sessions', err.message); }
    });
    $('[data-sess=counts]', host).textContent =
      `${snap.ssh.length} SSH · ${snap.vnc.length} VNC · ${ts.peers?.filter((p) => p.online).length || 0} Tailscale online`;
  }

  async function refreshHistory(host, resetPage) {
    if (resetPage) histOffset = 0;
    try {
      const rangeSel = $('[data-hist=range]', host);
      const range = (rangeSel && rangeSel.value) || '7d';
      const kind = ($('[data-hist=kind]', host) && $('[data-hist=kind]', host).value) || '';
      let qs = `${kind ? `kind=${encodeURIComponent(kind)}&` : ''}`;
      if (range === 'custom') {
        const fromV = $('[data-hist=from]', host) && $('[data-hist=from]', host).value;
        const toV = $('[data-hist=to]', host) && $('[data-hist=to]', host).value;
        if (!fromV && !toV) { $('[data-sess=hist]', host).innerHTML = '<p class="sess-empty">Pick a From and/or To date.</p>'; return; }
        const fromMs = fromV ? new Date(fromV + 'T00:00:00').getTime() : 0;
        const toMs = toV ? new Date(toV + 'T23:59:59').getTime() : Date.now();
        qs += `from=${fromMs}&to=${toMs}`;
      } else {
        qs += `range=${encodeURIComponent(range)}`;
      }
      qs += `&limit=${HIST_LIMIT}&offset=${histOffset}`;
      const data = await api(`/sessions/history?${qs}`);
      histTotal = data.total || 0;
      const el2 = $('[data-sess=hist]', host);
      if (!el2) return;
      if (!data.history.length) { el2.innerHTML = '<p class="sess-empty">No login history for this filter</p>'; return; }
      const KIND_LABEL = { ssh: 'SSH', console: 'Console', vnc: 'VNC', tailscale: 'Tailscale' };
      const to = Math.min(histOffset + HIST_LIMIT, histTotal);
      el2.innerHTML = `
        <div class="sess-hist-head">
          <span>User</span><span>Type</span><span>Source</span><span>Started</span><span>Duration</span>
        </div>
        ${data.history.map((h) => `
          <div class="sess-row sess-hist-row">
            <span><b>${esc(h.username)}</b></span>
            <span><span class="sess-type-badge sess-type-${esc(h.kind)}">${esc(KIND_LABEL[h.kind] || h.kind)}</span></span>
            <span>${esc(h.source || '—')}</span>
            <span>${fmtTime(h.started_at)}</span>
            <span>${h.ended_at ? fmtDur(h.ended_at - h.started_at) : '<span class="sess-live sess-live-anim">● active</span>'}</span>
          </div>`).join('')}
        ${histTotal > HIST_LIMIT ? `
        <div class="inv-pager">
          <span class="inv-count">${histOffset + 1}\u2013${to} of ${histTotal}</span>
          <button class="net-toggle" data-hist="prev" ${histOffset === 0 ? 'disabled' : ''}>Prev</button>
          <button class="net-toggle" data-hist="next" ${to >= histTotal ? 'disabled' : ''}>Next</button>
        </div>` : ''}`;
      const prevBtn = $('[data-hist=prev]', host), nextBtn = $('[data-hist=next]', host);
      if (prevBtn) prevBtn.onclick = () => { histOffset = Math.max(0, histOffset - HIST_LIMIT); refreshHistory(host); };
      if (nextBtn) nextBtn.onclick = () => { histOffset += HIST_LIMIT; refreshHistory(host); };
    } catch { /* keep last */ }
  }

  return {
    mount(host) {
      host.innerHTML = `
      <div class="page-lead">${pageHeader('sessions', 'Sessions')}</div>
      <div class="rapisys-grid">
        <div class="card sess-span">
          ${pageTabs([
            { id: 'active', label: 'Active Sessions', icon: '<path d="M22 12h-4l-3 9L9 3l-3 9H2"/>' },
            { id: 'history', label: 'Login History', icon: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>' },
            { id: 'terminal', label: 'Terminal', icon: '<rect x="3" y="4" width="18" height="16" rx="2"/><path d="m7 9 3 3-3 3M13 15h4"/>' },
            { id: 'desktop', label: 'Desktop', icon: '<rect x="2" y="3" width="20" height="14" rx="2"/><path d="M8 21h8M12 17v4"/>' },
          ])}
          <div class="card-body" data-pane="active">
            <div class="sess-counts" data-sess="counts" style="margin-bottom:14px"></div>
            <h4 class="sess-h sess-h-typed" data-sess-head="ssh"><svg class="sess-h-ic" viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="4" width="18" height="16" rx="2"/><path d="m7 9 3 3-3 3M13 15h4"/></svg><span>SSH</span></h4><div data-sess="ssh"></div>
            <h4 class="sess-h sess-h-typed" data-sess-head="console"><svg class="sess-h-ic" viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><rect x="2" y="3" width="20" height="14" rx="2"/><path d="M8 21h8M12 17v4"/></svg><span>Local console</span></h4><div data-sess="console"></div>
            <h4 class="sess-h sess-h-typed" data-sess-head="vnc"><svg class="sess-h-ic" viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><rect x="2" y="4" width="20" height="14" rx="2"/><path d="M2 9h20M7 14h2M11 14h6"/></svg><span>VNC</span></h4><div data-sess="vnc"></div>
            <h4 class="sess-h sess-h-typed" data-sess-head="ts"><svg class="sess-h-ic" viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12.55a11 11 0 0 1 14 0M2 8.82a16 16 0 0 1 20 0M8.5 16.43a6 6 0 0 1 7 0"/><circle cx="12" cy="20" r="1"/></svg><span>Tailscale</span></h4><div data-sess="ts"></div>
          </div>
          <div class="card-body" data-pane="history" style="display:none">
            <div class="sess-hist-filters">
              <label>Range
                <select data-hist="range">
                  <option value="24h">Last 24 hours</option>
                  <option value="7d" selected>Last 7 days</option>
                  <option value="30d">Last 30 days</option>
                  <option value="90d">Last 90 days</option>
                  <option value="custom">Custom…</option>
                </select>
              </label>
              <label data-hist-custom hidden>From
                <input type="date" data-hist="from">
              </label>
              <label data-hist-custom hidden>To
                <input type="date" data-hist="to">
              </label>
              <label>Type
                <select data-hist="kind">
                  <option value="">All types</option>
                  <option value="ssh">SSH</option>
                  <option value="console">Local console</option>
                  <option value="vnc">VNC</option>
                  <option value="tailscale">Tailscale</option>
                </select>
              </label>
            </div>
            <div data-sess="hist"></div>
          </div>
          <div class="card-body" data-pane="terminal" style="display:none">
            <div data-sess="termwrap"></div>
          </div>
          <div class="card-body" data-pane="desktop" style="display:none">
            <div data-sess="vncwrap"></div>
          </div>
        </div>
      </div>`;
      let histEnhanced = false;
      wirePageTabs(host, (tab) => {
        // tear down any live remote session when leaving its tab
        teardownTerm(); teardownVnc();
        if (tab === 'terminal') openTerminal(host);
        if (tab === 'desktop') openDesktop(host);
        // enhance the history filter selects the first time the pane is visible
        // (enhancing while display:none gives them a zero-size anchor rect)
        if (tab === 'history' && !histEnhanced) { histEnhanced = true; enhanceSelects(host); }
      });
      // login-history filters
      const rangeSel = $('[data-hist=range]', host);
      const toggleCustom = () => {
        const on = rangeSel && rangeSel.value === 'custom';
        host.querySelectorAll('[data-hist-custom]').forEach((l) => { l.hidden = !on; });
      };
      if (rangeSel) rangeSel.addEventListener('change', () => { toggleCustom(); refreshHistory(host, true); });
      const kindSel = $('[data-hist=kind]', host);
      if (kindSel) kindSel.addEventListener('change', () => refreshHistory(host, true));
      ['from', 'to'].forEach((f) => {
        const inp = $(`[data-hist=${f}]`, host);
        if (inp) inp.addEventListener('change', () => refreshHistory(host, true));
      });
      refresh(host); refreshHistory(host, true);
      timer = poll(() => Promise.all([refresh(host), refreshHistory(host)]), 10000);
      // popout window: ?pop=terminal|desktop → jump straight to that tab and
      // strip the nav rail/header for a clean standalone window.
      const popMatch = location.hash.match(/pop=(terminal|desktop)/);
      if (popMatch) {
        document.body.classList.add('rapisys-popout');
        const tbtn = host.querySelector(`[data-tab=${popMatch[1]}]`);
        if (tbtn) tbtn.click();
      }
    },
    unmount() { clearInterval(timer); teardownTerm(); teardownVnc(); },
  };
})();

// ---------------------------------------------------------------------------
// Alerts page
// ---------------------------------------------------------------------------

pageRenderers.alerts = (() => {
  let timer = null, editingId = null;   // editingId: rule being edited (null = adding new)
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const SEV_CLASS = { info: 'sev-info', warning: 'sev-warning', critical: 'sev-critical' };
  // Container health rule form state (metric 'docker.health').
  let liveContainers = [];
  let hc = { scope: 'some', picked: new Set(), excluded: new Set(), one: '' };

  function metricKind(key) {
    if (key === 'docker.health') return 'health';
    if (/^service\..+\.up$/.test(key)) return 'service';
    if (/^docker\..+\.up$/.test(key)) return 'container';
    if (/^net\..+\.(rx|tx)$/.test(key)) return 'net';
    return 'num';
  }

  // Shows the right condition inputs for the selected metric (numeric
  // op+threshold, or a plain Down/Back-up select for service & container
  // status), and keeps the underlying op/threshold in sync either way so the
  // submit handler never needs to special-case status rules.
  function syncCondition(host, { fromEdit = false } = {}) {
    const key = $('[data-new=metric]', host).value;
    const kind = metricKind(key);
    const condNum = $('[data-new=condnum]', host);
    const condState = $('[data-new=condstate]', host);
    const hint = $('[data-new=unithint]', host);
    const stateSel = $('[data-new=state]', host);
    const opSel = $('[data-new=op]', host);
    const thrInput = $('[data-new=threshold]', host);
    const isStatus = kind === 'service' || kind === 'container';
    const isHealth = kind === 'health';

    condNum.style.display = isStatus || isHealth ? 'none' : '';
    condState.style.display = isStatus ? '' : 'none';
    $('[data-new=condhealth]', host).style.display = isHealth ? '' : 'none';

    if (isHealth) {
      opSel.value = '<'; thrInput.value = '1';
      hint.style.display = 'block';
      hint.textContent = 'Health comes from Docker\'s own HEALTHCHECK. "Starting" never counts as unhealthy, so slow-booting containers do not false-fire. Each container fires, notifies and recovers on its own.';
      renderHealth(host);
    } else if (isStatus) {
      stateSel.options[0].textContent = kind === 'container' ? 'Not running' : 'Down';
      stateSel.options[1].textContent = kind === 'container' ? 'Running again' : 'Back up';
      hint.style.display = 'block';
      hint.textContent = kind === 'container'
        ? 'Fires when the container is stopped, crashed, or removed. A fully removed container is still reported down for 30 minutes before RaPiSys stops tracking it.'
        : 'Fires when the service check on its port stops answering — this keeps working even if the underlying container is removed.';
      if (fromEdit) {
        const op = opSel.value, thr = Number(thrInput.value);
        stateSel.value = (op === '>=' || op === '>') && thr >= 1 ? 'up' : 'down';
      } else {
        stateSel.value = 'down';
        opSel.value = '<'; thrInput.value = '1';
      }
    } else if (kind === 'net') {
      hint.style.display = 'block';
      hint.textContent = 'Rate in bytes/second on this interface.';
    } else {
      hint.style.display = 'none';
      hint.textContent = '';
    }
    renderPreview(host);
  }

  // ---- container health form -------------------------------------------
  const HEALTH_PILL = { healthy: ['ch-healthy', 'Healthy'], unhealthy: ['ch-unhealthy', 'Unhealthy'],
    starting: ['ch-starting', 'Starting'], none: ['ch-nocheck', 'No healthcheck'] };
  function healthPill(c) {
    if (!c) return '';
    if (c.state && c.state !== 'running') {
      const word = c.state === 'removed' ? 'Removed' : c.state === 'restarting' ? 'Restarting' : 'Stopped';
      return `<span class="ch-pill ${c.state === 'restarting' ? 'ch-starting' : 'ch-stopped'}">${word}</span>`;
    }
    const [cls, word] = HEALTH_PILL[c.health] || HEALTH_PILL.none;
    return `<span class="ch-pill ${cls}">${word}</span>`;
  }
  const containerName = (slug) => liveContainers.find((c) => c.slug === slug)?.name || slug;
  function healthWatched() {
    if (hc.scope === 'one') return hc.one ? [hc.one] : [];
    if (hc.scope === 'all') return liveContainers.map((c) => c.slug).filter((s) => !hc.excluded.has(s));
    return [...hc.picked];
  }
  const healthConds = (host) => [...host.querySelectorAll('[data-ch-cond]')].filter((i) => i.checked).map((i) => i.dataset.chCond);
  function healthConfig(host) {
    return {
      scope: hc.scope,
      containers: hc.scope === 'one' ? (hc.one ? [hc.one] : []) : [...hc.picked],
      exclude: [...hc.excluded],
      conditions: healthConds(host),
      restarts: { count: Number($('[data-ch=rcount]', host).value) || 3, window_min: Number($('[data-ch=rwin]', host).value) || 10 },
    };
  }
  function loadHealthConfig(host, cfg) {
    const c = cfg || {};
    hc = { scope: c.scope || 'some', picked: new Set(c.scope === 'all' ? [] : c.containers || []),
      excluded: new Set(c.exclude || []), one: c.scope === 'one' ? (c.containers || [])[0] || '' : '' };
    const conds = c.conditions || ['down', 'unhealthy'];
    host.querySelectorAll('[data-ch-cond]').forEach((i) => { i.checked = conds.includes(i.dataset.chCond); });
    $('[data-ch=rcount]', host).value = c.restarts?.count ?? 3;
    $('[data-ch=rwin]', host).value = c.restarts?.window_min ?? 10;
  }
  function healthCondText(cfg) {
    const words = { down: 'stops running', unhealthy: 'turns unhealthy',
      restarts: `restarts ${cfg.restarts?.count ?? 3}+ times in ${cfg.restarts?.window_min ?? 10} min` };
    const w = (cfg.conditions || []).map((c) => words[c]).filter(Boolean);
    return w.length ? (w.length === 1 ? w[0] : `${w.slice(0, -1).join(', ')} or ${w[w.length - 1]}`) : '(no condition)';
  }
  function healthScopeText(cfg) {
    const names = (list) => list.map(containerName).join(', ');
    if (cfg.scope === 'all') return `any container${cfg.exclude?.length ? ` except ${names(cfg.exclude)}` : ''} (new ones included)`;
    if (cfg.scope === 'one') return `container "${names(cfg.containers || [])}"`;
    return cfg.containers?.length ? `any of ${names(cfg.containers)}` : 'no containers yet (use the bells on the Containers card)';
  }
  function renderHealth(host) {
    host.querySelectorAll('[data-ch=scope] button').forEach((b) => b.classList.toggle('on', b.dataset.scope === hc.scope));
    $('[data-ch=onewrap]', host).style.display = hc.scope === 'one' ? '' : 'none';
    $('[data-ch=listwrap]', host).style.display = hc.scope === 'one' ? 'none' : '';

    // single-container select: live containers plus a configured one that is gone
    const oneSel = $('[data-ch=one]', host);
    const opts = liveContainers.map((c) => [c.slug, c.name]);
    if (hc.one && !opts.some(([s]) => s === hc.one)) opts.push([hc.one, `${hc.one} (not running now)`]);
    if (!hc.one && opts.length) hc.one = opts[0][0];
    oneSel.innerHTML = opts.map(([v, n]) => `<option value="${esc(v)}">${esc(n)}</option>`).join('') || '<option value="">No containers found</option>';
    oneSel.value = hc.one;
    oneSel.dispatchEvent(new Event('change'));   // refresh the enhanced select's label

    const all = hc.scope === 'all';
    $('[data-ch=listhead]', host).textContent = all
      ? 'Watching every container, including ones created later. Uncheck to exclude.'
      : 'Watch these containers';
    // containers in the config that are not running now still show, so they can be unticked
    const rows = [...liveContainers];
    for (const s of all ? hc.excluded : hc.picked) {
      if (!rows.some((c) => c.slug === s)) rows.push({ slug: s, name: s, state: 'removed', health: 'none', image: '' });
    }
    $('[data-ch=list]', host).innerHTML = rows.map((c) => {
      const on = all ? !hc.excluded.has(c.slug) : hc.picked.has(c.slug);
      return `<label class="ch-item ${on ? '' : 'ch-off'}"><input type="checkbox" data-ch-slug="${esc(c.slug)}" ${on ? 'checked' : ''}>
        <span><b>${esc(c.name)}</b><small>${esc(c.image || '')}</small></span>${healthPill(c)}</label>`;
    }).join('') || '<p class="sess-empty" style="padding:10px 12px">No containers found on this node.</p>';

    host.querySelectorAll('.ch-cond').forEach((l) => l.classList.toggle('on', l.querySelector('input').checked));
    const warn = $('[data-ch=warn]', host);
    // Only containers that are up can be said to lack a HEALTHCHECK; removed
    // or stopped ones also report 'none' and would make the warning misleading.
    const noCheck = healthWatched().map((s) => liveContainers.find((c) => c.slug === s))
      .filter((c) => c && c.health === 'none' && (c.state === 'running' || c.state === 'restarting'));
    if (healthConds(host).includes('unhealthy') && noCheck.length) {
      const n = noCheck.length === 1;
      warn.style.display = '';
      warn.innerHTML = `${noCheck.map((c) => `<b>${esc(c.name)}</b>`).join(', ')} ${n ? 'has' : 'have'} no HEALTHCHECK in ${n ? 'its' : 'their'} image, so "Turns unhealthy" cannot apply to ${n ? 'it' : 'them'}. Stop and restart conditions still do.`;
    } else warn.style.display = 'none';
    renderPreview(host);
  }

  function renderPreview(host) {
    const el = $('[data-new=preview]', host);
    if (!el) return;
    const msel = $('[data-new=metric]', host);
    const key = msel.value;
    if (!key) { el.textContent = ''; return; }
    const kind = metricKind(key);
    const label = msel.selectedOptions[0]?.textContent || key;
    const name = $('[data-new=name]', host).value.trim() || '(unnamed rule)';
    const sustain = $('[data-new=sustain]', host).value || '0';
    const sev = $('[data-new=severity]', host).value;
    const chans = ['in the dashboard'];
    if ($('[data-new=email]', host).checked) chans.push('email');
    if ($('[data-new=telegram]', host).checked) chans.push('Telegram');
    const chanTxt = chans.length === 1 ? chans[0] : `${chans.slice(0, -1).join(', ')} and ${chans[chans.length - 1]}`;
    let cond;
    if (kind === 'health') {
      const cfg = healthConfig(host);
      el.textContent = `${name} (${sev}): alert when ${healthScopeText(cfg)} ${healthCondText(cfg)}, sustained for ${sustain}s. One alert per container. Notify ${chanTxt}.`;
      return;
    }
    if (kind === 'service' || kind === 'container') {
      const down = $('[data-new=state]', host).value === 'down';
      const word = down ? (kind === 'container' ? 'is not running' : 'is down') : 'is back up';
      cond = `${kind === 'container' ? 'Container' : 'Service'} "${label}" ${word}`;
    } else {
      const opWord = { '>': 'rises above', '>=': 'reaches', '<': 'drops below', '<=': 'falls to' }[$('[data-new=op]', host).value] || 'crosses';
      cond = `${label} ${opWord} ${$('[data-new=threshold]', host).value || '—'}`;
    }
    el.textContent = `${name} — alert (${sev}) when ${cond}, sustained for ${sustain}s. Notify ${chanTxt}.`;
  }

  // The rule form is collapsed by default; shown via the "+ Add rule"
  // button, an edit click, or kept open on a submit error so the person
  // can fix it — collapsed again after a successful add/update or Cancel.
  function setFormVisible(host, visible) {
    const wrap = $('[data-new=formwrap]', host);
    if (wrap) wrap.style.display = visible ? '' : 'none';
  }

  // Reflect add-vs-edit state in the rule form (title, button label, cancel).
  function updateFormMode(host) {
    const title = $('[data-new=formtitle]', host);
    const addBtn = $('[data-new=add]', host);
    const cancelBtn = $('[data-new=cancel]', host);
    if (!addBtn) return;
    const addLabel = addBtn.querySelector('span') || addBtn;
    if (editingId) {
      if (title) title.textContent = 'Edit rule';
      addLabel.textContent = 'Update rule';
      if (cancelBtn) cancelBtn.style.display = '';
    } else {
      if (title) title.textContent = 'Add rule';
      addLabel.textContent = 'Add rule';
      if (cancelBtn) cancelBtn.style.display = 'none';
    }
  }
  function resetForm(host) {
    editingId = null;
    ['name', 'threshold'].forEach((k) => { const e = $(`[data-new=${k}]`, host); if (e) e.value = ''; });
    const metric = $('[data-new=metric]', host); if (metric) metric.value = '';
    const sustain = $('[data-new=sustain]', host); if (sustain) sustain.value = 120;
    const cooldown = $('[data-new=cooldown]', host); if (cooldown) cooldown.value = 900;
    const sev = $('[data-new=severity]', host); if (sev) sev.value = 'warning';
    const email = $('[data-new=email]', host); if (email) email.checked = false;
    const tgch = $('[data-new=telegram]', host); if (tgch) tgch.checked = false;
    loadHealthConfig(host, null);
    enhanceSelects(host);
    syncCondition(host, { fromEdit: false });
    updateFormMode(host);
  }

  async function refresh(host) {
    let rules, active, history, metrics, conts;
    try {
      [rules, active, history, metrics, conts] = await Promise.all([
        api('/alerts/rules'), api('/alerts/active'), api('/alerts/history?limit=20'), api('/alerts/metrics'),
        api('/alerts/containers').catch(() => ({ containers: [] })),
      ]);
    } catch { return; }
    liveContainers = conts.containers || [];

    // active summary widget (count by severity)
    const summary = $('[data-al=summary]', host);
    if (summary) {
      const crit = active.active.filter((a) => a.severity === 'critical').length;
      const warn = active.active.filter((a) => a.severity === 'warning').length;
      const info = active.active.filter((a) => a.severity === 'info').length;
      const allClear = active.active.length === 0;
      const okGlyph = '<svg viewBox="0 0 24 24" width="40" height="40" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M22 11.08V12a10 10 0 1 1-5.93-9.14"/><path d="M22 4 12 14.01l-3-3"/></svg>';
      const alertGlyph = '<svg viewBox="0 0 24 24" width="40" height="40" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M10.29 3.86 1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"/><line x1="12" y1="9" x2="12" y2="13"/><line x1="12" y1="17" x2="12.01" y2="17"/></svg>';
      summary.innerHTML = `
        <div class="al-sum-card ${allClear ? 'al-sum-ok' : (crit ? 'al-sum-crit' : 'al-sum-warn')}">
          <div class="al-sum-glyph">${allClear ? okGlyph : alertGlyph}</div>
          <div class="al-sum-text">
            <div class="al-sum-big">${allClear ? 'All clear' : active.active.length}</div>
            <div class="al-sum-label">${allClear ? 'No active alerts' : 'active alert' + (active.active.length === 1 ? '' : 's')}</div>
          </div>
        </div>
        <div class="al-sum-breakdown">
          <div class="al-sum-stat"><span class="al-sum-dot al-dot-crit"></span>Critical <b>${crit}</b></div>
          <div class="al-sum-stat"><span class="al-sum-dot al-dot-warn"></span>Warning <b>${warn}</b></div>
          <div class="al-sum-stat"><span class="al-sum-dot al-dot-info"></span>Info <b>${info}</b></div>
          <div class="al-sum-stat"><span class="al-sum-dot"></span>Rules <b>${rules.rules.length}</b></div>
        </div>`;
    }

    // active banner (only when there ARE active alerts; all-clear is shown by the widget)
    const banner = $('[data-al=active]', host);
    banner.innerHTML = active.active.length
      ? active.active.map((a) => a.target
        ? `<div class="al-banner ${SEV_CLASS[a.severity]}">⚠ <b>${esc(a.name)}</b>: <b>${esc(containerName(a.target))}</b> ${esc(a.reason || 'needs attention')}, firing since ${new Date(a.since).toLocaleTimeString()}</div>`
        : `<div class="al-banner ${SEV_CLASS[a.severity]}">⚠ <b>${esc(a.name)}</b> — firing since ${new Date(a.since).toLocaleTimeString()}</div>`).join('')
      : '';

    // rules table — friendly condition text, reusing the same metric catalog
    // data as the dropdown so "service.dns.up < 1" reads as "DNS is down".
    const metricByKey = Object.fromEntries(metrics.metrics.map((m) => [m.key, m]));
    const OPWORD = { '>': 'rises above', '>=': 'reaches', '<': 'drops below', '<=': 'falls to' };
    function ruleCondText(r) {
      const m = metricByKey[r.metric];
      const kind = metricKind(r.metric);
      const label = m ? m.label : r.metric;
      if (kind === 'health' && r.config) {
        const cfg = r.config;
        const scope = cfg.scope === 'all'
          ? `All containers${cfg.exclude.length ? ` except ${cfg.exclude.map(containerName).join(', ')}` : ''}`
          : cfg.containers.length ? cfg.containers.map(containerName).join(', ') : 'No containers yet';
        return `${scope}: ${healthCondText(cfg).replace('stops running', 'stopped').replace('turns unhealthy', 'unhealthy')}`;
      }
      if (kind === 'service' || kind === 'container') {
        const down = r.op === '<' || (r.op === '<=' && r.threshold < 1);
        const noun = kind === 'container' ? 'Container' : 'Service';
        return `${noun}: ${label} is ${down ? (kind === 'container' ? 'not running' : 'down') : 'back up'}`;
      }
      return `${label} ${OPWORD[r.op] || r.op} ${r.threshold}`;
    }
    $('[data-al=rules]', host).innerHTML = rules.rules.map((r) => `
      <div class="al-rule ${r.enabled ? '' : 'al-disabled'}">
        <span class="al-sev ${SEV_CLASS[r.severity]}">${esc(r.severity)}</span>
        <span class="al-name"><b>${esc(r.name)}</b><br><small>${esc(ruleCondText(r))} for ${r.sustain_s}s · ${(r.channels || []).join('+')}</small></span>
        <span class="al-actions">
          <button class="inv-act" data-edit="${r.id}" title="Edit rule"><svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 20h9"/><path d="M16.5 3.5a2.12 2.12 0 0 1 3 3L7 19l-4 1 1-4z"/></svg></button>
          <button class="inv-act" data-toggle="${r.id}" data-enabled="${r.enabled}" title="${r.enabled ? 'Disable rule' : 'Enable rule'}">${r.enabled
            ? '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M18.36 6.64a9 9 0 1 1-12.73 0"/><line x1="12" y1="2" x2="12" y2="12"/></svg>'
            : '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M5 12h14"/><path d="M12 5v14" opacity="0.0"/><circle cx="12" cy="12" r="9"/><path d="M8 12l3 3 5-5"/></svg>'}</button>
          <button class="inv-act inv-act-danger" data-del="${r.id}" title="Delete rule"><svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2"><path d="M3 6h18M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/></svg></button>
        </span>
      </div>`).join('') || '<p class="sess-empty">No rules — add one below.</p>';

    // metric dropdown: populate from the live, friendly-labelled metric list
    // (server groups+labels them via the metric catalog), preserving the
    // current choice.
    const msel = $('[data-new=metric]', host);
    const keep = msel.value;
    const groups = {};
    for (const m of metrics.metrics) (groups[m.group] ||= []).push(m);
    msel.innerHTML = '<option value="">Choose a metric…</option>'
      + Object.keys(groups).map((g) => `<optgroup label="${esc(g)}">${
        groups[g].map((m) => `<option value="${esc(m.key)}">${esc(m.label)}</option>`).join('')
      }</optgroup>`).join('');
    if (keep) msel.value = keep;
    syncCondition(host, { fromEdit: true });

    // history — same friendly label + up/down wording as the rule list and
    // notifications (a status-metric incident showing raw "service.dns.up"
    // and "peak 0" was the same underlying bug as the Telegram message).
    function histPeakText(h) {
      if (h.target) return h.detail ? esc(h.detail.split(':')[0]) : '—';
      if (h.peak_value == null) return '—';
      if (metricKind(h.metric) === 'service' || metricKind(h.metric) === 'container') {
        return h.peak_value >= 1 ? 'up' : 'down';
      }
      return Math.round(h.peak_value * 10) / 10;
    }
    $('[data-al=hist]', host).innerHTML = history.history.length
      ? history.history.map((h) => `
        <div class="sess-row">
          <span class="al-sev ${SEV_CLASS[h.severity] || ''}">${esc(h.severity || '')}</span>
          <span><b>${esc(h.name || 'deleted rule')}</b> <small>${esc(h.target ? containerName(h.target) : (metricByKey[h.metric]?.label || h.metric || ''))}</small></span>
          <span>${h.target ? histPeakText(h) : `peak ${histPeakText(h)}`}</span>
          <span>${rapisysFmtTime(h.fired_at)}${h.resolved_at ? '' : ' · <span class="sess-live">ongoing</span>'}</span>
        </div>`).join('')
      : '<p class="sess-empty">No incidents recorded</p>';

    // wire row buttons
    host.querySelectorAll('[data-edit]').forEach((b) => b.onclick = () => {
      const rule = rules.rules.find((r) => r.id == b.dataset.edit);
      if (!rule) return;
      editingId = rule.id;
      $('[data-new=name]', host).value = rule.name || '';
      $('[data-new=metric]', host).value = rule.metric || '';
      $('[data-new=op]', host).value = rule.op || '>';
      $('[data-new=threshold]', host).value = rule.threshold ?? '';
      $('[data-new=sustain]', host).value = rule.sustain_s ?? 120;
      $('[data-new=severity]', host).value = rule.severity || 'warning';
      $('[data-new=cooldown]', host).value = rule.cooldown_s ?? 900;
      $('[data-new=email]', host).checked = (rule.channels || []).includes('email');
      $('[data-new=telegram]', host).checked = (rule.channels || []).includes('telegram');
      loadHealthConfig(host, rule.config);
      // re-sync any enhanced selects, then reflect edit mode in the form
      enhanceSelects(host);
      syncCondition(host, { fromEdit: true });
      updateFormMode(host);
      setFormVisible(host, true);
      $('[data-new=name]', host).scrollIntoView({ behavior: 'smooth', block: 'center' });
    });
    host.querySelectorAll('[data-toggle]').forEach((b) => b.onclick = async () => {
      const rule = rules.rules.find((r) => r.id == b.dataset.toggle);
      try {
        await api(`/alerts/rules/${rule.id}`, { method: 'PUT', body: { ...rule, enabled: !(b.dataset.enabled == 1) } });
        refresh(host);
      } catch (err) { toast('error', 'Alerts', err.message); }
    });
    host.querySelectorAll('[data-del]').forEach((b) => b.onclick = async () => {
      if (!await rapisysConfirm('Delete this alert rule?', { danger: true, confirmLabel: 'Delete' })) return;
      try { await api(`/alerts/rules/${b.dataset.del}`, { method: 'DELETE' }); refresh(host); }
      catch (err) { toast('error', 'Alerts', err.message); }
    });
  }

  return {
    mount(host) {
      host.innerHTML = `
      <div class="page-lead">${pageHeader('alerts', 'Alerts')}</div>
      <div class="rapisys-grid">
        <div class="card sess-span">
          ${pageTabs([{ id: 'active', label: 'Active Alerts' }, { id: 'rules', label: 'Rules' }, { id: 'history', label: 'Incident History' }])}
          <div class="card-body" data-pane="active">
            <div class="al-summary" data-al="summary"></div>
            <div data-al="active"></div>
          </div>
          <div class="card-body" data-pane="rules" style="display:none">
            <div class="al-rules-head">
              <h4 class="sess-h" style="margin:0">Rules</h4>
              <button class="set-btn set-btn-primary" data-new="opennew" style="padding:7px 14px;font-size:12.5px"><svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 5v14M5 12h14"/></svg><span>Add rule</span></button>
            </div>
            <div data-al="rules"></div>
            <div data-new="formwrap" style="display:none">
            <h4 class="sess-h" data-new="formtitle">Add rule</h4>
            <div class="al-form wz-form">
              <label>Name <input data-new="name" placeholder="High CPU temperature" maxlength="80"></label>
              <div class="al-form-row">
                <label>What to watch <select data-new="metric"><option value="">Choose a metric…</option></select></label>
              </div>
              <p class="hw-hint" data-new="unithint" style="display:none"></p>
              <div class="al-form-row al-form-row-cond" data-new="condnum">
                <label>Op <select data-new="op"><option>&gt;</option><option>&lt;</option><option>&gt;=</option><option>&lt;=</option></select></label>
                <label>Threshold <input data-new="threshold" type="number" step="any" placeholder="80"></label>
              </div>
              <div class="al-form-row" data-new="condstate" style="display:none">
                <label>Alert when <select data-new="state"><option value="down">Down</option><option value="up">Back up</option></select></label>
              </div>
              <div class="ch-wrap" data-new="condhealth" style="display:none">
                <div>
                  <div class="ch-label">Which containers</div>
                  <div class="ch-seg" data-ch="scope">
                    <button type="button" data-scope="one">One container</button>
                    <button type="button" data-scope="some">Selected containers</button>
                    <button type="button" data-scope="all">All containers</button>
                  </div>
                </div>
                <label data-ch="onewrap">Container <select data-ch="one"></select></label>
                <div class="ch-list" data-ch="listwrap">
                  <div class="ch-list-head"><span data-ch="listhead"></span>
                    <span><button type="button" class="ch-link" data-ch="selall">Select all</button><button type="button" class="ch-link" data-ch="selnone">Clear</button></span></div>
                  <div data-ch="list"></div>
                </div>
                <div>
                  <div class="ch-label">Alert when a container</div>
                  <div class="ch-conds">
                    <label class="ch-cond"><input type="checkbox" data-ch-cond="down" checked>
                      <span><b>Stops running</b><small>Exited or dead. A container picked by name also counts when removed (30 min grace after a redeploy).</small></span></label>
                    <label class="ch-cond"><input type="checkbox" data-ch-cond="unhealthy" checked>
                      <span><b>Turns unhealthy</b><small>Docker HEALTHCHECK reports unhealthy. Containers without a healthcheck are skipped.</small></span></label>
                    <label class="ch-cond"><input type="checkbox" data-ch-cond="restarts">
                      <span><b>Keeps restarting</b><small>Crash loop detected from the restart count.</small>
                        <span class="ch-cond-extra"><input type="number" min="1" max="100" data-ch="rcount" value="3"> restarts in <input type="number" min="1" max="1440" data-ch="rwin" value="10"> min</span></span></label>
                  </div>
                </div>
                <div class="warn-note ch-warn" data-ch="warn" style="display:none"></div>
              </div>
              <div class="al-form-row al-form-row-3">
                <label>Sustain (s) <input data-new="sustain" type="number" value="120"></label>
                <label>Severity <select data-new="severity"><option>warning</option><option>critical</option><option>info</option></select></label>
                <label>Cooldown (s) <input data-new="cooldown" type="number" value="900"></label>
              </div>
              <p class="hw-hint" data-new="preview"></p>
              <label class="wz-inline"><input type="checkbox" data-new="email"> Also send email</label>
              <label class="wz-inline"><input type="checkbox" data-new="telegram"> Also send Telegram</label>
              <div class="set-actions"><button class="set-btn set-btn-primary" data-new="add"><svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 5v14M5 12h14"/></svg><span>Add rule</span></button><button class="set-btn set-btn-cancel" data-new="cancel" style="display:none"><svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M18 6 6 18M6 6l12 12"/></svg><span>Cancel</span></button><span data-new="status"></span></div>
            </div>
            <p class="hw-hint">Email notifications use the SMTP settings from Settings → Email (SMTP). Rules are evaluated every 30 s. Service and container conditions reuse the same live checks as the Services and Containers cards — a service check keeps watching its port even if the container is removed, so a "DNS" rule still fires. A container that's fully removed is reported down for 30 minutes before RaPiSys stops tracking it, so a rebuild/redeploy won't falsely trigger an alert. Container health rules can also be switched on per container with the bell on the Containers card.</p>
            </div>
          </div>
          <div class="card-body" data-pane="history" style="display:none">
            <div class="card-body" data-al="hist"></div>
          </div>
        </div>
      </div>`;
      wirePageTabs(host);

      $('[data-new=metric]', host).onchange = () => syncCondition(host, { fromEdit: false });
      $('[data-new=state]', host).onchange = () => {
        const down = $('[data-new=state]', host).value === 'down';
        $('[data-new=op]', host).value = down ? '<' : '>=';
        $('[data-new=threshold]', host).value = '1';
        renderPreview(host);
      };
      ['name', 'op', 'threshold', 'sustain', 'severity', 'email', 'telegram'].forEach((k) => {
        const el = $(`[data-new=${k}]`, host);
        if (el) el.addEventListener('input', () => renderPreview(host));
      });
      // container health: scope buttons, picker, conditions
      host.querySelectorAll('[data-ch=scope] button').forEach((b) => b.onclick = () => { hc.scope = b.dataset.scope; renderHealth(host); });
      $('[data-ch=one]', host).addEventListener('change', (e) => {
        if (e.target.value !== hc.one) { hc.one = e.target.value; renderPreview(host); }
      });
      $('[data-ch=list]', host).addEventListener('change', (e) => {
        const slug = e.target.dataset?.chSlug;
        if (!slug) return;
        const set = hc.scope === 'all' ? hc.excluded : hc.picked;
        if (hc.scope === 'all' ? !e.target.checked : e.target.checked) set.add(slug); else set.delete(slug);
        renderHealth(host);
      });
      $('[data-ch=selall]', host).onclick = () => {
        if (hc.scope === 'all') hc.excluded.clear(); else liveContainers.forEach((c) => hc.picked.add(c.slug));
        renderHealth(host);
      };
      $('[data-ch=selnone]', host).onclick = () => {
        if (hc.scope === 'all') liveContainers.forEach((c) => hc.excluded.add(c.slug)); else hc.picked.clear();
        renderHealth(host);
      };
      host.querySelectorAll('[data-ch-cond], [data-ch=rcount], [data-ch=rwin]').forEach((i) => i.addEventListener('input', () => renderHealth(host)));
      syncCondition(host, { fromEdit: false });

      $('[data-new=opennew]', host).onclick = () => {
        editingId = null;
        resetForm(host);
        setFormVisible(host, true);
        $('[data-new=name]', host).focus();
      };

      $('[data-new=add]', host).onclick = async () => {
        const stat = $('[data-new=status]', host);
        const body = {
          name: $('[data-new=name]', host).value.trim(),
          metric: $('[data-new=metric]', host).value.trim(),
          op: $('[data-new=op]', host).value,
          threshold: Number($('[data-new=threshold]', host).value),
          sustain_s: Number($('[data-new=sustain]', host).value),
          severity: $('[data-new=severity]', host).value,
          cooldown_s: Number($('[data-new=cooldown]', host).value),
          channels: ['ui',
            ...($('[data-new=email]', host).checked ? ['email'] : []),
            ...($('[data-new=telegram]', host).checked ? ['telegram'] : [])],
        };
        if (metricKind(body.metric) === 'health') body.config = healthConfig(host);
        try {
          const wasEditing = !!editingId;
          if (editingId) {
            await api(`/alerts/rules/${editingId}`, { method: 'PUT', body });
          } else {
            await api('/alerts/rules', { method: 'POST', body });
          }
          toast('success', 'Alerts', wasEditing ? '✓ Rule updated' : '✓ Rule added');
          editingId = null;
          resetForm(host);
          setFormVisible(host, false);
          refresh(host);
        } catch (err) { setStatus(stat, false, `✗ ${err.message}`); }
      };
      $('[data-new=cancel]', host).onclick = () => { editingId = null; resetForm(host); setFormVisible(host, false); };

      refresh(host);
      timer = poll(() => refresh(host), 15000);
    },
    unmount() { clearInterval(timer); },
  };
})();

// ---------------------------------------------------------------------------
// Settings page — NAS mounts, storage location, retention, mode, SMTP status
// ---------------------------------------------------------------------------

pageRenderers.settings = (() => {
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  // edit-mode flags: when a section is already configured we show a read-only
  // summary with an Edit button, and only reveal the form when editing.
  let editSmtp = false, editDb = false, editNas = false, editPw = false, editTg = false, editPihole = false, editBackup = false, editPrefs = false, editTls = false;
  let editDbBackup = false;   // database backup schedule form open
  // Guided-swap state: null when idle, otherwise { kind, title, body, holders,
  // steps[], acts } rendered into [data-set=nasguide]. Survives re-renders of
  // the card so a running swap is not wiped by a routine load().
  let nasGuide = null;
  // shared glyphs hoisted to module scope (EDIT_ICON, TRASH_ICON, …)

  // ---- rapisys.db backups to the NAS (same controls as the Pi-hole log backup) ----
  async function renderDbBackup(host) {
    const box = $('[data-set=dbbackup]', host);
    if (!box) return;
    let bk;
    try { bk = await api('/storage/backup'); } catch (e) { box.innerHTML = `<p class="net-dns-note">${esc(e.message)}</p>`; return; }
    const fmtMB = (n) => (n == null ? '—' : (n / 1048576).toFixed(1) + ' MB');
    if (!bk.nasConfigured) {
      box.innerHTML = '<p class="net-dns-note">No NAS is configured yet. Set one up in Network Storage (NAS), then come back to schedule database backups here.</p>';
      return;
    }
    const c = bk.config || {};
    const showParams = editDbBackup || !c.enabled;
    const last = (bk.backups || [])[0];
    const histLink = bk.backups?.length ? `<button class="set-bk-historylink" data-db="bkhistory" style="color:var(--accent-cyan)">History (${bk.backups.length})</button>` : '';
    const fail = bk.failure;
    const lastLine = fail
      ? `<span class="set-bk-fail">${WARN_CIRCLE_ICON}Failed ${esc(new Date(fail.at).toLocaleString())}</span>${histLink}`
      : last
        ? `<span class="set-ok set-ok-check">${CHECK_ICON}${esc(new Date(last.mtime).toLocaleString())} · ${fmtMB(last.size)}</span>${histLink}`
        : 'None yet';
    const failNote = fail
      ? `<div class="set-bk-err">${esc(fail.error)}.${last ? ` The previous backup (${esc(new Date(last.mtime).toLocaleString())}, ${fmtMB(last.size)}) is still on the share.` : ''} Add an alert rule on <b>Database backup to NAS failed</b> to be notified.</div>`
      : '';
    const paramsHtml = `
      <div class="set-kv"><span>Frequency</span><select data-db="bkfreq"><option value="daily"${c.frequency !== 'weekly' ? ' selected' : ''}>Daily</option><option value="weekly"${c.frequency === 'weekly' ? ' selected' : ''}>Weekly</option></select></div>
      <div class="set-kv"><span>Keep last</span><span><input type="number" data-db="bkretain" value="${c.retain || 14}" min="1" max="365" style="max-width:90px"> <span class="net-dns-note" style="display:inline">backups</span></span></div>
      <div class="set-actions">
        <button class="set-btn set-btn-primary" data-db="bksave">${SAVE_ICON}<span>Save</span></button>
        <button class="set-btn set-btn-test" data-db="bknow">${RESTART_ICON}<span>Backup Now</span></button>
        ${(c.enabled && editDbBackup) ? `<button class="set-btn set-btn-cancel" data-db="bkcancel">${CANCEL_ICON}<span>Cancel</span></button>` : ''}
      </div>`;
    const summaryHtml = `
      <div class="set-summary">
        <div class="set-kv"><span>Frequency</span><b>${c.frequency === 'weekly' ? 'Weekly' : 'Daily'}</b></div>
        <div class="set-kv"><span>Keep last</span><b>${c.retain || 14} backups</b></div>
        <div class="set-kv"><span>Last backup</span><b>${lastLine}</b></div>
        ${failNote}
      </div>
      <div class="set-actions">
        <button class="set-btn set-btn-edit" data-db="bkedit">${EDIT_ICON}<span>Edit</span></button>
        <button class="set-btn set-btn-test" data-db="bknow">${RESTART_ICON}<span>Backup Now</span></button>
      </div>`;
    const restore = `<details class="set-bk-restore"><summary>How to restore a backup</summary><ol>
      <li>Stop RaPiSys: <code>sudo docker compose stop rapisys</code></li>
      <li>Unpack the backup over the database: <code>gunzip -c ${esc(bk.dir)}/&lt;file&gt;.db.gz | sudo tee ~/RaPiSys/data/rapisys.db &gt;/dev/null</code> and delete <code>rapisys.db-wal</code> / <code>-shm</code></li>
      <li>Start it again: <code>sudo docker compose start rapisys</code></li></ol></details>`;
    box.innerHTML = `
      <p class="net-dns-note">The live database stays on this Pi (running it from a NAS freezes RaPiSys). On a schedule, RaPiSys takes a consistent snapshot, compresses it and copies it to <b>${esc(bk.dir)}</b>.</p>
      <div class="set-kv set-kv-toggle"><span>Scheduled backups to ${esc(bk.nas?.label || 'NAS')}</span>
        <label class="set-switch"><input type="checkbox" data-db="bkenabled" ${c.enabled ? 'checked' : ''}><span class="set-switch-track"><span class="set-switch-thumb"></span></span></label></div>
      <div data-db="bkparams">${showParams ? paramsHtml : (c.enabled ? summaryHtml + restore : '')}</div>
      <pre class="set-pi-log" data-db="bklog" style="display:none"></pre>`;
    enhanceSelects(box);
    const val = (k) => { const e = $(`[data-db=${k}]`, box); return e ? (e.type === 'checkbox' ? e.checked : e.value) : undefined; };

    const wire = () => {
      const save = $('[data-db=bksave]', box);
      if (save) save.onclick = async () => {
        try {
          await api('/storage/backup/config', { method: 'POST', body: { enabled: val('bkenabled'), frequency: val('bkfreq'), retain: Number(val('bkretain')) } });
          editDbBackup = false; toast('success', 'Database backup', 'Backup schedule saved'); renderDbBackup(host);
        } catch (e) { toast('error', 'Database backup', e.message); }
      };
      const edit = $('[data-db=bkedit]', box);
      if (edit) edit.onclick = () => { editDbBackup = true; renderDbBackup(host); };
      const cancel = $('[data-db=bkcancel]', box);
      if (cancel) cancel.onclick = () => { editDbBackup = false; renderDbBackup(host); };
      box.querySelectorAll('[data-db=bknow]').forEach((btn) => btn.onclick = () => {
        const logEl = $('[data-db=bklog]', box);
        const label = btn.querySelector('span');
        logEl.style.display = ''; logEl.textContent = '';
        btn.disabled = true; label.textContent = 'Backing up…';
        const append = (line) => { logEl.textContent += line + '\n'; logEl.scrollTop = logEl.scrollHeight; };
        let finished = false;
        const done = () => { btn.disabled = false; label.textContent = 'Backup Now'; };
        const es = new EventSource(`${API}/storage/backup/run/stream`);
        es.addEventListener('line', (ev) => { try { append(JSON.parse(ev.data).line); } catch { /* */ } });
        es.addEventListener('done', () => { finished = true; es.close(); done(); toast('success', 'Database backup', 'Backed up to NAS'); setTimeout(() => renderDbBackup(host), 1500); });
        es.addEventListener('failed', (ev) => { finished = true; es.close(); let m = 'Backup failed'; try { m = JSON.parse(ev.data).message || m; } catch { /* */ }
          append('✗ ' + m); toast('error', 'Database backup', m); done(); });
        es.onerror = () => { if (finished) return; finished = true; es.close(); append('✗ Connection lost'); done(); };
      });
      const hist = $('[data-db=bkhistory]', box);
      if (hist) hist.onclick = () => {
        const rows = (bk.backups || []).map((f) => `<div class="net-bk-row"><span class="net-bk-name">${esc(f.name)}</span><span class="net-bk-size">${fmtMB(f.size)}</span><span class="net-bk-date">${esc(new Date(f.mtime).toLocaleString())}</span></div>`).join('');
        rapisysConfirm(`<div class="net-ph-h" style="margin-bottom:8px">Backup history on NAS (${bk.backups.length})</div><div class="net-bk-list net-bk-list-modal">${rows}</div>`, { html: true, confirmLabel: 'Close' });
      };
    };
    const en = $('[data-db=bkenabled]', box);
    en.onchange = () => {
      const params = $('[data-db=bkparams]', box);
      if (en.checked) { editDbBackup = true; params.innerHTML = paramsHtml; enhanceSelects(params); wire(); }
      else {
        // Turning it off saves immediately and collapses, like the Pi-hole backup.
        editDbBackup = false; params.innerHTML = '';
        api('/storage/backup/config', { method: 'POST', body: { enabled: false, frequency: c.frequency || 'daily', retain: c.retain || 14 } })
          .then(() => toast('info', 'Database backup', 'Scheduled backups disabled')).catch((e) => toast('error', 'Database backup', e.message));
      }
    };
    wire();
  }

  async function load(host) {
    let st;
    try { st = await api('/setup/status'); } catch { return; }

    // ---- NAS card ----
    const nas = st.nas;
    let nasStatus = null;
    if (nas?.mountpoint) {
      try { nasStatus = await api(`/setup/nas/status?mountpoint=${encodeURIComponent(nas.mountpoint)}`); } catch { /* offline */ }
    }
    const mounted = nasStatus?.mounted;
    $('[data-set=nas]', host).innerHTML = nas ? `
      <div class="set-summary">
        <div class="set-kv"><span>Label</span><b>${esc(nas.label)}</b></div>
        <div class="set-kv"><span>Source</span><b>${esc(nas.proto)}://${esc(nas.host)}/${esc(nas.share)}</b></div>
        <div class="set-kv"><span>Mountpoint</span><b>${esc(nas.mountpoint)}</b></div>
        <div class="set-kv"><span>Status</span><b class="${mounted ? 'set-ok' : 'set-err'}">${mounted ? '● Mounted' : '○ Not mounted'}</b></div>
        <div class="set-actions">
          <button class="set-btn set-btn-edit" data-set="nasedit">${EDIT_ICON}<span>Edit</span></button>
          <button class="set-btn set-btn-danger" data-set="unmount">${TRASH_ICON}<span>Unmount</span></button>
          <span data-set="nasmsg"></span>
        </div>
      </div>` : `<p class="sess-empty">No NAS share configured. Mount one below to store metrics off the SD card.</p>`;

    // mount form — hidden behind Edit once a share is configured
    const showNasForm = editNas || !nas;
    $('[data-set=nasform]', host).innerHTML = showNasForm ? `
      <h4 class="sess-h">${nas ? 'Replace share' : 'Mount a share'}</h4>
      <div class="wz-form">
        <label>Label <input data-nf="label" value="${esc(nas?.label || 'mybook')}" maxlength="32"></label>
        <label>Protocol <select data-nf="proto"><option value="cifs">SMB/CIFS</option><option value="nfs">NFS</option></select></label>
        <label>Host <input data-nf="host" value="${esc(nas?.host || '')}" placeholder="192.168.10.6"></label>
        <label>Share <input data-nf="share" value="${esc(nas?.share || '')}" placeholder="rapisys"></label>
        <label data-nf-smb>SMB version <select data-nf="smb">
          <option value="3.0">3.0 (EX2 Ultra &amp; modern NAS)</option>
          <option value="2.1">2.1</option><option value="2.0">2.0</option>
          <option value="1.0">1.0 (My Book World Edition II)</option>
        </select></label>
        <label>Username <input data-nf="user" placeholder="admin"></label>
        <label>Password <input data-nf="pass" type="password"></label>
        <div class="set-actions"><button class="set-btn set-btn-primary" data-nf="mount">${SAVE_ICON}<span>Mount &amp; persist</span></button>${nas ? `<button class="set-btn set-btn-cancel" data-nf="cancel">${CANCEL_ICON}<span>Cancel</span></button>` : ''}<span data-nf="msg"></span></div>
      </div>` : '';
    if (nas?.smbVersion) { const sel = $('[data-nf=smb]', host); if (sel) sel.value = nas.smbVersion; }
    renderNasGuide(host);
    enhanceSelects(host);   // dynamic selects appear after this render

    // ---- storage card ----
    const s = st.storage || {};
    // Pre-fill with the database's current folder; never suggest the NAS.
    const dbDirVal = s.path ? s.path.replace(/\/rapisys\.db$/, '') : '';
    const fmtBytes = (b) => {
      if (b == null) return '—';
      if (b >= 1e9) return (b / 1e9).toFixed(2) + ' GB';
      if (b >= 1e6) return (b / 1e6).toFixed(1) + ' MB';
      if (b >= 1e3) return (b / 1e3).toFixed(0) + ' KB';
      return b + ' B';
    };
    // NAS free space (from the agent's df), shown when a NAS is mounted.
    const nasDf = nasStatus?.df;
    const nasLine = nas?.mountpoint
      ? (nasStatus?.mounted
          ? (nasDf ? `${fmtBytes(nasDf.avail)} free of ${fmtBytes(nasDf.size)}` : 'mounted')
          : 'not mounted')
      : null;
    $('[data-set=storage]', host).innerHTML = `
      <div class="set-kv"><span>Database</span><b>${esc(s.path || s.dbPath || '—')}</b></div>
      <div class="set-kv"><span>Database size</span><b>${fmtBytes(s.sizeBytes)}</b></div>
      <div class="set-kv"><span>Filesystem</span><b>${esc(s.fsType || '—')} · ${esc(s.journalMode || '—')} journal</b></div>
      ${nasLine ? `<div class="set-kv"><span>NAS space</span><b>${esc(nasLine)}</b></div>` : ''}
      <div class="set-kv"><span>Health</span><b class="${s.degraded ? 'set-err' : 'set-ok'}">${s.degraded ? '○ Degraded (local fallback)' : '● Healthy'}</b></div>
      ${!editDb ? `
        <div class="set-actions"><button class="set-btn set-btn-edit" data-set="dbedit">${EDIT_ICON}<span>Edit</span></button></div>` : `
        <div class="wz-form">
          <label>Database directory <input data-set="dbdir" value="${esc(dbDirVal)}" placeholder="/app/data"></label>
          <div class="st-check" data-set="stcheck"></div>
          <div class="set-actions"><button class="set-btn set-btn-primary" data-set="relocate">${SAVE_ICON}<span>Relocate database</span></button><button class="set-btn set-btn-cancel" data-set="dbcancel">${CANCEL_ICON}<span>Cancel</span></button><span data-set="stmsg"></span></div>
        </div>`}`;

    // ---- services health pane (main tab) ----
    const fmtDbSize = (b) => {
      if (!b && b !== 0) return null;
      if (b >= 1e9) return (b / 1e9).toFixed(2) + ' GB';
      if (b >= 1e6) return (b / 1e6).toFixed(1) + ' MB';
      if (b >= 1e3) return (b / 1e3).toFixed(0) + ' KB';
      return b + ' B';
    };
    const dbSize = fmtDbSize(st.storage?.sizeBytes);
    $('[data-set=health]', host).innerHTML = `
      <div class="set-health-grid">
        <div class="set-health-item">
          <span class="set-health-label">Host agent</span>
          ${st.agent ? statusPill('live', 'Connected') : statusPill('off', 'Unavailable')}
          <small>Privileged host operations (fan, NAS, updates)</small>
        </div>
        <div class="set-health-item">
          <span class="set-health-label">Database</span>
          <b class="${st.storage?.degraded ? 'set-err' : 'set-ok'}">${st.storage?.degraded ? '○ Degraded (local fallback)' : '● Healthy'}</b>
          <small>${esc(st.storage?.fsType || '—')} · ${esc(st.storage?.journalMode || '—')} journal${dbSize ? ` · ${dbSize}` : ''}</small>
        </div>
        <div class="set-health-item">
          <span class="set-health-label">Encryption</span>
          <b class="${st.encryption ? 'set-ok' : 'set-err'}">${st.encryption ? '● Key present' : '○ No SECRET_KEY'}</b>
          <small>Secrets at rest (SMTP/NAS passwords)</small>
        </div>
        <div class="set-health-item">
          <span class="set-health-label">Email (SMTP)</span>
          <b class="${st.smtpConfigured ? 'set-ok' : ''}">${st.smtpConfigured ? '● Configured' : '○ Not configured'}</b>
          <small>Alert notifications</small>
        </div>
        <div class="set-health-item">
          <span class="set-health-label">NAS mount</span>
          <b class="${nasStatus?.mounted ? 'set-ok' : ''}">${nasStatus?.mounted ? '● Mounted' : '○ None'}</b>
          <small>${nasStatus?.mounted && nasStatus?.df ? `${fmtDbSize(nasStatus.df.avail)} free of ${fmtDbSize(nasStatus.df.size)}` : esc(nas?.label || 'No share configured')}</small>
        </div>
        <div class="set-health-item">
          <span class="set-health-label">Operating mode</span>
          <b>${st.mode === 'full' ? 'Full control' : 'Monitor only'}</b>
          <small>Retention ${st.retentionDays}d local · ${st.archiveDays}d archived</small>
        </div>
      </div>`;

    // ---- SMTP config pane ----
    const smtp = st.smtp || {};
    const showSmtpForm = editSmtp || !st.smtpConfigured;
    $('[data-set=smtp]', host).innerHTML = `
      <div class="set-info-row">
        <button class="pir-info-btn" data-sm="infobtn" aria-label="About SMTP setup"><svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"/><path d="M12 16v-4M12 8h.01"/></svg><span>About SMTP setup</span></button>
      </div>
      <div class="pir-info" data-sm="infopanel" hidden><p class="pir-info-note" style="font-size:12.5px">Configure authenticated SMTP for alert email notifications. Recommended free providers: Brevo (300/day), SMTP2GO (1,000/month). Gmail works with an App Password (requires 2FA).</p></div>
      ${!st.encryption ? '<p class="set-warn">⚠ SECRET_KEY is not set — passwords cannot be stored securely. Run deploy.sh or set SECRET_KEY in .env first.</p>' : ''}
      ${!showSmtpForm ? `
        <div class="set-summary">
          <div class="set-kv"><span>Host</span><b>${esc(smtp.host || '—')}:${esc(smtp.port || 587)}</b></div>
          <div class="set-kv"><span>Security</span><b>${smtp.secure ? 'TLS/SSL' : 'STARTTLS'}</b></div>
          <div class="set-kv"><span>Username</span><b>${esc(smtp.user || '—')}</b></div>
          <div class="set-kv"><span>From</span><b>${esc(smtp.from || '—')}</b></div>
          <div class="set-kv"><span>Send alerts to</span><b>${esc(smtp.to || '—')}</b></div>
          <div class="set-actions">
            <button class="set-btn set-btn-edit" data-sm="edit">${EDIT_ICON}<span>Edit</span></button>
            <button class="set-btn set-btn-test" data-sm="test">${TEST_ICON}<span>Send test email</span></button>
            <span data-sm="msg"></span>
          </div>
        </div>` : `
        <div class="wz-form">
          <div class="al-form-row al-form-row-hostport">
            <label>SMTP host <input data-sm="host" value="${esc(smtp.host || '')}" placeholder="smtp-relay.brevo.com"></label>
            <label>Port <input data-sm="port" type="number" value="${esc(smtp.port || 587)}" placeholder="587"></label>
          </div>
          <label class="wz-inline"><input type="checkbox" data-sm="secure" ${smtp.secure ? 'checked' : ''}> Use TLS/SSL (port 465). Leave off for STARTTLS (587).</label>
          <label>Username <input data-sm="user" value="${esc(smtp.user || '')}" placeholder="your-login@example.com" autocomplete="off"></label>
          <label>Password / API key <input data-sm="pass" type="password" placeholder="${smtp.host ? '•••••• (unchanged)' : 'enter password'}" autocomplete="new-password"></label>
          <div class="al-form-row">
            <label>From address <input data-sm="from" value="${esc(smtp.from || '')}" placeholder="rapisys@example.com"></label>
            <label>Send alerts to <input data-sm="to" value="${esc(smtp.to || '')}" placeholder="you@example.com"></label>
          </div>
          <div class="set-actions">
            <button class="set-btn set-btn-primary" data-sm="save">${SAVE_ICON}<span>Save SMTP settings</span></button>
            ${st.smtpConfigured ? `<button class="set-btn set-btn-cancel" data-sm="cancel">${CANCEL_ICON}<span>Cancel</span></button>` : ''}
            <span data-sm="msg"></span>
          </div>
        </div>`}`;

    // ---- display preferences ----
    renderPrefs(host);

    // ---- dashboard tabs & widgets (export / import) ----
    renderLayoutIO(host);

    // ---- account pane ----
    let me = null;
    try { me = await api('/auth/me'); } catch { /* */ }
    const accEl = $('[data-set=account]', host);
    if (accEl) {
      const mfaOn = !!me?.mfaEnabled;
      accEl.innerHTML = `
        <div class="set-summary">
          <div class="set-kv"><span>Username</span><b>${esc(me?.username || '—')}</b></div>
          <div class="set-kv"><span>Password</span><b>•••••••• (set)</b></div>
          <div class="set-kv set-kv-toggle">
            <span>Two-factor authentication (2FA)</span>
            <label class="set-switch" title="${mfaOn ? 'Disable 2FA' : 'Enable 2FA'}">
              <input type="checkbox" data-acc="mfatoggle" ${mfaOn ? 'checked' : ''} ${(!mfaOn && !st.encryption) ? 'disabled' : ''}>
              <span class="set-switch-track"><span class="set-switch-thumb"></span></span>
            </label>
          </div>
          <div class="set-actions">
            <button class="set-btn set-btn-edit" data-acc="pwedit">${EDIT_ICON}<span>Reset Password</span></button>
          </div>
        </div>

        ${editPw ? `
          <div class="wz-form" style="margin-top:14px">
            <h4 class="sess-h">Reset password</h4>
            <label>Current password <input data-acc="cur" type="password" autocomplete="current-password"></label>
            <label>New password <input data-acc="new" type="password" autocomplete="new-password" placeholder="at least 8 characters"></label>
            <label>Confirm new password <input data-acc="new2" type="password" autocomplete="new-password"></label>
            <div class="set-actions"><button class="set-btn set-btn-primary" data-acc="pwsave">${SAVE_ICON}<span>Update password</span></button><button class="set-btn set-btn-cancel" data-acc="pwcancel">${CANCEL_ICON}<span>Cancel</span></button><span data-acc="pwmsg"></span></div>
          </div>` : ''}

        <div data-acc="mfazone"></div>`;
    }

    wire(host, nas, st);
  }

  // ---- guided share swap -----------------------------------------------------
  // Replacing a share that holds the live database cannot be done in place: the
  // container keeps rapisys.db open, so the unmount fails and the old flow left
  // the mount, the unit file and the recorded settings disagreeing. The guided
  // swap moves the database to local storage, swaps the share, and moves it
  // back, rewinding if any step fails.
  const NASG_STEPS = () => ([
    { title: 'Move database to local storage', note: 'copy, reopen, verify writable', state: 'pend' },
    { title: 'Swap the share', note: 'unmount the old share, mount the new one', state: 'pend' },
    { title: 'Move database back onto the NAS', note: 'copy to the new share, reopen', state: 'pend' },
  ]);

  function renderNasGuide(host) {
    const slot = $('[data-set=nasguide]', host);
    if (!slot) return;
    const g = nasGuide;
    if (!g) { slot.innerHTML = ''; return; }
    slot.innerHTML = `
      <div class="nasg ${esc(g.kind || '')}">
        <div class="nasg-h">${g.icon || WARN_ICON}<span>${esc(g.title)}</span></div>
        ${g.body ? `<p class="nasg-p">${g.body}</p>` : ''}
        ${g.holders ? `<div class="nasg-hold">${esc(g.holders)}</div>` : ''}
        ${g.steps ? `<ul class="nasg-steps">${g.steps.map((s) => `
          <li class="nasg-step" data-s="${esc(s.state)}">
            <span class="nasg-dot">${s.state === 'done' ? '✓' : s.state === 'fail' ? '!' : ''}</span>
            <span class="nasg-txt"><b>${esc(s.title)}</b><span>${esc(s.note || '')}</span></span>
          </li>`).join('')}</ul>` : ''}
        ${g.acts ? `<div class="nasg-acts">${g.acts}</div>` : ''}
      </div>`;
    const go = $('[data-nasg=go]', slot); if (go) go.onclick = () => runNasSwap(host);
    const close = $('[data-nasg=close]', slot);
    if (close) close.onclick = () => { nasGuide = null; editNas = false; load(host); };
    const retry = $('[data-nasg=retry]', slot);
    if (retry) retry.onclick = () => { nasGuide = null; editNas = true; load(host); };
  }

  /** Read the replace form into the shape both /nas/mount and /nas/swap take. */
  function nasFormValues(host) {
    return {
      label: $('[data-nf=label]', host).value.trim(),
      proto: $('[data-nf=proto]', host).value,
      host: $('[data-nf=host]', host).value.trim(),
      share: $('[data-nf=share]', host).value.trim(),
      smbVersion: $('[data-nf=smb]', host)?.value,
      username: $('[data-nf=user]', host).value.trim(),
      password: $('[data-nf=pass]', host).value,
    };
  }
  let nasPending = null;

  function holderLine(pf) {
    const who = (pf.holders || []).map((h) => `${h.comm} (pid ${h.pid})`).join(', ');
    return `held by: ${who || 'unknown'}\nmountpoint: ${pf.mountpoint}\ndatabase: ${pf.dbPath}`;
  }

  async function runNasSwap(host) {
    const body = nasPending;
    if (!body) return;
    const steps = NASG_STEPS();
    nasGuide = { kind: 'run', title: 'Swapping share', icon: SPIN_ICON, steps,
      body: 'Each step is verified before the next begins. If one fails, the steps already taken are rolled back.' };
    renderNasGuide(host);

    let job;
    try { job = (await api('/setup/nas/swap', { method: 'POST', body })).job; }
    catch (err) {
      nasGuide = { kind: 'fail', title: 'Could not start', body: esc(err.message),
        acts: `<button class="set-btn set-btn-cancel" data-nasg="close">${CANCEL_ICON}<span>Close</span></button>` };
      renderNasGuide(host); return;
    }

    const es = new EventSource(`/api/setup/nas/swap/stream?job=${encodeURIComponent(job)}`);
    es.addEventListener('step', (ev) => {
      let d; try { d = JSON.parse(ev.data); } catch { return; }
      const s = steps[d.index]; if (!s) return;
      s.state = d.state; if (d.note) s.note = d.note;
      renderNasGuide(host);
    });
    es.addEventListener('done', () => {
      es.close();
      nasGuide = { kind: 'done', title: 'Share replaced', icon: CHECK_ICON, steps,
        body: 'The database is back on the NAS at its new location and RaPiSys is writing to it again.',
        acts: `<button class="set-btn set-btn-cancel" data-nasg="close">${CANCEL_ICON}<span>Close</span></button>` };
      editNas = false; nasPending = null;
      load(host);
    });
    es.addEventListener('failed', (ev) => {
      es.close();
      let d = {}; try { d = JSON.parse(ev.data); } catch { /* */ }
      nasGuide = { kind: 'fail', title: d.shareReplaced ? 'Share replaced, database did not follow' : 'Swap failed', steps,
        body: esc(d.message || 'unknown error') + (d.rolledBack
          ? ' The previous share is mounted again and the database is back on it, so nothing was changed.'
          : d.dbPath ? ` The database is at <code>${esc(d.dbPath)}</code>.` : ''),
        acts: `<button class="set-btn set-btn-edit" data-nasg="retry">${EDIT_ICON}<span>Try again</span></button>`
          + `<button class="set-btn set-btn-cancel" data-nasg="close">${CANCEL_ICON}<span>Close</span></button>` };
      nasPending = null;
      load(host);
    });
    es.onerror = () => {
      es.close();
      nasGuide = { kind: 'fail', title: 'Connection lost', steps,
        body: 'The swap stream dropped. Reload this page to see the current state before retrying.',
        acts: `<button class="set-btn set-btn-cancel" data-nasg="close">${CANCEL_ICON}<span>Close</span></button>` };
      renderNasGuide(host);
    };
  }

  function wire(host, nas, st) {
    const proto = $('[data-nf=proto]', host);
    const smbWrap = $('[data-nf-smb]', host);
    if (proto && smbWrap) {
      const upd = () => { smbWrap.style.display = proto.value === 'cifs' ? '' : 'none'; };
      proto.addEventListener('change', upd); upd();
    }

    const mountBtn = $('[data-nf=mount]', host);
    if (mountBtn) mountBtn.onclick = async () => {
      const msg = $('[data-nf=msg]', host);
      const body = nasFormValues(host);
      // Replacing an existing share: ask the server whether an in-place swap
      // can work at all before attempting one that is structurally doomed.
      if (nas?.mountpoint) {
        let pf = null;
        try { pf = await api(`/setup/nas/preflight?mountpoint=${encodeURIComponent(nas.mountpoint)}`); }
        catch { /* agent or route unavailable — fall through to a plain mount */ }
        if (pf?.dbOnShare) {
          nasPending = body;
          nasGuide = {
            kind: '', title: 'The database is on this share',
            body: `RaPiSys is writing <code>${esc(pf.dbPath)}</code>, which lives on the share you are `
              + 'replacing. The container holds that file open, so the old share cannot be unmounted while '
              + 'it does. Replacing in place would fail partway and leave the mount, the unit file and this '
              + 'page disagreeing about what is configured.',
            holders: holderLine(pf),
            acts: `<button class="set-btn set-btn-primary" data-nasg="go">${SAVE_ICON}<span>Run guided swap</span></button>`
              + `<button class="set-btn set-btn-cancel" data-nasg="close">${CANCEL_ICON}<span>Cancel</span></button>`
              + '<span class="nasg-hint">Moves the database aside, swaps the share, moves it back.</span>',
          };
          renderNasGuide(host);
          return;
        }
      }
      setStatus(msg, true, 'Mounting…');
      try {
        await api('/setup/nas/mount', { method: 'POST', body });
        setStatus(msg, true, '✓ mounted & set to mount on boot');
        editNas = false;
        load(host);
      } catch (err) { setStatus(msg, false, `✗ ${err.message}`); }
    };

    const nasEdit = $('[data-set=nasedit]', host);
    if (nasEdit) nasEdit.onclick = () => { editNas = true; load(host); };
    const nasCancel = $('[data-nf=cancel]', host);
    if (nasCancel) nasCancel.onclick = () => { editNas = false; load(host); };

    const unmount = $('[data-set=unmount]', host);
    if (unmount) unmount.onclick = async () => {
      let pf = null;
      try { pf = await api(`/setup/nas/preflight?mountpoint=${encodeURIComponent(nas.mountpoint)}`); } catch { /* */ }
      if (pf?.dbOnShare) {
        // The old confirm dialog claimed the DB would "fall back to local
        // storage"; it does not — the unmount simply fails, and used to do so
        // after the share had already been dropped from settings.
        nasGuide = {
          kind: '', title: 'The database is on this share',
          body: `Unmounting now would pull <code>${esc(pf.dbPath)}</code> out from under the running server. `
            + 'The container holds the file open, so the unmount cannot succeed until the database is moved '
            + 'to local storage first.',
          holders: holderLine(pf),
          acts: `<button class="set-btn set-btn-edit" data-set="dbedit-jump">${EDIT_ICON}<span>Move database to local storage</span></button>`
            + `<button class="set-btn set-btn-cancel" data-nasg="close">${CANCEL_ICON}<span>Cancel</span></button>`,
        };
        renderNasGuide(host);
        const jump = $('[data-set=dbedit-jump]', host);
        if (jump) jump.onclick = () => {
          nasGuide = null; editDb = true;
          load(host).then(() => {
            const f = $('[data-set=dbdir]', host);
            if (f) { f.value = pf.localDbPath ? pf.localDbPath.replace(/\/rapisys\.db$/, '') : '/app/data'; f.focus(); }
          });
        };
        return;
      }
      if (!await rapisysConfirm(`Unmount ${nas.mountpoint}?`, { danger: true, confirmLabel: 'Unmount' })) return;
      const msg = $('[data-set=nasmsg]', host);
      setStatus(msg, true, 'Unmounting…');
      try { await api('/setup/nas/unmount', { method: 'POST', body: { mountpoint: nas.mountpoint } }); setStatus(msg, true, '✓ unmounted'); load(host); }
      catch (err) { setStatus(msg, false, `✗ ${err.message}`); }
    };

    const dbEdit = $('[data-set=dbedit]', host);
    if (dbEdit) dbEdit.onclick = () => { editDb = true; load(host); };
    const dbCancel = $('[data-set=dbcancel]', host);
    if (dbCancel) dbCancel.onclick = () => { editDb = false; load(host); };

    const relocate = $('[data-set=relocate]', host);
    const stCheck = relocate ? wireStorageCheck({ input: $('[data-set=dbdir]', host), box: $('[data-set=stcheck]', host), goBtn: relocate }) : null;
    if (relocate) relocate.onclick = async () => {
      const msg = $('[data-set=stmsg]', host);
      const dir = $('[data-set=dbdir]', host).value.trim();
      const answers = await stCheck.answers();
      if (!answers) { setStatus(msg, false, 'Answer the warning above first'); return; }
      relocate.disabled = true; setStatus(msg, true, 'Relocating database…');
      try { const r = await api('/setup/storage', { method: 'POST', body: { dbDir: dir, ...answers } });
        editDb = false;
        setStatus(msg, true, `✓ now on ${r.fsType || 'disk'} (${r.journalMode} journal)`);
        if (r.replaced) toast('info', 'Storage', `The database that was there is kept as ${r.replaced}`);
        load(host);
      } catch (err) { setStatus(msg, false, `✗ ${err.message}`); }
      finally { relocate.disabled = false; }
    };

    renderDbBackup(host);

    // SMTP edit / cancel toggles
    const smInfoBtn = $('[data-sm=infobtn]', host);
    if (smInfoBtn) smInfoBtn.onclick = () => {
      const panel = $('[data-sm=infopanel]', host);
      if (panel) { panel.hidden = !panel.hidden; smInfoBtn.classList.toggle('open', !panel.hidden); }
    };
    const smEdit = $('[data-sm=edit]', host);
    if (smEdit) smEdit.onclick = () => { editSmtp = true; load(host); };
    const smCancel = $('[data-sm=cancel]', host);
    if (smCancel) smCancel.onclick = () => { editSmtp = false; load(host); };

    // SMTP save / test
    const smSave = $('[data-sm=save]', host);
    if (smSave) smSave.onclick = async () => {
      const msg = $('[data-sm=msg]', host);
      const body = {
        host: $('[data-sm=host]', host).value.trim(),
        port: Number($('[data-sm=port]', host).value) || 587,
        secure: $('[data-sm=secure]', host).checked,
        user: $('[data-sm=user]', host).value.trim(),
        from: $('[data-sm=from]', host).value.trim(),
        to: $('[data-sm=to]', host).value.trim(),
      };
      const pass = $('[data-sm=pass]', host).value;
      if (pass) body.password = pass;
      if (!body.host) { setStatus(msg, false, '✗ SMTP host is required'); return; }
      smSave.disabled = true; setStatus(msg, true, 'Saving…');
      try { await api('/setup/smtp', { method: 'POST', body }); editSmtp = false; setStatus(msg, true, '✓ saved'); load(host); }
      catch (err) { setStatus(msg, false, `✗ ${err.message}`); }
      finally { smSave.disabled = false; }
    };
    const smTest = $('[data-sm=test]', host);
    if (smTest) smTest.onclick = async () => {
      const msg = $('[data-sm=msg]', host);
      const to = $('[data-sm=to]', host)?.value.trim();
      smTest.disabled = true; setStatus(msg, true, 'Sending test email…');
      try { await api('/setup/smtp/test', { method: 'POST', body: { to } }); setStatus(msg, true, '✓ test email sent'); }
      catch (err) { setStatus(msg, false, `✗ ${err.message}`); }
      finally { smTest.disabled = false; }
    };

    // ---- Telegram config pane ----
    const tg = st.telegram || {};
    const tgConfigured = !!st.telegramConfigured;
    const showTgForm = editTg || !tgConfigured;
    const tgEl = $('[data-set=telegram]', host);
    if (tgEl) {
      tgEl.innerHTML = !showTgForm ? `
        <div class="set-summary">
          <div class="set-kv"><span>Status</span><b class="${tg.enabled ? 'set-ok' : ''}">${tg.enabled ? '● Enabled' : '○ Configured (disabled)'}</b></div>
          <div class="set-kv"><span>Bot token</span><b>•••••••• (stored)</b></div>
          <div class="set-kv"><span>Chat ID</span><b>${esc(tg.chatId || '—')}</b></div>
          <div class="set-actions">
            <button class="set-btn set-btn-edit" data-tg="edit">${EDIT_ICON}<span>Edit</span></button>
            <button class="set-btn set-btn-test" data-tg="test">${TEST_ICON}<span>Send Test Message</span></button>
            <span data-tg="msg"></span>
          </div>
        </div>` : `
        <p class="hw-hint">Send alerts and security-update summaries to Telegram. Create a bot with <b>@BotFather</b> (/newbot) to get a token, send your bot any message, then use “Detect” to fill your chat ID automatically.</p>
        <div class="wz-form">
          <label>Bot token <input data-tg="token" type="password" placeholder="${tg.hasToken ? '•••••• (unchanged)' : '123456:ABC-DEF…'}" autocomplete="off"></label>
          <div class="al-form-row" style="grid-template-columns:1fr auto">
            <label>Chat ID <input data-tg="chatid" value="${esc(tg.chatId || '')}" placeholder="123456789"></label>
            <label style="align-self:end"><button class="set-btn set-btn-detect" data-tg="detect" style="margin-top:2px">Detect</button></label>
          </div>
          <label class="wz-inline"><input type="checkbox" data-tg="enabled" ${tg.enabled ? 'checked' : ''}> Enable Telegram notifications</label>
          <div class="set-actions">
            <button class="set-btn set-btn-primary" data-tg="save">${SAVE_ICON}<span>Save Telegram Settings</span></button>
            ${tgConfigured ? `<button class="set-btn set-btn-cancel" data-tg="cancel">${CANCEL_ICON}<span>Cancel</span></button>` : ''}
            <button class="set-btn set-btn-test" data-tg="test">${TEST_ICON}<span>Send Test Message</span></button>
            <span data-tg="msg"></span>
          </div>
        </div>`;
      const tgEdit = $('[data-tg=edit]', host);
      if (tgEdit) tgEdit.onclick = () => { editTg = true; load(host); };
      const tgCancel = $('[data-tg=cancel]', host);
      if (tgCancel) tgCancel.onclick = () => { editTg = false; load(host); };
      const tgDetect = $('[data-tg=detect]', host);
      if (tgDetect) tgDetect.onclick = async () => {
        const msg = $('[data-tg=msg]', host);
        tgDetect.disabled = true; setStatus(msg, true, 'Looking for your chat…');
        try {
          // a token must be saved first for detect to work; if the user typed a
          // new one, save it (token-only) before detecting
          const typed = $('[data-tg=token]', host)?.value.trim();
          if (typed) await api('/setup/telegram', { method: 'POST', body: { token: typed } });
          const r = await api('/setup/telegram/detect', { method: 'POST', body: {} });
          $('[data-tg=chatid]', host).value = r.chatId;
          setStatus(msg, true, `✓ found ${r.name || r.chatId}`);
        } catch (err) { setStatus(msg, false, `✗ ${err.message}`); }
        finally { tgDetect.disabled = false; }
      };
      const tgSave = $('[data-tg=save]', host);
      if (tgSave) tgSave.onclick = async () => {
        const msg = $('[data-tg=msg]', host);
        const body = {
          token: $('[data-tg=token]', host).value.trim() || undefined,
          chatId: $('[data-tg=chatid]', host).value.trim(),
          enabled: $('[data-tg=enabled]', host).checked,
        };
        tgSave.disabled = true; setStatus(msg, true, 'Saving…');
        try { await api('/setup/telegram', { method: 'POST', body }); editTg = false; toast('success', 'Telegram', 'Telegram settings saved'); load(host); }
        catch (err) { setStatus(msg, false, `✗ ${err.message}`); tgSave.disabled = false; }
      };
      const tgTest = $('[data-tg=test]', host);
      if (tgTest) tgTest.onclick = async () => {
        const msg = $('[data-tg=msg]', host);
        const chatId = $('[data-tg=chatid]', host)?.value.trim() || undefined;
        tgTest.disabled = true; setStatus(msg, true, 'Sending test message…');
        try { await api('/setup/telegram/test', { method: 'POST', body: { chatId } }); setStatus(msg, true, '✓ test message sent'); }
        catch (err) { setStatus(msg, false, `✗ ${err.message}`); }
        finally { tgTest.disabled = false; }
      };
    }

    // ---- account: change password ----
    const pwEdit = $('[data-acc=pwedit]', host);
    if (pwEdit) pwEdit.onclick = () => { editPw = true; load(host); };
    const pwCancel = $('[data-acc=pwcancel]', host);
    if (pwCancel) pwCancel.onclick = () => { editPw = false; load(host); };
    const pwSave = $('[data-acc=pwsave]', host);
    if (pwSave) pwSave.onclick = async () => {
      const msg = $('[data-acc=pwmsg]', host);
      const cur = $('[data-acc=cur]', host).value;
      const nw = $('[data-acc=new]', host).value;
      const nw2 = $('[data-acc=new2]', host).value;
      if (nw.length < 8) { setStatus(msg, false, '✗ new password must be at least 8 characters'); return; }
      if (nw !== nw2) { setStatus(msg, false, '✗ new passwords do not match'); return; }
      pwSave.disabled = true; setStatus(msg, true, 'Updating…');
      try {
        await api('/auth/account/password', { method: 'POST', body: { currentPassword: cur, newPassword: nw } });
        editPw = false;
        toast('success', 'Account', 'Password updated');
        load(host);
      } catch (err) { setStatus(msg, false, `✗ ${err.message}`); pwSave.disabled = false; }
    };

    // ---- account: 2FA toggle (on -> enroll + confirm; off -> code to disable) ----
    const mfaToggle = $('[data-acc=mfatoggle]', host);
    const mfazone = $('[data-acc=mfazone]', host);
    if (mfaToggle) mfaToggle.onchange = async () => {
      if (!mfazone) return;
      if (mfaToggle.checked) {
        // turning ON — begin enrollment
        mfaToggle.disabled = true;
        try {
          const r = await api('/auth/account/mfa/begin', { method: 'POST', body: {} });
          mfazone.innerHTML = `
            <div class="acc-enroll">
              <h4 class="sess-h">Enable two-factor authentication</h4>
              <img src="${r.qrDataUrl}" alt="2FA QR code" class="acc-qr">
              <p class="hw-hint">Scan with your authenticator app, or enter the secret manually: <code>${esc(r.secret)}</code></p>
              <label>Enter the 6-digit code to confirm <input data-acc="enrollcode" inputmode="numeric" autocomplete="off" placeholder="123456" maxlength="6"></label>
              <div class="set-actions"><button class="set-btn set-btn-primary" data-acc="mfaconfirm">${SAVE_ICON}<span>Confirm &amp; activate</span></button><button class="set-btn set-btn-cancel" data-acc="mfaabort">${CANCEL_ICON}<span>Cancel</span></button><span data-acc="mfamsg"></span></div>
            </div>`;
          const confirm = $('[data-acc=mfaconfirm]', host);
          confirm.onclick = async () => {
            const code = $('[data-acc=enrollcode]', host).value.trim();
            const msg = $('[data-acc=mfamsg]', host);
            confirm.disabled = true; setStatus(msg, true, 'Verifying…');
            try { await api('/auth/account/mfa/confirm', { method: 'POST', body: { code } });
              toast('success', '2FA', 'Two-factor authentication enabled'); load(host);
            } catch (err) { setStatus(msg, false, `✗ ${err.message}`); confirm.disabled = false; }
          };
          // Cancel: the begin() call already flipped mfa_enabled on the server
          // (unconfirmed); disabling without a code isn't allowed, so cancel
          // just reloads — an unconfirmed secret doesn't gate login.
          $('[data-acc=mfaabort]', host).onclick = () => load(host);
        } catch (err) { toast('error', '2FA', err.message); load(host); }
      } else {
        // turning OFF — require a current code
        mfazone.innerHTML = `
          <div class="acc-enroll">
            <h4 class="sess-h">Disable two-factor authentication</h4>
            <p class="hw-hint">Enter a current code from your authenticator app to confirm.</p>
            <label>Authenticator code <input data-acc="discode" inputmode="numeric" autocomplete="off" placeholder="123456" maxlength="6"></label>
            <div class="set-actions"><button class="set-btn set-btn-danger" data-acc="mfadisable">${TRASH_ICON}<span>Disable 2FA</span></button><button class="set-btn set-btn-cancel" data-acc="mfaabort">${CANCEL_ICON}<span>Cancel</span></button><span data-acc="mfamsg"></span></div>
          </div>`;
        const disable = $('[data-acc=mfadisable]', host);
        disable.onclick = async () => {
          const code = $('[data-acc=discode]', host).value.trim();
          const msg = $('[data-acc=mfamsg]', host);
          disable.disabled = true; setStatus(msg, true, 'Disabling…');
          try { await api('/auth/account/mfa/disable', { method: 'POST', body: { code } });
            toast('success', '2FA', 'Two-factor authentication disabled'); load(host);
          } catch (err) { setStatus(msg, false, `✗ ${err.message}`); disable.disabled = false; }
        };
        $('[data-acc=mfaabort]', host).onclick = () => load(host);
      }
    };
  }

  // ---- Tailscale settings pane (Remote Access tab) ----
  // The card stays compact: status + actions. Install, Connect/Edit, Uninstall
  // and Update each open a pop-up (modal) hosting the form/confirmation and the
  // streamed progress + log. Disconnect / Log out are quick inline actions.
  // Connecting unlocks the trusted *.ts.net TLS mode in the HTTPS/TLS card.

  // ---- Nodes (multi-node federation, §14.6) -------------------------------
  // Peer list, the smart address field, and LAN discovery. Follows the same
  // collapse-when-configured convention as the NAS and DNS cards.
  let nodesAddOpen = false;
  let nodesScan = null;
  let nodesRenaming = null;   // peer id currently being renamed, or null
  let nodesSelfEditing = false;   // editing this node's own label

  async function loadNodes(host) {
    const el = $('[data-set=nodes]', host);
    if (!el) return;
    el.innerHTML = '<p class="net-dns-note">Loading…</p>';

    let nodes = [];
    let self = {};
    try { const body = await api('/nodes'); nodes = body.nodes || []; self = body.self || {}; }
    catch (err) { el.innerHTML = `<p class="set-err">Could not load nodes: ${esc(err.message)}</p>`; return; }

    const showForm = nodesAddOpen || !nodes.length;

    const stateLabel = (n) => {
      if (n.state === 'cert-changed') return ['set-err', '● Certificate changed'];
      if (n.state === 'auth-failed') return ['set-err', '● API key rejected'];
      if (n.reachable) return ['set-ok', `● Reachable${n.latencyMs != null ? ` (${n.latencyMs} ms)` : ''}`];
      if (n.checkedAt) return ['set-err', '○ Unreachable'];
      return ['', '○ Not yet polled'];
    };

    const rows = nodes.map((n) => {
      const [cls, label] = stateLabel(n);
      const s = n.summary || {};
      return `
      <div class="set-summary" data-node="${n.id}">
        ${nodesRenaming === n.id
          ? `<div class="set-kv"><span>Name</span><input data-nd="rename-input" value="${esc(n.name)}" maxlength="63" style="max-width:220px"></div>`
          : `<div class="set-kv"><span>Name</span><b>${esc(n.name)}</b></div>`}
        <div class="set-kv"><span>Address</span><b>${esc(n.baseUrl)}</b></div>
        <div class="set-kv"><span>Status</span><b class="${cls}">${label}</b></div>
        ${n.reachable && s.cpu ? `<div class="set-kv"><span>Load</span><b>${s.cpu.usage != null ? Math.round(s.cpu.usage) + '% CPU' : '—'}${s.cpu.temp ? ' · ' + Math.round(s.cpu.temp) + '°C' : ''}${s.memory?.usedPercent != null ? ' · ' + Math.round(s.memory.usedPercent) + '% mem' : ''}</b></div>` : ''}
        ${n.state === 'cert-changed' ? `<p class="set-err">Polling is paused. The TLS certificate changed since this peer was added. Re-test to accept the new certificate, but only if you changed it yourself.</p>` : ''}
        <div class="set-actions">
          ${nodesRenaming === n.id
            ? `<button class="set-btn set-btn-primary" data-nd="rename-save" data-id="${n.id}">${SAVE_ICON}<span>Save name</span></button>
               <button class="set-btn set-btn-cancel" data-nd="rename-cancel">${CANCEL_ICON}<span>Cancel</span></button>`
            : `<button class="set-btn set-btn-edit" data-nd="rename" data-id="${n.id}">${EDIT_ICON}<span>Rename</span></button>`}
          <button class="set-btn set-btn-test" data-nd="test" data-id="${n.id}">${TEST_ICON}<span>${n.state === 'cert-changed' ? 'Accept &amp; test' : 'Test'}</span></button>
          <button class="set-btn set-btn-danger" data-nd="remove" data-id="${n.id}" data-name="${esc(n.name)}">${TRASH_ICON}<span>Remove</span></button>
          <span data-nd="msg-${n.id}"></span>
        </div>
      </div>`;
    }).join('');

    const scanMarkup = !nodesScan ? '' : (nodesScan.busy
      ? `<p class="net-dns-note"><span class="up-spinner"></span> Scanning ${esc(nodesScan.label || 'the local network')}…</p>`
      : (!nodesScan.nodes.length
        ? `<p class="sess-empty">No other RaPiSys nodes answered on ${esc((nodesScan.subnets || []).join(', ') || 'this network')}.</p>`
        : `<div class="set-found">${nodesScan.nodes.map((f) => {
          const tag = f.state === 'ready' ? '<span class="set-ok">https</span>'
            : f.state === 'needs-tls' ? '<span class="set-err">http only</span>'
              : '<span class="set-err">needs update</span>';
          return `
          <div class="set-summary set-found-item">
            <div class="set-kv"><span>${esc(f.address)}</span><b>${tag}</b></div>
            ${f.hostname && f.hostname !== f.ip ? `<div class="set-kv"><span>Address</span><b>${esc(f.ip)}</b></div>` : ''}
            ${f.state === 'needs-tls' ? '<p class="net-dns-note">Enable TLS on that node (Settings → Remote Access) before adding it, so its API key never crosses the LAN in cleartext.</p>' : ''}
            ${f.state === 'outdated' ? '<p class="net-dns-note">That node is running an older RaPiSys without the peer endpoint. Update it first.</p>' : ''}
            <div class="set-actions">
              ${f.alreadyAdded ? '<span class="net-dns-note">Already added</span>'
                : f.state === 'ready' ? `<button class="set-btn set-btn-primary" data-nd="use" data-addr="${esc(f.address)}" data-name="${esc(f.suggestedName)}">${SAVE_ICON}<span>Use this node</span></button>` : ''}
            </div>
          </div>`;
        }).join('')}</div>`));

    // This node's own name. It is what every notification this node sends is
    // labelled with, so it belongs next to the peer list rather than buried in
    // a general settings pane.
    const selfMarkup = nodesSelfEditing ? `
        <div class="set-summary">
          <div class="set-kv"><span>Hostname</span><b>${esc(self.hostname || '')}</b></div>
        </div>
        <div class="wz-form">
          <label>Label <span class="net-dns-note" style="display:inline">(optional)</span>
            <input data-nd="self-label" maxlength="40" value="${esc(self.label || '')}"
              placeholder="leave blank to use the hostname (${esc(self.hostname || '')})"></label>
          <div class="set-actions">
            <button class="set-btn set-btn-primary" data-nd="self-save">${SAVE_ICON}<span>Save label</span></button>
            <button class="set-btn set-btn-cancel" data-nd="self-cancel">${CANCEL_ICON}<span>Cancel</span></button>
            <span data-nd="self-msg"></span>
          </div>
        </div>
        <p class="net-dns-note">Used wherever this node names itself: alert emails and Telegram messages, the header node switcher, and the name a peer suggests when it adds this node.</p>`
      : `
        <div class="set-summary">
          <div class="set-kv"><span>Hostname</span><b>${esc(self.hostname || '')}</b></div>
          <div class="set-kv"><span>Label</span><b>${self.label
            ? esc(self.label)
            : `<span style="color:var(--text-muted)">not set — using ${esc(self.hostname || 'the hostname')}</span>`}</b></div>
          <div class="set-actions">
            <button class="set-btn set-btn-edit" data-nd="self-edit">${EDIT_ICON}<span>Edit</span></button>
          </div>
        </div>
        <p class="net-dns-note">This name identifies the node in every notification it sends, so an alert from one Pi can't be mistaken for one from another.</p>`;

    // Unified view: whether OTHER nodes may make changes here when someone
    // signed in over there picks this node in their switcher.
    const peerCtlMarkup = `
        <div class="set-summary">
          <div class="set-kv set-kv-toggle"><span>Allow control from other nodes</span>
            <label class="set-switch"><input type="checkbox" data-nd="peerctl" ${self.peerControl ? 'checked' : ''}><span class="set-switch-track"><span class="set-switch-thumb"></span></span></label></div>
        </div>
        <p class="net-dns-note">${self.apiKeySet
          ? 'Other nodes that hold this node\'s API key can always <b>view</b> it in their node switcher. With this on, an admin signed in on one of them can also run updates, reboot, and change settings here. Every such change is logged in this node\'s events.'
          : 'Other nodes can view this node only once its API is enabled with a key (API panel on the overview). Give that key to the node adding this one.'}</p>`;

    const viewingPeer = currentNode();
    el.innerHTML = `
      <div class="set-card set-card-wide">
        ${viewingPeer ? `<p class="net-dns-note nctx-inline">You are viewing <b>${esc(viewingPeer.name)}</b>, but nodes are always managed on the node serving this page. Everything below belongs to <b>${esc(self.name || self.hostname || 'this node')}</b>.</p>` : ''}
        <h4 class="sess-h">This node</h4>
        ${selfMarkup}
        ${peerCtlMarkup}
        <h4 class="sess-h">Nodes</h4>
        <p class="net-dns-note">Each node runs its own RaPiSys and keeps its own history. Pick a node in the switcher to see and manage it from this page; this node relays the requests over HTTPS. If this node goes down, open a peer's dashboard directly. Add a <b>peer unreachable</b> alert rule to be told when one disappears.</p>
        ${nodes.length ? rows : '<p class="sess-empty">No peers configured. This is a single-node install.</p>'}
        ${nodes.length && !nodesAddOpen ? `<div class="set-actions"><button class="set-btn set-btn-edit" data-nd="addopen">${EDIT_ICON}<span>Add another node</span></button></div>` : ''}
        ${showForm ? `
        <h4 class="sess-h">${nodes.length ? 'Add another node' : 'Add a node'}</h4>
        <div class="wz-form">
          <label>Name <span class="net-dns-note">(optional)</span> <input data-nd="name" placeholder="leave blank to use the node's own hostname" maxlength="63"></label>
          <label>Address <input data-nd="addr" placeholder="192.168.10.6, rapi-02.local, or a full URL"></label>
          <label>API key <input data-nd="key" type="password" placeholder="from that node's API panel"></label>
          <div class="set-actions">
            <button class="set-btn set-btn-primary" data-nd="add">${SAVE_ICON}<span>Add node</span></button>
            <button class="set-btn set-btn-test" data-nd="testnew">${TEST_ICON}<span>Test connection</span></button>
            ${nodes.length ? `<button class="set-btn set-btn-cancel" data-nd="addcancel">${CANCEL_ICON}<span>Cancel</span></button>` : ''}
            <span data-nd="newmsg"></span>
          </div>
          <p class="net-dns-note">HTTPS is required. A node answering only on port 3001 is found by the scan but cannot be added until TLS is enabled on it.</p>
        </div>
        <h4 class="sess-h">Find nodes on this network</h4>
        <div class="set-actions">
          <button class="set-btn set-btn-detect" data-nd="scan">${DETECT_ICON}<span>Scan network</span></button>
          <span class="net-dns-note">Probes every address on the local subnet. Takes a few seconds.</span>
        </div>
        ${scanMarkup}` : ''}
      </div>`;

    // ---- handlers ----
    const q = (sel) => $(sel, host);

    const peerCtl = q('[data-nd=peerctl]');
    if (peerCtl) peerCtl.onchange = async () => {
      const allow = peerCtl.checked;
      if (allow && !await rapisysConfirm('Let admins signed in on other nodes make changes on this node (updates, reboot, settings)?', { confirmLabel: 'Allow control' })) {
        peerCtl.checked = false;
        return;
      }
      try {
        await api('/nodes/peer-control', { method: 'PUT', body: { allow } });
        toast('success', 'Nodes', allow ? 'Other nodes can now control this node' : 'Other nodes can now only view this node');
      } catch (err) {
        peerCtl.checked = !allow;
        toast('error', 'Nodes', err.message);
      }
    };

    const selfEdit = q('[data-nd=self-edit]');
    if (selfEdit) selfEdit.onclick = () => { nodesSelfEditing = true; loadNodes(host); };
    const selfCancel = q('[data-nd=self-cancel]');
    if (selfCancel) selfCancel.onclick = () => { nodesSelfEditing = false; loadNodes(host); };
    const selfSave = q('[data-nd=self-save]');
    if (selfSave) selfSave.onclick = async () => {
      const val = (q('[data-nd=self-label]')?.value || '').trim();
      selfSave.disabled = true;
      try {
        const r = await api('/nodes/self', { method: 'PUT', body: { label: val } });
        nodesSelfEditing = false;
        toast('success', 'Nodes', `This node is now called ${r?.self?.name || val}`);
        loadNodes(host);
      } catch (err) { toast('error', 'Nodes', err.message); selfSave.disabled = false; }
    };

    const addOpen = q('[data-nd=addopen]');
    if (addOpen) addOpen.onclick = () => { nodesAddOpen = true; loadNodes(host); };
    const addCancel = q('[data-nd=addcancel]');
    if (addCancel) addCancel.onclick = () => { nodesAddOpen = false; nodesScan = null; loadNodes(host); };

    const readForm = () => ({
      name: (q('[data-nd=name]')?.value || '').trim(),
      address: (q('[data-nd=addr]')?.value || '').trim(),
      apiKey: q('[data-nd=key]')?.value || '',
    });

    const testNew = q('[data-nd=testnew]');
    if (testNew) testNew.onclick = async () => {
      const msg = q('[data-nd=newmsg]');
      const body = readForm();
      if (!body.address) { setStatus(msg, false, '✗ enter an address first'); return; }
      testNew.disabled = true; setStatus(msg, true, 'Testing…');
      try {
        const r = await api('/nodes/test', { method: 'POST', body });
        if (r.ok) setStatus(msg, true, `✓ reachable at ${r.baseUrl}${r.latencyMs != null ? ` (${r.latencyMs} ms)` : ''}`);
        else setStatus(msg, false, `✗ ${r.error || r.state}`);
      } catch (err) { setStatus(msg, false, `✗ ${err.message}`); }
      testNew.disabled = false;
    };

    const add = q('[data-nd=add]');
    if (add) add.onclick = async () => {
      const msg = q('[data-nd=newmsg]');
      const body = readForm();
      if (!body.address) { setStatus(msg, false, '✗ an address is required'); return; }
      add.disabled = true; setStatus(msg, true, 'Connecting…');
      try {
        const added = await api('/nodes', { method: 'POST', body });
        toast('success', 'Nodes', `${added?.node?.name || body.name || 'Node'} added`);
        nodesAddOpen = false; nodesScan = null;
        loadNodes(host);
      } catch (err) { setStatus(msg, false, `✗ ${err.message}`); add.disabled = false; }
    };

    host.querySelectorAll('[data-nd=rename]').forEach((b) => {
      b.onclick = () => { nodesRenaming = Number(b.dataset.id); loadNodes(host); };
    });
    const rnCancel = q('[data-nd=rename-cancel]');
    if (rnCancel) rnCancel.onclick = () => { nodesRenaming = null; loadNodes(host); };
    const rnSave = q('[data-nd=rename-save]');
    if (rnSave) rnSave.onclick = async () => {
      const id = rnSave.dataset.id;
      const val = (q('[data-nd=rename-input]')?.value || '').trim();
      if (!val) { toast('error', 'Nodes', 'A name is required'); return; }
      rnSave.disabled = true;
      try {
        await api(`/nodes/${id}`, { method: 'PATCH', body: { name: val } });
        // The alert metric is keyed peer.<name>.up, so a rename starts a new
        // series; any existing rule needs repointing at the new name.
        toast('success', 'Nodes', `Renamed to ${val} — update any peer alert rule to match`);
        nodesRenaming = null;
        loadNodes(host);
      } catch (err) { toast('error', 'Nodes', err.message); rnSave.disabled = false; }
    };

    host.querySelectorAll('[data-nd=test]').forEach((b) => { b.onclick = async () => {
      const id = b.dataset.id;
      const msg = q(`[data-nd=msg-${id}]`);
      b.disabled = true; setStatus(msg, true, 'Testing…');
      // A cert-changed peer re-pins only on an explicit re-test, never on poll.
      const isCert = b.textContent.includes('Accept');
      try {
        const r = await api(`/nodes/${id}/test${isCert ? '?confirmCert=1' : ''}`, { method: 'POST', body: {} });
        if (r.ok) { setStatus(msg, true, '✓ reachable'); loadNodes(host); }
        else { setStatus(msg, false, `✗ ${r.error || r.state}`); b.disabled = false; }
      } catch (err) { setStatus(msg, false, `✗ ${err.message}`); b.disabled = false; }
    }; });

    host.querySelectorAll('[data-nd=remove]').forEach((b) => { b.onclick = async () => {
      const { id, name } = b.dataset;
      if (!await rapisysConfirm(`Remove ${name}? Its stored API key and cached status are deleted. That node keeps running and keeps its own history.`, { danger: true, confirmLabel: 'Remove' })) return;
      try { await api(`/nodes/${id}`, { method: 'DELETE' }); toast('success', 'Nodes', `${name} removed`); loadNodes(host); }
      catch (err) { toast('error', 'Nodes', err.message); }
    }; });

    const scan = q('[data-nd=scan]');
    if (scan) scan.onclick = async () => {
      nodesScan = { busy: true, nodes: [] };
      loadNodes(host);
      try {
        const r = await api('/nodes/scan', { method: 'POST', body: {} });
        nodesScan = { busy: false, nodes: r.nodes || [], subnets: r.subnets || [] };
      } catch (err) {
        nodesScan = null;
        toast('error', 'Nodes', err.message);
      }
      loadNodes(host);
    };

    const use = host.querySelectorAll('[data-nd=use]');
    use.forEach((b) => { b.onclick = () => {
      const n = q('[data-nd=name]'), a = q('[data-nd=addr]');
      if (n && !n.value.trim()) n.value = b.dataset.name;
      if (a) a.value = b.dataset.addr;
      q('[data-nd=key]')?.focus();
      setStatus(q('[data-nd=newmsg]'), true, 'Filled — paste that node\u2019s API key to finish');
    }; });
  }

  async function loadTailscale(host) {
    const el = $('[data-set=tailscale]', host);
    if (!el) return;
    el.innerHTML = '<p class="net-dns-note">Loading…</p>';
    let det = {};
    try { det = await api('/tailscale/detect'); } catch { det = { installed: false, agent: true }; }
    let upd = {};
    if (det.installed) { try { upd = await api('/tailscale/update-check'); } catch { /* */ } }

    const progressMarkup = `
      <div class="pir-progress" data-ts="progress" style="display:none">
        <div class="pir-progress-row"><span class="up-spinner"></span><span class="pir-progress-step" data-ts="step">Starting…</span><span class="pir-progress-pct" data-ts="pct">0%</span></div>
        <div class="up-scanbar pir-progress-bar"><span data-ts="bar" style="width:0%"></span></div>
        <button class="up-install-toggle" data-ts="logtoggle" style="display:none">▸ Show details</button>
      </div>
      <pre class="set-pi-log up-install-log" data-ts="log" hidden></pre>`;

    // Streamed-op runner scoped to a root (a modal body): drives the progress
    // row + log and the EventSource lifecycle.
    function runStream(root, url, { phases = [], creep = true, onEvent, onDone, onFail, doneLabel = 'Done' }) {
      const q = (s) => root.querySelector(s);
      const progBox = q('[data-ts=progress]'), stepEl = q('[data-ts=step]'),
        pctEl = q('[data-ts=pct]'), barEl = q('[data-ts=bar]'),
        logEl = q('[data-ts=log]'), logToggle = q('[data-ts=logtoggle]');
      if (progBox) progBox.style.display = '';
      if (logToggle) { logToggle.style.display = ''; logToggle.onclick = () => {
        const show = logEl.hasAttribute('hidden');
        if (show) { logEl.removeAttribute('hidden'); logToggle.textContent = '▾ Hide details'; }
        else { logEl.setAttribute('hidden', ''); logToggle.textContent = '▸ Show details'; }
      }; }
      let pct = 0;
      const setProg = (p, label) => { if (p > pct) pct = p; if (barEl) barEl.style.width = pct + '%';
        if (pctEl) pctEl.textContent = pct + '%'; if (label && stepEl) stepEl.textContent = label; };
      let finished = false;
      const es = new EventSource(url);
      es.addEventListener('line', (ev) => {
        let line = ''; try { line = JSON.parse(ev.data).line; } catch { return; }
        appendCappedLog(logEl, line);
        let matched = false;
        for (const [re, weight, label] of phases) { if (re.test(line)) { setProg(weight, label); matched = true; break; } }
        if (!matched && creep && pct < 90) setProg(pct + 2);
      });
      if (onEvent) onEvent(es, setProg);
      es.addEventListener('done', (ev) => { finished = true; es.close(); let r = {}; try { r = JSON.parse(ev.data); } catch {}
        setProg(100, doneLabel);
        const spin = progBox && progBox.querySelector('.up-spinner');
        if (spin) { const c = document.createElement('span'); c.className = 'ts-ok-check'; c.innerHTML = CHECK_ICON; spin.replaceWith(c); }
        if (stepEl) stepEl.classList.add('set-ok');
        if (logEl) { const ok = document.createElement('span'); ok.className = 'set-ok'; ok.textContent = '✓ ' + doneLabel + ' successfully.\n'; logEl.appendChild(ok); logEl.scrollTop = logEl.scrollHeight; }
        onDone && onDone(r); });
      es.addEventListener('failed', (ev) => { finished = true; es.close(); let m = 'Failed'; try { m = JSON.parse(ev.data).error || m; } catch {}
        if (progBox) progBox.style.display = 'none';
        if (logEl) logEl.removeAttribute('hidden'); if (logToggle) logToggle.textContent = '▾ Hide details';
        appendCappedLog(logEl, '✗ ' + m); onFail && onFail(m); });
      es.onerror = () => { if (finished) return; finished = true; es.close();
        if (progBox) progBox.style.display = 'none'; if (logEl) logEl.removeAttribute('hidden');
        appendCappedLog(logEl, '✗ Connection lost'); onFail && onFail('Connection lost'); };
      return es;
    }

    // Generic Tailscale pop-up (glass card over a backdrop), matching the
    // changelog/confirm modals.
    function openTsModal(title, innerHtml) {
      const ov = document.createElement('div');
      ov.className = 'wizard-overlay ts-modal-overlay';
      ov.innerHTML = `<div class="wizard card ts-modal">
          <div class="up-cl-head"><div><b>${title}</b></div><button class="up-link" data-ts-modal="close">close ✕</button></div>
          <div class="ts-modal-body">${innerHtml}</div>
        </div>`;
      document.body.appendChild(ov);
      const body = ov.querySelector('.ts-modal-body');
      const close = () => { const reload = ov.getAttribute('data-ts-done') === '1'; ov.remove(); if (reload) loadTailscale(host); };
      ov.querySelector('[data-ts-modal=close]').onclick = close;
      ov.addEventListener('click', (e) => { if (e.target === ov) close(); });
      ov.addEventListener('keydown', (e) => { if (e.key === 'Escape') close(); });
      enhanceSelects(ov);
      setTimeout(() => ov.querySelector('[data-ts-modal=close]').focus(), 40);
      return { ov, body, close };
    }

    // ---- agent unavailable ----
    if (det.agent === false) {
      el.innerHTML = `
        <div class="set-summary"><div class="set-kv"><span>Status</span><b class="set-err">○ Host agent unavailable</b></div></div>
        <p class="net-dns-note">Installing and connecting Tailscale needs the RaPiSys host agent. Run <code>deploy.sh</code> on the Pi, then reload.</p>`;
      return;
    }

    // ---- INSTALL modal ----
    function openInstallModal() {
      const m = openTsModal('Install Tailscale', `
        <p class="hw-hint">This runs Tailscale\u2019s official installer on the host through the RaPiSys agent (adds the Tailscale apt repo and installs the package). It won\u2019t join a tailnet until you connect.</p>
        <div class="set-actions"><button class="set-btn set-btn-primary" data-ts="install-go">${INSTALL_ICON}<span>Install Tailscale</span></button></div>
        ${progressMarkup}`);
      m.body.querySelector('[data-ts=install-go]').onclick = (e) => {
        const btn = e.currentTarget; btn.disabled = true; btn.querySelector('span').textContent = 'Installing\u2026';
        runStream(m.body, '/api/tailscale/install/stream', {
          phases: [
            [/download/i, 12, 'Downloading installer\u2026'],
            [/repo|sources\.list|apt/i, 30, 'Adding apt repo\u2026'],
            [/Unpacking|Preparing to unpack/i, 55, 'Unpacking\u2026'],
            [/Setting up tailscale/i, 78, 'Setting up package\u2026'],
            [/tailscaled|enabl/i, 90, 'Enabling service\u2026'],
            [/Detecting status|installed/i, 98, 'Finalising\u2026'],
          ],
          doneLabel: 'Installed',
          onDone: () => { toast('success', 'Tailscale', 'Installed'); m.ov.setAttribute('data-ts-done', '1'); btn.querySelector('span').textContent = 'Installed'; },
          onFail: (msg) => { toast('error', 'Tailscale', msg); btn.disabled = false; btn.querySelector('span').textContent = 'Install Tailscale'; },
        });
      };
    }

    // ---- not installed: compact card ----
    if (!det.installed) {
      el.innerHTML = `
        <p class="hw-hint">Tailscale puts this Pi on your private mesh network (your <b>tailnet</b>) so you can reach it securely from anywhere \u2014 and it unlocks a trusted <b>*.ts.net</b> HTTPS certificate in the card below.</p>
        <div class="set-actions">
          <button class="set-btn set-btn-primary" data-ts="install">${INSTALL_ICON}<span>Install Tailscale</span></button>
          <button class="set-btn set-btn-detect" data-ts="redetect">${DETECT_ICON}<span>Re-detect</span></button>
        </div>`;
      $('[data-ts=install]', el).onclick = openInstallModal;
      $('[data-ts=redetect]', el).onclick = () => loadTailscale(host);
      return;
    }

    // ---- installed ----
    const connected = det.backendState === 'Running';
    const loggedIn = !!det.loggedIn;
    const magicOn = det.acceptDns === true;          // node accept-dns; OFF by default
    const routesStr = (det.advertiseRoutes || []).join(', ');

    // CONNECT / EDIT modal (form).
    function openConnectModal() {
      const m = openTsModal(loggedIn ? 'Edit Tailscale connection' : 'Connect to your tailnet', `
        <p class="net-dns-note">Paste a one-off <b>auth key</b> from the Tailscale admin console for a headless connect, or leave it blank to get a browser login link.</p>
        <div class="set-kv"><span>Auth key <span class="net-dns-note" style="display:inline">(optional)</span></span><input type="password" data-ts="authkey" placeholder="tskey-auth-\u2026" autocomplete="off"></div>
        <div class="set-kv"><span>Custom hostname <span class="net-dns-note" style="display:inline">(optional)</span></span><input type="text" data-ts="hostname" placeholder="rapisys" value="${esc(det.hostname || '')}"></div>
        <div class="set-kv set-kv-toggle"><span>Tailscale SSH <span class="net-dns-note" style="display:inline">\u2014 SSH in from your tailnet (governed by your ACLs)</span></span><label class="set-switch"><input type="checkbox" data-ts="ssh" ${det.ssh ? 'checked' : ''}><span class="set-switch-track"><span class="set-switch-thumb"></span></span></label></div>
        <div class="set-kv set-kv-toggle"><span>Accept subnet routes <span class="net-dns-note" style="display:inline">\u2014 use LAN routes other nodes advertise</span></span><label class="set-switch"><input type="checkbox" data-ts="acceptroutes" ${det.acceptRoutes ? 'checked' : ''}><span class="set-switch-track"><span class="set-switch-thumb"></span></span></label></div>
        <div class="set-kv set-kv-toggle"><span>MagicDNS for this Pi <span class="net-dns-note" style="display:inline">\u2014 let Tailscale manage this Pi\u2019s DNS (off keeps Pi-hole for this Pi)</span></span><label class="set-switch"><input type="checkbox" data-ts="acceptdns" ${(loggedIn && det.acceptDns === true) ? 'checked' : ''}><span class="set-switch-track"><span class="set-switch-thumb"></span></span></label></div>
        <div class="set-kv"><span>Advertise routes <span class="net-dns-note" style="display:inline">(optional CIDR)</span></span><input type="text" data-ts="advroutes" placeholder="192.168.10.0/24" value="${esc(routesStr)}"></div>
        <p class="net-dns-note">Advertising routes makes this Pi a subnet router. RaPiSys enables IP forwarding for you, but you must still approve the route in the Tailscale admin console.</p>
        <div class="set-actions"><button class="set-btn set-btn-primary" data-ts="connect">${CONNECT_ICON}<span>${loggedIn ? 'Apply' : 'Connect'}</span></button></div>
        <div data-ts="loginurl" style="display:none;margin-top:10px"></div>
        ${progressMarkup}`);
      enhanceSelects(m.body);
      m.body.querySelector('[data-ts=connect]').onclick = (e) => {
        const q = (s) => m.body.querySelector(s);
        const v = (sel) => (q(`[data-ts=${sel}]`) || {}).value || '';
        const ck = (sel) => !!(q(`[data-ts=${sel}]`) || {}).checked;
        const authKey = v('authkey').trim(), hostname = v('hostname').trim(), advRoutes = v('advroutes').trim();
        if (authKey && !/^tskey-/.test(authKey)) { toast('error', 'Tailscale', 'Auth keys start with tskey-'); return; }
        if (advRoutes && !advRoutes.split(',').every((c) => /^(\d{1,3}\.){3}\d{1,3}\/\d{1,2}$/.test(c.trim()))) {
          toast('error', 'Tailscale', 'Routes must be CIDRs like 192.168.10.0/24'); return; }
        const params = new URLSearchParams();
        if (authKey) params.set('authKey', authKey);
        if (hostname) params.set('hostname', hostname);
        params.set('ssh', ck('ssh') ? '1' : '0');
        params.set('acceptRoutes', ck('acceptroutes') ? '1' : '0');
        params.set('acceptDns', ck('acceptdns') ? '1' : '0');
        if (advRoutes) params.set('advertiseRoutes', advRoutes);
        const btn = e.currentTarget; btn.disabled = true; btn.querySelector('span').textContent = authKey ? 'Connecting\u2026' : 'Starting\u2026';
        const loginBox = q('[data-ts=loginurl]'); if (loginBox) loginBox.style.display = 'none';
        runStream(m.body, '/api/tailscale/up/stream?' + params.toString(), {
          doneLabel: 'Connected',
          onEvent: (es) => { es.addEventListener('loginurl', (ev) => {
            let url = ''; try { url = JSON.parse(ev.data).url; } catch { return; }
            if (loginBox) { loginBox.style.display = ''; loginBox.innerHTML = `<p class="net-dns-note">Open this link to authorize this Pi \u2014 it finishes automatically once you approve:</p><a class="set-btn set-btn-primary" href="${esc(url)}" target="_blank" rel="noopener">Open Tailscale login \u2197</a>`; }
            const stepEl = q('[data-ts=step]'); if (stepEl) stepEl.textContent = 'Waiting for browser authorization\u2026';
          }); },
          onDone: () => { toast('success', 'Tailscale', 'Connected'); m.ov.setAttribute('data-ts-done', '1'); btn.querySelector('span').textContent = 'Connected'; },
          onFail: (msg) => { toast('error', 'Tailscale', msg); btn.disabled = false; btn.querySelector('span').textContent = loggedIn ? 'Apply' : 'Connect'; },
        });
      };
    }

    // UNINSTALL modal.
    function openUninstallModal() {
      const m = openTsModal('Uninstall Tailscale', `
        <p class="net-dns-note">This disconnects, logs out, and removes the Tailscale package from the host. The trusted <b>*.ts.net</b> HTTPS option will no longer be available.</p>
        <div class="set-actions"><button class="set-btn set-btn-danger" data-ts="uninstall-go">${TRASH_ICON}<span>Uninstall Tailscale</span></button></div>
        ${progressMarkup}`);
      m.body.querySelector('[data-ts=uninstall-go]').onclick = (e) => {
        const btn = e.currentTarget; btn.disabled = true; btn.querySelector('span').textContent = 'Uninstalling\u2026';
        runStream(m.body, '/api/tailscale/uninstall/stream', {
          doneLabel: 'Uninstalled',
          onDone: () => { toast('success', 'Tailscale', 'Uninstalled'); m.ov.setAttribute('data-ts-done', '1'); btn.querySelector('span').textContent = 'Uninstalled'; },
          onFail: (msg) => { toast('error', 'Tailscale', msg); btn.disabled = false; btn.querySelector('span').textContent = 'Uninstall Tailscale'; },
        });
      };
    }

    // UPDATE modal (streams immediately).
    function openUpdateModal() {
      const m = openTsModal('Update Tailscale', progressMarkup);
      runStream(m.body, '/api/tailscale/update/stream', {
        doneLabel: 'Updated',
        onDone: () => { toast('success', 'Tailscale', 'Updated'); m.ov.setAttribute('data-ts-done', '1'); },
        onFail: (msg) => { toast('error', 'Tailscale', msg); },
      });
    }

    const stateBadge = connected ? statusPill('live', 'Connected')
      : (loggedIn ? statusPill('warn', 'Disconnected') : statusPill('off', 'Not connected'));
    const updRow = connected ? (upd && upd.updateAvailable
      ? `<div class="set-kv"><span>Updates</span><span><b class="set-warn">\u25cf Update available</b>${upd.latestVersion ? ` <span class="net-dns-note" style="display:inline">(\u2192 ${esc(upd.latestVersion)})</span>` : ''} <button class="net-toggle" data-ts="update">Update</button></span></div>`
      : `<div class="set-kv"><span>Updates</span><span><b class="set-ok">\u25cf Up to date</b> <button class="net-toggle" data-ts="checkupd">Check now</button></span></div>`) : '';

    const summary = `
      <div class="set-summary">
        <div class="set-kv"><span>Status</span><span>${stateBadge}${det.version ? ` &nbsp;<span class="net-dns-note" style="display:inline">${esc(det.version)}</span>` : ''}</span></div>
        ${det.dnsName ? `<div class="set-kv"><span>Machine name</span><b>${esc(det.dnsName)}</b></div>` : ''}
        ${det.tailnet ? `<div class="set-kv"><span>Tailnet</span><b>${esc(det.tailnet)}</b></div>` : ''}
        ${connected ? `<div class="set-kv"><span>Tailscale SSH</span><b class="${det.ssh ? 'set-ok' : ''}">${det.ssh ? '\u25cf On' : '\u25cb Off'}</b></div>` : ''}
        ${connected ? `<div class="set-kv"><span>MagicDNS (this Pi)</span><b class="${magicOn ? 'set-ok' : ''}">${magicOn ? '\u25cf On' : '\u25cb Off'}</b></div>` : ''}
        ${connected && routesStr ? `<div class="set-kv"><span>Advertised routes</span><b>${esc(routesStr)}</b></div>` : ''}
        ${updRow}
        ${connected && magicOn ? `<p class="net-dns-note">MagicDNS manages this Pi\u2019s own DNS, so the \u201cpoint this Pi at Pi-hole\u201d toggle is unavailable. Your other LAN clients still query Pi-hole directly \u2014 its analytics are unaffected.</p>` : ''}
        ${connected && det.dnsName ? `<p class="hw-hint" style="margin-top:8px">Trusted <b>*.ts.net</b> certificates are now available \u2014 pick <b>Tailscale (trusted)</b> in the HTTPS/TLS card below.</p>` : ''}
      </div>`;

    let actions = '<div class="set-actions">';
    if (connected) actions += `<button class="set-btn set-btn-edit" data-ts="edit">${EDIT_ICON}<span>Edit</span></button><button class="set-btn set-btn-cancel" data-ts="down">${CANCEL_ICON}<span>Disconnect</span></button>`;
    else if (loggedIn) actions += `<button class="set-btn set-btn-primary" data-ts="edit">${CONNECT_ICON}<span>Reconnect</span></button>`;
    else actions += `<button class="set-btn set-btn-primary" data-ts="edit">${CONNECT_ICON}<span>Connect</span></button>`;
    if (loggedIn) actions += `<button class="set-btn set-btn-cancel" data-ts="logout">${LOGOUT_ICON}<span>Log out</span></button>`;
    actions += `<button class="set-btn set-btn-danger" data-ts="uninstall">${TRASH_ICON}<span>Uninstall</span></button></div>`;

    el.innerHTML = summary + actions;

    $('[data-ts=edit]', el)?.addEventListener('click', openConnectModal);
    $('[data-ts=uninstall]', el)?.addEventListener('click', openUninstallModal);
    $('[data-ts=update]', el)?.addEventListener('click', openUpdateModal);
    $('[data-ts=checkupd]', el)?.addEventListener('click', async () => { try { await api('/tailscale/update-check'); } catch { /* */ } loadTailscale(host); });
    $('[data-ts=down]', el)?.addEventListener('click', async () => {
      if (!await rapisysConfirm('Disconnect this Pi from the tailnet? It stays logged in, so you can reconnect later without re-authenticating.', { confirmLabel: 'Disconnect' })) return;
      try { await api('/tailscale/down', { method: 'POST', body: {} }); toast('info', 'Tailscale', 'Disconnected'); loadTailscale(host); }
      catch (e) { toast('error', 'Tailscale', e.message); }
    });
    $('[data-ts=logout]', el)?.addEventListener('click', async () => {
      if (!await rapisysConfirm('Log this Pi out of the tailnet? Reconnecting afterwards requires authenticating again (auth key or browser login).', { danger: true, confirmLabel: 'Log out' })) return;
      try { await api('/tailscale/logout', { method: 'POST', body: {} }); toast('info', 'Tailscale', 'Logged out'); loadTailscale(host); }
      catch (e) { toast('error', 'Tailscale', e.message); }
    });
  }

  // ---- HTTPS / TLS settings pane ----
  async function loadTls(host) {
    const el2 = $('[data-set=tls]', host);
    if (!el2) return;
    let st, ts;
    try { st = await api('/tls/status'); } catch { el2.innerHTML = '<p class="sess-empty">Could not load TLS status.</p>'; return; }
    try { ts = await api('/tls/tailscale'); } catch { ts = { available: false }; }

    const onHttps = location.protocol === 'https:';
    const httpsUrl = (port) => `https://${location.hostname}:${port || st.port || 3443}/`;
    const expiry = st.notAfter ? `<div class="set-kv"><span>Certificate expires</span><b>${esc(st.notAfter)}</b></div>` : '';
    const tsLine = ts.available
      ? `Tailscale detected — node <b>${esc(ts.dnsName || '')}</b>. Trusted certs require HTTPS enabled in your tailnet admin console.`
      : `Tailscale not available${ts.reason ? ` (${esc(ts.reason)})` : ''} — self-signed is the zero-config option.`;

    if (!editTls) {
      el2.innerHTML = `
      <div class="set-summary">
        <div class="set-kv"><span>HTTPS</span><b class="${st.enabled ? 'set-ok' : ''}">${st.enabled ? '● Enabled' : '○ Disabled'}</b></div>
        <div class="set-kv"><span>Mode</span><b>${st.mode === 'tailscale' ? 'Tailscale (trusted)' : 'Self-signed'}</b></div>
        <div class="set-kv"><span>Listening</span><b class="${st.listening ? 'set-ok' : ''}">${st.listening ? `● yes, port ${st.port}` : '○ no'}</b></div>
        ${st.dnsName ? `<div class="set-kv"><span>Cert name</span><b>${esc(st.dnsName)}</b></div>` : ''}
        ${expiry}
        ${st.enabled ? `<div class="set-kv"><span>Redirect HTTP→HTTPS</span><b class="${st.redirect ? 'set-ok' : ''}">${st.redirect ? '● On' : '○ Off'}</b></div>` : ''}
        ${st.enabled && st.listening && !onHttps ? `<p class="hw-hint" style="margin-top:8px">HTTPS is active. <a href="${httpsUrl(st.port)}" style="color:var(--accent-cyan)">Open the secure URL →</a> (self-signed shows a one-time browser warning you can accept.)</p>` : ''}
      </div>
      <div class="set-actions"><button class="set-btn set-btn-edit" data-tls="edit">${EDIT_ICON}<span>Edit</span></button></div>`;
      $('[data-tls=edit]', el2)?.addEventListener('click', () => { editTls = true; loadTls(host); });
      return;
    }
    el2.innerHTML = `
      <p class="hw-hint">Serve the dashboard over encrypted HTTPS. Required before creating or changing the administrator password, so credentials are never sent in clear text. Certificates are provisioned on the Pi by the host agent.</p>
      <div class="set-kv"><span>Mode</span><label class="rsel-wrap" style="min-width:200px"><select data-tls="mode">
          <option value="selfsigned" ${st.mode !== 'tailscale' ? 'selected' : ''}>Self-signed (no setup)</option>
          <option value="tailscale" ${st.mode === 'tailscale' ? 'selected' : ''} ${ts.available ? '' : 'disabled'}>Tailscale (trusted, *.ts.net)</option>
      </select></label></div>
      ${st.enabled ? `<div class="set-kv set-kv-toggle"><span>Redirect HTTP→HTTPS</span><label class="set-switch"><input type="checkbox" data-tls="redirect" ${st.redirect ? 'checked' : ''}><span class="set-switch-track"><span class="set-switch-thumb"></span></span></label></div>
      <p class="hw-hint">Forces all traffic onto the secure port.</p>` : ''}
      <p class="hw-hint">${tsLine}</p>
      <div class="set-actions">
        ${st.enabled
          ? `<button class="set-btn set-btn-primary" data-tls="provision">${SAVE_ICON}<span>Renew now</span></button>
             <button class="set-btn set-btn-cancel" data-tls="disable">${CANCEL_ICON}<span>Disable HTTPS</span></button>`
          : `<button class="set-btn set-btn-primary" data-tls="enable">${SAVE_ICON}<span>Enable HTTPS</span></button>`}
        <button class="set-btn set-btn-edit" data-tls="done">${SAVE_ICON}<span>Save</span></button>
        <span data-tls="msg"></span>
      </div>`;

    enhanceSelects(el2);
    $('[data-tls=done]', el2)?.addEventListener('click', () => { editTls = false; loadTls(host); });
    const msg = $('[data-tls=msg]', el2);

    $('[data-tls=enable]', el2)?.addEventListener('click', async (e) => {
      const mode = $('[data-tls=mode]', el2).value;
      const btn = e.currentTarget; btn.disabled = true;
      setStatus(msg, true, 'Provisioning certificate…');
      try {
        const r = await api('/tls/enable', { method: 'POST', body: { mode } });
        setStatus(msg, true, '✓ HTTPS enabled');
        toast('success', 'HTTPS', `Enabled (${mode})`);
        // offer to jump to the secure URL
        if (r.listener?.listening && location.protocol !== 'https:') {
          const url = httpsUrl(r.listener.port);
          if (await rapisysConfirm(`HTTPS is now active on port ${r.listener.port}.<br><br>Switch to the secure URL now?${mode === 'selfsigned' ? '<br><br><span class="inv-dim">Your browser will show a one-time warning for the self-signed certificate — accept it to continue.</span>' : ''}`, { confirmLabel: 'Go to HTTPS', html: true })) {
            location.href = url;
          }
        }
        loadTls(host);
      } catch (err) {
        btn.disabled = false;
        setStatus(msg, false, '✗ ' + (err.message || 'failed'));
      }
    });
    $('[data-tls=provision]', el2)?.addEventListener('click', async (e) => {
      e.currentTarget.disabled = true; setStatus(msg, true, 'Renewing…');
      try { await api('/tls/provision', { method: 'POST', body: {} }); setStatus(msg, true, '✓ renewed'); loadTls(host); }
      catch (err) { setStatus(msg, false, '✗ ' + err.message); }
    });
    $('[data-tls=disable]', el2)?.addEventListener('click', async () => {
      if (!await rapisysConfirm('Disable HTTPS? The dashboard will be reachable over plain HTTP only, and you won\'t be able to change the admin password until you re-enable it.', { danger: true, confirmLabel: 'Disable' })) return;
      try { await api('/tls/disable', { method: 'POST', body: {} }); toast('success', 'HTTPS', 'Disabled'); loadTls(host); }
      catch (err) { toast('error', 'HTTPS', err.message); }
    });
    $('[data-tls=redirect]', el2)?.addEventListener('change', async (e) => {
      const on = e.currentTarget.checked;
      try {
        await api('/tls/redirect', { method: 'POST', body: { enabled: on } });
        toast('success', 'HTTPS', on ? 'HTTP will redirect to HTTPS' : 'HTTP/HTTPS both served');
      } catch (err) { e.currentTarget.checked = !on; toast('error', 'HTTPS', err.message); }
    });
  }

  // ---- Pi-hole DNS settings pane ----
  const PI_UPSTREAMS = [
    { id: 'cloudflare', label: 'Cloudflare (1.1.1.1)', dns1: '1.1.1.1', dns2: '1.0.0.1' },
    { id: 'quad9', label: 'Quad9 (9.9.9.9)', dns1: '9.9.9.9', dns2: '149.112.112.112' },
    { id: 'google', label: 'Google (8.8.8.8)', dns1: '8.8.8.8', dns2: '8.8.4.4' },
    { id: 'opendns', label: 'OpenDNS (208.67.222.222)', dns1: '208.67.222.222', dns2: '208.67.220.220' },
  ];
  async function loadPihole(host) {
    const box = $('[data-set=pihole]', host);
    if (!box) return;
    box.innerHTML = '<p class="net-dns-note">Loading…</p>';
    let cfg = {}, detect = {}, upd = {};
    try { cfg = await api('/network/dns/pihole/config'); } catch { /* defaults */ }
    try { detect = await api('/network/dns/pihole/detect'); } catch { /* agent maybe absent */ }
    if (detect.installed) { try { upd = await api('/network/dns/pihole/update-status'); } catch { /* */ } }
    let sysres = {};
    if (detect.installed) { try { sysres = await api('/network/dns/pihole/system-resolver'); } catch { /* */ } }

    const statusLine = detect.installed
      ? `<b class="set-ok">● Installed</b> (${esc(detect.method || '')}${detect.version ? ' · v' + esc(detect.version) : ''}${detect.port ? ' · port ' + detect.port : ''})`
      : (detect.agent === false ? '<b class="set-err">○ Host agent unavailable</b>' : '<b class="set-err">○ Not detected on this Pi</b>');

    // Does the detected port differ from the saved config? Offer to fix it.
    const portMismatch = detect.installed && detect.port && cfg.port && Number(detect.port) !== Number(cfg.port);
    const notConfigured = detect.installed && !cfg.enabled;
    const autoLine = (portMismatch || notConfigured) ?
      `<div class="set-kv"><span></span><span class="net-dns-note" style="display:inline">${portMismatch ? `Detected on port ${detect.port}, but config uses ${cfg.port || '—'}.` : 'Detected but not enabled.'} <button class="net-toggle" data-pi="autopop">Auto-detect &amp; populate</button></span></div>` : '';

    // API reachability (detected install whose web/API didn't bind, e.g. port clash).
    const apiLine = (detect.installed && detect.apiReachable === false) ?
      `<div class="set-kv"><span>API</span><b class="set-warn">● Web/API not reachable</b> <span class="net-dns-note" style="display:inline">Pi-hole\u2019s web server may have failed to bind its port (often a port conflict). Try re-detecting, or reinstall on a free port.</span></div>` : '';

    // Web console link (the native Pi-hole admin UI), built from the Pi\u2019s address.
    const consolePort = detect.port || cfg.port || 80;
    const consoleHost = (location.hostname && location.hostname !== '127.0.0.1') ? location.hostname : (cfg.host || '127.0.0.1');
    const consoleUrl = `http://${consoleHost}:${consolePort}/admin`;
    const consoleLine = detect.installed ?
      `<div class="set-kv"><span>Web console</span><a class="net-toggle" href="${consoleUrl}" target="_blank" rel="noopener">Open Pi-hole admin ↗</a></div>` : '';

    // Route this Pi's own DNS through Pi-hole (so the Pi's lookups show in analytics).
    // The note names the fallbacks: another node's Pi-hole when one answers, then public DNS.
    const sysresFallback = (resolvers = []) => {
      const peer = resolvers.find((x) => x.ip !== '127.0.0.1' && x.name);
      const pub = resolvers.find((x) => x.ip !== '127.0.0.1' && !x.name)?.ip || '1.1.1.1';
      return peer
        ? `If Pi-hole stops answering, lookups go to the Pi-hole on <b class="set-sysdns-peer">${esc(peer.name)}</b> (${esc(peer.ip)}), then ${esc(pub)}.`
        : `If Pi-hole stops answering, lookups fall back to ${esc(pub)}.`;
    };
    const sysresNote = (resolvers) => `Only affects this Pi. ${sysresFallback(resolvers)} To cover every device, set your router\u2019s DNS to this Pi\u2019s IP.`;
    const sysResLine = (detect.installed && sysres.agent !== false) ? (() => {
      const row = (state, stateCls, input, title) => `<div class="set-kv set-kv-toggle">
          <span class="set-sysdns-l">Route this Pi’s DNS through Pi-hole
            <span class="set-sysdns-state${stateCls}" data-pi="sysresstate">${state}</span></span>
          <label class="set-switch" title="${title}">${input}<span class="set-switch-track"><span class="set-switch-thumb"></span></span></label>
        </div>`;
      if (sysres.tailscaleManaged) {
        return row('Not available: Tailscale MagicDNS manages this Pi’s DNS', '', '<input type="checkbox" disabled>',
          'Turn off MagicDNS for this Pi (Remote Access) to use Pi-hole')
          + `<p class="net-dns-note set-sysdns-note">Turn off “MagicDNS for this Pi” under Remote Access to route this Pi through Pi-hole.</p>`;
      }
      return row(sysres.enabled ? 'On: this Pi resolves through Pi-hole' : 'Off: this Pi uses the router’s DNS',
        sysres.enabled ? ' on' : '', `<input type="checkbox" data-pi="sysres" ${sysres.enabled ? 'checked' : ''}>`,
        sysres.enabled ? 'Stop routing this Pi through Pi-hole' : 'Route this Pi through Pi-hole')
        + `<p class="net-dns-note set-sysdns-note" data-pi="sysresnote">${sysresNote(sysres.resolvers)}</p>`;
    })() : '';

    // Update status row (only when installed).
    const updLine = detect.installed ? (() => {
      if (upd.updateAvailable) {
        const ver = upd.latestVersion ? `${esc(upd.currentVersion || '?')} → ${esc(upd.latestVersion)}` : 'a newer version';
        return `<div class="set-kv"><span>Updates</span><b class="set-warn">● Update available</b> (${ver}) <button class="net-toggle" data-pi="update">Update Pi-hole</button></div>`;
      }
      const when = upd.checkedAt ? new Date(upd.checkedAt).toLocaleString() : 'never';
      if (upd.checkError) return `<div class="set-kv"><span>Updates</span><b class="set-err">● Check failed</b> <span class="net-dns-note" style="display:inline">${esc(upd.checkError)}, checked ${esc(when)}</span> <button class="net-toggle" data-pi="checkupd">Check now</button></div>`;
      return `<div class="set-kv"><span>Updates</span><b class="set-ok">● Up to date</b> <span class="net-dns-note" style="display:inline">checked ${esc(when)}</span> <button class="net-toggle" data-pi="checkupd">Check now</button></div>`;
    })() : '';

    box.innerHTML = `
      <div class="set-card set-card-wide">
      <h4 class="sess-h">Pi-hole DNS</h4>
      <div class="set-summary">
        <div class="set-kv"><span>Status</span>${statusLine}</div>
        ${autoLine}
        ${apiLine}
        ${updLine}
        ${consoleLine}
        ${sysResLine}
        <div class="set-kv"><span>Connection</span><b>${esc(cfg.scheme || 'http')}://${esc(cfg.host || '127.0.0.1')}:${cfg.port || 80}</b></div>
      </div>
      <pre class="set-pi-log" data-pi="updlog" style="display:none"></pre>
      </div>
      ${!detect.installed && detect.agent !== false ? `
      <div class="set-card set-card-wide">
      <div class="set-pi-install">
        <h4 class="sess-h">Install Pi-hole</h4>
        <p class="net-dns-note">Pi-hole isn\u2019t installed on this Pi. Choose how to install it — all run on the host through the RaPiSys agent.</p>
        <div class="set-pi-methods">
          <label class="set-pi-method"><input type="radio" name="pimethod" value="host" checked> <span><b>Host install</b> — official installer (curl | bash, unattended). Standard Pi-hole, latest version.</span></label>
          <label class="set-pi-method"><input type="radio" name="pimethod" value="docker"> <span><b>Docker container</b> — official image, isolated &amp; easily removable. Uses host networking for port 53.</span></label>
          <label class="set-pi-method"><input type="radio" name="pimethod" value="manual"> <span><b>Manual</b> — show me the command to run myself.</span></label>
        </div>
        <div class="wz-form set-pi-opts">
          <label>Upstream DNS <select data-pi="upstream">${PI_UPSTREAMS.map((u) => `<option value="${u.id}">${u.label}</option>`).join('')}</select></label>
          <label>Web interface port <input data-pi="webport" type="number" value="80" min="1" max="65535"></label>
          <label>Web/API password (optional) <input data-pi="webpw" type="password" placeholder="leave blank for none"></label>
        </div>
        <p class="net-dns-note">If the chosen port is already in use, RaPiSys automatically picks a free one and reports it (Pi-hole on host networking can\u2019t fall back on its own).</p>
        <div class="set-actions"><button class="set-btn set-btn-primary" data-pi="install">${INSTALL_ICON}<span>Install Pi-hole</span></button><span data-pi="instmsg"></span></div>
        <pre class="set-pi-log" data-pi="log" style="display:none"></pre>
        <div class="set-pi-manual" data-pi="manual" style="display:none"></div>
      </div>
      </div>` : ''}
      <div class="set-card set-card-wide">
      <h4 class="sess-h">Connection</h4>
      ${(() => {
        const showForm = editPihole || !cfg.enabled;
        const schemeHost = `${esc(cfg.scheme || 'http')}://${esc(cfg.host || '127.0.0.1')}:${cfg.port || 80}`;
        if (!showForm) {
          // Configured: show a compact summary with Edit + Test (form hidden).
          return `<div class="net-pi-form">
            <div class="set-kv set-kv-toggle">
              <span>Pi-hole analytics on the Network page</span>
              <label class="set-switch" title="Disable Pi-hole analytics">
                <input type="checkbox" data-pi="enabled" checked>
                <span class="set-switch-track"><span class="set-switch-thumb"></span></span>
              </label>
            </div>
            <div class="set-summary">
              <div class="set-kv"><span>Address</span><b>${schemeHost}</b></div>
              <div class="set-kv"><span>API version</span><b>${cfg.version && cfg.version !== 'auto' ? 'v' + esc(cfg.version) : 'Auto-detect'}</b></div>
              <div class="set-kv"><span>Password</span><b>${cfg.hasPassword ? 'Set' : 'None'}</b></div>
            </div>
            <div class="set-actions">
              <button class="set-btn set-btn-edit" data-pi="edit">${EDIT_ICON}<span>Edit</span></button>
              <button class="set-btn set-btn-test" data-pi="test">${TEST_ICON}<span>Test connection</span></button>
              <span class="net-pi-testresult" data-pi="result"></span>
            </div>
          </div>`;
        }
        // Not configured (or editing): full form.
        return `<div class="net-pi-form">
          <div class="set-kv set-kv-toggle">
            <span>Enable Pi-hole analytics on the Network page</span>
            <label class="set-switch" title="Enable Pi-hole analytics">
              <input type="checkbox" data-pi="enabled" ${cfg.enabled ? 'checked' : ''}>
              <span class="set-switch-track"><span class="set-switch-thumb"></span></span>
            </label>
          </div>
          <div class="set-kv"><span>Host</span><input type="text" data-pi="host" value="${esc(cfg.host || '127.0.0.1')}" placeholder="127.0.0.1"></div>
          <div class="set-kv"><span>Port</span><input type="number" data-pi="port" value="${cfg.port || 80}" min="1" max="65535"></div>
          <div class="set-kv"><span>Scheme</span><select data-pi="scheme"><option value="http"${cfg.scheme !== 'https' ? ' selected' : ''}>http</option><option value="https"${cfg.scheme === 'https' ? ' selected' : ''}>https</option></select></div>
          <div class="set-kv"><span>API version</span><select data-pi="version">
            <option value="auto"${(cfg.version || 'auto') === 'auto' ? ' selected' : ''}>Auto-detect</option>
            <option value="6"${cfg.version === '6' ? ' selected' : ''}>v6</option>
            <option value="5"${cfg.version === '5' ? ' selected' : ''}>v5</option></select></div>
          <div class="set-kv"><span>Password${cfg.hasPassword ? ' (set)' : ''}</span><input type="password" data-pi="password" placeholder="${cfg.hasPassword ? '•••••• (unchanged)' : 'app-password / API token'}"></div>
          <p class="net-dns-note">A password is only needed if the Pi-hole web UI is password-protected (v6: an app-password from Settings → Web interface/API; v5: the API token).</p>
          <div class="set-actions">
            <button class="set-btn set-btn-primary" data-pi="save">${SAVE_ICON}<span>Save</span></button>
            <button class="set-btn set-btn-test" data-pi="test">${TEST_ICON}<span>Test connection</span></button>
            ${cfg.enabled ? `<button class="set-btn set-btn-cancel" data-pi="cancel">${CANCEL_ICON}<span>Cancel</span></button>` : ''}
            <span class="net-pi-testresult" data-pi="result"></span>
          </div>
        </div>`;
      })()}
      </div>`;
    enhanceSelects(box);

    const val = (k) => { const e = $(`[data-pi=${k}]`, box); return e ? (e.type === 'checkbox' ? e.checked : e.value) : undefined; };
    const collectCfg = () => {
      const o = { enabled: val('enabled'), host: val('host'), port: Number(val('port')), scheme: val('scheme'), version: val('version') };
      const pw = val('password'); if (pw) o.password = pw;
      return o;
    };
    // Edit / Cancel toggle the form vs summary.
    const editBtn = $('[data-pi=edit]', box);
    if (editBtn) editBtn.onclick = () => { editPihole = true; loadPihole(host); };
    const cancelBtn = $('[data-pi=cancel]', box);
    if (cancelBtn) cancelBtn.onclick = () => { editPihole = false; loadPihole(host); };
    // The enabled toggle: when summary is shown (configured), flipping it off
    // disables analytics immediately; flipping on re-enables.
    const enabledCb = $('[data-pi=enabled]', box);
    if (enabledCb && !editPihole && cfg.enabled) enabledCb.onchange = async () => {
      try { await api('/network/dns/pihole/config', { method: 'POST', body: { ...collectCfg(), enabled: enabledCb.checked, host: cfg.host, port: cfg.port, scheme: cfg.scheme, version: cfg.version } });
        toast(enabledCb.checked ? 'success' : 'info', 'Pi-hole', enabledCb.checked ? 'Analytics enabled' : 'Analytics disabled');
        setTimeout(() => loadPihole(host), 500);
      } catch (e) { toast('error', 'Pi-hole', e.message); enabledCb.checked = !enabledCb.checked; }
    };
    const saveBtn = $('[data-pi=save]', box);
    if (saveBtn) saveBtn.onclick = async () => {
      try { await api('/network/dns/pihole/config', { method: 'POST', body: collectCfg() }); editPihole = false; toast('success', 'Pi-hole', 'Settings saved'); setTimeout(() => loadPihole(host), 500); }
      catch (e) { toast('error', 'Pi-hole', e.message); }
    };
    const testBtn = $('[data-pi=test]', box);
    if (testBtn) testBtn.onclick = async () => {
      const r0 = $('[data-pi=result]', box); r0.textContent = 'Testing…'; r0.className = 'net-pi-testresult';
      try { if (editPihole || !cfg.enabled) await api('/network/dns/pihole/config', { method: 'POST', body: collectCfg() });
        const r = await api('/network/dns/pihole/test', { method: 'POST' });
        if (r.ok) { r0.textContent = `✓ Connected (v${r.apiVersion}${r.totalQueries != null ? ', ' + r.totalQueries.toLocaleString() + ' queries' : ''})`; r0.classList.add('ok'); }
        else { r0.textContent = '✗ ' + (r.error || 'Failed'); r0.classList.add('bad'); }
      } catch (e) { r0.textContent = '✗ ' + e.message; r0.classList.add('bad'); }
    };

    // ---- Back up Pi-hole logs to NAS ----
    if (detect.installed) {
      const bwrap = el('div', 'net-pi-backup set-card set-card-wide');
      bwrap.innerHTML = `<h4 class="sess-h">Back up logs to NAS</h4><div data-pi="backupbody"><p class="net-dns-note">Loading…</p></div>`;
      box.appendChild(bwrap);
      const bbody = $('[data-pi=backupbody]', bwrap);
      let bk = {};
      try { bk = await api('/network/dns/pihole/backup'); } catch { /* */ }
      const fmtMB = (n) => (n == null ? '—' : (n / 1048576).toFixed(1) + ' MB');
      if (!bk.nasConfigured) {
        bbody.innerHTML = `<p class="net-dns-note">No NAS is configured yet. Set one up in <a class="net-link" href="#/settings?tab=storage">Settings → Storage</a>, then come back to schedule Pi-hole log backups here.</p>`;
      } else {
        const c = bk.config || {};
        const list = (bk.backups || []).slice(0, 5);
        // Show the parameter fields when editing, or when enabling for the first
        // time. Once saved+enabled (and not editing) collapse to a summary + Edit.
        const showParams = editBackup || (!c.enabled);
        const freqLabel = c.frequency === 'weekly' ? 'Weekly' : 'Daily';
        const paramsHtml = `
          <div class="set-kv"><span>Frequency</span><select data-pi="bkfreq"><option value="daily"${c.frequency !== 'weekly' ? ' selected' : ''}>Daily</option><option value="weekly"${c.frequency === 'weekly' ? ' selected' : ''}>Weekly</option></select></div>
          <div class="set-kv"><span>Keep last</span><input type="number" data-pi="bkretain" value="${c.retain || 14}" min="1" max="365" style="max-width:90px"> <span class="net-dns-note" style="display:inline">backups</span></div>
          <div class="set-actions">
            <button class="set-btn set-btn-primary" data-pi="bksave">${SAVE_ICON}<span>Save</span></button>
            <button class="set-btn set-btn-test" data-pi="bknow">${RESTART_ICON}<span>Backup Now</span></button>
            ${(c.enabled && editBackup) ? `<button class="set-btn set-btn-cancel" data-pi="bkcancel">${CANCEL_ICON}<span>Cancel</span></button>` : ''}
            <span class="net-pi-testresult" data-pi="bkresult"></span>
          </div>`;
        const lastBk = (bk.backups || [])[0];
        const histCount = (bk.backups || []).length;
        const histLink = histCount ? ` <button class="set-bk-historylink" data-pi="bkhistory" style="color:var(--accent-cyan)">History (${histCount})</button>` : '';
        const lastBkLine = lastBk
          ? `<div class="set-kv"><span>Last backup</span><b><span class="set-ok set-ok-check">${CHECK_ICON}${esc(new Date(lastBk.mtime).toLocaleString())}</span>${histLink}</b></div>`
          : `<div class="set-kv"><span>Last backup</span><b>None yet</b></div>`;
        const summaryHtml = `
          <div class="set-summary">
            <div class="set-kv"><span>Frequency</span><b>${freqLabel}</b></div>
            <div class="set-kv"><span>Keep last</span><b>${c.retain || 14} backups</b></div>
            ${lastBkLine}
          </div>
          <div class="set-actions">
            <button class="set-btn set-btn-edit" data-pi="bkedit">${EDIT_ICON}<span>Edit</span></button>
            <button class="set-btn set-btn-test" data-pi="bknow">${RESTART_ICON}<span>Backup Now</span></button>
            <span class="net-pi-testresult" data-pi="bkresult"></span>
          </div>`;
        bbody.innerHTML = `
          <p class="net-dns-note">The live Pi-hole database stays on the Pi (running it directly from a NAS isn\u2019t safe). RaPiSys copies a consistent, compressed snapshot to <b>${esc(bk.nas?.mountpoint || '')}/pihole-backups</b> on a schedule.</p>
          <div class="set-kv set-kv-toggle"><span>Scheduled backups to ${esc(bk.nas?.label || 'NAS')}</span>
            <label class="set-switch"><input type="checkbox" data-pi="bkenabled" ${c.enabled ? 'checked' : ''}><span class="set-switch-track"><span class="set-switch-thumb"></span></span></label></div>
          <div data-pi="bkparams">${showParams ? paramsHtml : (c.enabled ? summaryHtml : '')}</div>
          <pre class="set-pi-log" data-pi="bklog" style="display:none"></pre>
          `;
        // Stash the full list for the history popup.
        bbody._bkAll = bk.backups || [];
        enhanceSelects(bbody);
        const bval = (k) => { const e = $(`[data-pi=${k}]`, bbody); return e ? (e.type === 'checkbox' ? e.checked : e.value) : undefined; };

        // Toggling the switch reveals/hides the parameter fields live.
        const enCb = $('[data-pi=bkenabled]', bbody);
        const paramsBox = $('[data-pi=bkparams]', bbody);
        if (enCb) enCb.onchange = () => {
          if (enCb.checked) { editBackup = true; paramsBox.innerHTML = paramsHtml; enhanceSelects(paramsBox); wireBackupBtns(); }
          else {
            // Turning it off saves disabled immediately and collapses.
            editBackup = false; paramsBox.innerHTML = '';
            api('/network/dns/pihole/backup/config', { method: 'POST', body: { enabled: false, frequency: c.frequency || 'daily', retain: c.retain || 14 } })
              .then(() => toast('info', 'Pi-hole', 'Scheduled backups disabled')).catch((e) => toast('error', 'Pi-hole', e.message));
          }
        };

        const wireBackupBtns = () => {
          const saveB = $('[data-pi=bksave]', bbody);
          if (saveB) saveB.onclick = async () => {
            try { await api('/network/dns/pihole/backup/config', { method: 'POST', body: { enabled: bval('bkenabled'), frequency: bval('bkfreq'), retain: Number(bval('bkretain')) } });
              editBackup = false; toast('success', 'Pi-hole', 'Backup schedule saved'); setTimeout(() => loadPihole(host), 400); }
            catch (e) { toast('error', 'Pi-hole', e.message); }
          };
          const editB = $('[data-pi=bkedit]', bbody);
          if (editB) editB.onclick = () => { editBackup = true; loadPihole(host); };
          const cancelB = $('[data-pi=bkcancel]', bbody);
          if (cancelB) cancelB.onclick = () => { editBackup = false; loadPihole(host); };
          const nowB = $('[data-pi=bknow]', bbody);
          if (nowB) nowB.onclick = async () => {
            const btn = nowB; const logEl = $('[data-pi=bklog]', bbody);
            logEl.style.display = ''; logEl.textContent = ''; btn.disabled = true; btn.textContent = 'Backing up…';
            const appendLog = (line) => { logEl.textContent += line + '\n'; logEl.scrollTop = logEl.scrollHeight; };
            let finished = false;
            const es = new EventSource('/api/network/dns/pihole/backup/run/stream');
            es.addEventListener('line', (ev) => { try { appendLog(JSON.parse(ev.data).line); } catch {} });
            es.addEventListener('done', (ev) => { finished = true; es.close(); let r = {}; try { r = JSON.parse(ev.data); } catch {}
              appendLog(`✓ Backup complete (${(r.size / 1048576).toFixed(1)} MB).`); toast('success', 'Pi-hole', 'Backed up to NAS'); setTimeout(() => loadPihole(host), 1500); });
            es.addEventListener('failed', (ev) => { finished = true; es.close(); let m = 'Backup failed'; try { m = JSON.parse(ev.data).message || m; } catch {}
              appendLog('✗ ' + m); toast('error', 'Pi-hole', m); btn.disabled = false; btn.textContent = 'Backup Now'; });
            es.onerror = () => { if (finished) return; finished = true; es.close(); appendLog('✗ Connection lost'); btn.disabled = false; btn.textContent = 'Backup Now'; };
          };
          const histB = $('[data-pi=bkhistory]', bbody);
          if (histB) histB.onclick = () => {
            const all = bbody._bkAll || [];
            const rows = all.map((f) => `<div class="net-bk-row"><span class="net-bk-name">${esc(f.name)}</span><span class="net-bk-size">${fmtMB(f.size)}</span><span class="net-bk-date">${esc(new Date(f.mtime).toLocaleString())}</span></div>`).join('');
            rapisysConfirm(`<div class="net-ph-h" style="margin-bottom:8px">Backup history on NAS (${all.length})</div><div class="net-bk-list net-bk-list-modal">${rows}</div>`, { html: true, confirmLabel: 'Close' });
          };
        };
        wireBackupBtns();
      }
    }

    // Install flow
    const installBtn = $('[data-pi=install]', box);
    if (installBtn) {
      const optsBox = $('.set-pi-opts', box);
      const manualBox = $('[data-pi=manual]', box);
      const methodOf = () => (box.querySelector('input[name=pimethod]:checked') || {}).value || 'host';
      box.querySelectorAll('input[name=pimethod]').forEach((rb) => rb.addEventListener('change', () => {
        const m = methodOf();
        if (optsBox) optsBox.style.display = m === 'manual' ? 'none' : '';
        installBtn.querySelector('span').textContent = m === 'manual' ? 'Show command' : 'Install Pi-hole';
      }));
      installBtn.onclick = async () => {
        const method = methodOf();
        const up = PI_UPSTREAMS.find((u) => u.id === val('upstream')) || PI_UPSTREAMS[0];
        if (method === 'manual') {
          manualBox.style.display = '';
          manualBox.innerHTML = `<p class="net-dns-note">Run this on the Pi, then click “Re-detect”:</p>
            <pre class="set-pi-log">curl -sSL https://install.pi-hole.net | sudo bash</pre>
            <div class="set-actions"><button class="set-btn set-btn-detect" data-pi="redetect">${DETECT_ICON}<span>Re-detect</span></button></div>`;
          const rd = $('[data-pi=redetect]', manualBox); if (rd) rd.onclick = () => loadPihole(host);
          return;
        }
        const confirmed = await rapisysConfirm(
          method === 'docker'
            ? 'Install Pi-hole as a Docker container (official image)? This pulls pihole/pihole, uses host networking to own port 53 (disabling the systemd-resolved stub listener if needed, reversibly), and sets upstream DNS to ' + esc(up.label) + '.'
            : 'Install Pi-hole on the host using the official installer? This runs Pi-hole\u2019s official unattended installer as root, takes over DNS (port 53) and the web port, and sets upstream DNS to ' + esc(up.label) + '. It can take several minutes.',
          { confirmLabel: 'Install Pi-hole' });
        if (!confirmed) return;
        const logEl = $('[data-pi=log]', box); logEl.style.display = ''; logEl.textContent = '';
        installBtn.disabled = true; installBtn.querySelector('span').textContent = 'Installing…';
        const params = new URLSearchParams({ method, upstream: up.dns1, upstream2: up.dns2, webPassword: val('webpw') || '', webPort: String(val('webport') || 80) });
        let finished = false;
        const es = new EventSource('/api/network/dns/pihole/install/stream?' + params.toString());
        const appendLog = (line) => { logEl.textContent += line + '\n'; logEl.scrollTop = logEl.scrollHeight; };
        es.addEventListener('start', () => appendLog('Starting ' + method + ' install…'));
        es.addEventListener('line', (ev) => { try { appendLog(JSON.parse(ev.data).line); } catch {} });
        es.addEventListener('done', (ev) => {
          finished = true; es.close();
          let r = {}; try { r = JSON.parse(ev.data); } catch {}
          appendLog(`✓ Done — Pi-hole ${r.version ? 'v' + r.version + ' ' : ''}on port ${r.port || 80}.`);
          toast('success', 'Pi-hole', 'Installed and connected');
          setTimeout(() => loadPihole(host), 1500);
        });
        es.addEventListener('failed', (ev) => {
          finished = true; es.close();
          let m = 'Install failed'; try { m = JSON.parse(ev.data).message || m; } catch {}
          appendLog('✗ ' + m); toast('error', 'Pi-hole', m);
          installBtn.disabled = false; installBtn.querySelector('span').textContent = 'Install Pi-hole';
        });
        es.onerror = () => { if (finished) return; finished = true; es.close(); appendLog('✗ Connection lost'); installBtn.disabled = false; installBtn.querySelector('span').textContent = 'Install Pi-hole'; };
      };
    }

    // Auto-detect & populate the connection config from detection
    const autoBtn = $('[data-pi=autopop]', box);
    if (autoBtn) autoBtn.onclick = async () => {
      autoBtn.disabled = true; autoBtn.textContent = 'Detecting…';
      try { const r = await api('/network/dns/pihole/autoconfig', { method: 'POST' });
        toast('success', 'Pi-hole', `Configured on port ${r.port}${r.apiReachable === false ? ' (API not reachable yet)' : ''}`);
        setTimeout(() => loadPihole(host), 600);
      } catch (e) { toast('error', 'Pi-hole', e.message); autoBtn.disabled = false; autoBtn.textContent = 'Auto-detect & populate'; }
    };

    // Route this Pi's DNS through Pi-hole
    const sysresCb = $('[data-pi=sysres]', box);
    const sysresState = $('[data-pi=sysresstate]', box);
    const showSysres = (on, busy = null) => {
      if (!sysresState) return;
      sysresState.textContent = busy || (on ? 'On: this Pi resolves through Pi-hole' : 'Off: this Pi uses the router’s DNS');
      sysresState.className = `set-sysdns-state${busy ? ' busy' : on ? ' on' : ''}`;
      sysresCb.closest('.set-switch').title = on ? 'Stop routing this Pi through Pi-hole' : 'Route this Pi through Pi-hole';
    };
    if (sysresCb) sysresCb.onchange = async () => {
      const enable = sysresCb.checked;
      sysresCb.disabled = true;
      showSysres(!enable, enable ? 'Switching to Pi-hole…' : 'Switching back to the previous DNS…');
      let on = !enable;
      try { const r = await api('/network/dns/pihole/system-resolver', { method: 'POST', body: { enable } });
        if (r.ok) { on = enable; if (r.resolvers?.length) { const n = $('[data-pi=sysresnote]', box); if (n) n.innerHTML = sysresNote(r.resolvers); } toast('success', 'Pi-hole', enable ? 'This Pi now resolves through Pi-hole' : 'Restored the Pi’s previous DNS'); }
        else toast('error', 'Pi-hole', r.error || 'Failed');
      } catch (e) { toast('error', 'Pi-hole', e.message); }
      finally { sysresCb.checked = on; sysresCb.disabled = false; showSysres(on); }
    };

    // Update: check now
    const checkBtn = $('[data-pi=checkupd]', box);
    if (checkBtn) checkBtn.onclick = async () => {
      checkBtn.disabled = true; checkBtn.textContent = 'Checking…';
      try { const r = await api('/network/dns/pihole/update-check');
        if (r.updateAvailable) toast('info', 'Pi-hole', 'Update available'); else toast('success', 'Pi-hole', 'Up to date');
        setTimeout(() => loadPihole(host), 600);
      } catch (e) { toast('error', 'Pi-hole', e.message); checkBtn.disabled = false; checkBtn.textContent = 'Check now'; }
    };
    // Update: apply (streamed)
    const updBtn = $('[data-pi=update]', box);
    if (updBtn) updBtn.onclick = async () => {
      if (!await rapisysConfirm('Update Pi-hole now? This runs the appropriate upgrade for your install (host: pihole -up; docker: pull + recreate from the persisted config). DNS may blip briefly during the restart.', { confirmLabel: 'Update Pi-hole' })) return;
      const logEl = $('[data-pi=updlog]', box); logEl.style.display = ''; logEl.textContent = '';
      updBtn.disabled = true; updBtn.textContent = 'Updating…';
      const appendLog = (line) => { logEl.textContent += line + '\n'; logEl.scrollTop = logEl.scrollHeight; };
      let finished = false;
      const es = new EventSource('/api/network/dns/pihole/update/stream');
      es.addEventListener('line', (ev) => { try { appendLog(JSON.parse(ev.data).line); } catch {} });
      es.addEventListener('done', (ev) => { finished = true; es.close(); let r = {}; try { r = JSON.parse(ev.data); } catch {}
        appendLog(`✓ Updated${r.version ? ' to v' + r.version : ''}.`); toast('success', 'Pi-hole', 'Updated'); setTimeout(() => loadPihole(host), 1500); });
      es.addEventListener('failed', (ev) => { finished = true; es.close(); let m = 'Update failed'; try { m = JSON.parse(ev.data).message || m; } catch {}
        appendLog('✗ ' + m); toast('error', 'Pi-hole', m); updBtn.disabled = false; updBtn.textContent = 'Update Pi-hole'; });
      es.onerror = () => { if (finished) return; finished = true; es.close(); appendLog('✗ Connection lost'); updBtn.disabled = false; updBtn.textContent = 'Update Pi-hole'; };
    };
  }

  // ---- Case (Pironman) settings pane ----
  let editPironman = false;
  let editSched = false;
  const PIRON_FAN_MODES = ['Always On', 'Performance', 'Cool', 'Balanced', 'Quiet'];
  const PIRON_RGB_STYLES = ['rainbow', 'breath', 'leap', 'flow', 'raise_up', 'colorful'];
  const PIR_FANMODE_INFO = [
    ['Always On', 'RGB side fan runs constantly, regardless of temperature.'],
    ['Performance', 'Fan kicks in early — at 50°C. Coolest, most active.'],
    ['Cool', 'Fan activates at 60°C. Good balance for warm rooms.'],
    ['Balanced', 'Fan activates at 67.5°C. Quieter; lets the Pi run warmer.'],
    ['Quiet', 'Fan only at 70°C. Quietest; rarely spins at idle.'],
  ];
  const PIR_FANMODE_NOTE = 'Applies to the Mini\u2019s RGB side fan. The main active-cooling fan is firmware-controlled by the Pi 5 and always runs on its own thermal curve.';
  const PIR_RGBSTYLE_INFO = [
    ['Rainbow', 'Smooth cycle through the full colour spectrum across all LEDs.'],
    ['Breath', 'Single colour fading gently in and out, like breathing.'],
    ['Leap', 'Colour jumps between LEDs in discrete hops.'],
    ['Flow', 'Colour streams smoothly along the strip in one direction.'],
    ['Raise up', 'Light builds upward across the LEDs, then repeats.'],
    ['Colorful', 'Each LED shows a different fixed colour at once.'],
  ];
  const PIR_RGBSTYLE_NOTE = 'Rainbow & Colorful set their own colours (your colour is ignored); Breath, Leap, Flow & Raise up use the colour you pick. Speed & brightness apply to all styles.';
  const infoIcon = '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"/><path d="M12 16v-4M12 8h.01"/></svg>';
  const infoPanel = (id, rows, note) => `<div class="pir-info" data-pir-info="${id}" hidden><table class="pir-info-t">` +
    rows.map(([o, d]) => `<tr><td class="pir-info-o">${o}</td><td class="pir-info-d">${d}</td></tr>`).join('') +
    `</table><p class="pir-info-note">${note}</p></div>`;
  async function loadPironman(host) {
    const box = $('[data-set=pironman]', host);
    if (!box) return;
    box.innerHTML = '<p class="net-dns-note">Loading…</p>';
    let cfg = {}, snap = {}, upd = {}, eeprom = {}, sched = { enabled: false, offAt: '22:00', onAt: '08:00', targets: { rgb: true, fanLed: true } };
    try { cfg = await api('/pironman/settings'); } catch { /* defaults */ }
    const enabled = !!cfg.enabled;

    if (enabled) {
      try { snap = await api('/pironman/status'); } catch { /* agent/api maybe absent */ }
      if (snap.installed) { try { upd = await api('/pironman/update-check'); } catch { /* */ } }
      if (snap.installed) { try { sched = await api('/pironman/schedule'); } catch { /* */ } }
      if (snap.installed) { try { eeprom = await api('/pironman/eeprom/status'); } catch { /* */ } }
    }

    const masterSub = !enabled
      ? 'SunFounder Pironman case controller — case fan &amp; RGB. Enable to install &amp; control it from here.'
      : (snap.installed
          ? (snap.apiReachable ? statusPill('live', 'Connected') + ' &nbsp;live via pm_dashboard' : statusPill('warn', 'Installed') + ' &nbsp;dashboard API not reachable')
          : (snap.installed === false ? 'Enabled · not detected on this Pi' : 'Enabled'));

    // ---- master toggle (always shown) ----
    let html = `
      <div class="set-card set-card-wide">
      <h4 class="sess-h">Pironman Case Controller</h4>
      <div class="set-kv set-kv-toggle pir-master">
        <span>${masterSub}</span>
        <label class="set-switch" title="Enable Case controller">
          <input type="checkbox" data-pir="enabled" ${enabled ? 'checked' : ''}>
          <span class="set-switch-track"><span class="set-switch-thumb"></span></span>
        </label>
      </div>`;

    if (!enabled) {
      html += `<p class="net-dns-note">When enabled, RaPiSys can install the Pironman software on this Pi and show its controls here, plus gated cards on Overview and Hardware.</p></div>`;
      box.innerHTML = html;
      const cb = $('[data-pir=enabled]', box);
      if (cb) cb.onchange = async () => {
        try { await api('/pironman/settings', { method: 'POST', body: { enabled: cb.checked } });
          toast(cb.checked ? 'success' : 'info', 'Case', cb.checked ? 'Enabled' : 'Disabled');
          setTimeout(() => loadPironman(host), 300);
        } catch (e) { toast('error', 'Case', e.message); cb.checked = !cb.checked; }
      };
      return;
    }

    const agentMissing = snap.agent === false;
    const statusLine = snap.installed
      ? `<b class="set-ok">● Installed &amp; running</b> <span class="net-dns-note" style="display:inline">${snap.serviceActive === false ? 'service stopped' : 'service active'}${snap.apiReachable ? ' · API on :' + (snap.apiPort || 34001) : ''}</span>`
      : (agentMissing ? '<b class="set-err">○ Host agent unavailable</b>' : '<b class="set-err">○ Not installed on this Pi</b>');

    // Web console link (native Pironman dashboard) when the API is up.
    const consoleHost = (location.hostname && location.hostname !== '127.0.0.1') ? location.hostname : (cfg.host || '127.0.0.1');
    const consoleUrl = `http://${consoleHost}:${snap.apiPort || cfg.port || 34001}`;
    const consoleLine = (snap.installed && snap.hasDashboard) ?
      `<div class="set-kv"><span>Dashboard</span><a class="net-toggle" href="${consoleUrl}" target="_blank" rel="noopener">Open Pironman dashboard ↗</a></div>` : '';

    // Update row.
    const updLine = snap.installed ? (() => {
      if (upd.updateAvailable) {
        const ver = upd.latestVersion ? `${esc(upd.currentVersion || '?')} → ${esc(upd.latestVersion)}` : 'a newer version';
        return `<div class="set-kv"><span>Updates</span><b class="set-warn">● Update available</b> (${ver}) <button class="net-toggle" data-pir="update">Update</button></div>`;
      }
      return `<div class="set-kv"><span>Updates</span><b class="set-ok">● Up to date</b> <button class="net-toggle" data-pir="checkupd">Check now</button></div>`;
    })() : '';

    const restartActions = snap.installed ?
      `<div class="set-actions">
        <button class="set-btn set-btn-edit" data-pir="restart">${RESTART_ICON}<span>Restart</span></button>
        <button class="set-btn set-btn-danger" data-pir="uninstall">${TRASH_ICON}<span>Uninstall</span></button>
      </div>` : '';

    // EEPROM full power-off-on-shutdown status row (when installed + agent can read it).
    const eepromLine = (snap.installed && eeprom && eeprom.available !== false) ? (
      eeprom.configured
        ? `<div class="set-kv"><span>Shutdown power-off (EEPROM)</span><b class="set-ok">● Configured</b></div>`
        : `<div class="set-kv"><span>Shutdown power-off (EEPROM)</span><span><b class="set-warn">● Not configured</b> <button class="net-toggle" data-pir="eeprom">Configure</button></span></div>`
    ) : '';

    html += `
      <div class="set-summary">
        <div class="set-kv"><span>Status</span>${statusLine}</div>
        ${updLine}
        ${eepromLine}
        ${consoleLine}
      </div>
      ${restartActions}
      <div class="pir-progress" data-pir="unprogress" style="display:none">
        <div class="pir-progress-row"><span class="up-spinner"></span><span class="pir-progress-step" data-pir="unstep">Starting…</span><span class="pir-progress-pct" data-pir="unpct">0%</span></div>
        <div class="up-scanbar pir-progress-bar"><span data-pir="unbar" style="width:0%"></span></div>
      </div>
      <pre class="set-pi-log" data-pir="oplog" style="display:none"></pre>
      </div>`;

    // ---- install block (when not installed) ----
    if (!snap.installed && !agentMissing) {
      html += `
      <div class="set-card set-card-wide">
      <div class="set-pi-install">
        <h4 class="sess-h">Install Pironman</h4>
        <p class="net-dns-note">Runs on the host through the RaPiSys agent using SunFounder\u2019s official installer. The first install loads a device-tree overlay for the fan &amp; RGB and sets the Pi to fully power off on shutdown.</p>
        <div class="set-pi-picker">
          <label>Pironman model</label>
          <select data-pir="variant">
            <option value="base">Pironman 5</option>
            <option value="mini" selected>Pironman 5 Mini</option>
            <option value="max">Pironman 5 Max</option>
            <option value="pro-max">Pironman 5 Pro Max</option>
          </select>
        </div>
        <div class="set-pi-methods">
          <label class="set-pi-method"><input type="radio" name="pirmethod" value="full" checked> <span><b>Full Install:</b> case control plus the Pironman web dashboard. RaPiSys controls it live (no per-change restart). <span class="set-pi-reboot">Reboot required after the first install.</span> <span class="set-pi-rec">Recommended</span></span></label>
          <label class="set-pi-method"><input type="radio" name="pirmethod" value="slim"> <span><b>Slim Install:</b> case control only, no extra dashboard/InfluxDB. Lighter; changes apply via config + service restart. <span class="set-pi-reboot">Reboot required after the first install.</span></span></label>
          <label class="set-pi-method"><input type="radio" name="pirmethod" value="manual"> <span><b>Manual:</b> show me the commands to run myself.</span></label>
        </div>
        <div class="net-pi-warn">⚠ The Pironman dashboard (port 34001) has no authentication and listens on all interfaces. On a shared LAN, keep it firewalled or bound to localhost.</div>
        <div class="set-actions"><button class="set-btn set-btn-primary" data-pir="install">${INSTALL_ICON}<span>Install Pironman</span></button><button class="set-btn set-btn-detect" data-pir="redetect">${DETECT_ICON}<span>Re-detect</span></button><span data-pir="instmsg"></span></div>
        <div class="pir-progress" data-pir="progress" style="display:none">
          <div class="pir-progress-row"><span class="up-spinner"></span><span class="pir-progress-step" data-pir="step">Starting…</span><span class="pir-progress-pct" data-pir="pct">0%</span></div>
          <div class="up-scanbar pir-progress-bar"><span data-pir="bar" style="width:0%"></span></div>
          <button class="up-install-toggle" data-pir="logtoggle" style="display:none">▸ Show details</button>
        </div>
        <pre class="set-pi-log up-install-log" data-pir="log" hidden></pre>
        <div class="set-pi-manual" data-pir="manual" style="display:none"></div>
      </div>
      </div>`;
    }

    // ---- live controls (when installed) ----
    if (snap.installed) {
      const fan = snap.fan || {}, rgb = snap.rgb || {};
      const modeOpts = PIRON_FAN_MODES.map((m, i) => `<option value="${i}"${fan.mode === i ? ' selected' : ''}>${m}</option>`).join('');
      const styleOpts = PIRON_RGB_STYLES.map((s) => `<option value="${s}"${rgb.style === s ? ' selected' : ''}>${s.charAt(0).toUpperCase() + s.slice(1).replace('_', ' ')}</option>`).join('');
      const ledSeg = ['off', 'follow', 'on'].map((v) => `<button data-v="${v}" class="${(fan.led || 'follow') === v ? 'on' : ''}">${v.charAt(0).toUpperCase() + v.slice(1)}</button>`).join('');

      html += `
      <div class="set-card set-card-wide">
      <h4 class="sess-h">Case fan</h4>
      <div class="set-kv"><span class="pir-lbl">Fan mode <button class="pir-info-btn" data-pir-infobtn="fanmode" aria-label="About fan modes">${infoIcon}</button></span><select data-pir="fanmode">${modeOpts}</select></div>
      ${infoPanel('fanmode', PIR_FANMODE_INFO, PIR_FANMODE_NOTE)}
      <div class="set-kv"><span>Fan LED</span><div class="pir-seg" data-pir-seg="fanled">${ledSeg}</div></div>
      </div>

      <div class="set-card set-card-wide">
      <h4 class="sess-h">RGB lighting</h4>
      <div class="set-kv set-kv-toggle"><span>Enable RGB</span>
        <label class="set-switch"><input type="checkbox" data-pir="rgbenable" ${rgb.enable ? 'checked' : ''}><span class="set-switch-track"><span class="set-switch-thumb"></span></span></label></div>
      <div class="set-kv"><span class="pir-lbl">Style <button class="pir-info-btn" data-pir-infobtn="rgbstyle" aria-label="About RGB styles">${infoIcon}</button></span><select data-pir="rgbstyle">${styleOpts}</select></div>
      ${infoPanel('rgbstyle', PIR_RGBSTYLE_INFO, PIR_RGBSTYLE_NOTE)}
      <div class="set-kv"><span>Colour</span><input type="color" data-pir="rgbcolor" value="${esc(rgb.color || '#e84393')}"></div>
      <div class="set-kv"><span>Brightness</span><input type="range" min="0" max="100" value="${Number(rgb.brightness ?? 60)}" data-pir="rgbbright"></div>
      <div class="set-kv"><span>Speed</span><input type="range" min="0" max="100" value="${Number(rgb.speed ?? 50)}" data-pir="rgbspeed"></div>
      </div>

      <div class="set-card set-card-wide">
      <h4 class="sess-h">Night light schedule</h4>`;
      // Collapse-when-configured: show a summary + Edit once a schedule is saved
      // (enabled), unless the user is actively editing.
      const schedConfigured = !!sched.enabled;
      if (schedConfigured && !editSched) {
        const tg = [sched.targets?.rgb !== false ? 'HAT RGB' : null, sched.targets?.fanLed !== false ? 'Fan light' : null].filter(Boolean).join(', ') || 'nothing';
        html += `
      <div class="set-summary">
        <div class="set-kv"><span>Lights off</span><b>${esc(sched.offAt || '22:00')} &rarr; ${esc(sched.onAt || '08:00')}</b></div>
        <div class="set-kv"><span>Switches off</span><b>${esc(tg)}</b></div>
        <div class="set-kv"><span>Status</span>${sched.active ? statusPill('live', 'Active now') : statusPill('off', 'Idle')}</div>
      </div>
      <div class="set-actions"><button class="set-btn set-btn-edit" data-pir="schededit">${EDIT_ICON}<span>Edit schedule</span></button></div>`;
      } else {
        html += `
      <div class="set-kv set-kv-toggle"><span>Schedule lights off</span>
        <label class="set-switch"><input type="checkbox" data-pir="schedenable" ${sched.enabled ? 'checked' : ''}><span class="set-switch-track"><span class="set-switch-thumb"></span></span></label></div>
      <div class="pir-sched-body" data-pir="schedbody" ${sched.enabled ? '' : 'hidden'}>
        <div class="set-kv"><span>Turn off at</span><input type="time" data-pir="schedoff" value="${esc(sched.offAt || '22:00')}" class="pir-time"></div>
        <div class="set-kv"><span>Turn back on at</span><input type="time" data-pir="schedon" value="${esc(sched.onAt || '08:00')}" class="pir-time"></div>
        <div class="set-kv"><span>What to switch off</span><span class="pir-sched-targets">
          <label class="pir-ck"><input type="checkbox" data-pir="schedrgb" ${sched.targets?.rgb !== false ? 'checked' : ''}> HAT RGB</label>
          <label class="pir-ck"><input type="checkbox" data-pir="schedfan" ${sched.targets?.fanLed !== false ? 'checked' : ''}> Fan light</label>
        </span></div>
        <div class="set-actions"><button class="set-btn set-btn-primary" data-pir="schedsave">${SAVE_ICON}<span>Save schedule</span></button>${editSched ? `<button class="set-btn set-btn-edit" data-pir="schedcancel">Cancel</button>` : ''}</div>
      </div>`;
      }
      html += `
      <p class="hw-hint">Lights are restored with their previous style &amp; colour when the window ends. Cooling is never affected. Times use the Pi\u2019s local timezone.</p>
      </div>
`;
    }

    box.innerHTML = html;
    enhanceSelects(box);

    // ---- info panels: toggle the matching panel under each ⓘ button ----
    box.querySelectorAll('[data-pir-infobtn]').forEach((btn) => {
      btn.onclick = (e) => {
        e.preventDefault();
        const panel = $(`[data-pir-info="${btn.dataset.pirInfobtn}"]`, box);
        if (panel) { panel.hidden = !panel.hidden; btn.classList.toggle('open', !panel.hidden); }
      };
    });

    // ---- night schedule wiring ----
    const schedEdit = $('[data-pir=schededit]', box);
    if (schedEdit) schedEdit.onclick = () => { editSched = true; loadPironman(host); };
    const schedCancel = $('[data-pir=schedcancel]', box);
    if (schedCancel) schedCancel.onclick = () => { editSched = false; loadPironman(host); };
    const schedEn = $('[data-pir=schedenable]', box);
    const schedBody = $('[data-pir=schedbody]', box);
    if (schedEn) schedEn.onchange = () => { if (schedBody) schedBody.hidden = !schedEn.checked; };
    const saveSched = $('[data-pir=schedsave]', box);
    if (saveSched) saveSched.onclick = async () => {
      const body = {
        enabled: !!(schedEn && schedEn.checked),
        offAt: ($('[data-pir=schedoff]', box) || {}).value || '22:00',
        onAt: ($('[data-pir=schedon]', box) || {}).value || '08:00',
        targets: {
          rgb: !!($('[data-pir=schedrgb]', box) || {}).checked,
          fanLed: !!($('[data-pir=schedfan]', box) || {}).checked,
        },
      };
      saveSched.disabled = true;
      try { await api('/pironman/schedule', { method: 'POST', body });
        toast('success', 'Case', 'Night schedule saved');
        editSched = false;
        setTimeout(() => loadPironman(host), 500);
      } catch (e) { toast('error', 'Case', e.message); saveSched.disabled = false; }
    };

    // ---- master toggle wiring ----
    const mcb = $('[data-pir=enabled]', box);
    if (mcb) mcb.onchange = async () => {
      try { await api('/pironman/settings', { method: 'POST', body: { enabled: mcb.checked } });
        toast(mcb.checked ? 'success' : 'info', 'Case', mcb.checked ? 'Enabled' : 'Disabled');
        setTimeout(() => loadPironman(host), 300);
      } catch (e) { toast('error', 'Case', e.message); mcb.checked = !mcb.checked; }
    };

    // ---- apply a config patch live ----
    const applyCfg = async (patch, label) => {
      try { await api('/pironman/config', { method: 'POST', body: patch });
        toast('success', 'Case', label || 'Applied'); }
      catch (e) { toast('error', 'Case', e.message); setTimeout(() => loadPironman(host), 400); }
    };

    // fan mode
    const fanSel = $('[data-pir=fanmode]', box);
    if (fanSel) fanSel.onchange = () => applyCfg({ gpio_fan_mode: Number(fanSel.value) }, 'Fan mode: ' + PIRON_FAN_MODES[Number(fanSel.value)]);
    // segmented groups (fan led / unit)
    box.querySelectorAll('[data-pir-seg]').forEach((seg) => {
      seg.querySelectorAll('button').forEach((b) => b.onclick = () => {
        seg.querySelectorAll('button').forEach((x) => x.classList.toggle('on', x === b));
        const key = seg.dataset.pirSeg, v = b.dataset.v;
        if (key === 'fanled') applyCfg({ gpio_fan_led: v }, 'Fan LED: ' + v);
      });
    });
    // rgb enable / style / colour
    const rgbEn = $('[data-pir=rgbenable]', box);
    if (rgbEn) rgbEn.onchange = () => applyCfg({ rgb_enable: rgbEn.checked }, 'RGB ' + (rgbEn.checked ? 'on' : 'off'));
    const rgbStyle = $('[data-pir=rgbstyle]', box);
    if (rgbStyle) rgbStyle.onchange = () => applyCfg({ rgb_style: rgbStyle.value }, 'Style: ' + rgbStyle.value);
    const rgbColor = $('[data-pir=rgbcolor]', box);
    if (rgbColor) rgbColor.onchange = () => applyCfg({ rgb_color: rgbColor.value }, 'Colour set');
    // sliders: apply on release (change), not every input tick
    const rgbBright = $('[data-pir=rgbbright]', box);
    if (rgbBright) rgbBright.onchange = () => applyCfg({ rgb_brightness: Number(rgbBright.value) }, 'Brightness ' + rgbBright.value + '%');
    const rgbSpeed = $('[data-pir=rgbspeed]', box);
    if (rgbSpeed) rgbSpeed.onchange = () => applyCfg({ rgb_speed: Number(rgbSpeed.value) }, 'Speed ' + rgbSpeed.value + '%');

    // ---- status buttons ----
    const reB = $('[data-pir=redetect]', box); if (reB) reB.onclick = () => loadPironman(host);
    const ckB = $('[data-pir=checkupd]', box);
    if (ckB) ckB.onclick = async () => { ckB.disabled = true; ckB.textContent = 'Checking…';
      try { await api('/pironman/update-check'); } catch {} loadPironman(host); };
    const rsB = $('[data-pir=restart]', box);
    if (rsB) rsB.onclick = async () => { rsB.disabled = true; rsB.textContent = 'Restarting…';
      try { await api('/pironman/restart', { method: 'POST' }); toast('success', 'Case', 'Service restarted'); }
      catch (e) { toast('error', 'Case', e.message); } setTimeout(() => loadPironman(host), 1200); };

    // ---- EEPROM configure ----
    const eeB = $('[data-pir=eeprom]', box);
    if (eeB) eeB.onclick = async () => {
      eeB.disabled = true; eeB.textContent = 'Configuring…';
      try {
        const r = await api('/pironman/eeprom/configure', { method: 'POST', body: {} });
        if (r.ok) {
          toast('success', 'Case', r.changed === false ? 'Shutdown power-off was already configured' : 'Shutdown power-off configured' + (r.rebootRecommended ? ', reboot recommended' : ''));
          if (r.rebootRecommended) {
            const go = await rapisysConfirm('EEPROM updated to fully power off on shutdown. A reboot is needed for it to take effect. Reboot the Pi now?', { confirmLabel: 'Reboot now' });
            if (go) { try { await api('/pironman/reboot', { method: 'POST', body: {} }); toast('success', 'Case', 'Rebooting the Pi…'); } catch (e) { toast('error', 'Case', e.message); } }
          }
        } else { toast('error', 'Case', 'Could not configure EEPROM'); }
      } catch (e) { toast('error', 'Case', e.message); }
      setTimeout(() => loadPironman(host), 1200);
    };

    // ---- uninstall stream ----
    const unB = $('[data-pir=uninstall]', box);
    if (unB) unB.onclick = async () => {
      const ok = await rapisysConfirm(
        'Uninstall the Pironman software from this Pi? This stops and removes the Pironman service, package, and device-tree overlay. Your RaPiSys data is not affected. A reboot is recommended afterwards.',
        { danger: true, confirmLabel: 'Uninstall' });
      if (!ok) return;
      const logEl = $('[data-pir=oplog]', box); logEl.style.display = ''; logEl.textContent = '';
      unB.disabled = true; unB.innerHTML = TRASH_ICON + '<span>Uninstalling…</span>';
      const appendLog = (l) => appendCappedLog(logEl, l);
      const unProg = $('[data-pir=unprogress]', box); if (unProg) unProg.style.display = '';
      const unStep = $('[data-pir=unstep]', box), unPct = $('[data-pir=unpct]', box), unBar = $('[data-pir=unbar]', box);
      const UN_PHASES = [
        [/Running SunFounder uninstaller|Starting Pironman uninstall/i, 15, 'Running uninstaller…'],
        [/Remove binary|Stop service/i, 35, 'Removing service…'],
        [/Disable service|Remove service file/i, 55, 'Disabling service…'],
        [/Remove work directory/i, 70, 'Removing files…'],
        [/Remove dtoverlay|config\.txt|overlay/i, 85, 'Removing overlay…'],
        [/Reloading systemd|daemon-reload|Uninstalled/i, 96, 'Finalising…'],
      ];
      let unp = 0;
      const setUn = (p, label) => { if (p > unp) unp = p; if (unBar) unBar.style.width = unp + '%'; if (unPct) unPct.textContent = unp + '%'; if (label && unStep) unStep.textContent = label; };
      let finished = false;
      const es = new EventSource('/api/pironman/uninstall/stream');
      es.addEventListener('line', (ev) => { let line=''; try { line = JSON.parse(ev.data).line; } catch { return; } appendLog(line);
        for (const [re, w, label] of UN_PHASES) { if (re.test(line)) { setUn(w, label); break; } } });
      es.addEventListener('done', async (ev) => { finished = true; es.close(); let r = {}; try { r = JSON.parse(ev.data); } catch {}
        setUn(100, 'Uninstalled'); appendLog('✓ Uninstalled.' + (r.rebootRecommended ? ' A reboot is recommended to finish.' : ''));
        toast('success', 'Case', 'Pironman uninstalled');
        if (r.rebootRecommended) {
          const go = await rapisysConfirm('Pironman has been uninstalled. A reboot is recommended to unload the device-tree overlay. Reboot the Pi now?', { confirmLabel: 'Reboot now' });
          if (go) { try { await api('/pironman/reboot', { method: 'POST', body: {} }); appendLog('↻ Rebooting…'); toast('success', 'Case', 'Rebooting the Pi…'); }
            catch (e) { toast('error', 'Case', 'Reboot request failed: ' + e.message); } }
          else { setTimeout(() => loadPironman(host), 1500); }
        } else { setTimeout(() => loadPironman(host), 1500); }
      });
      es.addEventListener('failed', (ev) => { finished = true; es.close(); let r = {}; try { r = JSON.parse(ev.data); } catch {}
        appendLog('✗ ' + (r.error || 'Uninstall failed.')); toast('error', 'Case', r.error || 'Uninstall failed');
        unB.disabled = false; unB.innerHTML = TRASH_ICON + '<span>Uninstall</span>'; });
      es.onerror = () => { if (!finished) { es.close(); appendLog('✗ Connection lost.'); unB.disabled = false; unB.innerHTML = TRASH_ICON + '<span>Uninstall</span>'; } };
    };

    // ---- update stream ----
    const updB = $('[data-pir=update]', box);
    if (updB) updB.onclick = async () => {
      const logEl = $('[data-pir=oplog]', box); logEl.style.display = ''; logEl.textContent = '';
      updB.disabled = true; updB.textContent = 'Updating…';
      const appendLog = (l) => appendCappedLog(logEl, l);
      let finished = false;
      const es = new EventSource('/api/pironman/update/stream');
      es.addEventListener('line', (ev) => { try { appendLog(JSON.parse(ev.data).line); } catch {} });
      es.addEventListener('done', () => { finished = true; es.close(); appendLog('✓ Updated.'); toast('success', 'Case', 'Updated'); setTimeout(() => loadPironman(host), 1500); });
      es.addEventListener('failed', (ev) => { finished = true; es.close(); let m = 'Update failed'; try { m = JSON.parse(ev.data).error || m; } catch {} appendLog('✗ ' + m); toast('error', 'Case', m); updB.disabled = false; updB.textContent = 'Update'; });
      es.onerror = () => { if (finished) return; finished = true; es.close(); appendLog('✗ Connection lost'); updB.disabled = false; updB.textContent = 'Update'; };
    };

    // ---- install flow ----
    const installBtn = $('[data-pir=install]', box);
    if (installBtn) {
      const manualBox = $('[data-pir=manual]', box);
      const methodOf = () => (box.querySelector('input[name=pirmethod]:checked') || {}).value || 'full';
      box.querySelectorAll('input[name=pirmethod]').forEach((rb) => rb.addEventListener('change', () => {
        installBtn.querySelector('span').textContent = methodOf() === 'manual' ? 'Show commands' : 'Install Pironman';
      }));
      installBtn.onclick = async () => {
        const method = methodOf();
        if (method === 'manual') {
          manualBox.style.display = '';
          const mv = ($('[data-pir=variant]', box) || {}).value || 'mini';
          manualBox.innerHTML = `<p class="net-dns-note">Run this on the Pi, then reboot and click “Re-detect”:</p>
            <pre class="set-pi-log">curl -sSL https://raw.githubusercontent.com/sunfounder/sunfounder-installer-scripts/main/pironman5/install.sh -o install.sh\nsudo bash install.sh --variant ${mv}</pre>
            <div class="set-actions"><button class="set-btn set-btn-detect" data-pir="redetect2">${DETECT_ICON}<span>Re-detect</span></button></div>`;
          const rd = $('[data-pir=redetect2]', manualBox); if (rd) rd.onclick = () => loadPironman(host);
          return;
        }
        const slim = method === 'slim';
        const variant = ($('[data-pir=variant]', box) || {}).value || 'mini';
        const MODEL = { base: 'Pironman 5', mini: 'Pironman 5 Mini', max: 'Pironman 5 Max', 'pro-max': 'Pironman 5 Pro Max' };
        const confirmed = await rapisysConfirm(
          slim ? `Install ${MODEL[variant]} (slim — case control only, no dashboard)? This runs the official installer as root and requires a reboot afterwards.`
               : `Install ${MODEL[variant]} (full — includes the pm_dashboard web UI on port 34001, unauthenticated on the LAN)? This runs the official installer as root and requires a reboot afterwards.`,
          { confirmLabel: 'Install Pironman' });
        if (!confirmed) return;
        const logEl = $('[data-pir=log]', box); logEl.textContent = '';
        const logToggle = $('[data-pir=logtoggle]', box);
        if (logToggle) {
          logToggle.style.display = '';
          logToggle.onclick = () => {
            const show = logEl.hasAttribute('hidden');
            if (show) { logEl.removeAttribute('hidden'); logToggle.textContent = '▾ Hide details'; }
            else { logEl.setAttribute('hidden', ''); logToggle.textContent = '▸ Show details'; }
          };
        }
        installBtn.disabled = true; installBtn.querySelector('span').textContent = 'Installing…';
        const appendLog = (l) => appendCappedLog(logEl, l);
        let finished = false;
        const es = new EventSource('/api/pironman/install/stream?slim=' + (slim ? '1' : '0') + '&variant=' + encodeURIComponent(variant));
        // Progress UI: a wheel + a determinate bar that advances through the
        // installer's known phases. Each marker maps to a milestone weight.
        const progBox = $('[data-pir=progress]', box); if (progBox) progBox.style.display = '';
        const stepEl = $('[data-pir=step]', box), pctEl = $('[data-pir=pct]', box), barEl = $('[data-pir=bar]', box);
        // Phases track the official SunFounder installer's step output (✓ <step>).
        const PHASES = [
          [/Update package list/i, 8, 'Updating package list…'],
          [/Install build dependencies/i, 14, 'Installing build dependencies…'],
          [/Cloning pironman5|Clone pironman5/i, 22, 'Cloning Pironman source…'],
          [/Install APT dependencies/i, 30, 'Installing APT dependencies…'],
          [/Create virtual environment/i, 40, 'Creating virtual environment…'],
          [/Install Python packages|Install Python dependencies/i, 50, 'Installing Python packages…'],
          [/Install pironman5\b/i, 60, 'Building Pironman package…'],
          [/Install pm_auto/i, 66, 'Installing pm_auto…'],
          [/Install sf_rpi_status/i, 72, 'Installing status module…'],
          [/Install pm_dashboard/i, 78, 'Installing dashboard…'],
          [/Create pironman5 symlink|Register bash completion/i, 84, 'Setting up CLI…'],
          [/Install service file|Enable pironman5 service/i, 90, 'Setting up service…'],
          [/Copy sunfounder-.*dtbo|dtoverlay|config\.txt/i, 94, 'Installing device-tree overlay…'],
          [/EEPROM|POWER_OFF_ON_HALT|power-off/i, 97, 'Configuring shutdown power-off…'],
          [/Write variant identifier|Set final ownership|Installed\./i, 99, 'Finalising…'],
        ];
        let pct = 0;
        const setProg = (p, label) => {
          if (p > pct) pct = p;
          if (barEl) barEl.style.width = pct + '%';
          if (pctEl) pctEl.textContent = pct + '%';
          if (label && stepEl) stepEl.textContent = label;
        };
        es.addEventListener('line', (ev) => {
          let line = ''; try { line = JSON.parse(ev.data).line; } catch { return; }
          appendLog(line);
          for (const [re, weight, label] of PHASES) {
            const m = line.match(re);
            if (m) { setProg(weight, label || ('Building wheel: ' + (m[1] || '') + '…')); break; }
          }
        });
        es.addEventListener('done', async (ev) => { finished = true; es.close(); let r = {}; try { r = JSON.parse(ev.data); } catch {}
          setProg(100, 'Installed'); appendLog('✓ Installed.' + (r.rebootRequired ? ' A reboot is required to finish setup.' : ''));
          toast('success', 'Case', 'Pironman installed' + (r.rebootRequired ? ' — reboot required' : ''));
          installBtn.querySelector('span').textContent = 'Install Pironman';
          if (r.rebootRequired) {
            const go = await rapisysConfirm(
              (MODEL[variant] || 'Pironman') + ' installed successfully. A reboot is required to load the device-tree overlay for the fan & RGB. Reboot the Pi now?',
              { confirmLabel: 'Reboot now' });
            if (go) {
              try {
                await api('/pironman/reboot', { method: 'POST', body: {} });
                appendLog('↻ Rebooting the Pi now… the dashboard will be unreachable for about a minute.');
                if (stepEl) stepEl.textContent = 'Rebooting…';
                toast('success', 'Case', 'Rebooting the Pi…');
                installBtn.disabled = true; installBtn.querySelector('span').textContent = 'Rebooting…';
              } catch (e) { toast('error', 'Case', 'Reboot request failed: ' + e.message); installBtn.disabled = false; }
            } else {
              appendLog('Reboot postponed. Reboot the Pi yourself, then click Re-detect.');
              installBtn.disabled = false; setTimeout(() => loadPironman(host), 1500);
            }
          } else { installBtn.disabled = false; setTimeout(() => loadPironman(host), 1500); }
        });
        es.addEventListener('failed', (ev) => { finished = true; es.close(); let m = 'Install failed'; try { m = JSON.parse(ev.data).error || m; } catch {}
          if (progBox) progBox.style.display = 'none';
          logEl.removeAttribute('hidden'); if (logToggle) logToggle.textContent = '▾ Hide details';
          appendLog('✗ ' + m); toast('error', 'Case', m); installBtn.disabled = false; installBtn.querySelector('span').textContent = 'Install Pironman'; });
        es.onerror = () => { if (finished) return; finished = true; es.close(); if (progBox) progBox.style.display = 'none'; logEl.removeAttribute('hidden'); if (logToggle) logToggle.textContent = '▾ Hide details'; appendLog('✗ Connection lost'); installBtn.disabled = false; installBtn.querySelector('span').textContent = 'Install Pironman'; };
      };
    }
  }

  // ---- Remote Access settings pane ----
  let editRemote = false;
  async function loadRemote(host) {
    const el2 = $('[data-set=remote]', host);
    if (!el2) return;
    let cfg;
    try { cfg = await api('/remote/config'); } catch { el2.innerHTML = '<p class="sess-empty">Could not load remote-access config.</p>'; return; }

    if (!editRemote) {
      const sshState = cfg.ssh.enabled ? '● Enabled' : '○ Disabled';
      const vncState = cfg.vnc.enabled ? '● Enabled' : '○ Disabled';
      el2.innerHTML = `
        <p class="up-sec-hint">Access this Pi's shell and desktop from your browser — no SSH client or VNC viewer needed. Stays on your LAN and uses your admin session. Disabled by default.</p>
        <div class="set-summary">
          <div class="set-kv"><span>Remote access</span><b class="${cfg.enabled ? 'set-ok' : ''}">${cfg.enabled ? '● Enabled' : '○ Disabled'}</b></div>
          <div class="set-kv"><span>SSH terminal</span><b class="${cfg.ssh.enabled ? 'set-ok' : ''}">${sshState}</b></div>
          <div class="set-kv"><span>SSH login</span><b>${cfg.ssh.username ? esc(cfg.ssh.username) + '@' + esc(cfg.ssh.host) + ':' + cfg.ssh.port : '(not set)'}</b></div>
          <div class="set-kv"><span>SSH key</span><b>${cfg.sshKeyConfigured ? '✓ generated' : '✗ not generated'}</b></div>
          <div class="set-kv"><span>VNC desktop</span><b class="${cfg.vnc.enabled ? 'set-ok' : ''}">${vncState}</b></div>
          <div class="set-kv"><span>VNC server</span><b>${esc(cfg.vnc.host)}:${cfg.vnc.port}</b></div>
        </div>
        <div class="set-actions">
          <button class="set-btn set-btn-edit" data-rm="edit">${EDIT_ICON}<span>Edit</span></button>
        </div>`;
      $('[data-rm=edit]', host).onclick = () => { editRemote = true; loadRemote(host); };
      return;
    }

    el2.innerHTML = `
      <div class="wz-form">
        <label class="sched-toggle sched-toggle-main">
          <span class="set-switch"><input type="checkbox" data-rm="enabled" ${cfg.enabled ? 'checked' : ''}><span class="set-switch-track"><span class="set-switch-thumb"></span></span></span>
          <span>Enable in-browser remote access</span>
        </label>

        <div class="sched-subnotif" data-rm-sub ${cfg.enabled ? '' : 'hidden'}>
          <h4 class="sess-h">SSH Terminal</h4>
          <label class="sched-toggle">
            <span class="set-switch"><input type="checkbox" data-rm="sshen" ${cfg.ssh.enabled ? 'checked' : ''}><span class="set-switch-track"><span class="set-switch-thumb"></span></span></span>
            <span>Enable SSH terminal</span>
          </label>
          <label>SSH username
            <input data-rm="sshuser" value="${esc(cfg.ssh.username || '')}" placeholder="e.g. pi" autocomplete="off">
          </label>
          <div class="wz-row">
            <label style="flex:2">Host <input data-rm="sshhost" value="${esc(cfg.ssh.host)}"></label>
            <label style="flex:1">Port <input data-rm="sshport" type="number" value="${cfg.ssh.port}"></label>
          </div>
          <div class="rm-keybox">
            <div class="rm-key-head"><b>Dashboard SSH key</b> <span class="${cfg.sshKeyConfigured ? 'set-ok' : 'inv-dim'}">${cfg.sshKeyConfigured ? '✓ generated' : 'not generated'}</span></div>
            <p class="up-sec-hint">Click <b>Install on Pi</b> to authorize this key for the SSH user automatically — or add it to <code>~/.ssh/authorized_keys</code> on the Pi by hand.</p>
            <pre class="rm-pubkey" data-rm="pubkey">${cfg.sshPublicKey ? esc(cfg.sshPublicKey) : '(generate a key to see it here)'}</pre>
            <div class="set-actions" style="border:0;padding-top:0">
              <button class="set-btn set-btn-primary" data-rm="genkey">${cfg.sshKeyConfigured ? 'Regenerate Key' : 'Generate Key'}</button>
              ${cfg.sshPublicKey ? '<button class="set-btn set-btn-edit" data-rm="copykey">Copy Public Key</button>' : ''}
              ${cfg.sshPublicKey ? `<button class="set-btn set-btn-primary" data-rm="installkey">${INSTALL_ICON}<span>Install on Pi</span></button>` : ''}
              <span class="rm-msg" data-rm="keymsg"></span>
            </div>
          </div>

          <h4 class="sess-h" style="margin-top:18px">VNC Desktop</h4>
          <label class="sched-toggle">
            <span class="set-switch"><input type="checkbox" data-rm="vncen" ${cfg.vnc.enabled ? 'checked' : ''}><span class="set-switch-track"><span class="set-switch-thumb"></span></span></span>
            <span>Enable VNC desktop</span>
          </label>
          <div class="wz-row">
            <label style="flex:2">VNC host <input data-rm="vnchost" value="${esc(cfg.vnc.host)}"></label>
            <label style="flex:1">Port <input data-rm="vncport" type="number" value="${cfg.vnc.port}"></label>
          </div>
          <label>Authentication mode
            <select data-rm="vncauth">
              <option value="auto" ${(cfg.vnc.auth || 'auto') === 'auto' ? 'selected' : ''}>VeNCrypt/TLS + login (wayvnc / RealVNC default)</option>
              <option value="raw" ${cfg.vnc.auth === 'raw' ? 'selected' : ''}>Plain / no encryption (TigerVNC, no-auth)</option>
            </select>
          </label>
          <div class="wz-row" data-rm-vncauth ${(cfg.vnc.auth || 'auto') === 'auto' ? '' : 'hidden'}>
            <label style="flex:1">Login username (PAM) <input data-rm="vncuser" value="${esc(cfg.vnc.username || '')}" placeholder="e.g. ${esc(cfg.ssh.username || 'pi')}" autocomplete="off"></label>
            <label style="flex:1">Password <input data-rm="vncpass" type="password" placeholder="${cfg.vncPasswordConfigured ? '•••••••• (stored)' : 'your login password'}" autocomplete="new-password"></label>
          </div>
          <p class="up-sec-hint">wayvnc (the Raspberry Pi OS default) and RealVNC use encrypted VeNCrypt/TLS — the dashboard terminates that for the browser using your Pi <b>login</b> (PAM) credentials. Leave password blank to keep the stored one.</p>
          <div class="rm-keybox" style="margin-top:12px" data-rm="vncbox">
            <div class="rm-key-head"><span class="inv-dim">Checking VNC server…</span></div>
          </div>
        </div>

        <div class="set-actions">
          <button class="set-btn set-btn-primary" data-rm="save">${SAVE_ICON}<span>Save</span></button>
          <button class="set-btn set-btn-cancel" data-rm="cancel">${CANCEL_ICON}<span>Cancel</span></button>
          <span data-rm="msg"></span>
        </div>
      </div>`;
    enhanceSelects(host);

    const mainTog = $('[data-rm=enabled]', host);
    const sub = $('[data-rm-sub]', host);
    if (mainTog && sub) mainTog.addEventListener('change', () => { sub.hidden = !mainTog.checked; });
    const vncAuthSel = $('[data-rm=vncauth]', host);
    const vncAuthRow = $('[data-rm-vncauth]', host);
    if (vncAuthSel && vncAuthRow) vncAuthSel.addEventListener('change', () => { vncAuthRow.hidden = vncAuthSel.value !== 'auto'; });

    const POWER_SVG = '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 2v10"/><path d="M18.36 6.64a9 9 0 1 1-12.73 0"/></svg>';
    function wireEnableVnc() {
      const enableVncBtn = $('[data-rm=enablevnc]', host);
      if (!enableVncBtn) return;
      enableVncBtn.onclick = async () => {
        const msg = $('[data-rm=vncmsg]', host);
        const orig = enableVncBtn.innerHTML;
        enableVncBtn.disabled = true; enableVncBtn.innerHTML = '<span>Enabling…</span>';
        if (msg) { msg.textContent = ''; msg.className = 'rm-msg'; }
        try {
          const r = await api('/remote/vnc/enable', { method: 'POST', body: {} });
          if (r.running) toast('success', 'Remote Access', `wayvnc running on ${r.host}:${r.port}`);
          else toast('info', 'Remote Access', 'wayvnc enabled — it may take a few seconds to come up');
          editRemote = true; loadRemote(host);
        } catch (err) {
          toast('error', 'Remote Access', err.message);
          if (msg) { msg.textContent = err.message; msg.classList.add('inv-dim'); }
          enableVncBtn.disabled = false; enableVncBtn.innerHTML = orig;
        }
      };
    }
    async function renderVncBox() {
      const boxEl = $('[data-rm=vncbox]', host);
      if (!boxEl) return;
      let st = null;
      try { st = await api('/remote/vnc/status'); } catch { st = null; }
      const h = (st && st.host) || '127.0.0.1';
      const p = (st && st.port) || 5900;
      if (st && st.running) {
        boxEl.innerHTML = `<div class="rm-key-head"><b class="set-ok">✓ wayvnc running on ${esc(h)}:${p}</b></div>
          <p class="up-sec-hint">The in-browser VNC desktop is live. It’s bound to loopback — reachable only through this dashboard, not the LAN.</p>`;
        return;
      }
      if (st && st.installed === false) {
        boxEl.innerHTML = `<div class="rm-key-head"><b>wayvnc is not installed</b></div>
          <p class="up-sec-hint">The one-click enable needs the <b>wayvnc</b> package. Install it on the Pi with <code>sudo apt install wayvnc</code>, then this box will offer to enable it.</p>
          <div class="set-actions" style="border:0;padding-top:0"><button class="set-btn set-btn-primary" disabled>${POWER_SVG}<span>Enable VNC</span></button></div>`;
        return;
      }
      const badge = (st && st.installed) ? ' <span class="inv-dim">wayvnc installed</span>' : '';
      boxEl.innerHTML = `<div class="rm-key-head"><b>No VNC server running</b>${badge}</div>
        <p class="up-sec-hint">Start <b>wayvnc</b> in your desktop session on <code>${esc(h)}:${p}</code> (loopback-only — reachable through this dashboard, not the LAN), set it to start with the desktop, and point VNC here in raw mode. RealVNC is left untouched.</p>
        <div class="set-actions" style="border:0;padding-top:0"><button class="set-btn set-btn-primary" data-rm="enablevnc">${POWER_SVG}<span>Enable VNC</span></button><span class="rm-msg" data-rm="vncmsg"></span></div>`;
      wireEnableVnc();
    }
    renderVncBox();

    $('[data-rm=genkey]', host).onclick = async () => {
      const btn = $('[data-rm=genkey]', host); btn.disabled = true; btn.textContent = 'Generating…';
      try {
        const r = await api('/remote/ssh/key', { method: 'POST', body: {} });
        $('[data-rm=pubkey]', host).textContent = r.publicKey;
        toast('success', 'Remote Access', 'SSH key generated');
        editRemote = true; loadRemote(host);
      } catch (err) { toast('error', 'Remote Access', err.message); btn.disabled = false; btn.textContent = 'Generate Key'; }
    };
    const copyBtn = $('[data-rm=copykey]', host);
    if (copyBtn) copyBtn.onclick = async () => {
      const txt = $('[data-rm=pubkey]', host).textContent;
      let ok = false;
      // navigator.clipboard only exists in secure contexts (HTTPS/localhost);
      // over plain-HTTP LAN it's undefined, so fall back to execCommand.
      try {
        if (navigator.clipboard && window.isSecureContext) { await navigator.clipboard.writeText(txt); ok = true; }
        else {
          const ta = document.createElement('textarea');
          ta.value = txt; ta.style.position = 'fixed'; ta.style.opacity = '0';
          document.body.appendChild(ta); ta.focus(); ta.select();
          ok = document.execCommand('copy');
          document.body.removeChild(ta);
        }
      } catch { ok = false; }
      if (ok) {
        const orig = copyBtn.innerHTML;
        copyBtn.classList.add('set-btn-test');
        copyBtn.innerHTML = '<span>✓ Copied</span>';
        setTimeout(() => { copyBtn.classList.remove('set-btn-test'); copyBtn.innerHTML = orig; }, 1600);
      } else {
        toast('info', 'Remote Access', 'Could not copy — select the key text and copy manually');
      }
    };
    const installKeyBtn = $('[data-rm=installkey]', host);
    if (installKeyBtn) installKeyBtn.onclick = async () => {
      const msg = $('[data-rm=keymsg]', host);
      const orig = installKeyBtn.innerHTML;
      installKeyBtn.disabled = true; installKeyBtn.innerHTML = '<span>Installing…</span>';
      if (msg) { msg.textContent = ''; msg.className = 'rm-msg'; }
      try {
        const r = await api('/remote/ssh/install-key', { method: 'POST', body: {} });
        if (r.alreadyPresent) {
          toast('info', 'Remote Access', `Key already authorized for ${r.user}`);
          if (msg) { msg.textContent = 'Already authorized'; msg.classList.add('inv-dim'); }
        } else {
          toast('success', 'Remote Access', `Key authorized for ${r.user} — re-open the SSH terminal`);
          if (msg) { msg.textContent = `✓ Authorized for ${r.user}`; msg.classList.add('set-ok'); }
        }
      } catch (err) {
        toast('error', 'Remote Access', err.message);
        if (msg) { msg.textContent = err.message; msg.classList.add('inv-dim'); }
      } finally {
        installKeyBtn.disabled = false; installKeyBtn.innerHTML = orig;
      }
    };

    $('[data-rm=cancel]', host).onclick = () => { editRemote = false; loadRemote(host); };
    $('[data-rm=save]', host).onclick = async () => {
      const body = {
        enabled: $('[data-rm=enabled]', host).checked,
        ssh: {
          enabled: $('[data-rm=sshen]', host).checked,
          username: $('[data-rm=sshuser]', host).value.trim(),
          host: $('[data-rm=sshhost]', host).value.trim() || '127.0.0.1',
          port: Number($('[data-rm=sshport]', host).value) || 22,
        },
        vnc: {
          enabled: $('[data-rm=vncen]', host).checked,
          host: $('[data-rm=vnchost]', host).value.trim() || '127.0.0.1',
          port: Number($('[data-rm=vncport]', host).value) || 5900,
          auth: $('[data-rm=vncauth]', host).value,
          username: $('[data-rm=vncuser]', host) ? $('[data-rm=vncuser]', host).value.trim() : '',
          ...($('[data-rm=vncpass]', host) && $('[data-rm=vncpass]', host).value ? { password: $('[data-rm=vncpass]', host).value } : {}),
        },
      };
      const b = $('[data-rm=save]', host); b.disabled = true; $('[data-rm=msg]', host).textContent = 'Saving…';
      try { await api('/remote/config', { method: 'PUT', body }); toast('success', 'Remote Access', 'Settings saved'); editRemote = false; loadRemote(host); }
      catch (err) { $('[data-rm=msg]', host).textContent = '✗ ' + err.message; b.disabled = false; }
    };
  }

  // ---- Display preferences: date & time format (stored in localStorage) ----
  // ---- Dashboard Tabs & Widgets: portable export / import (patch 0294) ------
  // The arrangement lives in `dashboards` + `layouts` on the server; this card
  // moves it between nodes as a plain JSON file. Widget availability is judged
  // in the browser, because whether a widget exists depends on what this node
  // actually renders (no Case widget without a Pironman controller, and so on).
  let lxLastExport = null;

  function lxAvailableWidgets() {
    return OVERVIEW_WIDGETS.filter((w) => document.querySelector(w.sel)).map((w) => w.id);
  }
  function lxWidgetTitle(id) {
    return OVERVIEW_WIDGETS.find((w) => w.id === id)?.title || id;
  }

  async function renderLayoutIO(host) {
    const box = $('[data-set=layoutio]', host);
    if (!box) return;
    let reg;
    try { reg = await api('/layouts/dashboards'); }
    catch { box.innerHTML = '<p class="sess-empty">Sign in as the administrator to export or import dashboards.</p>'; return; }

    // Widget counts come from each tab's stored layout; a tab with no saved
    // layout is on the built-in arrangement and reports as such.
    const tabs = [];
    for (const d of reg.dashboards) {
      const page = d.id === 'default' ? 'overview' : `overview:${d.id}`;
      let layout = null;
      try { layout = (await api(`/layouts/${page}`)).layout; } catch { /* default */ }
      tabs.push({ ...d, layout });
    }

    box.innerHTML = `
      <p class="up-sec-hint">Move your Overview tabs and their widget arrangement to another node, or keep a copy as a backup.</p>
      <div class="set-kv"><span>Tabs on this node</span><b>${tabs.length} ${tabs.length === 1 ? 'tab' : 'tabs'}, ${tabs.reduce((n, t) => n + (t.layout?.filter((p) => p.visible !== false).length || 0), 0)} widget placements</b></div>
      <div class="set-kv"><span>Last export</span><b data-lx="last">${lxLastExport ? esc(rapisysFmtTime(lxLastExport)) : 'Never'}</b></div>

      <h4 class="sess-h">Export</h4>
      <div class="lx-list">
        ${tabs.map((t) => {
          const vis = t.layout?.filter((p) => p.visible !== false).length || 0;
          const hid = (t.layout?.length || 0) - vis;
          return `<label class="lx-row">
            <input type="checkbox" data-lx-tab="${esc(t.id)}" checked>
            <span class="lx-name">${esc(t.name)}</span>
            ${t.id === 'default' ? '<span class="lx-badge">Built in</span>' : ''}
            <span class="lx-meta">${t.layout ? `${vis} widgets${hid ? `, ${hid} hidden` : ''}` : 'default arrangement'}</span>
          </label>`;
        }).join('')}
      </div>
      <p class="hw-hint">The file carries tab names, glyphs, order and widget positions only. No credentials, metrics or history travel with it.</p>
      <div class="set-actions">
        <button class="set-btn set-btn-primary" data-lx="export">${INSTALL_ICON}<span>Export Selected</span></button>
        <button class="set-btn set-btn-detect" data-lx="peek">${DETECT_ICON}<span>Preview File</span></button>
        <span data-lx="msg" style="font-size:12px;color:var(--text-muted)"></span>
      </div>
      <pre class="lx-json" data-lx="json" style="display:none"></pre>

      <h4 class="sess-h">Import</h4>
      <div class="lx-drop" data-lx="drop">
        ${INSTALL_UP_ICON}
        <b>Choose a file</b> or drop it here
        <div class="lx-drop-sub">rapisys-dashboards-*.json exported from any RaPiSys node</div>
      </div>
      <input type="file" data-lx="file" accept="application/json,.json" hidden>
      <p class="hw-hint">Nothing is written until you confirm the preview. Widgets this node does not have are listed and skipped rather than saved as dead entries.</p>`;

    const selected = () => [...box.querySelectorAll('[data-lx-tab]')].filter((c) => c.checked).map((c) => c.dataset.lxTab);
    const fetchBundle = async () => {
      const ids = selected();
      if (!ids.length) { toast('error', 'Export', 'Select at least one tab.'); return null; }
      return api(`/layouts/export?ids=${encodeURIComponent(ids.join(','))}`);
    };

    $('[data-lx=export]', box).onclick = async () => {
      try {
        const bundle = await fetchBundle();
        if (!bundle) return;
        const stamp = new Date().toISOString().slice(0, 19).replace(/[-:T]/g, '');
        const nodeName = (window.location.hostname || 'node').replace(/[^a-z0-9.-]/gi, '');
        const name = `rapisys-dashboards-${nodeName}-${stamp}.json`;
        const url = URL.createObjectURL(new Blob([JSON.stringify(bundle, null, 2)], { type: 'application/json' }));
        const a = document.createElement('a');
        a.href = url; a.download = name; a.click();
        setTimeout(() => URL.revokeObjectURL(url), 1000);
        lxLastExport = Date.now();
        const last = $('[data-lx=last]', box); if (last) last.textContent = rapisysFmtTime(lxLastExport);
        const msg = $('[data-lx=msg]', box); if (msg) msg.textContent = name;
        toast('success', 'Layout exported', `${bundle.dashboards.length} tab${bundle.dashboards.length > 1 ? 's' : ''} written to ${name}`);
      } catch (err) { toast('error', 'Export failed', err.message); }
    };

    $('[data-lx=peek]', box).onclick = async () => {
      const pre = $('[data-lx=json]', box);
      if (pre.style.display === 'block') { pre.style.display = 'none'; return; }
      try {
        const bundle = await fetchBundle();
        if (!bundle) return;
        pre.textContent = JSON.stringify(bundle, null, 2);
        pre.style.display = 'block';
      } catch (err) { toast('error', 'Preview failed', err.message); }
    };

    const fileEl = $('[data-lx=file]', box);
    const drop = $('[data-lx=drop]', box);
    const readFile = (f) => {
      const r = new FileReader();
      r.onload = () => {
        let bundle;
        try { bundle = JSON.parse(r.result); }
        catch { toast('error', 'Import failed', 'That file is not valid JSON.'); return; }
        if (!bundle || bundle.kind !== 'rapisys.dashboards' || !Array.isArray(bundle.dashboards)) {
          toast('error', 'Import failed', 'Not a RaPiSys dashboard export.'); return;
        }
        lxImportDialog(host, bundle, f.name);
      };
      r.readAsText(f);
    };
    drop.onclick = () => fileEl.click();
    drop.ondragover = (e) => { e.preventDefault(); drop.classList.add('over'); };
    drop.ondragleave = () => drop.classList.remove('over');
    drop.ondrop = (e) => { e.preventDefault(); drop.classList.remove('over'); if (e.dataTransfer.files[0]) readFile(e.dataTransfer.files[0]); };
    fileEl.onchange = () => { if (fileEl.files[0]) readFile(fileEl.files[0]); fileEl.value = ''; };
  }

  function lxImportDialog(host, bundle, filename) {
    const available = new Set(lxAvailableWidgets());
    const placements = bundle.dashboards.reduce((n, d) => n + (d.layout?.length || 0), 0);
    const unknown = new Set();
    bundle.dashboards.forEach((d) => (d.layout || []).forEach((p) => { if (!available.has(p.id)) unknown.add(p.id); }));

    const ov = el('div', 'wizard-overlay');
    ov.innerHTML = `
      <div class="wizard card lx-dlg">
        <h3 class="lx-dlg-h">Import dashboards</h3>
        <p class="lx-dlg-sub">${esc(filename)} · exported ${bundle.exportedAt ? esc(rapisysFmtTime(bundle.exportedAt)) : 'at an unknown time'}</p>
        <div class="lx-stats">
          <div class="lx-stat"><span>Tabs</span><b>${bundle.dashboards.length}</b></div>
          <div class="lx-stat"><span>Widgets</span><b>${placements}</b></div>
          <div class="lx-stat"><span>Not on this node</span><b style="color:${unknown.size ? 'var(--accent-orange)' : 'var(--accent-green)'}">${unknown.size}</b></div>
        </div>
        <div class="lx-list">
          ${bundle.dashboards.map((d) => `<div class="lx-row"><span class="lx-name">${esc(d.name)}</span>
            <span class="lx-meta">${(d.layout || []).filter((p) => p.visible !== false).length} widgets</span></div>`).join('')}
        </div>
        ${unknown.size ? `<div class="lx-warn"><b>${unknown.size} widget${unknown.size > 1 ? 's are' : ' is'} not available here:</b>
          ${[...unknown].map((id) => esc(lxWidgetTitle(id))).join(', ')}. ${unknown.size > 1 ? 'They' : 'It'} will be skipped.</div>` : ''}
        <div class="lx-mode">
          <label class="sel" data-mode="merge"><input type="radio" name="lxmode" value="merge" checked>
            <span><b>Add as new tabs</b><i>Keeps every tab already on this node and appends the imported ones at the end.</i></span></label>
          <label data-mode="replace"><input type="radio" name="lxmode" value="replace">
            <span><b>Replace everything</b><i>Deletes all tabs on this node and their layouts, then restores exactly what is in the file.</i></span></label>
        </div>
        <div class="lx-confirm" data-lx="ct" style="display:none">
          <p>This removes every dashboard on this node. Type <code>REPLACE</code> to confirm.</p>
          <input type="text" data-lx="ctin" placeholder="REPLACE" autocomplete="off">
        </div>
        <div class="wz-row rconfirm-row lx-dlg-actions">
          <button class="action-btn wz-primary" data-lx="ok">${CHECK_ICON}<span>Import</span></button>
          <button class="action-btn set-btn-cancel" data-lx="cancel">${CANCEL_ICON}<span>Cancel</span></button>
        </div>
      </div>`;
    document.body.appendChild(ov);

    const ok = $('[data-lx=ok]', ov);
    const ctIn = $('[data-lx=ctin]', ov);
    const sync = () => {
      const mode = $('input[name=lxmode]:checked', ov).value;
      ov.querySelectorAll('.lx-mode label').forEach((l) => {
        l.classList.toggle('sel', l.dataset.mode === mode);
        l.classList.toggle('danger', mode === 'replace' && l.dataset.mode === 'replace');
      });
      $('[data-lx=ct]', ov).style.display = mode === 'replace' ? 'block' : 'none';
      ok.classList.toggle('wz-primary', mode !== 'replace');
      ok.classList.toggle('rconfirm-danger', mode === 'replace');
      ok.querySelector('span').textContent = mode === 'replace' ? 'Replace All' : 'Import';
      ok.disabled = mode === 'replace' && ctIn.value.trim() !== 'REPLACE';
    };
    ov.querySelectorAll('input[name=lxmode]').forEach((r) => { r.onchange = sync; });
    ctIn.oninput = sync;
    sync();

    const close = () => ov.remove();
    $('[data-lx=cancel]', ov).onclick = close;
    ov.onclick = (e) => { if (e.target === ov) close(); };
    ok.onclick = async () => {
      const mode = $('input[name=lxmode]:checked', ov).value;
      ok.disabled = true;
      try {
        const out = await api('/layouts/import', { method: 'POST', body: { bundle, mode, available: [...available] } });
        close();
        toast('success', mode === 'replace' ? 'Dashboards replaced' : 'Dashboards imported',
          `${out.tabs} tab${out.tabs > 1 ? 's' : ''}, ${out.widgets} widgets${out.skipped?.length ? `, ${out.skipped.length} skipped` : ''}. Reload the Overview to see them.`);
        renderLayoutIO(host);
      } catch (err) { ok.disabled = false; toast('error', 'Import failed', err.message); }
    };
  }

  function renderPrefs(host) {
    const el2 = $('[data-set=prefs]', host);
    if (!el2) return;
    const pref = rapisysDateFmtPref();
    const sample = Date.now();
    const preview = () => rapisysFmtTime(sample);
    const DATE_LABELS = { auto: 'Auto (locale)', iso: 'ISO (2026-06-19)', us: 'US (06/19/2026)', eu: 'EU (19/06/2026)', long: 'Long (Jun 19, 2026)' };
    const TIME_LABELS = { auto: 'Auto (locale)', '24': '24-hour', '12': '12-hour' };
    if (!editPrefs) {
      // Configured view: summary + Edit.
      el2.innerHTML = `
      <p class="up-sec-hint">How dates and times appear across the dashboard. Saved on this device.</p>
      <div class="set-summary">
        <div class="set-kv"><span>Date format</span><b>${esc(DATE_LABELS[pref.date] || pref.date)}</b></div>
        <div class="set-kv"><span>Time format</span><b>${esc(TIME_LABELS[pref.time] || pref.time)}</b></div>
        <div class="set-kv"><span>Preview</span><b data-pref="preview">${esc(preview())}</b></div>
      </div>
      <div class="set-actions"><button class="set-btn set-btn-edit" data-pref="edit">${EDIT_ICON}<span>Edit</span></button></div>`;
      const eb = $('[data-pref=edit]', host); if (eb) eb.onclick = () => { editPrefs = true; renderPrefs(host); };
      return;
    }
    // Edit view: form + Save / Cancel.
    el2.innerHTML = `
      <p class="up-sec-hint">Choose how dates and times appear across the dashboard (logs, history, inventory). Saved on this device.</p>
      <div class="wz-row">
        <label style="flex:1">Date format
          <select data-pref="date">
            <option value="auto" ${pref.date === 'auto' ? 'selected' : ''}>Auto (your locale) — ${esc(new Date(sample).toLocaleDateString([], { month: 'short', day: 'numeric' }))}</option>
            <option value="iso" ${pref.date === 'iso' ? 'selected' : ''}>ISO — 2026-06-19</option>
            <option value="us" ${pref.date === 'us' ? 'selected' : ''}>US — 06/19/2026</option>
            <option value="eu" ${pref.date === 'eu' ? 'selected' : ''}>EU — 19/06/2026</option>
            <option value="long" ${pref.date === 'long' ? 'selected' : ''}>Long — Jun 19, 2026</option>
          </select>
        </label>
        <label style="flex:1">Time format
          <select data-pref="time">
            <option value="auto" ${pref.time === 'auto' ? 'selected' : ''}>Auto (your locale)</option>
            <option value="24" ${pref.time === '24' ? 'selected' : ''}>24-hour — 18:30</option>
            <option value="12" ${pref.time === '12' ? 'selected' : ''}>12-hour — 6:30 PM</option>
          </select>
        </label>
      </div>
      <div class="set-summary" style="margin-top:8px">
        <div class="set-kv"><span>Preview</span><b data-pref="preview">${esc(preview())}</b></div>
      </div>
      <div class="set-actions">
        <button class="set-btn set-btn-primary" data-pref="save">${SAVE_ICON}<span>Save</span></button>
        <button class="set-btn set-btn-edit" data-pref="cancel">Cancel</button>
      </div>`;
    enhanceSelects(host);
    // Live preview as the user changes selects (not persisted until Save).
    const livePreview = () => {
      const dv = $('[data-pref=date]', host).value, tv = $('[data-pref=time]', host).value;
      const prev = { date: localStorage.getItem(RAPISYS_DATEFMT_KEY), time: localStorage.getItem(RAPISYS_TIMEFMT_KEY) };
      localStorage.setItem(RAPISYS_DATEFMT_KEY, dv); localStorage.setItem(RAPISYS_TIMEFMT_KEY, tv);
      const pv = $('[data-pref=preview]', host); if (pv) pv.textContent = preview();
      if (prev.date != null) localStorage.setItem(RAPISYS_DATEFMT_KEY, prev.date); else localStorage.removeItem(RAPISYS_DATEFMT_KEY);
      if (prev.time != null) localStorage.setItem(RAPISYS_TIMEFMT_KEY, prev.time); else localStorage.removeItem(RAPISYS_TIMEFMT_KEY);
    };
    ['date', 'time'].forEach((f) => { const sel = $(`[data-pref=${f}]`, host); if (sel) sel.addEventListener('change', livePreview); });
    const sv = $('[data-pref=save]', host);
    if (sv) sv.onclick = () => {
      localStorage.setItem(RAPISYS_DATEFMT_KEY, $('[data-pref=date]', host).value);
      localStorage.setItem(RAPISYS_TIMEFMT_KEY, $('[data-pref=time]', host).value);
      editPrefs = false; toast('success', 'Preferences', 'Date/time format saved'); renderPrefs(host);
    };
    const cn = $('[data-pref=cancel]', host); if (cn) cn.onclick = () => { editPrefs = false; renderPrefs(host); };
  }

  return {
    mount(host) {
      host.innerHTML = `
      <div class="page-lead">${pageHeader('settings', 'Settings')}</div>
      <div class="rapisys-grid">
        <div class="card sess-span settings-card">
          ${pageTabs([
            { id: 'health', label: 'Services Health', icon: '<path d="M22 12h-4l-3 9L9 3l-3 9H2"/>' },
            { id: 'storage', label: 'Storage', icon: '<ellipse cx="12" cy="5" rx="9" ry="3"/><path d="M3 5v14a9 3 0 0 0 18 0V5"/><path d="M3 12a9 3 0 0 0 18 0"/>' },
            { id: 'dns', label: 'DNS', icon: '<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3a14 14 0 0 1 0 18M12 3a14 14 0 0 0 0 18"/>' },
            { id: 'email', label: 'Notifications', icon: '<path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9"/><path d="M13.73 21a2 2 0 0 1-3.46 0"/>' },
            { id: 'remote', label: 'Remote Access', icon: '<rect x="3" y="4" width="18" height="16" rx="2"/><path d="m7 9 3 3-3 3M13 15h4"/>' },
            { id: 'account', label: 'Account', icon: '<circle cx="12" cy="8" r="4"/><path d="M4 21v-1a6 6 0 0 1 6-6h4a6 6 0 0 1 6 6v1"/>' },
            { id: 'pironman', label: 'Case', icon: '<rect x="4" y="3" width="16" height="18" rx="2"/><path d="M8 7h2M8 11h2M8 15h2"/><circle cx="15.5" cy="9" r="1.6"/>' },
            { id: 'nodes', label: 'Nodes', icon: '<rect x="3" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="14" width="7" height="7" rx="1.5"/><path d="M10 6.5h3a1.5 1.5 0 0 1 1.5 1.5v6"/>' },
          ])}
          <div class="card-body" data-pane="health">
            <div class="set-grid">
              <div class="set-card set-card-wide"><div data-set="health"></div></div>
            </div>
          </div>
          <div class="card-body" data-pane="storage" style="display:none">
            <div class="set-grid">
              <div class="set-card"><h4 class="sess-h">Network Storage (NAS)</h4><div data-set="nas"></div><div data-set="nasform"></div><div data-set="nasguide"></div></div>
              <div class="set-card"><h4 class="sess-h">Database Storage</h4><div data-set="storage"></div>
                <div class="set-sub"><h4 class="sess-h">Back up database to NAS</h4><div data-set="dbbackup"><p class="net-dns-note">Loading…</p></div></div></div>
            </div>
          </div>
          <div class="card-body" data-pane="dns" style="display:none">
            <div class="set-grid">
              <div class="set-grid" data-set="pihole"></div>
            </div>
          </div>
          <div class="card-body" data-pane="email" style="display:none">
            <div class="set-grid">
              <div class="set-card"><h4 class="sess-h">Email (SMTP)</h4><div data-set="smtp"></div></div>
              <div class="set-card"><h4 class="sess-h">Telegram</h4><div data-set="telegram"></div></div>
            </div>
          </div>
          <div class="card-body" data-pane="remote" style="display:none">
            <div class="set-grid">
              <div class="set-card"><h4 class="sess-h">Tailscale</h4><div data-set="tailscale"></div></div>
              <div class="set-card"><h4 class="sess-h">HTTPS / TLS</h4><div data-set="tls"></div></div>
              <div class="set-card"><h4 class="sess-h">In-Browser Remote Access</h4><div data-set="remote"></div></div>
            </div>
          </div>
          <div class="card-body" data-pane="account" style="display:none">
            <div class="set-grid">
              <div class="set-card"><h4 class="sess-h">Display Preferences</h4><div data-set="prefs"></div></div>
              <div class="set-card"><h4 class="sess-h">Administrator Account</h4><div data-set="account"></div></div>
              <div class="set-card set-card-wide"><h4 class="sess-h">Dashboard Tabs &amp; Widgets</h4><div data-set="layoutio"></div></div>
            </div>
          </div>
          <div class="card-body" data-pane="pironman" style="display:none">
            <div class="set-grid" data-set="pironman"></div>
          </div>
          <div class="card-body" data-pane="nodes" style="display:none">
            <div class="set-grid" data-set="nodes"></div>
          </div>
        </div>
      </div>`;
      wirePageTabs(host, (tab) => {
        if (tab === 'remote') { loadTailscale(host); loadTls(host); loadRemote(host); }
        if (tab === 'dns') loadPihole(host);
        if (tab === 'pironman') loadPironman(host);
        if (tab === 'nodes') loadNodes(host);
      });
      load(host);
      // Deep-link: #/settings?tab=dns opens a specific tab.
      const tabMatch = (window.location.hash.split('?')[1] || '').match(/(?:^|&)tab=([a-z]+)/);
      if (tabMatch) { const b = host.querySelector(`[data-tab=${tabMatch[1]}]`); if (b) b.click(); }
    },
    unmount() {},
  };
})();

// ---------------------------------------------------------------------------
// Network analytics page
// ---------------------------------------------------------------------------

pageRenderers.network = (() => {
  let liveTimer = null, slowTimer = null, chart = null;
  const series = {};            // iface -> { rx: TimeSeries, tx: TimeSeries }
  const selected = new Set();   // multi-select focus (empty = show all)
  let nethogsLive = false, nethogsTimer = null;
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  // Distinct colors per interface, reused for the line, its label and the
  // history bars. A colour the user picked (saved on the node) wins; the rest
  // come from autoNetColors(), recomputed whenever the interface set changes.
  const PALETTE = NET_PALETTE;
  let customColors = {};
  let autoColors = {};
  let autoKey = '';
  const colorFor = (iface) => customColors[iface] || autoColors[iface]
    || (autoColors[iface] = PALETTE[Object.keys(autoColors).length % PALETTE.length]);
  function syncAutoColors(list) {
    const key = list.map((i) => `${i.name}:${i.kind}`).sort().join(',') + '|' + JSON.stringify(customColors);
    if (key === autoKey) return;
    autoKey = key;
    autoColors = autoNetColors(list, customColors);
    applyFocus();
  }

  const fmtRate = (bps) => {
    const bits = bps * 8;
    if (bits >= 1e9) return `${(bits / 1e9).toFixed(2)} Gb/s`;
    if (bits >= 1e6) return `${(bits / 1e6).toFixed(1)} Mb/s`;
    if (bits >= 1e3) return `${(bits / 1e3).toFixed(0)} kb/s`;
    return `${Math.round(bits)} b/s`;
  };
  const fmtBytes = (b) => {
    if (b == null) return '—';
    if (b >= 1e12) return `${(b / 1e12).toFixed(2)} TB`;
    if (b >= 1e9) return `${(b / 1e9).toFixed(2)} GB`;
    if (b >= 1e6) return `${(b / 1e6).toFixed(1)} MB`;
    if (b >= 1e3) return `${(b / 1e3).toFixed(0)} KB`;
    return `${b} B`;
  };
  const KIND_LABEL = { wired: 'Ethernet', wifi: 'Wi-Fi', vpn: 'VPN', bridge: 'Bridge', other: '' };

  function ensureSeries(iface) {
    if (series[iface] || typeof TimeSeries === 'undefined') return;
    series[iface] = { rx: new TimeSeries(), tx: new TimeSeries() };
    const col = colorFor(iface);
    chart.addTimeSeries(series[iface].rx, { strokeStyle: col, lineWidth: 2 });
    // tx drawn dashed-lighter via a translucent fill of the same hue
    chart.addTimeSeries(series[iface].tx, { strokeStyle: col + '88', lineWidth: 1 });
  }

  function applyFocus() {
    // dim unselected: when selection non-empty, hide others' series by
    // setting them to transparent; selected (or all) drawn normally.
    for (const [iface, s] of Object.entries(series)) {
      const on = selected.size === 0 || selected.has(iface);
      const col = colorFor(iface);
      s.rx.options = { strokeStyle: on ? col : col + '18', lineWidth: on ? 2 : 1 };
      s.tx.options = { strokeStyle: on ? col + '88' : col + '10', lineWidth: 1 };
    }
  }

  async function refreshLive(host) {
    let t;
    try { t = await api('/network/throughput'); } catch { return; }
    const allIfaces = Object.entries(t.interfaces)
      .sort((a, b) => (b[1].rxRate + b[1].txRate) - (a[1].rxRate + a[1].txRate));
    // Bridges/docker are internal plumbing — hidden unless the user opts in.
    const showVirtual = pageRenderers.network._showVirtual;
    syncAutoColors(allIfaces.map(([name, v]) => ({ name, kind: v.kind })));
    const ifaces = allIfaces.filter(([, v]) => showVirtual || v.kind !== 'bridge');
    const hiddenCount = allIfaces.length - ifaces.length;
    let totalRx = 0, totalTx = 0;
    const now = Date.now();
    for (const [name, v] of allIfaces) {
      ensureSeries(name);
      if (series[name]) {
        series[name].rx.append(now, v.rxRate * 8 / 1e6);
        series[name].tx.append(now, v.txRate * 8 / 1e6);
      }
      if (selected.size === 0 || selected.has(name)) { totalRx += v.rxRate; totalTx += v.txRate; }
    }
    $('[data-net=down]', host).textContent = fmtRate(totalRx);
    $('[data-net=up]', host).textContent = fmtRate(totalTx);

    $('[data-net=ifaces]', host).innerHTML = ifaces.map(([name, v]) => {
      const col = colorFor(name);
      const on = selected.size === 0 || selected.has(name);
      return `
        <div class="net-iface ${on ? '' : 'net-iface-off'}" role="button" tabindex="0" aria-pressed="${selected.has(name)}" data-iface="${esc(name)}">
          <button class="net-iface-dot ${customColors[name] ? 'is-custom' : ''}" style="background:${col}" data-dot="${esc(name)}"
            title="Change colour of ${esc(name)}" aria-label="Change colour of ${esc(name)}"></button>
          <span class="net-iface-name" style="color:${col}">${esc(name)}</span>
          <span class="net-iface-kind">${KIND_LABEL[v.kind] || ''}</span>
          <span class="net-iface-rates">▼ ${fmtRate(v.rxRate)} &nbsp; ▲ ${fmtRate(v.txRate)}</span>
          <span class="net-iface-total">${fmtBytes(v.rxBytes + v.txBytes)}</span>
        </div>`;
    }).join('')
      + (hiddenCount > 0 || showVirtual
        ? `<button class="net-toggle net-virtual-toggle" data-net="togglevirt">${showVirtual ? 'Hide' : 'Show'} ${showVirtual ? '' : hiddenCount + ' '}virtual / bridge interfaces</button>`
        : '');
    const tv = $('[data-net=togglevirt]', host);
    if (tv) tv.onclick = () => { pageRenderers.network._showVirtual = !showVirtual; refreshLive(host); };

    const toggle = (n) => {
      if (selected.has(n)) selected.delete(n); else selected.add(n);
      applyFocus(); refreshLive(host);
    };
    $('[data-net=ifaces]', host).querySelectorAll('[data-iface]').forEach((b) => {
      b.onclick = () => toggle(b.dataset.iface);
      b.onkeydown = (e) => {
        if (e.target === b && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); toggle(b.dataset.iface); }
      };
    });
    $('[data-net=ifaces]', host).querySelectorAll('[data-dot]').forEach((d) => d.onclick = (e) => {
      e.stopPropagation(); openColorPicker(d, host);
    });
  }

  // ---- interface colour picker ----
  let picker = null;
  function closeColorPicker() {
    if (!picker) return;
    picker.remove(); picker = null;
    document.removeEventListener('mousedown', onPickerOutside, true);
    document.removeEventListener('keydown', onPickerKey, true);
    window.removeEventListener('resize', closeColorPicker);
    window.removeEventListener('scroll', closeColorPicker, true);
  }
  function onPickerOutside(e) {
    if (picker && !picker.contains(e.target) && !e.target.closest?.('[data-dot]')) closeColorPicker();
  }
  function onPickerKey(e) { if (e.key === 'Escape') closeColorPicker(); }

  async function saveIfaceColor(name, color, host) {
    const prev = customColors;
    customColors = { ...customColors };
    if (color) customColors[name] = color; else delete customColors[name];
    autoKey = ''; applyFocus(); refreshLive(host);
    try {
      const r = await api('/network/iface-colors', { method: 'PUT', body: { iface: name, color } });
      customColors = r.colors || customColors;
      toast('success', 'Network', color ? `${name} colour saved` : `${name} back to its automatic colour`);
    } catch (err) {
      customColors = prev;
      toast('error', 'Network', `Could not save the colour: ${err.message}`);
    }
    autoKey = ''; applyFocus(); refreshLive(host); refreshHistory(host);
  }

  function openColorPicker(dot, host) {
    const name = dot.dataset.dot;
    if (picker?.dataset.for === name) { closeColorPicker(); return; }
    closeColorPicker();
    const cur = colorFor(name);
    // "In use" = shown right now on another interface row.
    const shown = [...document.querySelectorAll('[data-dot]')].map((d) => d.dataset.dot).filter((n) => n !== name);
    const usedBy = (c) => shown.some((n) => colorFor(n) === c);
    picker = document.createElement('div');
    picker.className = 'net-cpick';
    picker.dataset.for = name;
    picker.setAttribute('role', 'dialog');
    picker.setAttribute('aria-label', `Colour for ${name}`);
    picker.innerHTML = `
      <div class="net-cpick-head"><span class="net-cpick-cur" style="background:${cur}"></span>Colour for <b>${esc(name)}</b></div>
      <div class="net-cpick-grid">${PALETTE.map((c) => `<button class="net-cpick-sw${c === cur ? ' is-sel' : ''}${usedBy(c) ? ' is-used' : ''}"
        style="background:${c}" data-c="${c}" title="${c}${usedBy(c) ? ' (in use)' : ''}" aria-label="${c}${usedBy(c) ? ' (in use)' : ''}"></button>`).join('')}</div>
      <div class="net-cpick-row">
        <label class="net-cpick-custom"><input type="color" value="${cur}"> Custom</label>
        <span class="net-cpick-hex">${cur}</span>
        <button class="net-cpick-reset"${customColors[name] ? '' : ' disabled'}>Reset</button>
      </div>
      <div class="net-cpick-foot">Saved on this Pi. Automatic colour: ${autoColors[name] || cur}</div>`;
    document.body.appendChild(picker);
    const r = dot.getBoundingClientRect();
    const left = Math.min(r.left - 8, window.innerWidth - picker.offsetWidth - 12);
    const below = r.bottom + 10 + picker.offsetHeight < window.innerHeight;
    picker.style.left = `${Math.max(12, left)}px`;
    picker.style.top = `${below ? r.bottom + 10 : Math.max(12, r.top - picker.offsetHeight - 10)}px`;
    const pick = (c) => { closeColorPicker(); if (c !== (customColors[name] || null)) saveIfaceColor(name, c, host); };
    picker.querySelectorAll('[data-c]').forEach((b) => b.onclick = () => pick(b.dataset.c));
    const inp = picker.querySelector('input');
    inp.oninput = () => { picker.querySelector('.net-cpick-hex').textContent = inp.value; };
    inp.onchange = () => pick(inp.value.toLowerCase());
    picker.querySelector('.net-cpick-reset').onclick = () => pick(null);
    setTimeout(() => {
      document.addEventListener('mousedown', onPickerOutside, true);
      document.addEventListener('keydown', onPickerKey, true);
      window.addEventListener('resize', closeColorPicker);
      window.addEventListener('scroll', closeColorPicker, true);
    });
    picker.querySelector('.net-cpick-sw.is-sel, .net-cpick-sw')?.focus();
  }

  async function loadIfaceColors(host) {
    try { customColors = (await api('/network/iface-colors')).colors || {}; } catch { customColors = {}; }
    autoKey = ''; applyFocus(); refreshLive(host); refreshHistory(host);
  }

  // ---- bandwidth history with period filter ----
  let histPeriod = 'days';
  async function refreshHistory(host) {
    let vn;
    try { vn = await api('/network/history'); } catch { return; }
    const vh = $('[data-net=history]', host);
    if (!vn.available) { vh.innerHTML = '<p class="sess-empty">Bandwidth history is unavailable.</p>'; return; }
    if (!vn.interfaces.length) { vh.innerHTML = '<p class="sess-empty">No traffic recorded yet. History appears within a few minutes.</p>'; return; }

    const KEY = { fiveminute: 'fiveminutes', minute: 'fiveminutes', hour: 'hours', day: 'days', week: 'days', month: 'months' };
    const histIfaces = vn.interfaces.filter((i) => pageRenderers.network._showVirtual || !/^(br-|docker|virbr)/.test(i.name));
    vh.innerHTML = histIfaces.map((i) => {
      let buckets = histPeriod === 'hour' ? i.hours
        : histPeriod === 'month' ? i.months
        : i.days;
      if (histPeriod === 'week') buckets = (i.days || []).slice(-7);
      buckets = (buckets || []).slice(-30);
      const max = Math.max(1, ...buckets.map((d) => (d.rx || 0) + (d.tx || 0)));
      const col = colorFor(i.name);
      const bars = buckets.map((d) => {
        const tot = (d.rx || 0) + (d.tx || 0);
        const h = Math.round((tot / max) * 40);
        const lbl = d.date ? `${d.date.month || ''}/${d.date.day || ''}` : (d.time ? `${d.time.hour}:00` : '');
        return `<div class="net-bar" style="height:${Math.max(2, h)}px;background:${col}" title="${lbl}: ${fmtBytes(tot)}"></div>`;
      }).join('');
      const pad = Math.max(0, 14 - buckets.length);
      const today = i.today ? fmtBytes((i.today.rx || 0) + (i.today.tx || 0)) : '—';
      const total = i.total ? fmtBytes((i.total.rx || 0) + (i.total.tx || 0)) : '—';
      return `<div class="net-hist-iface">
        <div class="net-hist-head"><b style="color:${col}">${esc(i.name)}</b><span>today ${today} · total ${total}</span></div>
        <div class="net-bars">${bars}${'<div class="net-bar net-bar-empty"></div>'.repeat(pad)}</div>
      </div>`;
    }).join('');
  }

  // ---- protocols as % with connection drill-down ----
  let expandedSvc = null;
  async function refreshProtocols(host) {
    let p;
    try { p = await api('/network/protocols'); } catch { return; }
    const max = Math.max(1, ...p.shares.map((s) => s.pct));
    $('[data-net=proto]', host).innerHTML = `<div class="net-proto-summary">${p.total} active connections</div>`
      + (p.shares.length ? p.shares.map((s) => `
        <div class="net-proto-block">
          <button class="net-proto-row" data-svc="${esc(s.service)}">
            <span class="net-proto-name">${esc(s.service)}</span>
            <span class="net-proto-bar"><span style="width:${(s.pct / max) * 100}%"></span></span>
            <span class="net-proto-n">${s.pct.toFixed(0)}%</span>
          </button>
          ${expandedSvc === s.service ? `<div class="net-conns">${
            s.conns.map((c) => `<div class="net-conn">
              <span>${esc(c.comm || '?')}${c.pid ? ` <small>${c.pid}</small>` : ''}</span>
              <span class="net-conn-peer">:${c.localPort ?? '?'} → ${esc(c.peerHost || c.peer)}:${c.peerPort ?? '?'}</span>
            </div>`).join('')
          }</div>` : ''}
        </div>`).join('') : '<p class="sess-empty">No active connections</p>');

    $('[data-net=proto]', host).querySelectorAll('[data-svc]').forEach((b) => b.onclick = () => {
      expandedSvc = expandedSvc === b.dataset.svc ? null : b.dataset.svc;
      refreshProtocols(host);
    });
  }

  // ---- top processes: live nethogs while page is open ----
  async function refreshProcsLive(host) {
    try {
      const r = await api('/network/nethogs', { method: 'POST', body: { seconds: 3 } });
      const list = r.processes || [];
      $('[data-net=procs]', host).innerHTML = list.length
        ? list.map((p) => `<div class="net-proc-row">
            <span><b>${esc(p.comm)}</b> <small>pid ${p.pid}</small></span>
            <span>▼ ${p.recvKBs.toFixed(1)} ▲ ${p.sentKBs.toFixed(1)} KB/s</span>
          </div>`).join('')
        : '<p class="sess-empty">No per-process traffic right now</p>';
    } catch (err) {
      // nethogs not installed yet — offer one-time enable
      $('[data-net=procs]', host).innerHTML = `<p class="sess-empty">Live per-process bandwidth needs nethogs.</p>
        <div class="net-dns-cta"><button class="net-toggle" data-net="nhinstall">Enable real-time process bandwidth</button></div>`;
      const ib = $('[data-net=nhinstall]', host);
      if (ib) ib.onclick = async () => {
        if (!await rapisysConfirm('Install nethogs and start real-time per-process bandwidth? Runs a continuous lightweight packet capture while this page is open.', { confirmLabel: 'Enable' })) return;
        ib.textContent = 'Installing…'; ib.disabled = true;
        nethogsLive = true; startProcs(host);
      };
    }
  }
  function startProcs(host) {
    nethogsLive = true;
    globalThis.__netPageActive = true;
    refreshProcsLive(host);
    clearInterval(nethogsTimer);
    nethogsTimer = poll(() => refreshProcsLive(host), 4000);
  }

  // ---- DNS: Pi-hole analytics, dnsmasq logs, or the Pi's own queries ----
  async function refreshDns(host) {
    let snap;
    try { snap = await api('/network'); } catch { return; }
    const d = snap.dns || {};
    let html;

    if (d.source === 'pihole' && d.available !== false) {
      // Rich Pi-hole view, organized into clear sections.
      const t = d.totals || {};
      const pctBlocked = t.percentBlocked != null ? Math.round(t.percentBlocked * 10) / 10 : null;
      const blockingOn = d.blocking === true || d.blocking === 'enabled';
      const fmtN = (n) => (n == null ? '—' : Number(n).toLocaleString());
      const renderDomains = (list, cls) => {
        if (!list?.length) return '<p class="net-dns-empty">No data yet.</p>';
        const max = Math.max(1, ...list.map((x) => x.count));
        return list.slice(0, 6).map((x) => `<div class="net-dom-row">
            <span class="net-dom-name" title="${esc(x.domain)}">${esc(x.domain)}</span>
            <span class="net-dom-bar ${cls}"><span style="width:${Math.max(3, (x.count / max) * 100)}%"></span></span>
            <span class="net-dom-n">${fmtN(x.count)}</span>
          </div>`).join('');
      };
      const renderCats = (list, total) => {
        if (!list?.length) return '';
        const max = Math.max(1, ...list.map((c) => c.count));
        return list.slice(0, 6).map((c) => `<div class="net-catrow">
            <span class="net-catrow-l">${esc(c.label || c.key)}</span>
            <span class="net-catrow-bar"><span style="width:${Math.max(3, (c.count / max) * 100)}%"></span></span>
            <span class="net-catrow-n">${(c.percent != null ? c.percent + '%' : fmtN(c.count))}</span>
          </div>`).join('');
      };
      const consoleHost = (location.hostname && location.hostname !== '127.0.0.1') ? location.hostname : '127.0.0.1';
      const consoleUrl = `http://${consoleHost}:${d.webPort || 80}/admin`;

      // Header: status pill + version on the left, actions on the right.
      html = `<div class="net-ph-header">
          <div class="net-ph-id">
            <span class="net-ph-dot ${blockingOn ? 'on' : 'off'}"></span>
            <span class="net-ph-title">${blockingOn ? 'Blocking active' : 'Blocking paused'}</span>
            <span class="net-ph-ver">Pi-hole v${d.apiVersion || '6'}</span>
          </div>
          <div class="net-ph-actions">
            <a class="set-btn set-btn-edit" href="${consoleUrl}" target="_blank" rel="noopener" title="Open the native Pi-hole admin console">Console ↗</a>
            <button class="set-btn ${blockingOn ? 'set-btn-danger' : 'set-btn-primary'}" data-net="${blockingOn ? 'piblockoff' : 'piblockon'}">${blockingOn ? 'Disable 5 min' : 'Enable blocking'}</button>
          </div>
        </div>`;

      // Stat tiles.
      html += `<div class="net-ph-stats">
          <div class="net-ph-stat"><span class="net-ph-statn">${fmtN(t.total)}</span><span class="net-ph-statl">Total queries</span></div>
          <div class="net-ph-stat danger"><span class="net-ph-statn">${fmtN(t.blocked)}</span><span class="net-ph-statl">Blocked</span></div>
          <div class="net-ph-stat"><span class="net-ph-statn">${pctBlocked != null ? pctBlocked + '%' : '—'}</span><span class="net-ph-statl">% Blocked</span></div>
          <div class="net-ph-stat"><span class="net-ph-statn">${fmtN(t.uniqueDomains)}</span><span class="net-ph-statl">Unique domains</span></div>
        </div>`;

      // Categories: prefer the real FTL status breakdown, then query types.
      const status = (d.statusBreakdown || []).filter((c) => c.count > 0);
      const types = (d.queryTypes || []).filter((c) => c.count > 0);
      const fallbackCats = (d.categories || []).filter((c) => c.count > 0);
      if (status.length || types.length || fallbackCats.length) {
        html += `<div class="net-ph-cats">`;
        if (status.length) {
          html += `<div class="net-ph-catcol"><div class="net-ph-h">Query categories</div>${renderCats(status)}</div>`;
        } else if (fallbackCats.length) {
          html += `<div class="net-ph-catcol"><div class="net-ph-h">Categories</div>${renderCats(fallbackCats)}</div>`;
        }
        if (types.length) {
          html += `<div class="net-ph-catcol"><div class="net-ph-h">Record types</div>${renderCats(types)}</div>`;
        }
        html += `</div>`;
      }

      // Top domains (permitted vs blocked).
      html += `<div class="net-ph-doms">
          <div class="net-ph-domcol"><div class="net-ph-h">Top permitted domains</div>${renderDomains(d.topPermitted, 'ok')}</div>
          <div class="net-ph-domcol"><div class="net-ph-h">Top blocked domains</div>${renderDomains(d.topBlocked, 'block')}</div>
        </div>`;
    } else if (d.source === 'pihole' && d.available === false) {
      html = `<p class="net-dns-note">Pi-hole is configured but unreachable${d.error ? ': ' + esc(d.error) : ''}.</p>
        <div class="net-dns-cta"><button class="net-toggle" data-net="picfg2">Check Pi-hole settings</button></div>`;
    } else if (d.domains?.length) {
      const max = Math.max(1, ...d.domains.map((x) => x.queries));
      const label = d.ownQueries ? `Queries initiated by this Pi (${d.source})` : `${(d.totalQueries || 0).toLocaleString()} queries logged`;
      html = `<div class="net-proto-summary">${label}</div>`
        + d.domains.map((x) => `<div class="net-proto-row net-proto-static">
            <span class="net-domain">${esc(x.domain)}</span>
            <span class="net-proto-bar"><span style="width:${(x.queries / max) * 100}%"></span></span>
            <span class="net-proto-n">${x.queries}</span>
          </div>`).join('');
      if (d.source === 'dnsmasq') html += `<div class="net-dns-cta"><button class="net-toggle" data-net="dnsoff">disable logging</button> <button class="net-toggle" data-net="picfg2">Use Pi-hole instead</button></div>`;
    } else if (d.source === 'resolved') {
      html = `<div class="set-kv"><span>Total queries</span><b>${(d.total ?? 0).toLocaleString()}</b></div>
        <div class="set-kv"><span>Cache hits</span><b>${(d.cacheHits ?? 0).toLocaleString()}</b></div>
        <div class="set-kv"><span>Cache misses</span><b>${(d.cacheMisses ?? 0).toLocaleString()}</b></div>
        <div class="net-dns-cta"><button class="net-toggle" data-net="picfg2">Connect a Pi-hole</button></div>`;
    } else if (d.resolver) {
      html = `<div class="set-kv"><span>Active resolver</span><b>${esc(d.resolver)}</b></div>
        <p class="net-dns-note">This Pi resolves DNS through ${esc(d.resolver)}. Per-domain query history isn\u2019t exposed by this resolver. Insert a local logging forwarder, or connect a Pi-hole for network-wide analytics.</p>
        <div class="net-dns-cta"><button class="net-toggle" data-net="fwdon">Enable query logging (forwarder)</button> <button class="net-toggle" data-net="picfg2">Connect a Pi-hole</button></div>`;
    } else {
      html = `<p class="sess-empty">No DNS data available.</p>
        <div class="net-dns-cta"><button class="net-toggle" data-net="picfg2">Connect a Pi-hole</button></div>`;
    }
    $('[data-net=dns]', host).innerHTML = html;

    const off = $('[data-net=dnsoff]', host);
    if (off) off.onclick = async () => { try { await api('/network/dns/logging', { method: 'POST', body: { enabled: false } }); setTimeout(() => refreshDns(host), 1200); } catch (e) { toast('error', 'DNS', e.message); } };
    const fwdOn = $('[data-net=fwdon]', host);
    if (fwdOn) fwdOn.onclick = async () => {
      if (!await rapisysConfirm('Insert a local DNS logging forwarder in front of ' + esc(d.resolver) + '? This installs dnsmasq (if needed), repoints the Pi\u2019s resolver to a local logging proxy, and is fully reversible. Queries will then appear here.', { confirmLabel: 'Enable logging' })) return;
      fwdOn.textContent = 'Setting up… (may install dnsmasq)'; fwdOn.disabled = true;
      try { await api('/network/dns/forwarder', { method: 'POST', body: { enable: true } }); toast('success', 'DNS', 'Logging forwarder active'); setTimeout(() => refreshDns(host), 2500); }
      catch (e) {
        toast('error', 'DNS', 'Could not enable query logging');
        const cta = fwdOn.parentElement; fwdOn.remove();
        const note = el('p', 'net-dns-note'); note.textContent = e.message; cta.appendChild(note);
      }
    };
    // Pi-hole blocking controls
    const bOn = $('[data-net=piblockon]', host);
    if (bOn) bOn.onclick = async () => { try { await api('/network/dns/pihole/blocking', { method: 'POST', body: { enabled: true } }); toast('success', 'Pi-hole', 'Blocking enabled'); setTimeout(() => refreshDns(host), 1000); } catch (e) { toast('error', 'Pi-hole', e.message); } };
    const bOff = $('[data-net=piblockoff]', host);
    if (bOff) bOff.onclick = async () => { try { await api('/network/dns/pihole/blocking', { method: 'POST', body: { enabled: false, seconds: 300 } }); toast('info', 'Pi-hole', 'Blocking paused for 5 minutes'); setTimeout(() => refreshDns(host), 1000); } catch (e) { toast('error', 'Pi-hole', e.message); } };
    // Open Pi-hole settings (now in Settings → DNS)
    const openCfg = (b) => b && (b.onclick = () => goToPiholeSettings());
    openCfg($('[data-net=picfg2]', host));
  }

  // Deep-link to the DNS tab in Settings.
  function goToPiholeSettings() { window.location.hash = '#/settings?tab=dns'; }

  function initChart(host) {
    const canvas = $('[data-net=chart]', host);
    if (!canvas || typeof SmoothieChart === 'undefined') return;
    chart = new SmoothieChart({
      millisPerPixel: 60, grid: { fillStyle: 'transparent', strokeStyle: 'rgba(255,255,255,0.05)', millisPerLine: 10000, verticalSections: 4 },
      labels: { fillStyle: '#8b8b9e', fontSize: 11 }, responsive: true, tooltip: false, minValue: 0,
    });
    chart.streamTo(canvas, 1000);
  }

  return {
    mount(host) {
      host.innerHTML = `
      <div class="page-lead">${pageHeader('network', 'Network')}</div>
      <div class="rapisys-grid">
        <div class="card sess-span">
          <div class="card-header"><div class="card-icon"><svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2"><path d="M5 12.55a11 11 0 0 1 14.08 0M1.42 9a16 16 0 0 1 21.16 0M8.53 16.11a6 6 0 0 1 6.95 0"/><circle cx="12" cy="20" r="1"/></svg></div><span class="card-title">Live Throughput</span>
            <span class="net-headline"><span class="net-dl">▼ <b data-net="down">—</b></span> <span class="net-ul">▲ <b data-net="up">—</b></span></span>
          </div>
          <div class="card-body">
            <canvas data-net="chart" class="net-chart"></canvas>
            <p class="net-hint">Click an interface to focus (multi-select); others dim. Click its dot to change its colour.</p>
            <div class="net-ifaces" data-net="ifaces"></div>
          </div>
        </div>
        <div class="card sess-span">
          <div class="card-header"><div class="card-icon"><svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2"><path d="M3 3v18h18"/><rect x="7" y="12" width="3" height="6"/><rect x="12" y="8" width="3" height="10"/><rect x="17" y="5" width="3" height="13"/></svg></div><span class="card-title">Bandwidth History</span>
            <select class="net-period" data-net="period">
              <option value="hour">Hourly</option><option value="day" selected>Daily</option>
              <option value="week">Weekly</option><option value="month">Monthly</option>
            </select>
          </div>
          <div class="card-body" data-net="history"></div>
        </div>
        <div class="card">
          <div class="card-header"><div class="card-icon"><svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 2v20M2 12h20" opacity="0.3"/><circle cx="12" cy="12" r="9"/><path d="M12 3a9 9 0 0 1 6 15.7"/></svg></div><span class="card-title">Protocols (% of connections)</span></div>
          <div class="card-body" data-net="proto"></div>
        </div>
        <div class="card">
          <div class="card-header"><div class="card-icon"><svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2"><rect x="2" y="3" width="20" height="14" rx="2"/><path d="M8 21h8M12 17v4"/></svg></div><span class="card-title">Top Processes (live)</span></div>
          <div class="card-body" data-net="procs"></div>
        </div>
        <div class="card sess-span">
          <div class="card-header"><div class="card-icon"><svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="11" cy="11" r="7"/><path d="M4 11h14M11 4a11 11 0 0 1 0 14M11 4a11 11 0 0 0 0 14"/><path d="m20 20-3.5-3.5"/></svg></div><span class="card-title">DNS Analysis</span><button class="net-toggle net-dns-cog" data-net="picfg" title="Pi-hole settings (Settings → DNS)">⚙</button></div>
          <div class="card-body" data-net="dns"></div>
        </div>
      </div>`;
      initChart(host);
      $('[data-net=period]', host).addEventListener('change', (e) => { histPeriod = e.target.value; refreshHistory(host); });
      enhanceSelects(host);
      customColors = {}; autoColors = {}; autoKey = '';
      refreshLive(host); refreshHistory(host); refreshProtocols(host); refreshDns(host);
      loadIfaceColors(host);
      const cog = $('[data-net=picfg]', host);
      if (cog) cog.onclick = () => goToPiholeSettings();
      startProcs(host);
      liveTimer = poll(() => refreshLive(host), 1000);
      slowTimer = poll(() => Promise.all([refreshProtocols(host), refreshHistory(host), refreshDns(host)]), 15000);
    },
    unmount() {
      clearInterval(liveTimer); clearInterval(slowTimer); clearInterval(nethogsTimer);
      closeColorPicker();
      globalThis.__netPageActive = false;
      if (chart) { chart.stop(); chart = null; }
      for (const k of Object.keys(series)) delete series[k];
    },
  };
})();

// ---------------------------------------------------------------------------
// Reports page — daily/weekly/monthly aggregation, health score, export
// ---------------------------------------------------------------------------

pageRenderers.reports = (() => {
  // Revamped Reports page: a meaningful, drill-down health score.
  // One fetch of /reports/daily?days=90 feeds client-side daily/weekly/monthly
  // bucketing. Every timeline cell, factor card and feed entry is backed by a
  // real materialized daily summary (health.overall, health.factors, metrics,
  // event counts).
  let view = 'daily';
  let allDays = [];          // normalized, oldest -> newest
  let buckets = [];
  let sel = 0;
  let openF = -1;
  let FACTOR_ORDER = [];
  let hostRef = null;

  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const colFor = (s) => (s >= 80 ? '#10b981' : s >= 60 ? '#eab308' : '#ef4444');
  const pillCls = (o) => (o >= 80 ? 'good' : o >= 60 ? 'warn' : 'bad');
  const verdict = (o) => (o >= 80 ? 'Good' : o >= 60 ? 'Fair' : 'Degraded');
  const fix = (v) => (v == null ? '-' : (Math.round(v * 10) / 10).toLocaleString());
  const fmtMD = (d) => d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
  const fmtMon = (d) => d.toLocaleDateString('en-US', { month: 'short' });
  const fmtMonY = (d) => d.toLocaleDateString('en-US', { month: 'long', year: 'numeric' });

  const METRIC_META = {
    'cpu.usage': { label: 'CPU %', unit: '%' },
    'mem.percent': { label: 'Memory %', unit: '%' },
    'temp.cpu': { label: 'CPU Temp °C', unit: '°C' },
    'fan.rpm': { label: 'Fan RPM', unit: 'rpm' },
    'power.watts': { label: 'Power W', unit: 'W' },
    'load.avg1': { label: 'Load 1m', unit: '' },
  };
  const FHINT = {
    'Thermal headroom': 'Consider a more aggressive fan curve, or schedule heavy builds outside the warm part of the day.',
    'Throttle / undervoltage': 'When clean, the PSU and cooling are keeping the SoC in spec.',
    'CPU load': 'If p95 creeps up, check the 02:00 maintenance jobs for overlap.',
    'Memory': 'Large Pi-hole blocklists push a 1 GB Pi toward swap; consider an 8 GB board if you add containers.',
    'Storage runway': 'NAS archives rotate automatically; watch the projected exhaustion date.',
    'Alert activity': 'If a rule fires daily, it may need a longer sustain duration.',
  };
  const ICONS = {
    '#ef4444': 'M13 2 3 14h9l-1 8 10-12h-9l1-8z',
    '#eab308': 'M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0zM12 9v4M12 17h.01',
    '#10b981': 'M20 6 9 17l-5-5',
    '#a855f7': 'M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4M17 8l-5-5-5 5M12 3v12',
    '#00d4ff': 'M3 3v18h18M18 17V9M13 17V5M8 17v-3',
  };
  const sevRank = { '#ef4444': 0, '#eab308': 1, '#a855f7': 2, '#00d4ff': 3, '#10b981': 4 };
  const lossPct = (score, weight) => Math.round(weight * (1 - score / 100) * 10) / 10;
  const trendArrow = (t) => (t > 0 ? `<span class="rep-trend up">▲ ${t}</span>` : t < 0 ? `<span class="rep-trend down">▼ ${Math.abs(t)}</span>` : '<span class="rep-trend flat">▬</span>');

  function normalize(day) {
    const parts = String(day.day || '').split('-').map(Number);
    const date = new Date(parts[0], (parts[1] || 1) - 1, parts[2] || 1);
    const metrics = day.metrics || {};
    const events = day.events || {};
    const factors = (day.health && day.health.factors) || [];
    const fByName = {};
    factors.forEach((f) => { fByName[f.name] = f; });
    const m = (k, s) => (metrics[k] && metrics[k][s] != null ? metrics[k][s] : null);
    const stf = fByName['Storage runway'];
    return {
      date, day: day.day, partial: !!day.partial,
      overall: (day.health && day.health.overall) || 0,
      metrics, events, factors, fByName,
      peakTemp: m('temp.cpu', 'max'), tempPeakHour: m('temp.cpu', 'peakHour'),
      memPeak: m('mem.percent', 'max'), memPeakHour: m('mem.percent', 'peakHour'),
      cpuAvg: m('cpu.usage', 'avg'), memAvg: m('mem.percent', 'avg'),
      alerts: (events['alert.fired'] || 0),
      throttle: (events['throttle.active'] || 0) + (events['undervoltage'] || 0),
      serviceDown: (events['service.down'] || 0),
      storageUsed: stf ? Math.round(100 - stf.score) : null,
    };
  }

  function dayFeed(nd) {
    const out = [];
    const hh = (h) => (h == null ? '' : (String(h).padStart(2, '0') + ':00'));
    if (nd.peakTemp != null) out.push([nd.peakTemp >= 65 ? '#eab308' : '#00d4ff', hh(nd.tempPeakHour), 'Thermal peak', `${fix(nd.peakTemp)} °C in the peak window`]);
    if (nd.throttle > 0) out.push(['#ef4444', '', 'Throttle / undervoltage', `${nd.throttle} event(s) logged`]);
    if (nd.alerts > 0) out.push(['#eab308', '', 'Alerts fired', `${nd.alerts} alert(s) during the day`]);
    if (nd.memPeak != null && nd.memPeak >= 70) out.push(['#a855f7', hh(nd.memPeakHour), 'Memory pressure', `peak ${fix(nd.memPeak)}%`]);
    if (nd.serviceDown > 0) out.push(['#ef4444', '', 'Service check failed', `${nd.serviceDown} failure(s)`]);
    return out;
  }
  function periodFeed(grp) {
    const out = [];
    grp.forEach((d) => dayFeed(d).forEach((e) => out.push([e[0], e[1], e[2], e[3], fmtMD(d.date)])));
    out.sort((x, y) => (sevRank[x[0]] ?? 9) - (sevRank[y[0]] ?? 9));
    return out.slice(0, 7);
  }

  function aggDays(days) {
    const overall = Math.round(days.reduce((a, d) => a + d.overall, 0) / days.length);
    const fmap = {}, fweight = {};
    days.forEach((d) => d.factors.forEach((f) => { (fmap[f.name] = fmap[f.name] || []).push(f.score); fweight[f.name] = f.weight; }));
    const factorScores = {};
    Object.keys(fmap).forEach((n) => { factorScores[n] = Math.round(fmap[n].reduce((a, b) => a + b, 0) / fmap[n].length); });
    const maxNN = (arr) => { const v = arr.filter((x) => x != null); return v.length ? Math.max(...v) : null; };
    const avgNN = (arr) => { const v = arr.filter((x) => x != null); return v.length ? v.reduce((a, b) => a + b, 0) / v.length : null; };
    return {
      overall, factorScores, fweight,
      peakTemp: maxNN(days.map((d) => d.peakTemp)),
      memPeak: maxNN(days.map((d) => d.memPeak)),
      cpuAvg: avgNN(days.map((d) => d.cpuAvg)),
      memAvg: avgNN(days.map((d) => d.memAvg)),
      alerts: days.reduce((a, d) => a + d.alerts, 0),
      throttle: days.reduce((a, d) => a + d.throttle, 0),
      storageUsed: days[days.length - 1].storageUsed,
      days,
    };
  }
  function bucketFromDay(d, idx) {
    const factorScores = {}, fweight = {};
    d.factors.forEach((f) => { factorScores[f.name] = f.score; fweight[f.name] = f.weight; });
    return {
      overall: d.overall, factorScores, fweight,
      peakTemp: d.peakTemp, memPeak: d.memPeak, cpuAvg: d.cpuAvg, memAvg: d.memAvg,
      alerts: d.alerts, throttle: d.throttle, storageUsed: d.storageUsed, days: [d], isDay: true,
      heading: `${fmtMD(d.date)} · ${verdict(d.overall)}${d.partial ? ' · live' : ''}`,
      cellLabel: String(d.date.getDate()),
      monthMark: (d.date.getDate() === 1 || idx === 0) ? fmtMon(d.date) : '',
      wide: false, legend: fmtMD(d.date), feed: dayFeed(d),
    };
  }
  function bucketFromAgg(grp, kind) {
    const a = aggDays(grp); const start = grp[0].date;
    return Object.assign(a, {
      isDay: false,
      heading: kind === 'weekly' ? `Week of ${fmtMD(start)} · ${verdict(a.overall)}` : `${fmtMonY(start)} · ${verdict(a.overall)}`,
      cellLabel: kind === 'weekly' ? String(start.getDate()) : fmtMon(start),
      monthMark: kind === 'weekly' ? (start.getDate() <= 7 ? fmtMon(start) : '') : '',
      wide: kind === 'monthly', legend: kind === 'weekly' ? `Week of ${fmtMD(start)}` : fmtMonY(start),
      feed: periodFeed(grp),
    });
  }
  function buildBuckets(v) {
    if (!allDays.length) return [];
    if (v === 'daily') { const slice = allDays.slice(-30); return slice.map((d, i) => bucketFromDay(d, i)); }
    if (v === 'weekly') {
      const span = allDays.slice(-84); const out = [];
      for (let i = 0; i < span.length; i += 7) { const g = span.slice(i, i + 7); if (g.length) out.push(bucketFromAgg(g, 'weekly')); }
      return out;
    }
    const groups = {}, order = [];
    allDays.forEach((d) => { const k = d.date.getFullYear() + '-' + d.date.getMonth(); if (!groups[k]) { groups[k] = []; order.push(k); } groups[k].push(d); });
    return order.slice(-6).map((k) => bucketFromAgg(groups[k], 'monthly'));
  }

  function detailFor(name, b) {
    switch (name) {
      case 'Thermal headroom': return b.peakTemp != null ? `peak ${fix(b.peakTemp)} °C` : '';
      case 'Throttle / undervoltage': return b.throttle === 0 ? 'none' : `${b.throttle} event(s)`;
      case 'CPU load': return b.cpuAvg != null ? `avg ${Math.round(b.cpuAvg)}%` : '';
      case 'Memory': return b.memAvg != null ? `avg ${Math.round(b.memAvg)}%` : '';
      case 'Storage runway': return b.storageUsed != null ? `${b.storageUsed}% used` : '';
      case 'Alert activity': return b.alerts === 0 ? 'quiet' : `${b.alerts} fired`;
      default: return b.isDay && b.days[0].fByName[name] ? (b.days[0].fByName[name].detail || '') : '';
    }
  }
  function leadFor(name, b) {
    if (name === 'Thermal headroom' && b.peakTemp != null) return `Pi 5 begins soft-throttling near 80 to 85 °C. The peak this period was ${fix(b.peakTemp)} °C, leaving about ${Math.round(85 - b.peakTemp)} °C of headroom.`;
    if (name === 'Throttle / undervoltage') return b.throttle === 0 ? 'No throttling or undervoltage transitions were logged in this period.' : `${b.throttle} throttle or undervoltage transition(s) were logged; check the PSU and cooling.`;
    if (name === 'CPU load' && b.cpuAvg != null) return `Average CPU was about ${Math.round(b.cpuAvg)}% over the period, with brief spikes during maintenance jobs.`;
    if (name === 'Memory' && b.memAvg != null) return `RAM averaged about ${Math.round(b.memAvg)}% with peaks toward ${b.memPeak != null ? fix(b.memPeak) : '?'}% on the 1 GB Pi 5.`;
    if (name === 'Storage runway' && b.storageUsed != null) return `Data directory at ${b.storageUsed}% used; growth is projected to stay within the archive horizon.`;
    if (name === 'Alert activity') return b.alerts === 0 ? 'No alerts fired in this period.' : `${b.alerts} alert(s) fired and resolved within the sustain window.`;
    return detailFor(name, b) || 'Factor detail.';
  }

  function ring(score) {
    const size = 150, r = size / 2 - 13, c = 2 * Math.PI * r, off = c * (1 - score / 100), col = colFor(score);
    return `<svg viewBox="0 0 ${size} ${size}" style="width:${size}px;height:${size}px">
      <circle cx="${size / 2}" cy="${size / 2}" r="${r}" fill="none" stroke="var(--border-color)" stroke-width="11"/>
      <circle cx="${size / 2}" cy="${size / 2}" r="${r}" fill="none" stroke="${col}" stroke-width="11" stroke-linecap="round"
        stroke-dasharray="${c}" stroke-dashoffset="${off}" transform="rotate(-90 ${size / 2} ${size / 2})"/></svg>
      <div class="rep-ring-c"><div class="rep-ring-n" style="color:${col}">${score}</div><div class="rep-ring-d">/ 100</div></div>`;
  }
  function axisChart(values, col, opts) {
    opts = opts || {};
    const w = opts.w || 560, h = opts.h || 160, pl = opts.pl == null ? 42 : opts.pl, pb = 22, pt = 8, pr = 10, iw = w - pl - pr, ih = h - pt - pb;
    const mx = opts.ymax == null ? Math.max(...values) : opts.ymax, mn = opts.ymin == null ? Math.min(...values) : opts.ymin, rng = (mx - mn) || 1;
    const X = (i) => pl + (i / (values.length - 1 || 1)) * iw, Y = (v) => pt + ih - ((v - mn) / rng) * ih;
    const pts = values.map((v, i) => `${X(i).toFixed(1)},${Y(v).toFixed(1)}`).join(' ');
    const area = `${pl},${pt + ih} ${pts} ${w - pr},${pt + ih}`;
    const fmt = opts.fmt || ((v) => Math.round(v));
    const yt = [mn, mn + rng / 2, mx];
    const yGrid = yt.map((v) => `<line x1="${pl}" y1="${Y(v)}" x2="${w - pr}" y2="${Y(v)}" stroke="rgba(255,255,255,.06)"/>
      <text x="${pl - 6}" y="${Y(v) + 3}" text-anchor="end" font-size="9" fill="rgba(255,255,255,.45)">${fmt(v)}</text>`).join('');
    const xt = opts.xticks || [{ f: 0, l: 'start', a: 'start' }, { f: 0.5, l: 'mid', a: 'middle' }, { f: 1, l: 'now', a: 'end' }];
    const xLab = xt.map((t) => `<text x="${(pl + t.f * iw).toFixed(0)}" y="${h - 6}" text-anchor="${t.a || 'middle'}" font-size="9" fill="rgba(255,255,255,.45)">${t.l}</text>`).join('');
    const yTitle = opts.yTitle ? `<text x="11" y="${pt + ih / 2}" transform="rotate(-90 11 ${pt + ih / 2})" text-anchor="middle" font-size="9" fill="rgba(255,255,255,.4)">${opts.yTitle}</text>` : '';
    return `<svg viewBox="0 0 ${w} ${h}" style="width:100%;max-width:${w}px;height:auto" preserveAspectRatio="xMidYMid meet">
      ${yGrid}<polygon points="${area}" fill="${col}1f"/>
      <polyline points="${pts}" fill="none" stroke="${col}" stroke-width="1.8"/>
      <line x1="${pl}" y1="${pt + ih}" x2="${w - pr}" y2="${pt + ih}" stroke="rgba(255,255,255,.12)"/>${xLab}${yTitle}</svg>`;
  }
  const xticksFor = () => (view === 'daily'
    ? [{ f: 0, l: '30d ago', a: 'start' }, { f: 0.5, l: '15d', a: 'middle' }, { f: 1, l: 'today', a: 'end' }]
    : view === 'weekly'
      ? [{ f: 0, l: '12w ago', a: 'start' }, { f: 0.5, l: '6w', a: 'middle' }, { f: 1, l: 'now', a: 'end' }]
      : [{ f: 0, l: 'oldest', a: 'start' }, { f: 1, l: 'now', a: 'end' }]);

  const $r = (key) => hostRef.querySelector(`[data-rep="${key}"]`);

  function renderTimeline() {
    $r('tlHead').textContent = view === 'daily' ? '30-day health timeline - click a day'
      : view === 'weekly' ? '12-week health timeline - click a week' : 'Health by month - click a month';
    const strip = $r('strip');
    strip.innerHTML = buckets.map((b, idx) => {
      const a = 0.30 + 0.70 * ((b.overall - 38) / 60);
      return `<div class="rep-cellcol ${b.wide ? 'wide' : ''} ${idx === sel ? 'sel' : ''}" data-i="${idx}">
        <div class="rep-mlbl">${b.monthMark || ''}</div>
        <div class="rep-cell" style="background:${colFor(b.overall)};opacity:${Math.max(0.25, Math.min(1, a))}" title="${esc(b.legend)}: ${b.overall}"></div>
        <div class="rep-dlbl">${esc(b.cellLabel)}</div></div>`;
    }).join('');
    strip.querySelectorAll('.rep-cellcol').forEach((c) => { c.onclick = () => { sel = +c.dataset.i; openF = -1; renderAll(); }; });
  }
  function renderHero() {
    const b = buckets[sel];
    $r('heroDate').textContent = b.heading;
    const pill = $r('heroPill'); pill.className = 'rep-pill ' + pillCls(b.overall); pill.textContent = `● ${b.overall} / 100`;
    const prev = buckets[sel - 1]; const dEl = $r('heroDelta');
    if (prev) { const dd = b.overall - prev.overall; dEl.className = 'rep-delta ' + (dd > 0 ? 'up' : dd < 0 ? 'down' : 'flat'); dEl.textContent = dd > 0 ? `▲ ${dd} vs previous` : dd < 0 ? `▼ ${Math.abs(dd)} vs previous` : 'no change vs previous'; }
    else { dEl.textContent = ''; dEl.className = 'rep-delta'; }
    $r('ring').innerHTML = ring(b.overall);
    const ded = FACTOR_ORDER.filter((n) => b.factorScores[n] != null)
      .map((n) => ({ n, loss: lossPct(b.factorScores[n], (b.fweight[n] || 0) * 100) }))
      .filter((x) => x.loss > 0).sort((a, c) => c.loss - a.loss).slice(0, 2);
    const names = ded.map((x) => `<b style="color:${colFor(b.factorScores[x.n])}">${esc(x.n.toLowerCase())}</b>`);
    $r('heroSummary').innerHTML = ded.length
      ? `${b.overall >= 80 ? 'Running comfortably.' : 'Some pressure this period.'} The score is held back mainly by ${names.join(' and ')}.${b.throttle === 0 ? ' No throttling or undervoltage.' : ''}`
      : 'Everything in range with no meaningful deductions.';
    const st = $r('statThrottle'); st.textContent = b.throttle; st.style.color = b.throttle === 0 ? 'var(--accent-green, #10b981)' : '#ef4444';
    $r('statAlerts').textContent = b.alerts;
    $r('statTemp').textContent = b.peakTemp != null ? `${fix(b.peakTemp)} °C` : '-';
    $r('statStorage').textContent = b.storageUsed != null ? `${b.storageUsed}% used` : '-';
    $r('selDay').textContent = b.legend;
  }
  function renderFactors() {
    const b = buckets[sel], prev = buckets[sel - 1], fg = $r('factors');
    const order = FACTOR_ORDER.filter((n) => b.factorScores[n] != null);
    fg.innerHTML = order.map((name, i) => {
      const sc = b.factorScores[name], wt = (b.fweight[name] || 0) * 100, loss = lossPct(sc, wt);
      const tr = prev && prev.factorScores[name] != null ? Math.round(sc - prev.factorScores[name]) : 0;
      return `<div class="rep-fcard" data-i="${i}">
        <div class="rep-fh"><span class="rep-fname">${esc(name)}${trendArrow(tr)}</span>
          <span class="rep-fh-r"><span class="rep-floss" style="color:${loss > 0 ? '#ef4444' : '#10b981'}">${loss > 0 ? '-' + loss + '%' : '0%'}</span>
            <svg class="rep-chev" viewBox="0 0 24 24"><path d="M6 9l6 6 6-6"/></svg></span></div>
        <div class="rep-fbar"><span style="width:${Math.round(sc)}%;background:${colFor(sc)}"></span></div>
        <div class="rep-fdetail"><span>score ${Math.round(sc)} · weight ${Math.round(wt)}%</span><span>${esc(detailFor(name, b))}</span></div>
      </div>`;
    }).join('') + '<div class="rep-drill" data-rep="drill"></div>';
    fg.querySelectorAll('.rep-fcard').forEach((c) => { c.onclick = () => toggleFactor(+c.dataset.i, c, order); });
  }
  function toggleFactor(i, card, order) {
    const drill = $r('drill'), b = buckets[sel], name = order[i];
    $r('factors').querySelectorAll('.rep-fcard').forEach((c) => c.classList.remove('open'));
    if (openF === i) { openF = -1; drill.classList.remove('show'); return; }
    openF = i; card.classList.add('open');
    const sc = b.factorScores[name], wt = (b.fweight[name] || 0) * 100, loss = lossPct(sc, wt);
    const series = buckets.map((bk) => bk.factorScores[name]).filter((v) => v != null);
    const evts = name === 'Thermal headroom' || name === 'Memory' || name === 'Throttle / undervoltage' || name === 'Alert activity'
      ? (b.feed.filter((e) => e[2].toLowerCase().includes(name.split(' ')[0].toLowerCase())) )
      : [];
    const evtRows = (evts.length ? evts : b.feed.slice(0, 3)).map((e) => `<div class="rep-evt"><span class="rep-dot" style="background:${e[0]}"></span><span class="rep-evt-t">${esc(b.isDay ? (e[1] || '·') : (e[4] || '·'))}</span><span>${esc(e[2])}${e[3] ? ' · ' + esc(e[3]) : ''}</span></div>`).join('') || '<div class="rep-evt"><span class="rep-evt-t">·</span><span>No contributing events this period.</span></div>';
    drill.innerHTML = `
      <h4>${esc(name)} <span class="rep-drill-sub">· score ${Math.round(sc)}/100 · ${loss > 0 ? '-' + loss + '%' : '0%'} off</span></h4>
      <p class="rep-drill-lead">${esc(leadFor(name, b))}</p>
      <div class="rep-dgrid">
        <div><div class="rep-cap">${view === 'daily' ? '30-DAY' : view === 'weekly' ? '12-WEEK' : 'MONTHLY'} HISTORY</div>
          <div class="rep-chart">${axisChart(series.length ? series : [sc], colFor(sc), { w: 560, h: 160, ymin: Math.min(...series, 40), ymax: 100, yTitle: 'score', xticks: xticksFor() })}</div></div>
        <div><div class="rep-cap">CONTRIBUTING EVENTS</div>${evtRows}</div>
      </div>
      <div class="rep-hint"><svg viewBox="0 0 24 24"><path d="M9 18h6M10 22h4M12 2a7 7 0 0 0-4 12.7c.5.4.8 1 .8 1.6V17h6.4v-.7c0-.6.3-1.2.8-1.6A7 7 0 0 0 12 2z"/></svg><span>${esc(FHINT[name] || 'Watch this factor over the coming days.')}</span></div>`;
    drill.classList.add('show'); card.after(drill);
  }
  function renderFeed() {
    const b = buckets[sel], feed = $r('feed'), items = b.feed || [];
    if (!items.length) { feed.innerHTML = '<div class="rep-feed-empty">No notable events in this period.</div>'; return; }
    feed.innerHTML = items.map((e) => {
      const col = e[0], when = b.isDay ? (e[1] || '') : `${e[4] || ''} ${e[1] || ''}`.trim();
      return `<div class="rep-feed-item"><div class="rep-feed-ic" style="background:${col}22;border:1px solid ${col}55">
        <svg viewBox="0 0 24 24" style="stroke:${col};fill:none;stroke-width:2"><path d="${ICONS[col] || ICONS['#00d4ff']}"/></svg></div>
        <div class="rep-feed-it"><div><div class="rep-feed-a">${esc(e[2])}</div><div class="rep-feed-b">${esc(e[3] || '')}</div></div><div class="rep-feed-when">${esc(when)}</div></div></div>`;
    }).join('');
  }
  function renderMetrics() {
    const last30 = allDays.slice(-30);
    const cards = Object.keys(METRIC_META).map((key) => {
      const meta = METRIC_META[key];
      const vals = last30.map((d) => (d.metrics[key] ? d.metrics[key].avg : null)).filter((v) => v != null);
      if (!vals.length) return '';
      const mn = Math.min(...vals), mx = Math.max(...vals), avg = vals.reduce((a, b) => a + b, 0) / vals.length;
      const sorted = [...vals].sort((a, b) => a - b), p95 = sorted[Math.floor(0.95 * (sorted.length - 1))];
      return `<div class="rep-metric"><div class="rep-metric-head"><b>${esc(meta.label)}</b></div>
        <div class="rep-mchart">${axisChart(vals, '#00d4ff', { w: 240, h: 96, pl: 34, ymin: mn, ymax: mx, fmt: (v) => fix(v), xticks: [{ f: 0, l: '30d', a: 'start' }, { f: 1, l: 'now', a: 'end' }], yTitle: meta.unit })}</div>
        <div class="rep-metric-stats"><span>min ${fix(mn)}</span><span>avg ${fix(avg)}</span><span>max ${fix(mx)}</span><span>p95 ${fix(p95)}</span></div></div>`;
    }).join('');
    $r('metrics').innerHTML = cards || '<p class="sess-empty">No metric history yet.</p>';
  }
  function renderAll() { renderTimeline(); renderHero(); renderFactors(); renderFeed(); }

  function buildShell() {
    $r('root').innerHTML = `
      <div class="card"><div class="card-body">
        <div class="rep-hero-head"><h2 data-rep="heroDate"></h2><span class="rep-pill" data-rep="heroPill"></span><span class="rep-delta" data-rep="heroDelta"></span></div>
        <div class="rep-hero"><div class="rep-ringwrap" data-rep="ring"></div>
          <div class="rep-hero-meta"><p class="rep-summary" data-rep="heroSummary"></p>
            <div class="rep-stats">
              <div class="rep-stat"><div class="rep-stat-k">Throttle events</div><div class="rep-stat-v" data-rep="statThrottle"></div></div>
              <div class="rep-stat"><div class="rep-stat-k">Alerts fired</div><div class="rep-stat-v" data-rep="statAlerts"></div></div>
              <div class="rep-stat"><div class="rep-stat-k">Peak temp</div><div class="rep-stat-v" data-rep="statTemp"></div></div>
              <div class="rep-stat"><div class="rep-stat-k">Storage</div><div class="rep-stat-v" data-rep="statStorage"></div></div>
            </div></div></div>
      </div></div>
      <div class="card"><div class="card-body">
        <h4 class="sess-h" data-rep="tlHead"></h4>
        <div class="rep-strip" data-rep="strip"></div>
        <div class="rep-legend"><span>Lower</span><i style="background:#ef4444"></i><i style="background:#eab308"></i><i style="background:#10b981"></i><span>Higher</span><span class="rep-legend-sel">Showing: <b data-rep="selDay"></b></span></div>
      </div></div>
      <div class="card"><div class="card-body"><h4 class="sess-h">Score breakdown - click a factor to dig in</h4><div class="rep-factors" data-rep="factors"></div></div></div>
      <div class="card"><div class="card-body"><h4 class="sess-h">Notable events &amp; peaks</h4><div class="rep-feed" data-rep="feed"></div></div></div>
      <div class="card"><div class="card-body"><h4 class="sess-h">Metric trends · 30 days (daily avg)</h4><div class="rep-metrics" data-rep="metrics"></div></div></div>`;
  }

  async function loadData() {
    let data;
    try { data = await api('/reports/daily?days=90'); } catch { return; }
    const src = (data.days || []).slice().sort((a, b) => (a.day < b.day ? -1 : 1));
    allDays = src.map(normalize);
    if (!allDays.length) {
      $r('root').innerHTML = '<p class="sess-empty">No daily summaries yet. Reports build overnight; click Rebuild now to generate.</p>';
      return;
    }
    const lastFactors = (allDays[allDays.length - 1].factors || []).map((f) => f.name);
    FACTOR_ORDER = lastFactors.length ? lastFactors : ['Thermal headroom', 'Throttle / undervoltage', 'CPU load', 'Memory', 'Storage runway', 'Alert activity'];
    buildShell();
    view = 'daily'; buckets = buildBuckets('daily'); sel = buckets.length - 1; openF = -1;
    renderAll(); renderMetrics();
  }

  return {
    mount(host) {
      hostRef = host;
      const ICO = {
        rebuild: '<path d="M23 4v6h-6M1 20v-6h6"/><path d="M3.51 9a9 9 0 0 1 14.85-3.36L23 10M1 14l4.64 4.36A9 9 0 0 0 20.49 15"/>',
        dl: '<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4M7 10l5 5 5-5M12 15V3"/>',
        print: '<path d="M6 9V2h12v7M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2M6 14h12v8H6z"/>',
      };
      const svg = (p) => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">${p}</svg>`;
      host.innerHTML = `
        <div class="page-lead">${pageHeader('reports', 'Reports')}</div>
        <div class="rep-actions">
          <button class="net-toggle" data-rep="rebuild">${svg(ICO.rebuild)}Rebuild now</button>
          <a class="net-toggle keep-case" href="/api/reports/export.csv?days=90" download>${svg(ICO.dl)}CSV</a>
          <a class="net-toggle keep-case" href="/api/reports/export.json?days=90" download>${svg(ICO.dl)}JSON</a>
          <button class="net-toggle keep-case" data-rep="print">${svg(ICO.print)}PDF (print)</button>
          <div class="rep-tabs" data-rep="tabs">
            <button class="rep-tab active" data-view="daily">Daily</button>
            <button class="rep-tab" data-view="weekly">Weekly</button>
            <button class="rep-tab" data-view="monthly">Monthly</button>
          </div>
        </div>
        <div class="rep-wrap" data-rep="root"><p class="sess-empty">Loading reports...</p></div>`;
      host.querySelectorAll('[data-rep="tabs"] .rep-tab').forEach((b) => {
        b.onclick = () => {
          if (!allDays.length) return;
          host.querySelectorAll('[data-rep="tabs"] .rep-tab').forEach((x) => x.classList.toggle('active', x === b));
          view = b.dataset.view; buckets = buildBuckets(view); sel = buckets.length - 1; openF = -1; renderAll();
        };
      });
      $r('rebuild').onclick = async () => {
        const btn = $r('rebuild'); btn.disabled = true; btn.classList.add('is-busy');
        try { await api('/reports/rebuild', { method: 'POST', body: {} }); toast('success', 'Reports', 'Summaries rebuilt'); await loadData(); }
        catch (e) { toast('error', 'Reports', e.message); }
        finally { const b2 = $r('rebuild'); if (b2) { b2.disabled = false; b2.classList.remove('is-busy'); } }
      };
      $r('print').onclick = () => window.print();
      loadData();
    },
    unmount() { hostRef = null; allDays = []; buckets = []; },
  };
})();

// ---------------------------------------------------------------------------
// Inventory page — packages / services / containers, searchable & paginated
// ---------------------------------------------------------------------------

pageRenderers.inventory = (() => {
  let kind = 'package', q = '', offset = 0, total = 0;
  let fCategory = '', fPriority = '', fSection = '';
  let facetData = null;
  const LIMIT = 50;
  let searchTimer = null;
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const fmtDate = (ts) => ts ? rapisysFmtDate(ts) : '—';
  const fmtSize = (kb) => kb ? (kb >= 1024 ? `${(kb / 1024).toFixed(1)} MB` : `${kb} KB`) : '';

  function statusBadge(kind, status) {
    let cls = 'inv-badge';
    if (kind === 'container') cls += status === 'running' ? ' inv-ok' : ' inv-off';
    else if (kind === 'service') cls += /active\/running|active\/exited/.test(status) ? ' inv-ok' : /failed/.test(status) ? ' inv-err' : ' inv-off';
    else cls += ' inv-neutral';
    return `<span class="${cls}">${esc(status || '')}</span>`;
  }

  async function loadSummary(host) {
    let s;
    try { s = await api('/inventory/summary'); } catch { return; }
    const c = s.counts || {};
    facetData = s.facets || null;
    renderFilters(host);
    const KIND_ICONS = {
      package: '<path d="M16.5 9.4 7.5 4.21M21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16z"/><path d="M3.27 6.96 12 12.01l8.73-5.05M12 22.08V12"/>',
      service: '<path d="M14.7 6.3a1 1 0 0 0 0 1.4l1.6 1.6a1 1 0 0 0 1.4 0l3.77-3.77a6 6 0 0 1-7.94 7.94l-6.91 6.91a2.12 2.12 0 0 1-3-3l6.91-6.91a6 6 0 0 1 7.94-7.94l-3.76 3.76z"/>',
      container: '<rect x="3" y="3" width="18" height="18" rx="2"/><path d="M3 9h18M9 21V9"/>',
      cleanup: '<path d="M3 6h18M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/><path d="M10 11v6M14 11v6"/>',
      history: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
    };
    $('[data-inv=chips]', host).innerHTML = `
      <div class="page-tabs inv-kind-tabs">
        <button class="page-tab ${kind === 'package' ? 'page-tab-active' : ''}" data-inv-kind="package"><svg class="page-tab-ic" viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round">${KIND_ICONS.package}</svg>Packages <span class="inv-tab-count">${c.package || 0}</span></button>
        <button class="page-tab ${kind === 'service' ? 'page-tab-active' : ''}" data-inv-kind="service"><svg class="page-tab-ic" viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round">${KIND_ICONS.service}</svg>Services <span class="inv-tab-count">${c.service || 0}</span></button>
        <button class="page-tab ${kind === 'container' ? 'page-tab-active' : ''}" data-inv-kind="container"><svg class="page-tab-ic" viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round">${KIND_ICONS.container}</svg>Containers <span class="inv-tab-count">${c.container || 0}</span></button>
        <button class="page-tab inv-tab-cleanup ${kind === 'cleanup' ? 'page-tab-active' : ''}" data-inv-kind="cleanup"><svg class="page-tab-ic" viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round">${KIND_ICONS.cleanup}</svg>Recommended to Remove</button>
        <button class="page-tab ${kind === 'history' ? 'page-tab-active' : ''}" data-inv-kind="history"><svg class="page-tab-ic" viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round">${KIND_ICONS.history}</svg>Activity History</button>
      </div>`;
    host.querySelectorAll('[data-inv-kind]').forEach((b) => b.onclick = () => {
      kind = b.dataset.invKind; offset = 0;
      fCategory = fPriority = fSection = '';
      host.querySelectorAll('[data-inv-kind]').forEach((x) => x.classList.toggle('page-tab-active', x === b));
      // cleanup + history tabs have their own views; hide the search/filter chrome
      const special = kind === 'cleanup' || kind === 'history';
      const search = $('[data-inv=search]', host); if (search) search.style.display = special ? 'none' : '';
      if (kind === 'cleanup') { renderFilters(host); loadRecommendations(host); }
      else if (kind === 'history') { renderFilters(host); loadActivityHistory(host); }
      else { renderFilters(host); loadRows(host); }
    });
  }

  async function loadRows(host) {
    let data;
    const params = new URLSearchParams({ kind, q, limit: LIMIT, offset });
    if (fCategory) params.set('category', fCategory);
    if (fPriority) params.set('priority', fPriority);
    if (fSection) params.set('section', fSection);
    try { data = await api(`/inventory?${params}`); } catch { return; }
    total = data.total;
    const rows = data.rows;
    const head = kind === 'package'
      ? '<th>Package</th><th>Description</th><th>Version</th><th>Size</th><th>Installed</th><th>Category</th><th>Priority</th><th>Section</th><th class="inv-actions">Action</th>'
      : kind === 'service'
      ? '<th>Service</th><th>Status</th><th>Description</th><th class="inv-actions">Action</th>'
      : '<th>Container</th><th>Image</th><th>Status</th><th class="inv-actions">Action</th>';

    // Explicit column widths (table-layout:fixed). Description is left to absorb
    // the remaining space ('auto'), the rest are sized to their content so the
    // table fills the container without bloating short columns.
    const cols = kind === 'package'
      ? ['16%', 'auto', '11%', '7%', '8%', '8%', '8%', '9%', '92px']
      : kind === 'service'
      ? ['22%', '12%', 'auto', '92px']
      : ['22%', '28%', 'auto', '92px'];
    const colgroup = `<colgroup>${cols.map((w) => `<col style="width:${w}">`).join('')}</colgroup>`;

    $('[data-inv=table]', host).innerHTML = rows.length ? `
      <div class="up-table-scroll">
      <table class="inv-table inv-table-fixed">
        ${colgroup}
        <thead><tr>${head}</tr></thead>
        <tbody>${rows.map((r) => {
          const trash = '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2"><path d="M3 6h18M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/></svg>';
          const stopIco = '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2"><rect x="6" y="6" width="12" height="12" rx="1"/></svg>';
          if (kind === 'package') {
            const ess = r.meta?.essential || r.meta?.priority === 'required';
            const btn = ess
              ? `<span class="inv-protected" title="Essential/required — protected">protected</span>`
              : `<button class="inv-act inv-act-danger" data-act="pkg-remove" data-name="${esc(r.name)}" title="Uninstall">${trash}</button>`;
            const cap = (v, cls) => v ? `<span class="inv-cap ${cls}">${esc(v)}</span>` : '<span class="inv-dim">—</span>';
            return `<tr><td><b>${esc(r.name)}</b></td><td class="inv-dim inv-desc">${esc(r.meta?.description || '')}</td><td>${esc(r.version)}</td>`
              + `<td class="inv-dim">${fmtSize(r.meta?.sizeKB)}</td><td class="inv-dim">${fmtDate(r.installedAt)}</td>`
              + `<td>${cap(r.category, 'inv-cap-cat')}</td>`
              + `<td>${cap(r.meta?.priority, 'inv-cap-pri')}</td>`
              + `<td>${cap(r.meta?.section, 'inv-cap-sec')}</td>`
              + `<td class="inv-actions">${btn}</td></tr>`;
          }
          if (kind === 'service') {
            const running = /active\/running/.test(r.status);
            const btn = `<button class="inv-act" data-act="svc-toggle" data-name="${esc(r.name)}" data-action="${running ? 'stop' : 'start'}" title="${running ? 'Stop' : 'Start'}">${running ? stopIco : '▶'}</button>`;
            return `<tr><td><b>${esc(r.name)}</b></td><td>${statusBadge('service', r.status)}</td><td class="inv-dim inv-desc">${esc(r.meta?.description || '')}</td><td class="inv-actions">${btn}</td></tr>`;
          }
          const btn = `<button class="inv-act inv-act-danger" data-act="ctr-remove" data-name="${esc(r.name)}" title="Remove container">${trash}</button>`;
          return `<tr><td><b>${esc(r.name)}</b></td><td class="inv-dim">${esc(r.meta?.image || r.source)}</td><td>${statusBadge('container', r.status)}</td><td class="inv-actions">${btn}</td></tr>`;
        }).join('')}</tbody>
      </table></div>` : '<p class="sess-empty">No matches.</p>';

    // action handlers
    host.querySelectorAll('[data-act=pkg-remove]').forEach((b) => b.onclick = () => pkgRemove(host, b.dataset.name, b));
    host.querySelectorAll('[data-act=svc-toggle]').forEach((b) => b.onclick = () => svcToggle(host, b.dataset.name, b.dataset.action));
    host.querySelectorAll('[data-act=ctr-remove]').forEach((b) => b.onclick = () => ctrRemove(host, b.dataset.name));

    const from = total ? offset + 1 : 0, to = Math.min(offset + LIMIT, total);
    const filtering = !!(q || fCategory || fPriority || fSection);
    $('[data-inv=pager]', host).innerHTML = `
      <span class="inv-count">${from}–${to} of ${total}${filtering ? ' <span class="inv-count-filtered">(filtered)</span>' : ''}</span>
      <button class="net-toggle" data-inv=prev ${offset === 0 ? 'disabled' : ''}>Prev</button>
      <button class="net-toggle" data-inv=next ${to >= total ? 'disabled' : ''}>Next</button>`;
    const prev = $('[data-inv=prev]', host), next = $('[data-inv=next]', host);
    if (prev) prev.onclick = () => { offset = Math.max(0, offset - LIMIT); loadRows(host); };
    if (next) next.onclick = () => { offset += LIMIT; loadRows(host); };
  }

  function renderFilters(host) {
    const bar = $('[data-inv=filters]', host);
    if (!bar) return;
    if (kind !== 'package' || !facetData) { bar.innerHTML = ''; return; }

    // Compact, consistent dropdowns for all three facets (enhanceSelects turns
    // them into searchable menus). Active selections appear as removable pills
    // below so what's applied is always visible at a glance.
    const opt = (obj, sel, allLabel) => `<option value="">${allLabel}</option>` +
      Object.entries(obj || {}).sort((a, b) => b[1] - a[1])
        .map(([k, n]) => `<option value="${esc(k)}" ${sel === k ? 'selected' : ''}>${esc(k)} (${n})</option>`).join('');

    const active = [];
    if (fCategory) active.push(['category', 'Category', fCategory]);
    if (fPriority) active.push(['priority', 'Priority', fPriority]);
    if (fSection) active.push(['section', 'Section', fSection]);

    bar.innerHTML = `
      <div class="inv-fbar">
        <span class="inv-filter-label">Refine</span>
        <div class="inv-fselects">
          <select class="inv-filter" data-filter="category" aria-label="Category">${opt(facetData.category, fCategory, 'Category')}</select>
          <select class="inv-filter" data-filter="priority" aria-label="Priority">${opt(facetData.priority, fPriority, 'Priority')}</select>
          <select class="inv-filter" data-filter="section" aria-label="Section">${opt(facetData.section, fSection, 'Section')}</select>
        </div>
      </div>
      ${active.length ? `<div class="inv-pills">
        ${active.map(([f, label, val]) => `<span class="inv-pill" data-pill="${f}"><span class="inv-pill-k">${label}:</span> ${esc(val)} <button class="inv-pill-x" data-pill-rm="${f}" title="Remove ${label} filter">✕</button></span>`).join('')}
        <button class="inv-pill-clear" data-filter="clear">Clear all</button>
      </div>` : ''}`;

    const setFacet = (f, v) => {
      if (f === 'category') fCategory = v; else if (f === 'priority') fPriority = v; else fSection = v;
      offset = 0; renderFilters(host); loadRows(host);
    };
    bar.querySelector('[data-filter=category]').onchange = (e) => setFacet('category', e.target.value);
    bar.querySelector('[data-filter=priority]').onchange = (e) => setFacet('priority', e.target.value);
    bar.querySelector('[data-filter=section]').onchange = (e) => setFacet('section', e.target.value);
    bar.querySelectorAll('[data-pill-rm]').forEach((b) => b.onclick = () => setFacet(b.dataset.pillRm, ''));
    const clr = bar.querySelector('[data-filter=clear]');
    if (clr) clr.onclick = () => { fCategory = fPriority = fSection = ''; offset = 0; renderFilters(host); loadRows(host); };
    enhanceSelects(host);
  }

  // Reload whichever view is active after an action.
  function reloadActive(host) {
    loadSummary(host);
    if (kind === 'cleanup') loadRecommendations(host, { refresh: true });
    else if (kind === 'history') loadActivityHistory(host);
    else loadRows(host);
  }

  const REC_REASON = {
    orphaned: { label: 'Orphaned', cls: 'rec-safe', icon: '🔗' },
    failed: { label: 'Failed', cls: 'rec-review', icon: '✕' },
    inactive: { label: 'Inactive', cls: 'rec-review', icon: '○' },
    stopped: { label: 'Stopped', cls: 'rec-safe', icon: '■' },
    'large-old': { label: 'Large & old', cls: 'rec-review', icon: '◇' },
  };

  let recFilter = 'all';        // 'all' | reason key
  let recSelected = new Set();   // `${kind}:${name}`
  let recData = null;            // last loaded snapshot
  let recBusy = null;            // { first, done:Set } while an analysis streams
  let recES = null;

  // Every visit shows the saved snapshot at once. A fresh analysis (first run,
  // Re-analyze, or after an action) streams in over it: the snapshot stays on
  // screen, dimmed, under a box that ticks off each check as it returns.
  async function loadRecommendations(host, { refresh = false } = {}) {
    const tbl = $('[data-inv=table]', host);
    const pager = $('[data-inv=pager]', host);
    if (pager) pager.innerHTML = '';
    if (!refresh) {
      let snap;
      try { snap = await api('/inventory/recommendations?cachedOnly=1'); }
      catch (e) { if (tbl) tbl.innerHTML = `<p class="sess-empty">Could not analyze: ${esc(e.message)}</p>`; return; }
      if (kind !== 'cleanup') return;
      if (!snap.none) { recData = snap; recSelected = new Set(); renderRecommendations(host); return; }
      recData = null;   // never analyzed on this node
    }
    analyzeStreamed(host);
  }

  const REC_CHECKS = [['packages', 'Installed packages'], ['services', 'Services'], ['containers', 'Containers'], ['orphans', 'Orphaned packages (apt simulation)']];
  function recBoxHtml() {
    const spin = '<span class="up-spinner"></span>';
    return `<div class="ld-status">${spin}<span>${recBusy.first ? 'Analyzing installed software' : 'Re-analyzing installed software'}</span><span class="ld-count">${recBusy.done.size} of ${REC_CHECKS.length} checks</span></div>
      <div class="ld-strip"><div class="rec-progress"><div class="rec-progress-bar"></div></div></div>
      <div class="ld-checks">${REC_CHECKS.map(([id, label]) => recBusy.done.has(id)
        ? `<span class="ld-check done">${CHECK_ICON}${label}</span>` : `<span class="ld-check">${spin}${label}</span>`).join('')}</div>`;
  }

  function analyzeStreamed(host) {
    recES?.close();
    recBusy = { first: !recData, done: new Set() };
    if (kind === 'cleanup') renderRecommendations(host);
    let heard = false;
    const es = new EventSource('/api/inventory/recommendations/stream');
    recES = es;
    const live = () => recES === es && document.body.contains(host);
    const settle = (data) => {
      recBusy = null; if (data) { recData = data; recSelected = new Set(); }
      if (kind === 'cleanup') renderRecommendations(host);
    };
    es.addEventListener('check', (e) => {
      heard = true; if (!live()) return;
      recBusy.done.add(JSON.parse(e.data).id);
      const box = $('[data-rec=box]', host); if (box) box.innerHTML = recBoxHtml();
    });
    es.addEventListener('done', (e) => { es.close(); if (!live()) return; recES = null; settle(JSON.parse(e.data)); });
    es.addEventListener('error', async (e) => {
      es.close(); if (recES !== es) return;
      recES = null;
      let msg = e.data ? JSON.parse(e.data).message : '';
      if (!heard && !msg) {   // node does not stream (an older peer): plain request
        try { const data = await api('/inventory/recommendations?refresh=1'); if (document.body.contains(host)) settle(data); return; }
        catch (err) { msg = err.message; }
      }
      if (!document.body.contains(host)) return;
      if (recData) { settle(null); toast('error', 'Inventory', msg || 'Analysis interrupted'); return; }
      recBusy = null;
      const tbl = $('[data-inv=table]', host);
      if (tbl && kind === 'cleanup') tbl.innerHTML = `<p class="sess-empty">Could not analyze: ${esc(msg || 'connection lost')}</p>`;
    });
  }

  function renderRecommendations(host) {
    const tbl = $('[data-inv=table]', host);
    if (!tbl) return;
    const box = recBusy ? `<div class="ld-box" data-rec="box">${recBoxHtml()}</div>` : '';
    if (!recData) { tbl.innerHTML = box; return; }
    const all = recData.recommendations || [];
    if (!all.length) {
      tbl.innerHTML = `${box}<p class="sess-empty">Nothing to recommend — no orphaned packages, failed services, or stopped containers found.</p>`;
      return;
    }
    // counts per reason for the filter capsules
    const reasonCounts = {};
    all.forEach((r) => { reasonCounts[r.reason] = (reasonCounts[r.reason] || 0) + 1; });
    const REASONS = [
      ['all', 'All', all.length],
      ['orphaned', 'Orphaned', reasonCounts.orphaned || 0],
      ['failed', 'Failed', reasonCounts.failed || 0],
      ['inactive', 'Inactive', reasonCounts.inactive || 0],
      ['stopped', 'Stopped', reasonCounts.stopped || 0],
      ['large-old', 'Large & old', reasonCounts['large-old'] || 0],
    ].filter(([k, , n]) => k === 'all' || n > 0);

    const shown = recFilter === 'all' ? all : all.filter((r) => r.reason === recFilter);

    const stopIco = '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2"><rect x="6" y="6" width="12" height="12" rx="1"/></svg>';
    const trash = '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2"><path d="M3 6h18M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/></svg>';
    const actionBtn = (r) => {
      if (r.kind === 'package') return `<button class="inv-act inv-act-danger" data-rec-act="pkg" data-name="${esc(r.name)}" title="Uninstall ${esc(r.name)}">${trash}</button>`;
      if (r.kind === 'service') return `<button class="inv-act" data-rec-act="svc" data-name="${esc(r.name)}" title="Stop ${esc(r.name)}">${stopIco}</button>`;
      return `<button class="inv-act inv-act-danger" data-rec-act="ctr" data-name="${esc(r.name)}" title="Remove container ${esc(r.name)}">${trash}</button>`;
    };

    const age = !recData.generatedAt ? ''
      : recBusy ? `Showing the snapshot analyzed ${rapisysFmtTime(recData.generatedAt)} until the new one is ready`
        : `analyzed ${rapisysFmtTime(recData.generatedAt)}`;
    const KIND_TITLE = { package: 'Packages', service: 'Services', container: 'Containers' };
    const groups = {};
    shown.forEach((r) => { (groups[r.kind] || (groups[r.kind] = [])).push(r); });

    const sections = Object.entries(groups).map(([k, arr]) => {
      const isPkg = k === 'package';
      const colgroup = isPkg
        ? '<colgroup><col style="width:36px"><col style="width:16%"><col style="width:12%"><col style="width:20%"><col style="width:auto"><col style="width:7%"><col style="width:8%"><col style="width:9%"><col style="width:56px"></colgroup>'
        : '<colgroup><col style="width:36px"><col style="width:20%"><col style="width:13%"><col style="width:24%"><col style="width:auto"><col style="width:56px"></colgroup>';
      const headRow = isPkg
        ? '<th></th><th>Name</th><th>Reason</th><th>Why</th><th>Description</th><th>Size</th><th>Installed</th><th>Category</th><th></th>'
        : '<th></th><th>Name</th><th>Reason</th><th>Why</th><th>Description</th><th></th>';
      return `
      <h4 class="sess-h" style="margin-top:18px">${KIND_TITLE[k] || k} <span class="inv-tab-count">${arr.length}</span></h4>
      <div class="up-table-scroll"><table class="inv-table inv-table-fixed">
        ${colgroup}
        <thead><tr>${headRow}</tr></thead>
        <tbody>${arr.map((r) => {
          const meta = REC_REASON[r.reason] || { label: r.reason, cls: 'rec-review' };
          const key = `${r.kind}:${r.name}`;
          const cap = (v, cls) => v ? `<span class="inv-cap ${cls}">${esc(v)}</span>` : '<span class="inv-dim">—</span>';
          const desc = r.description
            ? `<td class="inv-dim inv-desc" title="${esc(r.description)}">${esc(r.description)}</td>`
            : '<td class="inv-dim">—</td>';
          const extra = isPkg
            ? desc
              + `<td class="inv-dim">${fmtSize(r.sizeKB || r.meta?.sizeKB)}</td>`
              + `<td class="inv-dim">${fmtDate(r.installedAt)}</td>`
              + `<td>${cap(r.category, 'inv-cap-cat')}</td>`
            : desc;
          return `<tr>
            <td><input type="checkbox" class="rec-cb" data-rec-key="${esc(key)}" ${recSelected.has(key) ? 'checked' : ''}></td>
            <td><b>${esc(r.name)}</b>${isPkg && r.version ? ` <span class="inv-dim">${esc(r.version)}</span>` : ''}</td>
            <td><span class="rec-badge ${meta.cls}">${esc(meta.label)}</span></td>
            <td class="inv-dim inv-desc">${esc(r.detail || '')}</td>
            ${extra}
            <td class="inv-actions">${actionBtn(r)}</td>
          </tr>`;
        }).join('')}</tbody>
      </table></div>`;
    }).join('');

    tbl.innerHTML = `${box}
      <div class="rec-toolbar">
        <div class="rec-filters">
          ${REASONS.map(([k, label, n]) => `<button class="rec-fchip ${recFilter === k ? 'active' : ''}" data-rec-filter="${k}">${label} <b>${n}</b></button>`).join('')}
        </div>
        <div class="rec-bulk">
          <span class="rec-age">${age}</span>
          <button class="net-toggle" data-rec="reanalyze" ${recBusy ? 'disabled' : ''}>↻ Re-analyze</button>
          <button class="set-btn set-btn-danger" data-rec="removesel" disabled>Remove selected <span data-rec="selcount">(0)</span></button>
        </div>
      </div>
      <p class="up-sec-hint">Observations, not certainties — RaPiSys can't judge intent. "Orphaned"/"Stopped" are generally safe; "Failed"/"Inactive"/"Large &amp; old" deserve a look. Each removal still confirms and shows the dependency cascade.</p>
      <div class="${recBusy ? 'ld-dim' : ''}">${sections || '<p class="sess-empty">No items match this filter.</p>'}</div>`;

    // filter capsules
    host.querySelectorAll('[data-rec-filter]').forEach((b) => b.onclick = () => { recFilter = b.dataset.recFilter; renderRecommendations(host); });
    // re-analyze (force fresh)
    const reBtn = $('[data-rec=reanalyze]', host);
    if (reBtn) reBtn.onclick = () => loadRecommendations(host, { refresh: true });
    // row checkboxes
    const updateSelCount = () => {
      const n = recSelected.size;
      const btn = $('[data-rec=removesel]', host), cnt = $('[data-rec=selcount]', host);
      if (cnt) cnt.textContent = `(${n})`;
      if (btn) btn.disabled = n === 0;
    };
    host.querySelectorAll('.rec-cb').forEach((cb) => cb.onchange = () => {
      if (cb.checked) recSelected.add(cb.dataset.recKey); else recSelected.delete(cb.dataset.recKey);
      updateSelCount();
    });
    updateSelCount();
    // bulk remove
    const rmBtn = $('[data-rec=removesel]', host);
    if (rmBtn) rmBtn.onclick = () => removeSelectedRecs(host);
    // per-row actions
    host.querySelectorAll('[data-rec-act=pkg]').forEach((b) => b.onclick = () => pkgRemove(host, b.dataset.name, b));
    host.querySelectorAll('[data-rec-act=svc]').forEach((b) => b.onclick = () => svcToggle(host, b.dataset.name, 'stop'));
    host.querySelectorAll('[data-rec-act=ctr]').forEach((b) => b.onclick = () => ctrRemove(host, b.dataset.name));
  }

  // Remove all checked items in sequence, with one upfront confirmation.
  async function removeSelectedRecs(host) {
    const keys = [...recSelected];
    if (!keys.length) return;
    const items = keys.map((k) => { const i = k.indexOf(':'); return { kind: k.slice(0, i), name: k.slice(i + 1) }; });
    const byKind = { package: [], service: [], container: [] };
    items.forEach((it) => { (byKind[it.kind] || (byKind[it.kind] = [])).push(it.name); });
    const lines = [];
    if (byKind.package.length) lines.push(`Uninstall ${byKind.package.length} package(s): <span class="inv-cascade">${byKind.package.map(esc).join(', ')}</span>`);
    if (byKind.service.length) lines.push(`Stop ${byKind.service.length} service(s): <span class="inv-cascade">${byKind.service.map(esc).join(', ')}</span>`);
    if (byKind.container.length) lines.push(`Remove ${byKind.container.length} container(s): <span class="inv-cascade">${byKind.container.map(esc).join(', ')}</span>`);
    const ok = await rapisysConfirm(`Remove ${keys.length} selected item(s)?<br><br>${lines.join('<br>')}<br><br>Each is processed in turn; protected items are refused automatically.`,
      { danger: true, confirmLabel: `Remove ${keys.length}`, html: true });
    if (!ok) return;
    const prog = removalOverlay(`Removing ${keys.length} item(s)`);
    let done = 0, failed = 0;
    const failures = [];
    for (let i = 0; i < items.length; i++) {
      const it = items[i];
      const verb = it.kind === 'package' ? 'Uninstalling' : it.kind === 'service' ? 'Stopping' : 'Removing';
      prog.setStatus(`(${i + 1}/${items.length}) ${verb} ${it.name}…`);
      prog.step(`(${i + 1}/${items.length}) ${verb} ${it.name}`, it.kind === 'package' ? `apt-get remove -y ${it.name}` : null);
      try {
        if (it.kind === 'package') {
          await new Promise((resolve, reject) => {
            streamRemoval(`/inventory/package/remove/stream?name=${encodeURIComponent(it.name)}&confirm=${encodeURIComponent(it.name)}`,
              { appendLog: prog.appendLog, setStatus: () => {}, finish: () => {} },
              { onDone: (out) => (out?.ok === false ? reject(new Error('apt failed')) : resolve()), onError: (m) => reject(new Error(m)) });
          });
        } else if (it.kind === 'service') {
          await api('/inventory/service/control', { method: 'POST', body: { name: it.name, action: 'stop' } });
          prog.note(`✓ stopped ${it.name}`, 'ok');
        } else {
          await api('/inventory/container/remove', { method: 'POST', body: { name: it.name } });
          prog.note(`✓ removed container ${it.name}`, 'ok');
        }
        done++;
      } catch (e) { failed++; failures.push(`${it.name}: ${e.message}`); prog.note(`✗ ${it.name}: ${e.message}`, 'err'); }
    }
    prog.finish({
      ok: failed === 0,
      message: `${done} removed${failed ? `, ${failed} failed/skipped` : ''}.`,
      detail: failures.length ? `<span class="inv-dim">Skipped/failed:</span><br><span class="inv-cascade">${failures.map(esc).join('<br>')}</span>` : null,
      onClose: () => { loadSummary(host); loadRecommendations(host, { refresh: true }); },
    });
  }

  // A progress overlay for removal/stop operations: spinner + animated bar +
  // status, an expandable shell-style log (term-log.js, same as Updates), then
  // a completion state with a persistent close button. `cmd` is the prompt of
  // a single-command run; a batch calls step() per item instead.
  // Returns { setStatus, appendLog, step, note, finish }.
  function removalOverlay(title, cmd = '') {
    const ov = el('div', 'wizard-overlay up-install-overlay');
    ov.innerHTML = `
      <div class="up-install-card" role="dialog" aria-modal="true">
        <div class="up-install-head">
          <div class="up-install-title"><span class="up-spinner" data-rmo="spin"></span><b data-rmo="title">${esc(title)}</b></div>
          <button class="up-install-close" data-rmo="close" hidden title="Close">✕</button>
        </div>
        <div class="up-install-bar"><div class="up-install-bar-fill" data-rmo="bar"></div></div>
        <div class="up-install-status" data-rmo="status">Starting…</div>
        <button class="up-install-toggle" data-rmo="toggle">▸ Show details</button>
        <div class="up-install-log" data-rmo="log" hidden></div>
        <div class="up-install-result" data-rmo="result" hidden></div>
      </div>`;
    document.body.appendChild(ov);
    const q = (s) => ov.querySelector(`[data-rmo=${s}]`);
    const bar = q('bar'), status = q('status'), result = q('result'), closeBtn = q('close'), spin = q('spin'), titleEl = q('title');
    const toggle = q('toggle'), logEl = q('log');
    const term = createTermLog({ host: document.getElementById('hostname')?.textContent || currentNode()?.name || 'pi', cmd });
    logEl.appendChild(term.el);
    let pct = 8; bar.style.width = pct + '%';
    const tick = setInterval(() => { pct = Math.min(90, pct + 4); bar.style.width = pct + '%'; }, 350);
    let finished = false, closeCb = null;
    const close = () => { if (closeCb) closeCb(); ov.remove(); };
    closeBtn.onclick = close;
    // expand/collapse the live log
    toggle.onclick = () => {
      const show = logEl.hasAttribute('hidden');
      if (show) { logEl.removeAttribute('hidden'); toggle.textContent = '▾ Hide details'; }
      else { logEl.setAttribute('hidden', ''); toggle.textContent = '▸ Show details'; }
    };
    // only allow click-outside to dismiss once finished
    ov.addEventListener('click', (e) => { if (e.target === ov && finished) close(); });
    return {
      setStatus: (t) => { status.textContent = t; },
      appendLog: (line) => term.line(line),
      step: (text, c) => term.step(text, c),
      note: (text, kind) => term.note(text, kind),
      finish: ({ ok, message, detail, onClose }) => {
        clearInterval(tick); finished = true; closeCb = onClose;
        term.exit(ok ? 0 : 1);
        bar.style.width = '100%';
        bar.classList.add(ok ? 'up-install-bar-ok' : 'up-install-bar-err');
        spin.remove();
        titleEl.innerHTML = (ok ? '✓ ' : '✕ ') + esc(titleEl.textContent);
        status.textContent = message || (ok ? 'Done.' : 'Failed.');
        if (detail) { result.hidden = false; result.innerHTML = detail; }
        closeBtn.hidden = false;   // persistent close button after completion
      },
    };
  }

  async function pkgRemove(host, name, btn) {
    // Computing the cascade (apt-get -s remove) takes a moment — show a
    // spinner on the button so the click feels responsive, not frozen.
    const original = btn ? btn.innerHTML : null;
    if (btn) { btn.disabled = true; btn.classList.add('inv-act-busy'); btn.innerHTML = '<span class="inv-spinner"></span>'; }
    const restore = () => { if (btn) { btn.disabled = false; btn.classList.remove('inv-act-busy'); btn.innerHTML = original; } };
    // simulate first to show the full cascade
    let sim;
    try { sim = await api('/inventory/package/simulate', { method: 'POST', body: { name } }); }
    catch (e) { toast('error', 'Inventory', e.message); restore(); return; }
    restore();
    if (!sim.allowed) { toast('error', 'Cannot remove', sim.reason || 'protected'); return; }
    const others = (sim.removed || []).filter((p) => p !== name);
    const msg = `Uninstall <b>${esc(name)}</b>?`
      + (others.length ? `<br><br>This will also remove ${others.length} dependent package(s):<br><span class="inv-cascade">${others.map(esc).join(', ')}</span>` : '<br><br>No other packages are affected.');
    if (!await rapisysConfirm(msg, { danger: true, confirmLabel: `Uninstall ${others.length ? `(${others.length + 1})` : ''}`.trim(), html: true })) return;
    // progress overlay during the apt operation (can take many seconds)
    const prog = removalOverlay(`Uninstalling ${name}`, `apt-get remove -y ${name}`);
    prog.setStatus(others.length ? `Removing ${name} and ${others.length} dependent package(s)…` : `Removing ${name}…`);
    await streamRemoval(`/inventory/package/remove/stream?name=${encodeURIComponent(name)}&confirm=${encodeURIComponent(name)}`, prog, {
      onDone: (out) => {
        const removedList = out?.removed && out.removed.length ? out.removed : [name];
        prog.finish({ ok: out?.ok !== false, message: `${removedList.length} package(s) removed.`,
          detail: `<span class="inv-dim">Removed:</span> <span class="inv-cascade">${removedList.map(esc).join(', ')}</span>`,
          onClose: () => reloadActive(host) });
      },
      onError: (msg) => prog.finish({ ok: false, message: msg, onClose: () => reloadActive(host) }),
    });
  }

  // Drive a removal SSE stream into a progress overlay (progress→log, done, failed).
  function streamRemoval(url, prog, { onDone, onError }) {
    return new Promise((resolve) => {
      let settled = false;
      const finish = (fn, arg) => { if (settled) return; settled = true; es.close(); fn(arg); resolve(); };
      const es = new EventSource(API + url);
      es.addEventListener('progress', (e) => { try { const d = JSON.parse(e.data); if (d.line != null) prog.appendLog(d.line); } catch { /* */ } });
      es.addEventListener('done', (e) => { let out = {}; try { out = JSON.parse(e.data); } catch { /* */ } finish(onDone, out); });
      // explicit server-sent failure (guard refusal, apt error) carries a message
      es.addEventListener('failed', (e) => { let msg = 'Removal failed'; try { msg = JSON.parse(e.data).message || msg; } catch { /* */ } finish(onError, msg); });
      // native error = transport/connection problem (only meaningful if not settled)
      es.addEventListener('error', () => {
        if (settled) return;
        if (es.readyState === EventSource.CLOSED) finish(onError, 'Connection to server lost during removal');
      });
    });
  }
  async function svcToggle(host, name, action) {
    if (!await rapisysConfirm(`${action === 'stop' ? 'Stop' : 'Start'} service <b>${esc(name)}</b>?`, { confirmLabel: action === 'stop' ? 'Stop' : 'Start', html: true, danger: action === 'stop' })) return;
    try { await api('/inventory/service/control', { method: 'POST', body: { name, action } }); toast('success', 'Service', `${name} ${action}ed`); setTimeout(() => reloadActive(host), 800); }
    catch (e) { toast('error', 'Service', e.message); }
  }
  async function ctrRemove(host, name) {
    if (!await rapisysConfirm(`Stop and remove container <b>${esc(name)}</b>?`, { danger: true, confirmLabel: 'Remove', html: true })) return;
    try { await api('/inventory/container/remove', { method: 'POST', body: { name } }); toast('success', 'Container', `${name} removed`); reloadActive(host); }
    catch (e) { toast('error', 'Container', e.message); }
  }

  // Install/reinstall a package via the streamed install endpoint, with the same
  // progress overlay used for removal.
  async function pkgInstall(host, name) {
    if (!await rapisysConfirm(`Install <b>${esc(name)}</b>?<br><br>apt will fetch it and any dependencies it needs.`, { confirmLabel: 'Install', html: true })) return;
    const prog = removalOverlay(`Installing ${name}`, `apt-get install -y ${name}`);
    prog.setStatus(`Installing ${name}…`);
    await streamRemoval(`/inventory/package/install/stream?name=${encodeURIComponent(name)}`, prog, {
      onDone: (out) => prog.finish({ ok: out?.ok !== false, message: out?.ok === false ? 'Install failed.' : `${name} installed.`,
        onClose: () => reloadActive(host) }),
      onError: (msg) => prog.finish({ ok: false, message: msg, onClose: () => reloadActive(host) }),
    });
  }

  // Map a recorded action to its reverse action + display metadata.
  const HIST_ACTION = {
    install: { label: 'Installed', cls: 'hist-add', reverse: 'uninstall' },
    uninstall: { label: 'Uninstalled', cls: 'hist-rem', reverse: 'install' },
    start: { label: 'Started', cls: 'hist-add', reverse: 'stop' },
    stop: { label: 'Stopped', cls: 'hist-rem', reverse: 'start' },
    remove: { label: 'Removed', cls: 'hist-rem', reverse: null },   // containers: not reversible from here
  };

  async function loadActivityHistory(host) {
    const tbl = $('[data-inv=table]', host);
    const pager = $('[data-inv=pager]', host);
    if (pager) pager.innerHTML = '';
    if (tbl) tbl.innerHTML = '<p class="sess-empty">Loading…</p>';
    let data;
    try { data = await api('/inventory/history'); }
    catch (e) { if (tbl) tbl.innerHTML = `<p class="sess-empty">Could not load history: ${esc(e.message)}</p>`; return; }
    const rows = data.history || [];
    if (!rows.length) {
      if (tbl) tbl.innerHTML = '<p class="sess-empty">No activity yet. Installs and removals you perform here will be recorded.</p>';
      return;
    }
    // reverse-action icons
    const reinstallIco = '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 12a9 9 0 1 0 3-6.7L3 8"/><path d="M3 3v5h5"/></svg>';
    const trash = '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2"><path d="M3 6h18M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/></svg>';
    const stopIco = '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2"><rect x="6" y="6" width="12" height="12" rx="1"/></svg>';
    const startIco = '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"><path d="M7 4v16l13-8z"/></svg>';

    // a reverse-action button appropriate to the recorded action
    const reverseBtn = (r) => {
      const meta = HIST_ACTION[r.action]; if (!meta || !meta.reverse) return '';
      if (r.kind === 'package') {
        return meta.reverse === 'install'
          ? `<button class="inv-act hist-revertch" data-hist="reinstall" data-name="${esc(r.name)}" title="Reinstall ${esc(r.name)}">${reinstallIco}</button>`
          : `<button class="inv-act inv-act-danger" data-hist="uninstall" data-name="${esc(r.name)}" title="Uninstall ${esc(r.name)}">${trash}</button>`;
      }
      if (r.kind === 'service') {
        return meta.reverse === 'start'
          ? `<button class="inv-act" data-hist="svc-start" data-name="${esc(r.name)}" title="Start ${esc(r.name)}">${startIco}</button>`
          : `<button class="inv-act" data-hist="svc-stop" data-name="${esc(r.name)}" title="Stop ${esc(r.name)}">${stopIco}</button>`;
      }
      return '';
    };

    const kindLabel = { package: 'Package', service: 'Service', container: 'Container' };
    if (tbl) tbl.innerHTML = `
      <p class="up-sec-hint">Install and removal activity performed from the dashboard. Use the action icon to reverse an entry — reinstall something you uninstalled, or uninstall something you installed.</p>
      <div class="up-table-scroll"><table class="inv-table inv-table-fixed">
        <colgroup><col style="width:21%"><col style="width:auto"><col style="width:13%"><col style="width:11%"><col style="width:11%"><col style="width:64px"></colgroup>
        <thead><tr><th>When</th><th>Name</th><th>Type</th><th>Action</th><th>Result</th><th></th></tr></thead>
        <tbody>${rows.map((r) => {
          const meta = HIST_ACTION[r.action] || { label: r.action, cls: '' };
          const failed = r.result && r.result !== 'ok';
          return `<tr>
            <td class="inv-dim">${esc(rapisysFmtTime(r.ts))}</td>
            <td><b>${esc(r.name)}</b>${r.detail ? ` <span class="inv-dim">${esc(r.detail)}</span>` : ''}</td>
            <td class="inv-dim">${kindLabel[r.kind] || r.kind}</td>
            <td><span class="hist-badge ${meta.cls}">${esc(meta.label)}</span></td>
            <td>${failed ? '<span class="hist-badge hist-fail">failed</span>' : '<span class="inv-dim">ok</span>'}</td>
            <td class="inv-actions">${failed ? '' : reverseBtn(r)}</td>
          </tr>`;
        }).join('')}</tbody>
      </table></div>`;

    host.querySelectorAll('[data-hist=reinstall]').forEach((b) => b.onclick = () => pkgInstall(host, b.dataset.name));
    host.querySelectorAll('[data-hist=uninstall]').forEach((b) => b.onclick = () => pkgRemove(host, b.dataset.name, b));
    host.querySelectorAll('[data-hist=svc-start]').forEach((b) => b.onclick = () => svcToggle(host, b.dataset.name, 'start'));
    host.querySelectorAll('[data-hist=svc-stop]').forEach((b) => b.onclick = () => svcToggle(host, b.dataset.name, 'stop'));
  }

  return {
    mount(host) {
      host.innerHTML = `
      <div class="page-lead">${pageHeader('inventory', 'Inventory')}</div>
      <div class="rapisys-grid">
        <div class="card sess-span">
          <div class="card-header">
            <div class="card-icon"><svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2"><path d="M21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16z"/><path d="M3.27 6.96 12 12.01l8.73-5.05M12 22.08V12"/></svg></div>
            <span class="card-title">Software Inventory</span>
            <button class="net-toggle" data-inv="sync" style="margin-left:auto">Re-sync</button>
          </div>
          <div class="card-body">
            <div class="inv-chips" data-inv="chips"></div>
            <input class="inv-search" data-inv="search" placeholder="Search by name or description…" autocomplete="off">
            <div class="inv-filters" data-inv="filters"></div>
            <div data-inv="table"></div>
            <div class="inv-pager" data-inv="pager"></div>
          </div>
        </div>
      </div>`;
      $('[data-inv=search]', host).addEventListener('input', (e) => {
        q = e.target.value.trim(); offset = 0;
        clearTimeout(searchTimer); searchTimer = setTimeout(() => loadRows(host), 250);
      });
      $('[data-inv=sync]', host).onclick = async () => {
        const b = $('[data-inv=sync]', host); b.textContent = 'Syncing…'; b.disabled = true;
        try { await api('/inventory/sync', { method: 'POST', body: {} }); toast('success', 'Inventory', 'Re-synced'); loadSummary(host); loadRows(host); }
        catch (e) { toast('error', 'Inventory', e.message); }
        finally { b.textContent = 'Re-sync'; b.disabled = false; }
      };
      loadSummary(host); loadRows(host);
    },
    unmount() { clearTimeout(searchTimer); recES?.close(); recES = null; recBusy = null; },
  };
})();

// ---------------------------------------------------------------------------
// Updates page (F8) — apt + firmware updates with live progress & history
// ---------------------------------------------------------------------------

// ===========================================================================
// Disk Management (F-disk) — detect & reclaim stale / temp / unneeded files.
// Reads /api/disk/{usage,scan,schedule}; cleans via /api/disk/clean/stream (SSE).
// The UI only ever sends category IDs — never paths. Purge-all requires a typed
// PURGE confirmation; the agent re-checks it. Purge never includes old user
// files or a blocked category.
// ===========================================================================
pageRenderers.disk = (() => {
  const LOCK_ICON = '<svg viewBox="0 0 24 24" width="11" height="11" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><rect x="4" y="11" width="16" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/></svg>';
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const fmtB = (b) => { b = Number(b) || 0; if (b >= 1073741824) return `${(b / 1073741824).toFixed(2)} GB`; if (b >= 1048576) return `${(b / 1048576).toFixed(1)} MB`; if (b >= 1024) return `${(b / 1024).toFixed(0)} KB`; return `${b} B`; };
  const BROOM = '<svg viewBox="0 0 24 24" width="15" height="15" aria-hidden="true"><path fill="currentColor" d="M19.0,2.0 L18.7,2.0 L18.1,2.4 L14.1,9.2 L13.8,9.1 L12.7,9.2 L11.7,9.8 L10.6,10.9 L10.0,11.8 L8.3,13.5 L7.5,14.1 L5.9,14.6 L4.5,14.8 L4.2,15.0 L4.3,15.9 L5.2,16.9 L6.0,16.9 L7.0,16.6 L7.2,16.8 L6.2,17.7 L6.8,18.3 L8.7,19.6 L9.7,18.7 L10.7,17.5 L10.9,17.7 L10.2,20.4 L13.1,21.6 L13.1,20.0 L13.3,19.9 L14.1,21.9 L15.5,21.9 L15.8,21.4 L15.0,19.0 L15.0,17.0 L16.4,12.8 L16.4,11.4 L15.7,9.9 L19.7,3.1 L19.7,2.6 Z"/></svg>';

  let catsData = [];
  let selected = new Set();
  let journalTargetMB = 200;
  let schedule = null;
  // Scan state. The last saved scan shows at once; a fresh one streams in
  // over it. rowState: id -> 'pending' (old value, re-checking), 'fresh'
  // (updated this scan) or 'skel' (first scan ever, nothing to show yet).
  let scanning = false, scanStep = null, scannedAt = null, scanES = null;
  const rowState = new Map();
  // Scan order, for placeholder rows on a first scan (mirrors the agent's DISK_SCAN_STEPS).
  const SCAN_STEPS = [['apt-cache', 'APT package cache'], ['journal', 'Systemd journal'], ['logs-rotated', 'Rotated & compressed logs'],
    ['tmp-stale', 'Stale temp files'], ['apt-autoremove', 'Orphaned packages'], ['docker-prune', 'Docker dangling & build cache'],
    ['crash-dumps', 'Crash & core dumps'], ['user-cache', 'Trash & thumbnail cache'], ['user-old-files', 'Old user files']];
  const SPIN = '<span class="up-spinner"></span>';
  const ago = (ts) => { const m = Math.round((Date.now() - ts) / 60000);
    return m < 1 ? 'just now' : m < 60 ? `${m} min ago` : m < 1440 ? `${Math.round(m / 60)} h ago` : rapisysFmtTime(ts, { dateOnly: true }); };

  // ---- modal shell (mirrors the app's wizard/ts-modal dialog) ----
  function openModal(title, innerHtml, onClose) {
    const ov = el('div', 'wizard-overlay dk-modal-overlay');
    ov.innerHTML = `<div class="wizard card dk-modal">
        <div class="up-cl-head"><div><b>${esc(title)}</b></div><button class="up-link" data-dk="close">close ✕</button></div>
        <div class="dk-modal-body">${innerHtml}</div>
      </div>`;
    document.body.appendChild(ov);
    const body = ov.querySelector('.dk-modal-body');
    const close = () => { ov.remove(); onClose?.(); };
    ov.querySelector('[data-dk=close]').onclick = close;
    ov.addEventListener('click', (e) => { if (e.target === ov) close(); });
    ov.addEventListener('keydown', (e) => { if (e.key === 'Escape') close(); });
    return { ov, body, close };
  }

  function reclaimable() {
    return catsData.filter((c) => selected.has(c.id)).reduce((a, c) => a + (c.bytes || 0), 0);
  }

  // ---- detail modal: what exactly gets deleted ----
  function openDetail(c) {
    const all = c.sample || [];
    const rowH = (f) => `<div class="dk-fr"><span class="dk-fp"><span class="dk-fpath">${esc(f.path)}</span>${f.desc ? `<small class="dk-fd">${esc(f.desc)}</small>` : ''}</span><span class="dk-fs">${fmtB(f.bytes)}</span></div>`;
    const head = all.slice(0, 5).map(rowH).join('');
    const rest = all.slice(5).map(rowH).join('');
    const moreBtn = all.length > 5 ? `<button class="dk-morebtn" data-dk="more"><svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M6 9l6 6 6-6"/></svg><span>Show ${all.length - 5} more…</span></button>` : '';
    const notShown = (c.count && c.count > all.length) ? `<div class="dk-more">+ ${c.count - all.length} more not listed</div>` : '';
    const m = openModal(c.name, `
      <p class="dk-why">${esc(c.why || '')}</p>
      <div class="dk-cmd">$ ${esc(c.cmd || '')}</div>
      <div class="dk-flist">
        <div class="dk-fscroll">${head || '<div class="dk-more">Nothing to remove right now.</div>'}<div class="dk-rest" hidden>${rest}</div></div>
        ${moreBtn}${notShown}
      </div>
      <div class="dk-mtot"><span>Total reclaimable</span><b>${fmtB(c.bytes)}</b></div>
      <div class="set-actions dk-mact">
        <button class="set-btn set-btn-clean" data-dk="cleanone">${BROOM}<span>Clean</span></button>
        <button class="set-btn set-btn-cancel" data-dk="cancel">${CANCEL_ICON}<span>Close</span></button>
      </div>`);
    const moreEl = m.body.querySelector('[data-dk=more]');
    if (moreEl) moreEl.onclick = () => { m.body.querySelector('.dk-rest').hidden = false; moreEl.remove(); };
    m.body.querySelector('[data-dk=cancel]').onclick = m.close;
    m.body.querySelector('[data-dk=cleanone]').onclick = () => { m.close(); runClean([c.id], { purgeAll: false }); };
  }

  // ---- streamed clean / purge ----
  function runClean(categories, { purgeAll = false, confirm = '' } = {}) {
    const m = openModal(purgeAll ? 'Purge all' : 'Clean', `
      <p class="dk-why">${purgeAll ? 'Purging the scanned, allow-listed categories.' : 'Cleaning the selected categories.'} Output streams below.</p>
      <div class="dk-term" data-dk="log"></div>
      <div class="set-actions dk-mact" data-dk="foot"></div>`);
    // Shell-style log (term-log.js): the agent's "› …" lines become step markers.
    const term = createTermLog({ host: document.getElementById('hostname')?.textContent || currentNode()?.name || 'pi' });
    m.body.querySelector('[data-dk=log]').appendChild(term.el);
    const foot = m.body.querySelector('[data-dk=foot]');
    const append = (t) => term.line(t);
    const params = new URLSearchParams({ categories: categories.join(','), journalTargetMB });
    if (purgeAll) { params.set('purgeAll', '1'); params.set('confirm', confirm); }
    const es = new EventSource(`/api/disk/clean/stream?${params}`);
    es.addEventListener('progress', (e) => { try { append(JSON.parse(e.data).line); } catch { /* */ } });
    es.addEventListener('done', (e) => {
      es.close();
      let d = {}; try { d = JSON.parse(e.data); } catch { /* */ }
      const failed = d.failed || [];
      const freed = fmtB(d.reclaimedBytes || 0);
      // The agent already logged each category's result and the total; the
      // footer pill carries the summary.
      term.exit(failed.length ? 1 : 0);
      const pill = failed.length
        ? `<span class="dk-warnpill">${WARN_ICON}<span>${failed.length} failed · ${freed} freed</span></span>`
        : `<span class="dk-okpill">${CHECK_ICON}<span>Done · ${freed} freed</span></span>`;
      foot.innerHTML = `${pill}<button class="set-btn set-btn-cancel" data-dk="cancel">${CANCEL_ICON}<span>Close</span></button>`;
      foot.querySelector('[data-dk=cancel]').onclick = () => { m.close(); refresh(); };
      if (failed.length) toast('warning', 'Disk', `${failed.length} failed (${failed.map((f) => f.id).join(', ')}), reclaimed ${freed}`);
      else toast('success', 'Disk', `Reclaimed ${freed}`);
    });
    es.addEventListener('error', (e) => {
      es.close();
      let msg = 'Cleanup failed'; try { msg = JSON.parse(e.data).message || msg; } catch { /* */ }
      term.note(`✗ ${msg}`, 'err');
      term.exit(1);
      foot.innerHTML = `<button class="set-btn set-btn-cancel" data-dk="cancel">${CANCEL_ICON}<span>Close</span></button>`;
      foot.querySelector('[data-dk=cancel]').onclick = m.close;
    });
  }

  // ---- purge-all confirmation (type PURGE) ----
  const purgeable = (c) => c.id !== 'user-old-files' && !c.blocked;
  function openPurge() {
    const runs = catsData.filter(purgeable);
    if (!runs.length) return toast('error', 'Disk', 'Nothing to purge');
    const skipped = catsData.filter((c) => !purgeable(c));
    const skipTxt = skipped.length
      ? `Not included: ${skipped.map((c) => `<b>${esc(c.name)}</b> (${c.blocked ? 'blocked' : 'your own files, clean them on their own'})`).join(', ')}. `
      : '';
    const m = openModal('Purge all', `
      <p class="dk-why">Runs every category below, selected or not. Type <b>PURGE</b> to confirm.</p>
      <div class="dk-plist">${runs.map((c) => `<div class="dk-prow"><span>${esc(c.name)}</span><span>${fmtB(c.bytes)}</span></div>`).join('')}</div>
      <p class="dk-pskip">${skipTxt}Databases, NAS data and named Docker volumes are never touched.</p>
      <input type="text" class="dk-purge-in" data-dk="confirm" placeholder="PURGE" autocomplete="off">
      <div class="dk-mtot"><span>Up to</span><b>${fmtB(runs.reduce((a, c) => a + (c.bytes || 0), 0))}</b></div>
      <div class="set-actions dk-mact">
        <button class="set-btn dk-danger" data-dk="go" disabled>${TRASH_ICON}<span>Purge all</span></button>
        <button class="set-btn set-btn-cancel" data-dk="cancel">${CANCEL_ICON}<span>Cancel</span></button>
      </div>`);
    const input = m.body.querySelector('[data-dk=confirm]');
    const go = m.body.querySelector('[data-dk=go]');
    input.oninput = () => { go.disabled = input.value !== 'PURGE'; };
    input.focus();
    go.onclick = () => { m.close(); runClean(runs.map((c) => c.id), { purgeAll: true, confirm: 'PURGE' }); };
    m.body.querySelector('[data-dk=cancel]').onclick = m.close;
  }

  // ---- schedule edit modal ----
  function openSchedule() {
    const s = schedule || {};
    const dow = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
    const seg = (name, opts, val) => `<div class="dk-seg" data-seg="${name}">${opts.map((o) => `<button data-val="${o.v}" class="${String(o.v) === String(val) ? 'act' : ''}">${o.l}</button>`).join('')}</div>`;
    const catRows = catsData.map((c) => `<label><input type="checkbox" data-sc="${c.id}" ${(s.categories || []).includes(c.id) ? 'checked' : ''}>${esc(c.name)}<span class="dk-sz">${fmtB(c.bytes)}</span></label>`).join('');
    const m = openModal('Edit auto-clean schedule', `
      <div class="dk-frow"><div class="dk-fl">Enabled</div>${seg('enabled', [{ v: '1', l: 'On' }, { v: '0', l: 'Off' }], s.enabled ? '1' : '0')}</div>
      <div class="dk-frow"><div class="dk-fl">Frequency</div>${seg('frequency', [{ v: 'daily', l: 'Daily' }, { v: 'weekly', l: 'Weekly' }, { v: 'monthly', l: 'Monthly' }], s.frequency || 'weekly')}</div>
      <div class="dk-frow" data-dk="dow"><div class="dk-fl">Day of week</div>${seg('dayOfWeek', dow.map((d, i) => ({ v: i, l: d })), s.dayOfWeek ?? 0)}</div>
      <div class="dk-frow" data-dk="dom"><div class="dk-fl">Day of month</div><input type="text" class="dk-num" data-sc-dom value="${Number(s.dayOfMonth) || 1}"></div>
      <div class="dk-frow"><div class="dk-fl">Time</div><input type="time" class="dk-time" data-sc-time value="${esc(s.time || '03:00')}"></div>
      <div class="dk-frow"><div class="dk-fl">Run mode<small>Scan only just refreshes the estimate.</small></div>${seg('mode', [{ v: 'scan', l: 'Scan only' }, { v: 'clean', l: 'Scan + clean' }], s.mode || 'clean')}</div>
      <div data-dk="catpick"><div class="dk-fl" style="margin-top:6px">Categories to clean</div><div class="dk-catpick">${catRows}</div></div>
      <div class="set-actions dk-mact">
        <button class="set-btn set-btn-primary" data-dk="save">${SAVE_ICON}<span>Save schedule</span></button>
        <button class="set-btn set-btn-cancel" data-dk="cancel">${CANCEL_ICON}<span>Cancel</span></button>
      </div>`);
    const segVal = (name) => m.body.querySelector(`[data-seg=${name}] .act`)?.dataset.val;
    m.body.querySelectorAll('.dk-seg').forEach((sg) => sg.querySelectorAll('button').forEach((b) => b.onclick = () => {
      sg.querySelectorAll('button').forEach((x) => x.classList.toggle('act', x === b));
      const nm = sg.dataset.seg;
      if (nm === 'frequency') { m.body.querySelector('[data-dk=dow]').style.display = b.dataset.val === 'weekly' ? '' : 'none'; m.body.querySelector('[data-dk=dom]').style.display = b.dataset.val === 'monthly' ? '' : 'none'; }
      if (nm === 'mode') { m.body.querySelector('[data-dk=catpick]').style.display = b.dataset.val === 'clean' ? '' : 'none'; }
    }));
    // initial show/hide
    m.body.querySelector('[data-dk=dow]').style.display = (s.frequency || 'weekly') === 'weekly' ? '' : 'none';
    m.body.querySelector('[data-dk=dom]').style.display = (s.frequency || 'weekly') === 'monthly' ? '' : 'none';
    m.body.querySelector('[data-dk=catpick]').style.display = (s.mode || 'clean') === 'clean' ? '' : 'none';
    m.body.querySelector('[data-dk=cancel]').onclick = m.close;
    m.body.querySelector('[data-dk=save]').onclick = async () => {
      const body = {
        enabled: segVal('enabled') === '1',
        frequency: segVal('frequency'),
        dayOfWeek: Number(segVal('dayOfWeek')) || 0,
        dayOfMonth: Number(m.body.querySelector('[data-sc-dom]').value) || 1,
        time: m.body.querySelector('[data-sc-time]').value || '03:00',
        mode: segVal('mode'),
        categories: [...m.body.querySelectorAll('[data-sc]:checked')].map((c) => c.dataset.sc),
        journalTargetMB,
      };
      try { const r = await api('/disk/schedule', { method: 'POST', body }); schedule = r.schedule; toast('success', 'Disk', 'Schedule saved'); m.close(); renderSchedule(); }
      catch (e) { toast('error', 'Disk', e.message); }
    };
  }

  // ---- render pieces ----
  function renderUsage(host, u) {
    const fs = (u?.filesystems || [])[0];
    const wrap = $('[data-disk=usage]', host); if (!wrap) return;
    if (!fs) {   // still loading (or unreadable): a placeholder meter, never an empty card
      wrap.innerHTML = '<div class="dk-meter"><div class="dk-lab"><span class="ld-skel"></span><span class="ld-skel ld-skel-sm"></span></div><div class="dk-bar"></div></div>';
      return;
    }
    const usedPct = fs.size ? Math.min(100, (fs.used / fs.size) * 100) : 0;
    wrap.innerHTML = `
      <div class="dk-meter"><div class="dk-lab"><span>Root filesystem (${esc(fs.fstype || fs.source || '/')})</span><span><b>${fmtB(fs.avail)}</b> free of ${fmtB(fs.size)}</span></div>
        <div class="dk-bar"><i style="width:${usedPct.toFixed(1)}%"></i></div>
        <div class="dk-legend"><span><i class="dk-dot dk-dot-u"></i>Used ${fmtB(fs.used)}</span><span><i class="dk-dot dk-dot-f"></i>Free ${fmtB(fs.avail)}</span><span><i class="dk-dot dk-dot-r"></i>Reclaimable ${catsData.length ? fmtB(reclaimable()) : 'scanning'}</span></div>
      </div>`;
  }

  function renderReclaim(host) {
    const r = $('[data-disk=reclaim]', host); if (!r) return;
    const n = catsData.filter((c) => selected.has(c.id)).length;
    const none = !catsData.length;
    r.innerHTML = `${none ? '<span class="ld-skel ld-skel-big"></span>' : `<div class="dk-big">${fmtB(reclaimable())}</div>`}
      <div class="dk-cap">${none ? 'reclaimable from the selected categories' : `reclaimable across ${n} selected categories`}</div>
      ${scanning ? `<div class="ld-updating">${SPIN}<span>${none ? 'Scanning for the first time' : 'Updating as the scan runs'}</span></div>` : ''}`;
  }

  // Scan status under the card header, the progress strip, and the buttons
  // that need current sizes (disabled until the scan finishes).
  function renderScanState(host) {
    const st = $('[data-disk=status]', host);
    if (st) {
      st.innerHTML = scanning
        ? `${SPIN}<span>${scanStep ? `Scanning <b>${esc(scanStep.name)}</b>` : 'Starting scan'}</span>${scanStep ? `<span class="ld-count">${scanStep.index + 1} of ${scanStep.total}</span>` : ''}`
        : scannedAt ? `<span class="rec-age">Scanned ${esc(ago(scannedAt))}</span>` : '';
    }
    const strip = $('[data-disk=strip]', host); if (strip) strip.hidden = !scanning;
    ['rescan', 'scan', 'clean', 'purge'].forEach((k) => { const b = $(`[data-disk=${k}]`, host); if (b) b.disabled = scanning; });
    const hint = $('[data-disk=clean-hint]', host);
    if (hint) hint.textContent = scanning ? 'Available when the scan finishes, so sizes are current' : '';
  }

  function renderCats(host) {
    const wrap = $('[data-disk=cats]', host); if (!wrap) return;
    const rowTag = (id) => {
      const st = rowState.get(id);
      if (st === 'pending') return `<div class="ld-rowstate">${SPIN}<span>checking</span></div>`;
      if (st === 'fresh' && scanning) return `<div class="ld-rowstate ld-ok">${CHECK_ICON}<span>updated</span></div>`;
      return '';
    };
    // First scan ever: placeholder rows for the categories not measured yet.
    const skel = SCAN_STEPS.filter(([id]) => rowState.get(id) === 'skel' && !catsData.some((c) => c.id === id))
      .map(([, name]) => `
      <div class="dk-cat ld-skelrow">
        <span class="dk-chk" aria-hidden="true"></span>
        <div><div class="dk-name">${esc(name)}</div><div class="dk-why2"><span class="ld-skel ld-skel-line"></span></div></div>
        <div class="dk-size"><span class="ld-skel"></span><div class="ld-rowstate">${SPIN}<span>checking</span></div></div>
      </div>`).join('');
    if (!catsData.length && !skel) { wrap.innerHTML = scanning ? '' : '<p class="dk-why2">Nothing to scan. The host agent returned no categories.</p>'; return; }
    wrap.innerHTML = catsData.map((c, i) => `
      <div class="dk-cat ${selected.has(c.id) ? 'on' : ''} ${c.blocked ? 'blocked' : ''} ${rowState.get(c.id) === 'pending' ? 'ld-pending' : ''}" data-i="${i}">
        <button class="dk-chk" data-dk-tog="${c.id}" aria-label="toggle" ${c.blocked ? 'disabled title="Blocked"' : ''}>${CHECK_ICON}</button>
        <div>
          <div class="dk-name">${esc(c.name)} <span class="dk-path">${esc(c.path)}</span></div>
          <div class="dk-why2">${esc(c.why || '')}</div>
          ${c.blocked ? `<div class="dk-blockmsg">Nothing will be removed: ${esc(c.blocked)}.</div>` : ''}
          <div class="dk-meta"><span class="dk-safe ${c.blocked ? 'blocked' : c.caution ? 'caution' : ''}">${c.blocked ? LOCK_ICON : CHECK_ICON}${esc(c.safe || 'Safe')}</span>
            <button class="dk-details" data-dk-det="${i}">More details ›</button></div>
        </div>
        <div class="dk-size"><div class="dk-v">${fmtB(c.bytes)}</div><div class="dk-c">${esc(c.count != null ? (typeof c.count === 'number' ? `${c.count} item${c.count === 1 ? '' : 's'}` : c.count) : '')}</div>${rowTag(c.id)}</div>
      </div>`).join('') + skel;
    wrap.querySelectorAll('[data-dk-tog]').forEach((b) => b.onclick = () => {
      if (b.disabled) return;
      const id = b.dataset.dkTog; selected.has(id) ? selected.delete(id) : selected.add(id);
      b.closest('.dk-cat').classList.toggle('on', selected.has(id));
      renderReclaim(host); renderUsage(host, lastUsage);
    });
    wrap.querySelectorAll('[data-dk-det]').forEach((b) => b.onclick = () => openDetail(catsData[Number(b.dataset.dkDet)]));
  }

  function renderSchedule() {
    const wrap = document.querySelector('[data-disk=sched]'); if (!wrap || !schedule) return;
    const s = schedule;
    const when = s.frequency === 'daily' ? `Daily ${s.time}` : s.frequency === 'monthly' ? `Monthly day ${s.dayOfMonth} ${s.time}` : `${['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'][s.dayOfWeek] || 'Sun'} ${s.time}`;
    const badges = s.mode === 'clean' ? (s.categories || []).map((c) => `<span class="dk-badge">${esc((catsData.find((x) => x.id === c) || {}).name || c)}</span>`).join('') : '<span class="dk-badge">scan only</span>';
    wrap.innerHTML = `
      <div class="dk-schedsum">
        <div class="dk-kv"><div class="dk-k">Status</div><div class="dk-vv ${s.enabled ? 'on' : ''}">${s.enabled ? 'Enabled · ' + (s.frequency[0].toUpperCase() + s.frequency.slice(1)) : 'Disabled'}</div></div>
        <div class="dk-kv"><div class="dk-k">Next run</div><div class="dk-vv">${esc(when)}</div></div>
        <div class="dk-kv"><div class="dk-k">Mode</div><div class="dk-vv">${s.mode === 'clean' ? 'Scan + clean' : 'Scan only'}</div></div>
      </div>
      <div class="dk-badges">${badges}</div>`;
  }

  let lastUsage = null;
  const page = () => document.querySelector('.rapisys-page');
  function renderAll(host) { renderUsage(host, lastUsage); renderReclaim(host); renderCats(host); renderScanState(host); }

  // Adopt a category result. A category seen for the first time takes its
  // default selection; the user's own toggles survive a re-scan.
  function adoptCategory(c, known) {
    const i = catsData.findIndex((x) => x.id === c.id);
    if (i >= 0) catsData[i] = c;
    else {   // keep the agent's scan order
      const order = (id) => SCAN_STEPS.findIndex(([s]) => s === id);
      const at = catsData.findIndex((x) => order(x.id) > order(c.id));
      at < 0 ? catsData.push(c) : catsData.splice(at, 0, c);
    }
    if (!known.has(c.id) && c.default) selected.add(c.id);
    if (c.blocked) selected.delete(c.id);
  }

  function finishScan(host, scan, known) {
    for (const c of scan.categories || []) adoptCategory(c, known);
    const ids = new Set((scan.categories || []).map((c) => c.id));
    catsData = catsData.filter((c) => ids.has(c.id));   // e.g. Docker no longer installed
    selected = new Set([...selected].filter((id) => ids.has(id)));
    scannedAt = scan.scannedAt || Date.now();
    scanning = false; scanStep = null;
    renderAll(host); renderSchedule();
    // let the "updated" ticks show briefly, then settle
    setTimeout(() => { if (!scanning) { rowState.clear(); const h = page(); if (h) renderCats(h); } }, 1500);
  }

  // Fresh scan, streamed over whatever is on screen. Falls back to the plain
  // request when the node does not stream (an older peer).
  function startScan() {
    const host = page(); if (!host) return;
    scanES?.close();
    scanning = true; scanStep = null;
    const known = new Set(catsData.map((c) => c.id));
    rowState.clear();
    if (catsData.length) catsData.forEach((c) => rowState.set(c.id, 'pending'));
    else SCAN_STEPS.forEach(([id]) => rowState.set(id, 'skel'));
    renderAll(host);
    let heard = false;
    const es = new EventSource(`/api/disk/scan/stream?journalTargetMB=${journalTargetMB}`);
    scanES = es;
    const live = () => scanES === es && page();
    es.addEventListener('step', (e) => {
      heard = true; const h = live(); if (!h) return;
      scanStep = JSON.parse(e.data); renderScanState(h);
    });
    es.addEventListener('category', (e) => {
      heard = true; const h = live(); if (!h) return;
      const c = JSON.parse(e.data);
      adoptCategory(c, known); rowState.set(c.id, 'fresh');
      renderUsage(h, lastUsage); renderReclaim(h); renderCats(h);
    });
    es.addEventListener('done', (e) => {
      es.close(); const h = live(); if (!h) return;
      scanES = null; finishScan(h, JSON.parse(e.data), known);
    });
    es.addEventListener('error', async (e) => {
      es.close(); if (scanES !== es) return;
      scanES = null;
      const msg = e.data ? JSON.parse(e.data).message : '';
      if (!heard && !msg) {   // stream not available: plain scan
        try { const scan = await api(`/disk/scan?journalTargetMB=${journalTargetMB}`); const h = page(); if (h) finishScan(h, scan, known); return; }
        catch (err) { toast('error', 'Disk', err.message); }
      } else toast('error', 'Disk', msg || 'Scan interrupted');
      scanning = false; scanStep = null; rowState.clear();
      const h = page(); if (h) renderAll(h);
    });
  }

  // Page load: usage and the saved scan render as soon as each arrives, then
  // a fresh scan starts over them.
  async function refresh() {
    const host = page(); if (!host) return;
    api('/disk/usage').then((u) => { lastUsage = u; const h = page(); if (h) renderUsage(h, u); }).catch(() => {});
    const last = await api('/disk/scan/last').then((r) => r.scan).catch(() => null);
    if (last && !catsData.length) {
      catsData = last.categories || [];
      selected = new Set(catsData.filter((c) => c.default && !c.blocked).map((c) => c.id));
      scannedAt = last.scannedAt || null;
    }
    startScan();
  }

  const rescanOnly = () => startScan();

  return {
    async mount(host) {
      host.innerHTML = `<div class="dk-page">
        ${pageHeader('disk', 'Disk Management')}
        <p class="dk-sub">Detect and reclaim stale, temporary and unneeded files, scanned and explained before anything is removed.</p>
        <div class="dk-grid">
          <div class="card dk-card"><div class="card-header"><div class="card-icon">${storageIconSvg()}</div><span class="card-title">Storage</span></div><div data-disk="usage"></div></div>
          <div class="card dk-card dk-reclaim" data-disk="reclaim"></div>
        </div>
        <div class="card dk-card">
          <div class="card-header dk-cathead"><div class="dk-ct">${trashIconSvg()}<span class="card-title">What can be cleaned</span></div>
            <button class="set-btn set-btn-detect dk-rescan" data-disk="rescan">${DETECT_ICON}<span>Re-scan</span></button></div>
          <div class="ld-status" data-disk="status"></div>
          <div class="ld-strip" data-disk="strip" hidden><div class="rec-progress"><div class="rec-progress-bar"></div></div></div>
          <div data-disk="cats"></div>
        </div>
        <div class="dk-actions">
          <button class="set-btn set-btn-clean" data-disk="clean">${BROOM}<span>Clean Selected</span></button>
          <button class="set-btn set-btn-detect" data-disk="scan">${DETECT_ICON}<span>Scan Again</span></button>
          <span class="rec-age" data-disk="clean-hint"></span>
          <span class="dk-spacer"></span>
          <button class="set-btn dk-danger" data-disk="purge">${TRASH_ICON}<span>Purge All</span></button>
        </div>
        <div class="warn-note dk-note"><svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 9v4M12 17h.01"/><path d="M10.3 3.9l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0z"/></svg><span>Deletions run through the host agent against a fixed allow-list. The UI only sends category IDs, never raw paths.</span></div>
        <div class="card dk-card">
          <div class="card-header dk-cathead"><div class="dk-ct">${clockIconSvg()}<span class="card-title">Auto-clean schedule</span></div>
            <button class="set-btn set-btn-edit dk-edit" data-disk="sched-edit">${EDIT_ICON}<span>Edit</span></button></div>
          <div data-disk="sched"></div>
        </div></div>`;
      $('[data-disk=rescan]', host).onclick = rescanOnly;
      $('[data-disk=scan]', host).onclick = rescanOnly;
      $('[data-disk=clean]', host).onclick = () => { const ids = [...selected]; if (!ids.length) return toast('error', 'Disk', 'No categories selected'); runClean(ids, { purgeAll: false }); };
      $('[data-disk=purge]', host).onclick = openPurge;
      $('[data-disk=sched-edit]', host).onclick = openSchedule;
      // Draw every card at once (placeholders until data lands); nothing waits on the scan.
      catsData = []; selected = new Set(); scannedAt = null; scanning = false; rowState.clear();
      renderAll(host);
      api('/disk/schedule').then((s) => { schedule = s; renderSchedule(); }).catch(() => {});
      await refresh();
    },
    unmount() {
      scanES?.close(); scanES = null; scanning = false;
      document.querySelectorAll('.dk-modal-overlay').forEach((m) => m.remove());
    },
  };

  // small inline glyph helpers (stroke icons, app style)
  function storageIconSvg() { return `<svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><ellipse cx="12" cy="5" rx="9" ry="3"/><path d="M3 5v14a9 3 0 0 0 18 0V5"/><path d="M3 12a9 3 0 0 0 18 0"/></svg>`; }
  function trashIconSvg() { return `<svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 6h18M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/></svg>`; }
  function clockIconSvg() { return `<svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></svg>`; }
})();

pageRenderers.updates = (() => {
  let updates = [], firmware = null, selected = new Set(), activeFilter = 'all', piholeUpd = null;
  // Reboot-required status from /updates/reboot-status (see services/reboot-status.js).
  let reboot = null, rbProcsOpen = false, mountedHost = null;
  // Reboots in flight, per node (the switcher can move to another node while
  // one restarts), so only the node actually rebooting shows the banner.
  const rebootingNodes = new Set();
  const nodeKey = (n = currentNode()) => (n ? `peer:${n.id}` : 'local');
  const rebooting = () => rebootingNodes.has(nodeKey());
  let hOffset = 0, hTotal = 0;
  const HIST_LIMIT = 50;
  let streaming = false, expandedLog = null, logCache = {}, editSchedule = false, schedPollHost = null;
  const oldExpanded = new Set();
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  // inline glyphs (stroke icons matching the app's Lucide-style set)
  const ICN = {
    refresh: '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2"><path d="M21 2v6h-6M3 12a9 9 0 0 1 15-6.7L21 8"/><path d="M3 22v-6h6M21 12a9 9 0 0 1-15 6.7L3 16"/></svg>',
    shield: '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 2 4 5v6c0 5 3.5 8 8 9 4.5-1 8-4 8-9V5z"/><path d="m9 12 2 2 4-4"/></svg>',
    download: '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><path d="m7 10 5 5 5-5M12 15V3"/></svg>',
    rocket: '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2"><path d="M4.5 16.5c-1.5 1.3-2 5-2 5s3.7-.5 5-2c.7-.8.7-2 0-2.8a2 2 0 0 0-3 0zM12 15l-3-3a22 22 0 0 1 8-10c2 0 4 2 4 4a22 22 0 0 1-10 8zM9 12H4s.5-3 2-4 5 0 5 0M12 15v5s3-.5 4-2 0-5 0-5"/></svg>',
    chip: '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2"><rect x="6" y="6" width="12" height="12" rx="1"/><path d="M9 2v2M15 2v2M9 20v2M15 20v2M2 9h2M2 15h2M20 9h2M20 15h2"/></svg>',
    alert: '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="10"/><path d="M12 8v5M12 16h.01"/></svg>',
    power: '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M18.36 6.64a9 9 0 1 1-12.73 0"/><path d="M12 2v10"/></svg>',
    rotate: '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 12a9 9 0 1 1-3-6.7L21 8"/><path d="M21 3v5h-5"/></svg>',
    search: '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="11" cy="11" r="7"/><path d="m21 21-4.3-4.3"/></svg>',
    info: '<svg viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"/><line x1="12" y1="16" x2="12" y2="12"/><line x1="12" y1="8" x2="12.01" y2="8"/></svg>',
    share: '<svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="18" cy="5" r="3"/><circle cx="6" cy="12" r="3"/><circle cx="18" cy="19" r="3"/><line x1="8.6" y1="13.5" x2="15.4" y2="17.5"/><line x1="15.4" y1="6.5" x2="8.6" y2="10.5"/></svg>',
    box: '<svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16z"/></svg>',
    link: '<svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"/><polyline points="15 3 21 3 21 9"/><line x1="10" y1="14" x2="21" y2="3"/></svg>',
    book: '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20"/><path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z"/></svg>',
  };
  const REBOOT_TAG = '<span class="up-tag up-tag-reboot" title="Takes effect only after a reboot">reboot</span>';
  // Escape, then color-code CVE ids, security markers, and urgency by severity.
  const hlSec = (s) => esc(s)
    .replace(/(CVE-\d{4}-\d+)/g, '<span class="up-cve">$1</span>')
    .replace(/(trixie-security|-security;)/gi, '<span class="up-sec-mark">$1</span>')
    .replace(/urgency=(\w+)/gi, (m, lvl) => {
      const l = lvl.toLowerCase();
      const cls = (l === 'high' || l === 'critical' || l === 'emergency') ? 'up-urg-high'
        : l === 'medium' ? 'up-urg-medium'
        : l === 'low' ? 'up-urg-low' : 'up-urg-other';
      return `urgency=<span class="${cls}">${esc(lvl)}</span>`;
    });
  // Client-side Debian version compare (mirror of the server's) so the changelog
  // split is consistent: everything NEWER than installed = the new block.
  function cParseVer(v){v=String(v||'').trim();let e=null;const ci=v.indexOf(':');if(ci>=0){e=parseInt(v.slice(0,ci),10)||0;v=v.slice(ci+1);}let up=v,rev='';const di=v.lastIndexOf('-');if(di>=0){up=v.slice(0,di);rev=v.slice(di+1);}return{epoch:e,upstream:up,revision:rev};}
  function cCmpPart(a,b){a=a||'';b=b||'';let i=0,j=0;while(i<a.length||j<b.length){let nd='',md='';while(i<a.length&&!/\d/.test(a[i]))nd+=a[i++];while(j<b.length&&!/\d/.test(b[j]))md+=b[j++];if(nd!==md){for(let k=0;k<Math.max(nd.length,md.length);k++){const ca=nd[k]||'',cb=md[k]||'';if(ca===cb)continue;if(ca==='~')return -1;if(cb==='~')return 1;const oa=ca===''?0:(/[a-zA-Z]/.test(ca)?ca.charCodeAt(0):ca.charCodeAt(0)+256);const ob=cb===''?0:(/[a-zA-Z]/.test(cb)?cb.charCodeAt(0):cb.charCodeAt(0)+256);return oa<ob?-1:1;}}let na='',ma='';while(i<a.length&&/\d/.test(a[i]))na+=a[i++];while(j<b.length&&/\d/.test(b[j]))ma+=b[j++];const ia=parseInt(na||'0',10),ib=parseInt(ma||'0',10);if(ia!==ib)return ia<ib?-1:1;}return 0;}
  function cVercmp(x,y,de){const a=cParseVer(x),b=cParseVer(y);const ea=a.epoch==null?de:a.epoch;const eb=b.epoch==null?de:b.epoch;if(ea!==eb)return ea<eb?-1:1;const u=cCmpPart(a.upstream,b.upstream);if(u)return u;return cCmpPart(a.revision,b.revision);}

  // Split a candidate changelog into the NEW block (entries newer than the
  // installed version) and the OLD block (the rest). Applied to every package.
  function splitChangelog(body, candidateVersion, installedVersion) {
    const ver = candidateVersion;
    const head = ver ? `▼ Changes in ${ver} (new version)` : '';
    if (!installedVersion) return { head, newBlock: body, rest: '', plain: '' };
    const candE = cParseVer(candidateVersion).epoch;
    const instE = cParseVer(installedVersion).epoch;
    const de = (candE != null ? candE : (instE != null ? instE : 0));
    const lines = body.split('\n');
    const re = /^\S+\s+\(([^)]+)\)/;
    const newLines = [], oldLines = [];
    let isNew = true;
    for (const line of lines) {
      const m = line.match(re);
      if (m) isNew = cVercmp(m[1], installedVersion, de) > 0;
      (isNew ? newLines : oldLines).push(line);
    }
    return { head, newBlock: newLines.join('\n').trim(), rest: oldLines.join('\n').trim(), plain: '' };
  }

  const fmtBytes = (b) => {
    if (!b) return '—';
    if (b >= 1e9) return (b / 1e9).toFixed(1) + ' GB';
    if (b >= 1e6) return (b / 1e6).toFixed(1) + ' MB';
    if (b >= 1e3) return (b / 1e3).toFixed(0) + ' KB';
    return b + ' B';
  };
  const urgBadge = (u) => {
    if (!u) return '<span class="inv-dim">—</span>';
    const l = String(u).toLowerCase();
    const cls = (l === 'high' || l === 'critical' || l === 'emergency') ? 'up-urg-high'
      : l === 'medium' ? 'up-urg-medium' : l === 'low' ? 'up-urg-low' : 'up-urg-other';
    return `<span class="up-urg-badge ${cls}">${esc(l)}</span>`;
  };
  const ACTION_BTN = (act, icon, label, cls = '', disabled = false) =>
    `<button class="up-btn ${cls} ${disabled ? 'up-btn-dim' : ''}" data-up="${act}"${disabled ? ' disabled' : ''}>${icon}<span>${label}</span></button>`;

  let lastChecked = null, autoCheck = null;
  async function load(host) {
    let data;
    // A node mid-reboot does not answer; still show its Rebooting banner.
    try { data = await api('/updates'); } catch { if (rebooting()) renderBanner(host); return; }
    updates = data.updates || [];
    lastChecked = data.checkedAt || null;
    // pull the auto-check last-run summary so we can show "Auto-checked Xh ago"
    autoCheck = await api('/updates/schedule').then((c) => c.lastRun || null).catch(() => null);
    firmware = await api('/updates/firmware').catch(() => null);
    piholeUpd = await api('/network/dns/pihole/update-status').catch(() => null);
    if (!rebooting()) { reboot = await api('/updates/reboot-status').catch(() => reboot); setNavRebootDot(reboot); }
    if (data.available) render(host);   // we have a cached scan (even if 0 updates)
    else {
      renderBanner(host);
      renderApps(host);
      // never checked on this install
      $('[data-up=chips]', host).innerHTML = '<span class="up-chip">never checked</span>';
      $('[data-up=actions]', host).innerHTML = ACTION_BTN('refresh', ICN.refresh, 'Check for updates');
      wireActions(host);
      $('[data-up=table]', host).innerHTML = '<p class="sess-empty">Click \u201cCheck for updates\u201d to scan.</p>';
    }
  }

  // Filter the visible rows by the active chip filter.
  function filteredUpdates() {
    if (activeFilter === 'security') return updates.filter((u) => u.security);
    if (activeFilter === 'kernel') return updates.filter((u) => u.kernel);
    if (activeFilter === 'firmware') return updates.filter((u) => u.firmware);
    if (activeFilter === 'rpi') return updates.filter((u) => u.rpi);
    return updates;
  }

  function wireFilters(host) {
    host.querySelectorAll('[data-filter]').forEach((btn) => {
      btn.classList.toggle('up-filter-active', btn.dataset.filter === activeFilter);
      btn.onclick = () => {
        activeFilter = btn.dataset.filter;
        render(host);   // re-render reflects active filter + table
      };
    });
  }

  function fmtChecked(ts) {
    if (!ts) return '';
    const mins = Math.round((Date.now() - ts) / 60000);
    if (mins < 1) return 'just now';
    if (mins < 60) return `${mins}m ago`;
    const hrs = Math.round(mins / 60);
    if (hrs < 24) return `${hrs}h ago`;
    return rapisysFmtDate(ts);
  }

  // Auto-check came back either as a genuine failure (apt errored — the
  // list below is stale, not zero) or a flagged result (apt "succeeded" but
  // the count is implausible given the last known-good check). Either way,
  // surface it above the list instead of letting a bad auto-check look
  // identical to a clean one.
  function renderBanner(host) {
    const el = $('[data-up=banner]', host);
    if (!el) return;
    renderCheckBanner(el);
    el.insertAdjacentHTML('beforeend', rebootBannerHtml());
    wireRebootBanner(host, el);
  }

  function renderCheckBanner(el) {
    if (autoCheck && autoCheck.ok === false) {
      el.innerHTML = `
        <div class="up-banner up-banner-fail">
          <div class="up-banner-icon">${ICN.alert}</div>
          <div class="up-banner-text">
            <div class="up-banner-title">Last automatic check failed — showing last known results</div>
            <div class="up-banner-desc">${fmtChecked(autoCheck.ts)} — ${esc(autoCheck.error || 'the update check did not complete')}.
              ${lastChecked ? `The list below is from the last successful check (${fmtChecked(lastChecked)}).` : ''}</div>
          </div>
        </div>`;
    } else if (autoCheck && autoCheck.flagged) {
      el.innerHTML = `
        <div class="up-banner up-banner-warn">
          <div class="up-banner-icon">${ICN.alert}</div>
          <div class="up-banner-text">
            <div class="up-banner-title">Last automatic check result looks unusual</div>
            <div class="up-banner-desc">${fmtChecked(autoCheck.ts)} — ${esc(autoCheck.flagReason || 'unexpected change in update count')}.
              Shown below, but worth confirming with a manual check.</div>
          </div>
        </div>`;
    } else {
      el.innerHTML = '';
    }
  }

  const piName = () => {
    const h = document.getElementById('hostname')?.textContent?.trim();
    return h && h !== 'Loading...' ? h : 'the Pi';
  };
  const shortKernel = (r) => String(r || '').replace(/\+.*$/, '');
  const plural = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`;

  // One line per thing waiting on the reboot, plus the program list.
  function rebootReasonRows(st) {
    const rows = [];
    for (const r of st.reasons || []) {
      if (r.kind === 'kernel') rows.push(['Kernel', `running <code>${esc(shortKernel(r.running))}</code>, installed <code class="up-rb-to">${esc(shortKernel(r.latest))}</code>`]);
      else if (r.kind === 'firmware') rows.push(['Firmware', `<code>raspi-firmware</code>${r.version ? ` <code class="up-rb-to">${esc(r.version.replace(/^\d+:/, ''))}</code>` : ''} installed to /boot/firmware`]);
      else if (r.kind === 'bootloader') rows.push(['Bootloader', 'EEPROM update staged, flashed during the next boot']);
      else if (r.kind === 'system') rows.push(['System', `the system manager (PID 1) runs replaced libraries${r.packages?.length ? ` (${r.packages.map((p) => `<code>${esc(p)}</code>`).join(', ')})` : ''}`]);
      else if (r.kind === 'packages') rows.push(['Packages', r.pkgs?.length ? r.pkgs.map((p) => `<code>${esc(p)}</code>`).join(', ') + ' asked for a reboot' : 'a package asked for a reboot']);
    }
    const libs = st.libs || {};
    if (libs.count) {
      const pk = libs.packages?.length ? ` (${libs.packages.slice(0, 4).map((p) => `<code>${esc(p)}</code>`).join(', ')}${libs.packages.length > 4 ? ` +${libs.packages.length - 4}` : ''})` : '';
      rows.push(['Libraries', `${plural(libs.count, 'running program')} still use replaced libraries${pk}`]);
    }
    return rows.map(([k, v]) => `<div class="up-rb-item"><span class="up-rb-kind">${k}</span><span>${v}</span></div>`).join('');
  }

  function rebootProcsHtml(st) {
    const procs = st.libs?.procs || [];
    if (!procs.length) return '';
    return `<div class="up-rb-procs${rbProcsOpen ? ' open' : ''}">
        <table><thead><tr><th>Program</th><th>Description</th><th>Kind</th><th>Still using the old copy of</th></tr></thead>
        <tbody>${procs.map((p) => `<tr><td>${esc(p.unit ? p.unit.replace(/\.service$/, '') : p.name)}</td><td class="desc">${p.description ? esc(p.description) : '<span class="inv-dim">not from a package</span>'}</td><td>${esc(p.kind)}</td>
          <td class="mono">${p.files.map((f) => esc(f.split('/').slice(-1)[0])).join(', ')}</td></tr>`).join('')}</tbody></table>
        ${st.libs.count > procs.length ? `<div class="up-rb-more inv-dim">Showing ${procs.length} of ${st.libs.count} programs.</div>` : ''}
      </div>`;
  }

  function rebootBannerHtml() {
    if (rebooting()) return `
      <div class="up-banner up-banner-busy">
        <div class="up-banner-icon"><span class="up-spinner"></span></div>
        <div class="up-banner-text">
          <div class="up-banner-title">Rebooting ${esc(piName())}…</div>
          <div class="up-banner-desc">Waiting for the Pi to come back. This page reconnects on its own, usually within a minute.</div>
        </div>
      </div>`;
    const st = reboot;
    if (!st || (st.level !== 'reboot' && st.level !== 'restart')) return '';
    const procsBtn = st.libs?.count
      ? `<button class="action-btn set-btn-detect" data-rb="procs">${ICN.search}<span>${rbProcsOpen ? 'Hide programs' : 'Show programs'}</span></button>` : '';
    const actions = `<div class="up-banner-actions">${procsBtn}
        <button class="action-btn set-btn-edit" data-rb="reboot">${ICN.power}<span>Reboot now</span></button></div>`;
    if (st.level === 'reboot') {
      const since = st.since ? `Pending since ${esc(rapisysFmtTime(st.since))}${st.installed ? `, after installing ${plural(st.installed, 'package')}` : ''}. ` : '';
      return `
      <div class="up-banner up-banner-warn">
        <div class="up-banner-icon">${ICN.power}</div>
        <div class="up-banner-text">
          <div class="up-banner-title">Reboot required to finish installing updates</div>
          <div class="up-banner-desc">${since}${esc(piName())} keeps running the old versions below until it restarts.</div>
          <div class="up-rb-list">${rebootReasonRows(st)}</div>
          ${rebootProcsHtml(st)}
        </div>${actions}
      </div>`;
    }
    return `
      <div class="up-banner up-banner-info">
        <div class="up-banner-icon">${ICN.rotate}</div>
        <div class="up-banner-text">
          <div class="up-banner-title">Restart recommended: ${plural(st.libs.count, 'program')} ${st.libs.count === 1 ? 'is' : 'are'} running old code</div>
          <div class="up-banner-desc">The kernel and firmware are current, but these programs loaded libraries that an update has since replaced. They keep the old copies until they restart, and may break the next time they do. A reboot restarts them all at once.</div>
          <div class="up-rb-list">${rebootReasonRows(st)}</div>
          ${rebootProcsHtml(st)}
        </div>${actions}
      </div>`;
  }

  function wireRebootBanner(host, el) {
    const p = el.querySelector('[data-rb=procs]');
    if (p) p.onclick = () => { rbProcsOpen = !rbProcsOpen; renderBanner(host); };
    const r = el.querySelector('[data-rb=reboot]');
    if (r) r.onclick = async () => {
      const ok = await rapisysConfirm(`Reboot ${piName()} now? Running containers and services stop and come back after the restart. The dashboard will be unreachable for about a minute.`,
        { confirmLabel: 'Reboot now', confirmIcon: ICN.power });
      if (ok) doReboot(host);
    };
  }

  // Asked once when an install leaves a reboot pending. "Later" keeps the
  // banner and nav dot; nothing reboots without this click.
  async function promptReboot(host, st) {
    const k = (st.reasons || []).find((r) => r.kind === 'kernel');
    const what = k ? `load kernel ${shortKernel(k.latest)}${st.reasons.length > 1 ? ' and the new firmware' : ''}` : 'finish installing them';
    const ok = await rapisysConfirm(`Updates installed. A reboot is required to ${what}. Reboot ${piName()} now? The dashboard will be unreachable for about a minute.`,
      { confirmLabel: 'Reboot now', cancelLabel: 'Later', confirmIcon: ICN.power });
    if (ok) doReboot(host);
  }

  // Feed a fresh status (from an install's 'done' event) into the page.
  function applyRebootStatus(host, st, logEl) {
    if (!st) return;
    reboot = st; setNavRebootDot(st);
    if (st.level === 'reboot' && logEl) {
      const parts = (st.reasons || []).map((r) => r.kind === 'kernel' ? `kernel ${shortKernel(r.latest)}` : r.kind === 'bootloader' ? 'the bootloader' : r.kind === 'firmware' ? 'raspi-firmware' : r.kind === 'system' ? 'system libraries' : 'flagged packages');
      const msg = `↻ Reboot required: ${parts.join(', ')} take effect after a reboot.`;
      // The install card passes its terminal; the firmware panel a plain <pre>.
      if (typeof logEl.note === 'function') logEl.note(msg, 'warn');
      else logEl.textContent += `\n${msg}\n`;
    }
    if (host.isConnected) renderBanner(host);
  }

  async function doReboot(host) {
    try { await api('/updates/reboot', { method: 'POST', body: {} }); }
    catch (e) { toast('error', 'Updates', 'Reboot request failed: ' + e.message); return; }
    const node = currentNode(), key = nodeKey(node), name = piName();
    // /api/health always answers from the serving node; a peer's goes through the relay.
    const healthUrl = node ? `/api/nodes/${encodeURIComponent(node.id)}/proxy/health` : '/api/health';
    rebootingNodes.add(key); setNavRebootDot(null); renderBanner(host);
    toast('success', 'Updates', `Rebooting ${name}…`);
    // Wait for the node to drop, then to answer again (3 min cap).
    const t0 = Date.now();
    let wentDown = false, back = false;
    while (Date.now() - t0 < 180000) {
      await new Promise((r) => setTimeout(r, 4000));
      const up = await fetch(healthUrl, { cache: 'no-store' }).then((r) => r.ok).catch(() => false);
      if (!up) wentDown = true;
      else if (wentDown || Date.now() - t0 > 90000) { back = true; break; }
    }
    rebootingNodes.delete(key);
    // The switcher may have moved on: only touch the page if it still shows this node.
    const here = nodeKey() === key;
    const st = here ? await api('/updates/reboot-status?force=1').catch(() => null) : null;
    if (here) {
      reboot = st;
      setNavRebootDot(st);
      if (mountedHost?.isConnected) load(mountedHost);
    }
    if (!here) toast(back ? 'success' : 'error', 'Updates', back ? `${name} is back online.` : `${name} has not answered yet.`);
    else if (st && st.level === 'none') toast('success', 'Updates', `${name} is back online${st.kernel ? `, running kernel ${shortKernel(st.kernel)}` : ''}. Nothing else is waiting on a reboot.`);
    else if (st) toast('info', 'Updates', `${name} is back online, but something is still waiting on a reboot.`);
    else toast('error', 'Updates', `${name} has not answered yet. Reload the page in a minute.`);
  }

  // ---- Applications updated outside apt (Pi-hole) ----------------------------
  // One row per app above the package table, shown only while it needs
  // attention (an update, or a failed check), like a pending package. Check
  // for updates checks it too; a failed check keeps its own Check now.
  const PIHOLE_ICON = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/><circle cx="12" cy="11" r="3"/></svg>';
  const PIHOLE_PARTS = [['CORE', 'Core'], ['WEB', 'Web'], ['FTL', 'FTL']];
  let piholeChecking = false;
  const vtag = (v) => (/^\d/.test(String(v)) && !/^\d{4}\./.test(String(v)) ? 'v' : '') + v;
  // "Core v6.4.3 · Web v6.6 · FTL v6.7.1"; parts that differ from `other` in green.
  const piholeParts = (comps, other) => PIHOLE_PARTS.filter(([k]) => comps?.[k])
    .map(([k, name]) => (other && other[k] && other[k] !== comps[k]
      ? `${name} <i>${esc(vtag(comps[k]))}</i>` : `${name} ${esc(vtag(comps[k]))}`)).join(' · ');
  // Main version: the image for Docker installs, Core for host installs.
  const piholeMain = (p, side) => {
    const comps = p.components?.[side] || {};
    if (p.method === 'docker') return side === 'current' ? p.currentVersion : p.latestVersion;
    return comps.CORE ? `Core ${vtag(comps.CORE)}` : (side === 'current' ? p.currentVersion : p.latestVersion);
  };

  const piholeNeedsRow = (p) => !!(p && p.installed && (p.updateAvailable || p.checkError));

  function renderApps(host) {
    const box = $('[data-up=apps]', host);
    if (!box) return;
    const p = piholeUpd;
    if (!piholeNeedsRow(p)) { box.innerHTML = ''; return; }
    const failed = !!p.checkError && !p.updateAvailable;
    const cur = p.components?.current || null;
    const lat = p.components?.latest || null;
    const installLine = p.method === 'docker' ? `Docker container${p.container ? ` · ${esc(p.container)}` : ''}` : 'Host install';
    const installed = `<div class="up-app-vers"><span>${esc(piholeMain(p, 'current') || '—')}</span>${cur ? `<span class="up-app-comps">${piholeParts(cur)}</span>` : ''}</div>`;
    let available;
    if (piholeChecking) available = '<span class="inv-dim"><span class="up-spinner-sm"></span> Checking…</span>';
    else if (failed) available = `<div class="up-app-vers"><span class="up-app-state-err">Check failed</span><span class="up-app-err-note">${esc(p.checkError)}</span></div>`;
    else if (p.updateAvailable) {
      const main = piholeMain(p, 'latest');
      available = `<div class="up-app-vers">${main ? `<span class="up-new">${esc(main)}</span>` : '<span class="up-app-state-avail">Newer image available</span>'}${lat ? `<span class="up-app-comps">${piholeParts(lat, cur)}</span>` : ''}</div>`;
    } else available = '<span class="up-app-state-ok">Up to date</span>';
    const tags = p.updateAvailable && p.advisories
      ? `<div class="up-tags-stack"><span class="up-tag up-tag-sec">security</span><span class="up-tag up-tag-cve">${p.advisories} advisor${p.advisories > 1 ? 'ies' : 'y'}</span></div>` : '';
    box.innerHTML = `
      <div class="up-apps">
        <div class="up-apps-h"><h4>Applications</h4><span>Updated outside apt, one at a time</span></div>
        <div class="up-table-scroll">
        <table class="inv-table inv-table-fixed up-apps-table">
          <colgroup><col style="width:22%"><col style="width:17%"><col style="width:17%"><col class="c-rel" style="width:8%"><col style="width:11%"><col style="width:7%"><col style="width:6%"><col class="c-checked" style="width:7%"><col style="width:15%"></colgroup>
          <thead><tr><th>Application</th><th>Installed</th><th>Available</th><th class="c-rel">Released</th><th>Tags</th><th>Urgency</th><th>View</th><th class="c-checked">Checked</th><th></th></tr></thead>
          <tbody><tr data-up="pirow">
            <td><div class="up-app-cell"><span class="up-app-ic">${PIHOLE_ICON}</span><div class="up-app-name"><b>Pi-hole</b><span>${installLine}</span></div></div></td>
            <td class="inv-dim up-ver">${installed}</td>
            <td class="up-ver">${available}</td>
            <td class="inv-dim c-rel">${p.updateAvailable && p.released ? rapisysFmtDate(p.released) : '—'}</td>
            <td class="up-tags-cell">${tags}</td>
            <td>${p.updateAvailable ? urgBadge(p.urgency) : ''}</td>
            <td>${p.updateAvailable ? '<button class="up-link" data-up="pinotes">view</button>' : ''}</td>
            <td class="inv-dim c-checked">${p.checkedAt ? fmtChecked(p.checkedAt) : 'never'}</td>
            <td><div class="up-app-acts">
              ${failed ? `<button class="set-btn set-btn-detect" data-up="picheck" ${piholeChecking ? 'disabled' : ''}>${DETECT_ICON}<span>Check now</span></button>` : ''}
              ${p.updateAvailable && !piholeChecking ? `<button class="set-btn set-btn-edit" data-up="piupdate">${INSTALL_ICON}<span>Update</span></button>` : ''}
            </div></td>
          </tr></tbody>
        </table></div>
      </div>`;
    const check = $('[data-up=picheck]', box);
    if (check) check.onclick = async () => {
      piholeChecking = true; renderApps(host);
      try {
        piholeUpd = await api('/network/dns/pihole/update-check');
        toast(piholeUpd.updateAvailable ? 'info' : 'success', 'Pi-hole', piholeUpd.updateAvailable ? 'Update available' : 'Up to date');
      } catch (e) { toast('error', 'Pi-hole', e.message); }
      piholeChecking = false;
      render(host);
    };
    const upd = $('[data-up=piupdate]', box);
    if (upd) upd.onclick = () => confirmPiholeUpdate(host);
    const notes = $('[data-up=pinotes]', box);
    if (notes) notes.onclick = () => showPiholeNotes(host);
  }

  async function confirmPiholeUpdate(host) {
    if (streaming) { toast('info', 'Updates', 'An upgrade is already running'); return; }
    const how = piholeUpd?.method === 'docker'
      ? 'This pulls the latest Pi-hole image and recreates the container from its saved config.'
      : 'This runs <b>pihole -up</b> on the host.';
    if (!await rapisysConfirm(`Update Pi-hole now? ${how} DNS may pause for a few seconds while Pi-hole restarts.`,
      { html: true, confirmLabel: 'Update Pi-hole', confirmIcon: INSTALL_ICON })) return;
    startPiholeUpdate(host);
  }

  // Same install card as package upgrades, fed by the Pi-hole update stream.
  function startPiholeUpdate(host) {
    if (streaming) return;
    streaming = true;
    const docker = piholeUpd?.method === 'docker';
    const ov = el('div', 'wizard-overlay up-install-overlay');
    ov.innerHTML = `
      <div class="up-install-card" role="dialog" aria-modal="true">
        <div class="up-install-head">
          <div class="up-install-title"><span class="up-spinner"></span><b>Updating Pi-hole</b></div>
          <button class="up-install-close" data-up="close" hidden title="Close">✕</button>
        </div>
        <div class="up-install-bar"><div class="up-install-bar-fill" data-up="bar"></div></div>
        <div class="up-install-status" data-up="status">Starting…</div>
        <div class="up-install-log" data-up="log"></div>
        <div class="up-install-result" data-up="result" hidden></div>
      </div>`;
    document.body.appendChild(ov);
    const card = ov.querySelector('.up-install-card');
    const nodeName = document.getElementById('hostname')?.textContent || currentNode()?.name || 'pi';
    const term = createTermLog({ host: nodeName, cmd: docker ? 'docker compose pull && docker compose up -d' : 'pihole -up', cwd: docker ? '/opt/pihole-docker' : '~' });
    card.querySelector('[data-up=log]').appendChild(term.el);
    const barEl = card.querySelector('[data-up=bar]');
    const statusEl = card.querySelector('[data-up=status]');
    const resultEl = card.querySelector('[data-up=result]');
    const closeBtn = card.querySelector('[data-up=close]');
    let pct = 5; barEl.style.width = pct + '%';
    let finished = false;
    const closeAndRefresh = () => { ov.remove(); load(host); };
    closeBtn.onclick = closeAndRefresh;
    ov.addEventListener('click', (e) => { if (e.target === ov && finished) closeAndRefresh(); });
    const finish = (ok, html) => {
      finished = true; streaming = false;
      card.querySelector('.up-spinner')?.remove();
      term.exit(ok ? 0 : 1);
      barEl.style.width = '100%'; barEl.classList.add(ok ? 'up-install-bar-ok' : 'up-install-bar-err');
      statusEl.textContent = ok ? 'Done' : 'Finished with errors';
      resultEl.removeAttribute('hidden'); resultEl.innerHTML = html;
      closeBtn.hidden = false;
      toast(ok ? 'success' : 'error', 'Pi-hole', ok ? 'Updated' : 'Update failed');
    };
    const es = new EventSource('/api/network/dns/pihole/update/stream');
    es.addEventListener('line', (e) => {
      let line = ''; try { line = JSON.parse(e.data).line; } catch { return; }
      term.line(line);
      if (/Pull/i.test(line)) statusEl.textContent = 'Pulling image…';
      else if (/Recreat|Restart|Start/i.test(line)) statusEl.textContent = 'Restarting Pi-hole…';
      else if (/Checking the installed version/.test(line)) statusEl.textContent = 'Checking the installed version…';
      pct = Math.min(90, pct + 4); barEl.style.width = pct + '%';
    });
    es.addEventListener('done', (e) => {
      es.close();
      let r = {}; try { r = JSON.parse(e.data); } catch { /* */ }
      if (r.status) piholeUpd = r.status;
      const ver = r.status ? piholeMain(r.status, 'current') : (r.version ? `v${r.version}` : '');
      finish(true, `<span class="up-install-success">✓ Pi-hole updated${ver ? ` to ${esc(ver)}` : ''}</span><div class="up-install-note">Recorded in Update History.</div>`);
    });
    es.addEventListener('failed', (e) => {
      es.close();
      let m = 'Update failed'; try { m = JSON.parse(e.data).message || m; } catch { /* */ }
      term.note(`✗ ${m}`, 'err');
      finish(false, `<span class="up-install-fail">✗ ${esc(m)}</span>`);
    });
    // Never reconnect: that would start the update again.
    es.addEventListener('error', () => {
      if (finished) { es.close(); return; }
      es.close(); term.note('✗ connection lost', 'err');
      finish(false, '<span class="up-install-fail">✗ Connection lost during the update</span><div class="up-install-note">Check now shows the version Pi-hole runs.</div>');
    });
  }

  // Changelog viewer: one entry per release of each part the update changes.
  async function showPiholeNotes(host) {
    const p = piholeUpd || {};
    const from = piholeMain(p, 'current');
    const to = p.updateAvailable ? piholeMain(p, 'latest') : null;
    const ov = el('div', 'wizard-overlay up-cl-overlay');
    let notes = null, error = null, active = 0;
    const close = () => ov.remove();
    const draw = () => {
      let body;
      if (error) body = `<p class="up-cl-empty">${esc(error)}</p>`;
      else if (!notes) body = '<p class="up-cl-empty"><span class="up-spinner-sm"></span> Loading release notes from GitHub…</p>';
      else if (!notes.length) body = '<p class="up-cl-empty">No release notes found for this update.</p>';
      else {
        const n = notes[active];
        body = `<div class="up-cl-layout">
          <div class="up-cl-nav">${notes.map((x, i) => `${i === 0 || notes[i - 1].group !== x.group ? `<div class="up-rn-group">${esc(x.group)}</div>` : ''}
            <button class="up-cl-navitem up-cl-nav-new ${i === active ? 'up-cl-nav-active' : ''}" data-i="${i}"><span class="up-cl-newdot">●</span> ${esc(x.tag)}</button>`).join('')}</div>
          <div class="up-cl-content">
            <div class="up-rn-head"><b>${esc(n.group)} ${esc(n.tag)}</b><span>${n.date ? esc(rapisysFmtDate(Date.parse(n.date))) : ''} · installed ${esc(vtag(n.installed || '?'))}</span>${n.url ? `<a href="${esc(n.url)}" target="_blank" rel="noopener noreferrer">View on GitHub ↗</a>` : ''}</div>
            <div class="up-rn">${releaseNotesHtml(n.body) || '<p>No notes for this release.</p>'}</div>
            <p class="up-rn-src">From the pi-hole/${esc(n.repo)} release notes on GitHub.</p>
          </div></div>`;
      }
      ov.innerHTML = `<div class="card up-cl-modal" role="dialog" aria-modal="true">
        <div class="up-cl-head">
          <div><b>Pi-hole</b> <span class="up-cl-ver">${esc(from || '')}${to ? ` → ${esc(to)}` : ''}</span></div>
          <div class="up-cl-head-actions">
            ${to ? `<button class="up-btn up-act-fw" data-cl="update">${ICN.download}<span>Update</span></button>` : ''}
            <button class="up-link" data-cl="close">close ✕</button>
          </div>
        </div>
        <div class="up-cl-main">${body}</div>
      </div>`;
      ov.querySelectorAll('[data-i]').forEach((b) => { b.onclick = () => { active = +b.dataset.i; draw(); }; });
      ov.querySelector('[data-cl=close]').onclick = close;
      const u = ov.querySelector('[data-cl=update]');
      if (u) u.onclick = () => { close(); confirmPiholeUpdate(host); };
    };
    ov.addEventListener('click', (e) => { if (e.target === ov) close(); });
    document.body.appendChild(ov);
    draw();
    try { notes = (await api('/network/dns/pihole/release-notes')).notes || []; }
    catch (e) { error = `Could not load the release notes: ${e.message}`; }
    if (ov.isConnected) draw();
  }

  function render(host) {
    renderBanner(host);
    const sec = updates.filter((u) => u.security).length;
    const kern = updates.filter((u) => u.kernel).length;
    const fwPkgs = updates.filter((u) => u.firmware).length;   // firmware apt packages (chip filter)
    const rpiPkgs = updates.filter((u) => u.rpi).length;        // Raspberry Pi ecosystem packages (chip filter)
    const fw = firmware?.updateAvailable;                       // bootloader EEPROM (action button)

    // "checked" is fresh (normal colour) if < 24h old, else dimmed/stale.
    const checkedFresh = lastChecked && (Date.now() - lastChecked) < 86400e3;

    $('[data-up=chips]', host).innerHTML = `
      <button class="up-chip up-filter" data-filter="all">All (${updates.length})</button>
      <button class="up-chip up-filter up-chip-sec" data-filter="security">Security (${sec})</button>
      <button class="up-chip up-filter up-chip-kern" data-filter="kernel">Kernel (${kern})</button>
      <button class="up-chip up-filter up-chip-fw" data-filter="firmware">Firmware (${fwPkgs})</button>
      <button class="up-chip up-filter up-chip-rpi" data-filter="rpi">Raspberry Pi (${rpiPkgs})</button>
      ${piholeUpd?.updateAvailable ? `<button class="up-chip up-chip-pihole" data-up="piholego" title="${esc(piholeUpd.currentVersion || '')}${piholeUpd.latestVersion ? ' → ' + esc(piholeUpd.latestVersion) : ''}">Pi-hole (1)</button>` : ''}
      ${lastChecked ? `<span class="up-checked ${checkedFresh ? 'up-checked-fresh' : 'up-checked-stale'}">Checked ${fmtChecked(lastChecked)}</span>` : ''}
      ${autoCheck ? `<span class="up-checked up-autocheck" title="Last automatic background check: ${autoCheck.checked} updates, ${autoCheck.security} security">Auto-checked ${fmtChecked(autoCheck.ts)}</span>` : ''}`;
    wireFilters(host);
    // The chip points at the Pi-hole row below.
    const piGo = $('[data-up=piholego]', host);
    if (piGo) piGo.onclick = () => {
      const row = $('[data-up=pirow]', host);
      if (!row) return;
      row.scrollIntoView({ behavior: 'smooth', block: 'center' });
      row.classList.remove('up-app-row-flash'); void row.offsetWidth; row.classList.add('up-app-row-flash');
    };
    renderApps(host);

    $('[data-up=actions]', host).innerHTML =
      ACTION_BTN('refresh', ICN.refresh, 'Check for updates')
      + ACTION_BTN('security', ICN.shield, sec ? `Install security updates (${sec})` : 'No security updates', 'up-act-sec', !sec)
      + ACTION_BTN('selected', ICN.download, 'Update selected (0)', 'up-btn-sel', selected.size === 0)
      + ACTION_BTN('full', ICN.rocket, `Full Upgrade (${updates.length})`, 'up-act-danger', !updates.length)
      + ACTION_BTN('firmware', ICN.chip, (fwPkgs || fw) ? `Update Firmware (${fwPkgs})` : 'Firmware (0)', 'up-act-fw', !(fwPkgs || fw));
    wireActions(host);

    $('[data-up=table]', host).innerHTML = updates.length ? `
      <p class="up-sec-hint">Security tags (CVEs / urgency) are detected during \u201cCheck for updates\u201d by scanning each changelog directly from the archive \u2014 no full package download.</p>
      <div class="up-table-scroll">
      <table class="inv-table up-table inv-table-fixed">
        <colgroup><col style="width:34px"><col style="width:12%"><col style="width:19%"><col style="width:12%"><col style="width:12%"><col style="width:64px"><col style="width:9%"><col style="width:9%"><col style="width:10%"><col style="width:7%"><col style="width:52px"></colgroup>
        <thead><tr><th><input type="checkbox" data-up="all"></th><th>Package</th><th>Description</th><th>Installed</th><th>Available</th><th>Size</th><th>Released</th><th>Last updated</th><th>Tags</th><th>Urgency</th><th>View</th></tr></thead>
        <tbody>${filteredUpdates().map((u) => `
          <tr>
            <td><input type="checkbox" class="up-cb" data-pkg="${esc(u.package)}" ${selected.has(u.package) ? 'checked' : ''}></td>
            <td><div class="up-pkg-cell"><b>${esc(u.package)}</b><button class="up-about-btn" data-about="${esc(u.package)}" title="What is ${esc(u.package)}?" aria-label="About ${esc(u.package)}">${ICN.info}</button></div></td>
            <td class="inv-dim inv-desc">${esc(u.description || '')}</td>
            <td class="inv-dim up-ver">${esc(u.installed || '—')}</td>
            <td class="up-new up-ver">${esc(u.candidate)}</td>
            <td class="inv-dim">${u.sizeBytes ? fmtBytes(u.sizeBytes) : '—'}</td>
            <td class="inv-dim">${u.releaseDate ? rapisysFmtDate(u.releaseDate) : '—'}</td>
            <td class="inv-dim">${u.installedAt ? rapisysFmtDate(u.installedAt) : '—'}</td>
            <td class="up-tags-cell"><div class="up-tags-stack">${u.security ? '<span class="up-tag up-tag-sec">security</span>' : ''}${u.cves ? `<span class="up-tag up-tag-cve">${u.cves} CVE${u.cves > 1 ? 's' : ''}</span>` : ''}${u.kernel ? '<span class="up-tag up-tag-kern">kernel</span>' : ''}${u.firmware ? '<span class="up-tag up-tag-fw">firmware</span>' : ''}${u.rpi ? '<span class="up-tag up-tag-rpi">raspberry pi</span>' : ''}${u.rebuild ? '<span class="up-tag up-tag-rebuild" title="Binary-only rebuild: same source, recompiled against updated libraries. Worth installing, but nothing changes functionally.">rebuild</span>' : ''}${u.reboot ? REBOOT_TAG : ''}</div></td>
            <td>${urgBadge(u.urgency)}</td>
            <td><button class="up-link" data-changelog="${esc(u.package)}">view</button></td>
          </tr>`).join('')}</tbody>
      </table></div>` : `
      <div class="up-uptodate">
        <div class="up-uptodate-ring">${ICN.check || '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M20 6L9 17l-5-5"/></svg>'}</div>
        <div class="up-uptodate-title">${piholeUpd?.updateAvailable ? 'Packages are up to date' : 'System is up to date \u{1F389}'}</div>
        <div class="up-uptodate-sub">${piholeUpd?.updateAvailable ? 'No package, security, kernel, firmware, or Raspberry Pi updates are pending. Pi-hole has an update above.'
          : piholeUpd?.installed && !piholeUpd.checkError ? 'No package, security, kernel, firmware, Raspberry Pi, or Pi-hole updates are pending.'
          : 'No package, security, kernel, firmware, or Raspberry Pi updates are pending.'}</div>
        ${lastChecked ? `<div class="up-uptodate-meta">Last checked ${fmtChecked(lastChecked)}</div>` : ''}
      </div>`;
    wireTable(host);
  }

  function wireActions(host) {
    const refresh = $('[data-up=refresh]', host);
    if (refresh) refresh.onclick = () => {
      if (streaming) { toast('info', 'Updates', 'A check is already running'); return; }
      streaming = true;
      refresh.disabled = true; refresh.classList.add('up-btn-busy', 'up-btn-glow');
      refresh.innerHTML = '<span class="up-spinner-sm"></span><span>Checking…</span>';
      const scanStart = Date.now();
      const setProg = (label, done, total) => {
        // Determinate progress with % and ETA when we have counts; the chips
        // row just shows a quiet status (no redundant "working…" pill).
        let pct = 0, eta = '';
        if (total > 0) {
          pct = Math.round((done / total) * 100);
          const elapsed = (Date.now() - scanStart) / 1000;
          if (done > 0) {
            const perItem = elapsed / done;
            const remain = Math.max(0, Math.round(perItem * (total - done)));
            eta = remain >= 60 ? `~${Math.floor(remain / 60)}m ${remain % 60}s left` : `~${remain}s left`;
          }
        }
        $('[data-up=table]', host).innerHTML = total > 0
          ? `<div class="up-scan-status">
               <div class="up-progbar"><span style="width:${pct}%"></span></div>
               <div class="up-prog-meta"><span>${esc(label)}</span><span class="up-prog-pct">${pct}% · ${done}/${total}${eta ? ' · ' + eta : ''}</span></div>
             </div>`
          : `<div class="up-scan-status"><div class="up-scanbar up-scanbar-active"><span></span></div><p class="up-scan-label">${esc(label)}</p></div>`;
      };
      setProg('Running apt-get update…');
      const ev = new EventSource('/api/updates/refresh/stream');
      ev.addEventListener('progress', (e) => {
        const p = JSON.parse(e.data);
        if (p.phase === 'apt-update') setProg('Updating package index…');
        else if (p.phase === 'listing') setProg('Listing upgradable packages…');
        else if (p.phase === 'scanning') setProg(`Scanning ${p.pkg || ''}`.trim(), p.done || 0, p.total || 0);
      });
      ev.addEventListener('done', async (e) => {
        ev.close();
        let unscanned = []; try { unscanned = JSON.parse(e.data).unscanned || []; } catch { /* */ }
        // Pi-hole is updated outside apt; check it as the last step. A failure
        // here is shown on its row, never fails the package check.
        let pihole = null;
        if (piholeUpd?.installed) {
          setProg('Checking Pi-hole…');
          pihole = await api('/network/dns/pihole/update-check').catch(() => null);
        }
        streaming = false; refresh.classList.remove('up-btn-glow');
        await load(host);
        toast('success', 'Updates', pihole?.updateAvailable ? 'Check complete: Pi-hole has an update' : 'Check complete');
        if (unscanned.length) promptLargeScan(host, unscanned);
      });
      ev.addEventListener('error', (e) => { let m = 'check failed'; try { m = JSON.parse(e.data).message; } catch { /* */ } ev.close(); streaming = false; refresh.classList.remove('up-btn-glow'); toast('error', 'Updates', m); render(host); });
    };
    const sec = $('[data-up=security]', host);
    if (sec) sec.onclick = () => confirmUpgrade(host, { packages: updates.filter((u) => u.security).map((u) => u.package), label: 'security updates' });
    const selBtn = $('[data-up=selected]', host);
    if (selBtn) selBtn.onclick = () => confirmUpgrade(host, { packages: [...selected], label: `${selected.size} selected package(s)` });
    const full = $('[data-up=full]', host);
    if (full) full.onclick = () => confirmFull(host);
    const fw = $('[data-up=firmware]', host);
    if (fw) fw.onclick = () => updateFirmware(host);
  }

  function wireTable(host) {
    const all = $('[data-up=all]', host);
    if (all) all.onclick = () => {
      if (all.checked) updates.forEach((u) => selected.add(u.package)); else selected.clear();
      render(host);
    };
    host.querySelectorAll('.up-cb').forEach((cb) => cb.onclick = () => {
      if (cb.checked) selected.add(cb.dataset.pkg); else selected.delete(cb.dataset.pkg);
      const b = $('[data-up=selected]', host);
      if (b) { b.disabled = selected.size === 0; b.classList.toggle('up-btn-dim', selected.size === 0); const sp = b.querySelector('span'); if (sp) sp.textContent = `Update selected (${selected.size})`; }
    });
    host.querySelectorAll('[data-changelog]').forEach((b) => b.onclick = () => showChangelog(host, b.dataset.changelog));
    host.querySelectorAll('[data-about]').forEach((b) => b.onclick = () => showAbout(host, b.dataset.about));
    const b = $('[data-up=selected]', host);
    if (b) { b.disabled = selected.size === 0; b.classList.toggle('up-btn-dim', selected.size === 0); const sp = b.querySelector('span'); if (sp) sp.textContent = `Update selected (${selected.size})`; }
  }

  function promptLargeScan(host, pkgs) {
    const list = pkgs.slice(0, 8).map(esc).join(', ') + (pkgs.length > 8 ? `, +${pkgs.length - 8} more` : '');
    const msg = `<b>${pkgs.length}</b> large package(s) couldn't be scanned for security info from the archive headers and need a full download to check:`
      + `<br><br><span class="up-confirm-list">${list}</span>`
      + `<br><br>Download them now to complete security tagging?`;
    rapisysConfirm(msg, { confirmLabel: `Download ${pkgs.length}`, html: true }).then((ok) => { if (ok) scanLarge(host, pkgs); });
  }

  function scanLarge(host, pkgs) {
    if (streaming) return;
    streaming = true;
    const panel = $('[data-up=progress]', host);
    panel.style.display = 'block';
    panel.className = 'up-progress';
    panel.innerHTML = '<div class="up-progress-head"><b>Scanning large packages…</b><span class="up-spinner"></span></div><div class="up-scanlarge" data-up="sl"></div>';
    const slEl = panel.querySelector('[data-up=sl]');
    const ev = new EventSource(`/api/updates/scan-large/stream?packages=${encodeURIComponent(pkgs.join(','))}`);
    ev.addEventListener('pkg', (e) => { const p = JSON.parse(e.data); slEl.innerHTML = `<div class="up-sl-row"><span>${esc(p.pkg)} (${p.index}/${p.total})</span><span class="up-sl-pct" data-pct>starting…</span></div><div class="up-progbar"><span data-bar style="width:0%"></span></div>`; });
    ev.addEventListener('progress', (e) => { const p = JSON.parse(e.data); const pct = p.pct || 0; const bar = slEl.querySelector('[data-bar]'); const pc = slEl.querySelector('[data-pct]'); if (bar) bar.style.width = pct + '%'; if (pc) pc.textContent = `${pct}% · ${(p.downloaded/1e6).toFixed(1)}/${p.total?(p.total/1e6).toFixed(1):'?'} MB`; });
    ev.addEventListener('tagged', (e) => { const t = JSON.parse(e.data); const u = updates.find((x) => x.package === t.pkg); if (u) { u.security = t.security; u.cves = t.cves; u.urgency = t.urgency; } });
    ev.addEventListener('done', () => { ev.close(); streaming = false; panel.style.display = 'none'; load(host); toast('success', 'Updates', 'Large packages scanned'); });
    ev.addEventListener('error', () => { ev.close(); streaming = false; });
  }

  function downloadFullChangelog(host, pkg) {
    const t0 = Date.now();
    logCache[pkg] = { downloading: true, pct: 0, mb: '0.0', totalMb: '?', elapsed: '0' };
    render(host);
    const ev = new EventSource(`/api/updates/changelog/${encodeURIComponent(pkg)}/full/stream`);
    ev.addEventListener('progress', (e) => {
      const p = JSON.parse(e.data);
      const c = logCache[pkg]; if (!c || !c.downloading) return;
      c.pct = p.pct || 0;
      c.mb = (p.downloaded / 1e6).toFixed(1);
      c.totalMb = p.total ? (p.total / 1e6).toFixed(1) : '?';
      c.elapsed = ((Date.now() - t0) / 1000).toFixed(0);
      if (expandedLog === pkg) render(host);
    });
    ev.addEventListener('done', (e) => {
      ev.close();
      const r = JSON.parse(e.data);
      if (!r.changelog) { logCache[pkg] = { plain: r.error || 'No changelog available.' }; if (expandedLog === pkg) render(host); return; }
      const ver = r.candidateVersion ? decodeURIComponent(r.candidateVersion) : null;
      const body = r.changelog;
      let newBlock = body, rest = '';
      const lines = body.split('\n'); let splitAt = -1, seen = false;
      for (let i = 0; i < lines.length; i++) { if (/^\S.*\([^)]+\)\s/.test(lines[i])) { if (seen) { splitAt = i; break; } seen = true; } }
      if (splitAt > 0) { newBlock = lines.slice(0, splitAt).join('\n'); rest = lines.slice(splitAt).join('\n'); }
      logCache[pkg] = { head: ver ? `▼ Changes in ${ver} (new version)` : '', newBlock, rest, plain: '' };
      if (r.security !== undefined) { const u = updates.find((x) => x.package === pkg); if (u) { u.security = r.security; u.cves = r.cves || 0; u.urgency = r.urgency; } }
      if (expandedLog === pkg) render(host);
    });
    ev.addEventListener('error', () => { ev.close(); logCache[pkg] = { plain: 'Download failed.' }; if (expandedLog === pkg) render(host); });
  }

  // Best-effort link to upstream release notes for packages with stub changelogs.
  // Conservative: only emits a link for known vendor families we can map safely.
  function upstreamReleaseLink(pkg) {
    const p = String(pkg || '');
    const link = (url, label) => `Upstream release notes: <a href="${url}" target="_blank" rel="noopener" class="up-cl-extlink">${label} ↗</a>`;
    // Docker's distributed plugins/components → moby/docker GitHub releases.
    if (/^docker-/.test(p) || p === 'docker-ce' || p === 'containerd.io') return link('https://github.com/docker/docker/releases', 'Docker releases');
    // Vendor packages installed from their own apt repos that ship no Debian
    // changelog — link to each project's own release notes / changelog.
    if (p === 'tailscale') return link('https://tailscale.com/changelog', 'Tailscale changelog');
    if (p === 'gh') return link('https://github.com/cli/cli/releases', 'GitHub CLI releases');
    if (p === 'code' || p === 'code-insiders') return link('https://code.visualstudio.com/updates', 'VS Code release notes');
    if (p === 'cloudflared') return link('https://github.com/cloudflare/cloudflared/releases', 'cloudflared releases');
    if (p === 'claude-desktop') return link('https://claude.com/docs/cowork/changelog', 'Claude Desktop release notes');
    return 'Check the project\'s own release page for what changed.';
  }

  // Parse a changelog into version sections (header + body), newest first.
  function parseSections(body) {
    const lines = String(body || '').split('\n');
    const re = /^(\S+)\s+\(([^)]+)\)\s+(\S+);\s*(.*)$/;
    const sections = []; let cur = null;
    for (const line of lines) {
      const m = line.match(re);
      if (m) { cur = { version: m[2], dist: m[3], meta: m[4], lines: [line] }; sections.push(cur); }
      else if (cur) cur.lines.push(line);
      else { cur = { version: '(header)', dist: '', meta: '', lines: [line] }; sections.push(cur); }
    }
    return sections;
  }

  // A "stub" changelog: entries that carry no real notes, just a version
  // header and maybe a bare "Version: x" line (common in vendor-built
  // packages like Docker's, which don't ship hand-written Debian changelogs).
  function isStubChangelog(sections) {
    if (!sections.length) return false;
    return !sections.some((s) => s.lines.slice(1).some((ln) => {
      const t = ln.trim();
      if (!t || t.startsWith('--')) return false;          // blank / maintainer trailer
      const bullet = t.replace(/^[*-]\s*/, '');
      if (/^version:\s*\S+$/i.test(bullet)) return false;  // bare "Version: vX"
      return bullet.length > 0;                            // any other content = real note
    }));
  }

  function openChangelogModal(host, pkg, data, installed) {
    // data: { changelog, candidateVersion, needsFull, error }
    const ov = el('div', 'wizard-overlay up-cl-overlay');
    const close = () => ov.remove();
    const expanded = new Set();        // version indices currently expanded
    let activeIdx = null;
    let settled = false;               // true once the changelog fetch has resolved (any outcome)
    const headerActions = () => `${settled
      ? `<button class="up-btn up-act-fw" data-cl="update" title="Update this package now">${ICN.download}<span>Update</span></button>`
      : ''}<button class="up-link" data-cl="close">close ✕</button>`;
    const renderBody = () => {
      if (data.error) return `<p class="up-cl-empty">${esc(data.error)}</p>`;
      if (data.noChangelog) {
        return `<div class="up-cl-needfull">
            <p class="up-cl-empty">This package doesn't ship a bundled changelog.</p>
            <p class="up-cl-stubnote">${upstreamReleaseLink(pkg)}</p>
            <button class="up-cl-retry" data-cl="retry">Try again</button>
            <div class="up-cl-dlprog" data-cl="dlprog" style="display:none"></div>
          </div>`;
      }
      const candE = parseVerEpoch(data.candidateVersion);
      const instE = parseVerEpoch(installed);
      const de = candE != null ? candE : (instE != null ? instE : 0);
      const sections = parseSections(data.changelog).filter((s) => s.version !== '(header)');
      // Detect a "stub" changelog: entries that carry no real notes — just a
      // version header and maybe a bare "Version: x" line (common in vendor-built
      // packages like Docker's, which don't ship hand-written Debian changelogs).
      const isStub = isStubChangelog(sections);
      const stubNote = isStub
        ? `<p class="up-cl-stubnote">This package ships only a minimal changelog — its build doesn't include detailed release notes${/docker/i.test(pkg) ? ` (Docker's packages are built without hand-written Debian changelogs)` : ''}. ${upstreamReleaseLink(pkg)}</p>`
        : '';
      // Which entries actually post-date what's installed. `+bN` binNMUs are
      // binary-only rebuilds: Debian's buildds produce them with no source
      // change, so they get no source-changelog entry. dirmngr going from
      // 2.4.7-21+deb13u1+b3 to +b4 is one — its newest changelog entry is
      // 2.4.7-21+deb13u1, which is ALREADY INSTALLED. Styling section 0 as
      // "the candidate's entry" on index alone therefore presented installed
      // notes (CVEs, urgency=high) as if they were the incoming change, and
      // contradicted the security tags, which correctly found nothing new.
      const isNewer = (s) => !!installed && cVercmp(s.version, installed, de) > 0;
      const newestIdx = sections.findIndex(isNewer);   // -1 when nothing is new
      const noNewEntries = sections.length > 0 && newestIdx === -1;
      // With no installed version to compare against we can't tell, so fall
      // back to the old behaviour and treat the first entry as the newest.
      const highlightIdx = installed ? newestIdx : (sections.length ? 0 : -1);
      // A large package (needsFull) shows the INSTALLED changelog until the new
      // one is downloaded, so "nothing newer" there is expected, not a rebuild.
      const rebuildNote = noNewEntries && !data.needsFull
        ? `<p class="up-cl-stubnote">No source changes: <b>${esc(data.candidateVersion || 'the new version')}</b> is a binary rebuild of the installed version. Every entry below is already installed.</p>`
        : '';
      // expand every genuinely-new entry by default, since the CVE tag counts
      // them all (or the first entry when nothing is new, so the modal never
      // opens blank)
      if (activeIdx === null && sections.length) {
        const start = highlightIdx >= 0 ? highlightIdx : 0;
        activeIdx = start; expanded.add(start);
        sections.forEach((s, i) => { if (isNewer(s)) expanded.add(i); });
      }
      // Same unique count as the row's CVE tag. An update can span releases and
      // the +rpt fork repeats its Debian entry, so the ids listed can repeat.
      const newSections = sections.filter(isNewer);
      const newCveIds = newSections.flatMap((s) => s.lines.join('\n').match(/CVE-\d{4}-\d+/g) || []);
      const newCveCount = new Set(newCveIds).size;
      const cveSummary = newCveCount
        ? `<p class="up-cl-summary"><span class="up-tag up-tag-cve">${newCveCount} CVE${newCveCount > 1 ? 's' : ''}</span><span>across ${newSections.length} new entr${newSections.length > 1 ? 'ies' : 'y'}.${newCveIds.length > newCveCount ? ' Repeats are counted once.' : ''}</span></p>`
        : '';
      const nav = sections.map((s, i) => {
        const isNewest = i === highlightIdx;   // only a genuinely-new entry is cyan
        const isActive = i === activeIdx;
        return `<button class="up-cl-navitem ${isNewest ? 'up-cl-nav-new' : ''} ${isActive ? 'up-cl-nav-active' : ''}" data-nav="${i}">${esc(s.version)}${isNewest ? ' <span class="up-cl-newdot">●</span>' : ''}</button>`;
      }).join('');
      const bodyHtml = sections.map((s, i) => {
        const isNew = isNewer(s);
        const isNewest = i === highlightIdx;
        const open = expanded.has(i);
        const headerLine = s.lines[0] || s.version;
        const restLines = s.lines.slice(1).join('\n');
        return `<div class="up-cl-sec ${isNew ? 'up-cl-sec-new' : ''} ${isNewest ? 'up-cl-sec-newest' : ''}" id="sec${i}">
            <button class="up-cl-sechead ${open ? 'open' : ''}" data-sec="${i}">
              <span class="up-cl-caret">${open ? '▾' : '▸'}</span>
              <span class="up-cl-sechdr">${hlSec(headerLine)}</span>
            </button>
            ${open ? `<pre class="up-cl-pre ${isNewest ? 'up-cl-pre-cyan' : ''}">${hlSec(restLines)}</pre>` : ''}
          </div>`;
      }).join('');
      return `<div class="up-cl-layout">
          <div class="up-cl-nav">${nav || '<span class="up-cl-empty">No versions</span>'}</div>
          <div class="up-cl-content" data-cl="content">${rebuildNote}${cveSummary}${bodyHtml}${stubNote}</div>
        </div>`;
    };
    // Large package: the notice + download live in their own bar OUTSIDE
    // [data-cl=main], so expanding a section or picking a version (which
    // re-renders main) never wipes a download that is in progress.
    const renderBar = () => (data.needsFull && !data.error
      ? `<div class="up-cl-needfull-bar">
          <p>Large package: the new version's changelog isn't cached yet. These are the notes for the <b>installed</b> version.</p>
          <button class="up-btn up-act-fw" data-cl="dl">${ICN.download}<span>Download New Changelog</span></button>
          <div class="up-cl-dlprog" data-cl="dlprog" style="display:none"></div>
        </div>`
      : '');
    const instTitle = installed ? ` <span class="up-cl-inst">(installed: ${esc(installed)})</span>` : '';
    ov.innerHTML = `<div class="wizard card up-cl-modal">
        <div class="up-cl-head">
          <div><b>${esc(pkg)}</b> <span class="inv-dim">changelog</span>${data.candidateVersion ? ` <span class="up-cl-ver">→ ${esc(decodeURIComponent(data.candidateVersion))}</span>` : ''}${instTitle}</div>
          <div class="up-cl-head-actions" data-cl="headactions">${headerActions()}</div>
        </div>
        <div data-cl="bar">${renderBar()}</div>
        <div class="up-cl-main" data-cl="main">${data.changelog || data.needsFull || data.error ? renderBody() : '<div class="up-log-loading"><span class="up-spinner-sm"></span>Loading changelog…</div>'}</div>
      </div>`;
    document.body.appendChild(ov);
    const wire = () => {
      ov.querySelector('[data-cl=close]').onclick = close;
      const upd = ov.querySelector('[data-cl=update]');
      if (upd) upd.onclick = () => { close(); confirmUpgrade(host, { packages: [pkg], label: pkg }); };
      // sidebar nav: set active, expand it, scroll to it
      ov.querySelectorAll('[data-nav]').forEach((b) => b.onclick = () => {
        const i = Number(b.dataset.nav);
        activeIdx = i; expanded.add(i);
        ov.querySelector('[data-cl=main]').innerHTML = renderBody(); wire();
        const t = ov.querySelector('#sec' + i);
        if (t) t.scrollIntoView({ behavior: 'smooth', block: 'start' });
      });
      // section header: toggle expand/collapse
      ov.querySelectorAll('[data-sec]').forEach((b) => b.onclick = () => {
        const i = Number(b.dataset.sec);
        expanded.has(i) ? expanded.delete(i) : expanded.add(i);
        activeIdx = i;
        ov.querySelector('[data-cl=main]').innerHTML = renderBody(); wire();
      });
      const dl = ov.querySelector('[data-cl=dl]');
      if (dl) dl.onclick = () => downloadFullToModal(host, pkg, ov, installed);
      const retry = ov.querySelector('[data-cl=retry]');
      if (retry) retry.onclick = () => downloadFullToModal(host, pkg, ov, installed);
    };
    wire();
    ov.addEventListener('click', (e) => { if (e.target === ov) close(); });
    ov.addEventListener('keydown', (e) => { if (e.key === 'Escape') close(); });
    ov._rerender = (newData) => {
      Object.assign(data, newData); settled = true; activeIdx = null; expanded.clear();
      ov.querySelector('[data-cl=headactions]').innerHTML = headerActions();
      ov.querySelector('[data-cl=bar]').innerHTML = renderBar();
      ov.querySelector('[data-cl=main]').innerHTML = renderBody();
      wire();
    };
    return ov;
  }

  function parseVerEpoch(v) { const m = String(v || '').match(/^(\d+):/); return m ? parseInt(m[1], 10) : null; }

  function downloadFullToModal(host, pkg, ov, installed) {
    const prog = ov.querySelector('[data-cl=dlprog]');
    const btn = ov.querySelector('[data-cl=dl]') || ov.querySelector('[data-cl=retry]');
    if (btn) btn.disabled = true;
    if (prog) { prog.style.display = 'block'; prog.innerHTML = '<div class="up-dl-row"><span class="up-spinner-sm"></span><span>Starting…</span></div><div class="up-progbar"><span data-bar style="width:0%"></span></div>'; }
    const t0 = Date.now();
    const ev = new EventSource(`/api/updates/changelog/${encodeURIComponent(pkg)}/full/stream`);
    ev.addEventListener('progress', (e) => {
      const p = JSON.parse(e.data); const pct = p.pct || 0;
      if (prog) { const bar = prog.querySelector('[data-bar]'); if (bar) bar.style.width = pct + '%';
        prog.querySelector('span:last-of-type'); prog.querySelector('.up-dl-row').innerHTML = `<span class="up-spinner-sm"></span><span>${pct}% · ${(p.downloaded/1e6).toFixed(1)}/${p.total?(p.total/1e6).toFixed(1):'?'} MB · ${((Date.now()-t0)/1000).toFixed(0)}s</span>`; }
    });
    ev.addEventListener('done', (e) => {
      ev.close(); const r = JSON.parse(e.data);
      logCache[pkg] = undefined; // invalidate
      const u = updates.find((x) => x.package === pkg);
      if (r.security !== undefined && u) { u.security = r.security; u.cves = r.cves || 0; u.urgency = r.urgency; render(host); }
      if (r.changelog) {
        if (ov._rerender) ov._rerender({ changelog: r.changelog, candidateVersion: r.candidateVersion, needsFull: false, noChangelog: false, error: null });
      } else {
        // still nothing even after the source-package fallback — settle on the
        // "no changelog" state (the backend has now persisted a marker).
        if (ov._rerender) ov._rerender({ changelog: '', needsFull: false, noChangelog: true, error: null });
      }
    });
    ev.addEventListener('error', () => { ev.close(); if (prog) prog.innerHTML = '<span class="up-cl-empty">Download failed.</span>'; if (btn) btn.disabled = false; });
  }

  // "About" panel: what a package is, why it is installed, and where to read
  // more. Facts come straight from apt via the agent (GET /updates/about/:pkg).
  // From the confirm card, `opts` carries the plan's versions and hides the
  // footer actions (the card itself already offers changelog and install).
  async function showAbout(host, pkg, opts = {}) {
    const u = updates.find((x) => x.package === pkg) || {};
    const actions = opts.actions !== false;
    const from = opts.from !== undefined ? opts.from : u.installed;
    const to = opts.to !== undefined ? opts.to : u.candidate;
    const verText = to ? `${from ? `${esc(from)} → ` : 'new · '}${esc(to)}` : from ? `${esc(from)} · removed` : '';
    const ov = el('div', 'wizard-overlay');
    const close = () => ov.remove();
    ov.innerHTML = `<div class="wizard card up-ab-modal" role="dialog" aria-label="About ${esc(pkg)}" tabindex="-1">
        <div class="up-cl-head">
          <div class="up-ab-title"><b>${esc(pkg)}</b><span class="inv-dim">about</span>${verText ? `<span class="up-cl-ver">${verText}</span>` : ''}</div>
          <div class="up-cl-head-actions"><button class="up-link" data-ab="x">close ✕</button></div>
        </div>
        <div class="up-ab-body" data-ab="body"><div class="up-log-loading"><span class="up-spinner-sm"></span>Reading package info…</div></div>
        <div class="up-ab-foot">
          <button class="action-btn set-btn-cancel" data-ab="x">Close</button>
          ${actions ? `<button class="action-btn set-btn-edit" data-ab="cl">${ICN.book}<span>View changelog</span></button>` : ''}
          ${actions && u.candidate ? `<button class="action-btn set-btn-edit" data-ab="upd">${ICN.download}<span>Update</span></button>` : ''}
        </div>
      </div>`;
    document.body.appendChild(ov);
    ov.querySelectorAll('[data-ab=x]').forEach((b) => b.onclick = close);
    const cl = ov.querySelector('[data-ab=cl]');
    if (cl) cl.onclick = () => { close(); showChangelog(host, pkg); };
    const upd = ov.querySelector('[data-ab=upd]');
    if (upd) upd.onclick = () => { close(); confirmUpgrade(host, { packages: [pkg], label: pkg }); };
    ov.addEventListener('click', (e) => { if (e.target === ov) close(); });
    ov.addEventListener('keydown', (e) => { if (e.key === 'Escape') close(); });
    ov.querySelector('.up-ab-modal').focus();

    const body = ov.querySelector('[data-ab=body]');
    let d;
    try { d = await api(`/updates/about/${encodeURIComponent(pkg)}`); }
    catch (err) {
      const old = /not allowed|unknown op/i.test(err.message);
      body.innerHTML = `<div class="up-cl-stubnote up-ab-err">${old
        ? 'The host agent does not know this operation yet. Reinstall the agent on this Pi and try again.'
        : `Could not read package info: ${esc(err.message)}`}</div>`;
      return;
    }
    if (!ov.isConnected) return;
    const CHIPS = 8;
    const chip = (n) => `<span class="up-ab-chip">${esc(n)}</span>`;
    const chipsHtml = (all) => {
      const shown = all ? d.requiredBy : d.requiredBy.slice(0, CHIPS);
      const rest = d.requiredByCount - shown.length;
      if (!shown.length) return '';
      return `<div class="up-ab-chips">${shown.map(chip).join('')}${rest > 0
        ? (all ? `<span class="up-ab-chip">and ${rest.toLocaleString()} more</span>` : `<button class="up-ab-chip up-ab-chip-more" data-ab="more">+${rest.toLocaleString()} more</button>`)
        : ''}</div>`;
    };
    const n = d.requiredByCount;
    const pl = (k) => `${k.toLocaleString()} installed package${k === 1 ? '' : 's'}`;
    const why = (all) => {
      if (d.essential || d.protected) return `<div class="up-ab-why up-ab-why-ess"><strong>Core system package.</strong> ${d.essential ? 'Marked essential: the system cannot run without it, so it can never be removed.' : 'Marked protected: the system needs it to boot, so apt refuses to remove it.'}${n ? ` Used by <strong>${pl(n)}</strong>.` : ''}${chipsHtml(all)}</div>`;
      if (d.manual) return `<div class="up-ab-why up-ab-why-manual"><strong>You installed this directly</strong> (marked manual in apt). ${n ? `Also used by <strong>${pl(n)}</strong>:` : 'Nothing else depends on it.'}${chipsHtml(all)}</div>`;
      const by = d.manualDependents || [];
      return `<div class="up-ab-why"><strong>Installed automatically</strong>${by.length ? ` as a dependency of <strong>${by.slice(0, 3).map(esc).join(', ')}</strong>${by.length > 3 ? ` and ${by.length - 3} more you installed` : ''}` : ' as a dependency'}. ${n ? `Needed by <strong>${pl(n)}</strong>:` : 'Nothing installed depends on it anymore, so <code>apt autoremove</code> may remove it.'}${chipsHtml(all)}</div>`;
    };
    const desc = (d.description || []).map((b) => Array.isArray(b)
      ? `<ul>${b.map((li) => `<li>${esc(li)}</li>`).join('')}</ul>` : `<p>${esc(b)}</p>`).join('');
    const tags = `${u.security ? '<span class="up-tag up-tag-sec">security</span>' : ''}${u.cves ? `<span class="up-tag up-tag-cve">${u.cves} CVE${u.cves > 1 ? 's' : ''}</span>` : ''}${u.kernel ? '<span class="up-tag up-tag-kern">kernel</span>' : ''}${u.firmware ? '<span class="up-tag up-tag-fw">firmware</span>' : ''}${u.rpi ? '<span class="up-tag up-tag-rpi">raspberry pi</span>' : ''}`;
    const archive = d.origin === 'raspberrypi' ? 'Raspberry Pi archive' : d.origin === 'debian' ? 'Debian archive' : d.originHost || null;
    const fact = (k, v, mono) => v ? `<dt>${k}</dt><dd${mono ? ' class="mono"' : ''}>${v}</dd>` : '';
    const links = [];
    const linkBtn = (href, label) => `<a class="up-ab-linkbtn" href="${esc(href)}" target="_blank" rel="noopener noreferrer">${ICN.link}${label}</a>`;
    if (d.homepage) links.push(linkBtn(d.homepage, 'Project homepage'));
    if (d.origin === 'debian') {
      links.push(linkBtn(`https://packages.debian.org/${encodeURIComponent(pkg)}`, 'Debian package page'));
      links.push(linkBtn(`https://tracker.debian.org/pkg/${encodeURIComponent(d.source)}`, 'Debian tracker'));
    }
    const summary = d.summary || u.description || '';
    const render = (all) => {
      body.innerHTML = `
        ${summary ? `<div class="up-ab-summary">${esc(summary.charAt(0).toUpperCase() + summary.slice(1))}</div>` : ''}
        ${tags ? `<div class="up-ab-tags">${tags}</div>` : ''}
        ${desc ? `<div class="up-ab-desc">${desc}</div>` : ''}
        <div class="up-ab-sect"><div class="up-ab-h">${ICN.share}Why is this installed?</div>${why(all)}</div>
        <div class="up-ab-sect"><div class="up-ab-h">${ICN.box}Package facts</div>
          <dl class="up-ab-facts">
            ${fact('Source', d.source && esc(d.source), true)}
            ${fact('Section', d.section && esc(d.section))}
            ${fact('Priority', d.priority && `${esc(d.priority)}${d.essential ? ' <span class="inv-dim">(essential)</span>' : d.protected ? ' <span class="inv-dim">(protected)</span>' : ''}`)}
            ${fact('Comes from', archive && esc(archive))}
            ${fact('Maintainer', d.maintainer && esc(d.maintainer))}
            ${fact('Installed size', d.installedSize ? fmtBytes(d.installedSize) : null)}
          </dl></div>
        ${links.length ? `<div class="up-ab-sect"><div class="up-ab-h">${ICN.book}Learn more</div><div class="up-ab-links">${links.join('')}</div></div>` : ''}`;
      const more = body.querySelector('[data-ab=more]');
      if (more) more.onclick = () => render(true);
    };
    render(false);
  }

  async function showChangelog(host, pkg) {
    const u = updates.find((x) => x.package === pkg);
    const installed = u ? u.installed : null;
    // open modal immediately with a loading state
    const ov = openChangelogModal(host, pkg, {}, installed);
    try {
      const r = await api(`/updates/changelog/${encodeURIComponent(pkg)}`);
      if (r.security !== undefined && u) { u.security = r.security; u.cves = r.cves || 0; u.urgency = r.urgency; render(host); }
      if (r.none) {
        // we've already downloaded this package and it has no changelog — offer
        // a manual retry (which re-downloads and tries the source package too).
        ov._rerender({ changelog: '', noChangelog: true, error: null });
        return;
      }
      const needsFull = (r.source === 'installed' || r.source === 'none');
      ov._rerender({ changelog: r.changelog || 'No changelog available.', candidateVersion: r.candidateVersion, needsFull, error: null });
    } catch (e) {
      ov._rerender({ error: 'Error: ' + e.message });
    }
  }

  async function confirmFull(host) {
    // typed confirmation for the big hammer
    const ov = el('div', 'wizard-overlay');
    ov.innerHTML = `<div class="wizard card rconfirm">
      <p class="rconfirm-msg">Full system upgrade (<b>apt dist-upgrade</b>) can install, remove, and change many packages at once. Type <b>UPGRADE</b> to confirm.</p>
      <input class="inv-search" data-up="typed" placeholder="Type UPGRADE" autocomplete="off" style="margin-bottom:12px">
      <div class="wz-row"><button class="action-btn rconfirm-danger" data-up="go" disabled>Full upgrade</button><button class="action-btn set-btn-cancel" data-up="cancel">Cancel</button></div>
    </div>`;
    document.body.appendChild(ov);
    const typed = ov.querySelector('[data-up=typed]'), go = ov.querySelector('[data-up=go]');
    typed.oninput = () => { go.disabled = typed.value.trim() !== 'UPGRADE'; };
    go.onclick = () => { ov.remove(); startUpgrade(host, { full: true, label: 'full system upgrade' }); };
    ov.querySelector('[data-up=cancel]').onclick = () => ov.remove();
    ov.addEventListener('click', (e) => { if (e.target === ov) ov.remove(); });
    setTimeout(() => typed.focus(), 50);
  }

  async function confirmUpgrade(host, { packages, label, onComplete = null }) {
    if (!packages || !packages.length) { toast('info', 'Updates', 'Nothing selected'); return; }
    const selectedSet = new Set(packages);
    // Run apt's dry-run first so we can show the FULL set of packages that will
    // actually change — including extras pulled in (e.g. selecting one Docker
    // package pulls in the others), not just what the user ticked.
    // Show a progress modal while the (potentially slow) simulation runs.
    const analyzing = el('div', 'wizard-overlay up-install-overlay');
    analyzing.innerHTML = `
      <div class="up-install-card" role="dialog" aria-modal="true">
        <div class="up-install-head"><div class="up-install-title"><span class="up-spinner"></span><b>Analyzing ${esc(label)}</b></div></div>
        <div class="up-install-bar"><div class="up-install-bar-fill" data-an="bar" style="width:8%;transition:width 0.3s ease"></div></div>
        <div class="up-install-status">Asking apt what will change — selected packages plus any dependencies…</div>
      </div>`;
    document.body.appendChild(analyzing);
    // Forward-only creep toward ~90% (never reverses); jumps to 100% on finish.
    const anBar = analyzing.querySelector('[data-an=bar]');
    let anPct = 8;
    const anTick = setInterval(() => { anPct = Math.min(90, anPct + 6); if (anBar) anBar.style.width = anPct + '%'; }, 300);
    const stopAnalyzing = () => { clearInterval(anTick); if (anBar) anBar.style.width = '100%'; setTimeout(() => analyzing.remove(), 150); };
    let plan = null, details = null;
    try { const r = await api('/updates/simulate', { method: 'POST', body: { packages } }); plan = r.plan || ''; details = Array.isArray(r.details) ? r.details : null; }
    catch (e) { plan = null; toast('error', 'Updates', `Could not analyze dependencies: ${e.message}`); }
    stopAnalyzing();

    // Prefer the server's parsed plan (versions, summaries, required-by);
    // fall back to parsing the raw text when the server sent none.
    if (plan && !details) {
      const parsed = parseAptPlan(plan);
      details = [...parsed.upgrade.map((n) => ({ name: n, action: 'upgrade' })), ...parsed.install.map((n) => ({ name: n, action: 'install' })),
        ...parsed.remove.map((n) => ({ name: n, action: 'remove' }))];
    }
    const byName = new Map((details || []).map((d) => [d.name, d]));
    const selItems = packages.map((n) => byName.get(n) || { name: n, action: 'upgrade' });
    const extras = (details || []).filter((d) => d.action !== 'remove' && !selectedSet.has(d.name));
    const removed = (details || []).filter((d) => d.action === 'remove');

    let msg = `Update <b>${packages.length}</b> selected package(s): ${esc(label)}?`;
    let onMount = null;
    if (plan) {
      msg += `<br><br><div data-plan></div>`;
      onMount = (root) => mountPlanRows(host, root.querySelector('[data-plan]'), { selItems, extras, removed });
    } else {
      msg += `<br><br><div class="up-cascade-list">${packages.slice(0, 30).map((p) => `<span class="up-cascade-pkg">${esc(p)}</span>`).join('')}</div><br>apt will also pull in any required dependencies.`;
    }
    // Count what apt will actually change, not just what was ticked, so the
    // button agrees with the "N package(s) will change in total" line.
    const changeCount = new Set([...packages, ...extras.map((d) => d.name)]).size;
    if (!await rapisysConfirm(msg, { confirmLabel: `Update ${changeCount}`, html: true, cls: plan ? 'up-plan' : '', onMount })) return;
    startUpgrade(host, { packages, label, onComplete });
  }

  // Expandable package rows for the upgrade confirm card. Each row opens in
  // place to show the package's summary, what pulls it in, and the changelog
  // entries newer than the installed version, fetched on first open through
  // the same endpoint (and cache) as the changelog modal.
  const PLAN_CARET = '<svg class="up-plan-caret" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><path d="m9 18 6-6-6-6"/></svg>';
  const PLAN_CAP = 60;
  function mountPlanRows(host, root, { selItems, extras, removed }) {
    if (!root) return;
    const st = new Map();   // name -> { open, loading, data, error, showOlder }
    const get = (n) => { if (!st.has(n)) st.set(n, {}); return st.get(n); };
    const upd = (n) => updates.find((u) => u.package === n);

    const tags = (d) => {
      const u = upd(d.name) || {};
      const t = [];
      if (d.action === 'install') t.push('<span class="up-tag up-tag-new">new</span>');
      if (u.security) t.push('<span class="up-tag up-tag-sec">security</span>');
      if (u.cves) t.push(`<span class="up-tag up-tag-cve">${u.cves} CVE${u.cves > 1 ? 's' : ''}</span>`);
      if (u.rebuild) t.push('<span class="up-tag up-tag-rebuild" title="Binary-only rebuild: same source, recompiled against updated libraries.">rebuild</span>');
      if (d.reboot || u.reboot) t.push(REBOOT_TAG);
      return t.join('');
    };
    const verHtml = (d) => {
      const from = d.from || upd(d.name)?.installed || null;
      const to = d.to || upd(d.name)?.candidate || null;
      if (d.action === 'remove') return from ? esc(from) : '';
      if (!to) return '';
      return from ? `${esc(from)} → <b>${esc(to)}</b>` : `<b>${esc(to)}</b>`;
    };

    const clHtml = (d, s) => {
      if (s.loading) return '<div class="up-plan-state"><span class="up-spinner-sm"></span>Loading changelog…</div>';
      if (s.error) return `<div class="up-plan-state up-plan-err">Could not load the changelog. <button class="up-link" data-plan-retry="${esc(d.name)}">Retry</button></div>`;
      const r = s.data;
      if (!r) return '';
      const full = `<button class="up-link" data-plan-full="${esc(d.name)}">Open full changelog</button>`;
      if (r.none) return `<div class="up-cl-stubnote">This package doesn't ship a bundled changelog. ${upstreamReleaseLink(d.name)}</div>`;
      if (r.source === 'installed' || r.source === 'none' || !r.changelog) {
        return `<div class="up-plan-state">Large package: the new version's changelog isn't cached yet. ${full}</div>`;
      }
      const installed = d.from || upd(d.name)?.installed || null;
      const sections = parseSections(r.changelog).filter((x) => x.version !== '(header)');
      const candE = parseVerEpoch(r.candidateVersion);
      const instE = parseVerEpoch(installed);
      const de = candE != null ? candE : (instE != null ? instE : 0);
      // New installs have nothing to compare against: the newest entry is "new".
      const isNewer = (x, i) => installed ? cVercmp(x.version, installed, de) > 0 : i === 0;
      const fresh = sections.filter(isNewer);
      const older = sections.filter((x, i) => !isNewer(x, i));
      const pre = (x, cls) => `<pre class="up-cl-pre ${cls}">${hlSec(x.lines.join('\n').trim())}</pre>`;
      let inner = '';
      if (!fresh.length && sections.length) inner += `<div class="up-cl-stubnote up-plan-note">Binary-only rebuild: same source, recompiled against updated libraries. No new changelog entry.</div>`;
      inner += fresh.map((x) => pre(x, 'up-cl-pre-new')).join('');
      if (isStubChangelog(sections)) inner += `<div class="up-cl-stubnote up-plan-note">This package ships only a minimal changelog. ${upstreamReleaseLink(d.name)}</div>`;
      if (s.showOlder) inner += older.slice(0, 5).map((x) => pre(x, 'up-plan-cl-older')).join('');
      const tools = [];
      if (older.length) {
        const what = fresh.length ? (installed ? 'installed entries' : 'older entries') : 'latest source entry';
        tools.push(`<button class="up-link" data-plan-older="${esc(d.name)}">${s.showOlder ? 'Hide' : 'Show'} ${what}</button>`);
      }
      tools.push(full);
      return `${inner ? `<div class="up-plan-cl">${inner}</div>` : ''}<div class="up-plan-tools">${tools.join('')}</div>`;
    };

    const rowHtml = (d, openable = true) => {
      const s = get(d.name);
      const open = openable && s.open;
      let body = '';
      if (open) {
        const summary = d.summary || upd(d.name)?.description || '';
        const req = (d.requiredBy || []).slice(0, 4).map((x) => `<span>${esc(x.name)}</span>${x.recommends ? ' (recommends)' : ''}`).join(', ');
        body = `<div class="up-plan-body">
            ${summary ? `<div class="up-plan-desc">${esc(summary)}</div>` : ''}
            ${req ? `<div class="up-plan-why">Required by ${req}${d.requiredBy.length > 4 ? ` +${d.requiredBy.length - 4} more` : ''}</div>` : ''}
            <div class="up-plan-clh"><span>${(d.from || upd(d.name)?.installed) ? 'What’s new since your version' : 'Changelog'}</span></div>
            ${clHtml(d, s)}
          </div>`;
      }
      return `<div class="up-plan-row${open ? ' open' : ''}">
          <div class="up-plan-headrow"><button type="button" class="up-plan-head" ${openable ? `data-plan-toggle="${esc(d.name)}" aria-expanded="${!!open}"` : 'disabled'}>
            ${openable ? PLAN_CARET : '<span class="up-plan-caret"></span>'}<span class="up-plan-name">${esc(d.name)}</span>
            <span class="up-plan-ver">${verHtml(d)}</span><span class="up-plan-tags">${tags(d)}</span>
          </button><button type="button" class="up-about-btn up-plan-about" data-plan-about="${esc(d.name)}" title="What is ${esc(d.name)}?" aria-label="About ${esc(d.name)}">${ICN.info}</button></div>${body}
        </div>`;
    };

    const group = (title, cls, arr, openable = true) => {
      if (!arr.length) return '';
      const more = arr.length > PLAN_CAP ? `<span class="inv-dim up-plan-more">+${arr.length - PLAN_CAP} more</span>` : '';
      return `<div class="up-cascade-grp"><span class="up-cascade-h ${cls}">${title} (${arr.length})</span>
          <div class="up-plan-list">${arr.slice(0, PLAN_CAP).map((d) => rowHtml(d, openable)).join('')}${more}</div></div>`;
    };

    // Warn before confirming when the plan includes packages that only take
    // effect after a reboot.
    const rebootNotice = () => {
      const rb = [...selItems, ...extras].filter((d) => d.reboot || upd(d.name)?.reboot).map((d) => d.name);
      if (!rb.length) return '';
      const list = rb.slice(0, 5).map((n) => `<code>${esc(n)}</code>`).join(', ') + (rb.length > 5 ? ` +${rb.length - 5} more` : '');
      return `<div class="up-plan-reboot">${ICN.power}<span><b>Reboot required afterwards.</b> ${list} only take${rb.length === 1 ? 's' : ''} effect after the Pi restarts. You'll be asked when the install finishes; nothing reboots on its own.</span></div>`;
    };

    const render = () => {
      const newCount = extras.filter((d) => d.action === 'install').length;
      const total = new Set([...selItems.map((d) => d.name), ...extras.map((d) => d.name)]).size;
      const anyOpen = extras.some((d) => get(d.name).open);
      const summary = `${total} package(s) will change in total${newCount ? `, ${newCount} new` : ''}${removed.length ? `, ${removed.length} removed` : ''}.`;
      root.innerHTML = group('You selected', 'up-cascade-sel', selItems)
        + group('Also installed/upgraded as dependencies', 'up-cascade-extra', extras)
        + group('Removed', 'up-cascade-rem', removed, false)
        + rebootNotice()
        + `<div class="up-plan-foot"><span class="inv-dim">${summary}</span>`
        + (extras.length ? `<button type="button" class="up-link" data-plan-all>${anyOpen ? 'Collapse all' : 'Expand all dependencies'}</button>` : '')
        + '</div>';
    };

    const load = async (name) => {
      const s = get(name);
      if (s.loading || s.data) return;
      s.loading = true; s.error = null; render();
      try { s.data = await api(`/updates/changelog/${encodeURIComponent(name)}`); }
      catch (e) { s.error = e.message; }
      s.loading = false;
      if (root.isConnected) render();
    };

    root.addEventListener('click', (e) => {
      const t = e.target.closest('[data-plan-toggle],[data-plan-older],[data-plan-retry],[data-plan-full],[data-plan-all],[data-plan-about]');
      if (!t) return;
      e.preventDefault();
      if (t.dataset.planToggle) {
        const s = get(t.dataset.planToggle); s.open = !s.open; render();
        if (s.open) load(t.dataset.planToggle);
      } else if (t.dataset.planOlder) {
        const s = get(t.dataset.planOlder); s.showOlder = !s.showOlder; render();
      } else if (t.dataset.planRetry) {
        load(t.dataset.planRetry);
      } else if (t.dataset.planAbout) {
        const d = [...selItems, ...extras, ...removed].find((x) => x.name === t.dataset.planAbout) || {};
        showAbout(host, t.dataset.planAbout, { from: d.from || upd(d.name)?.installed || null, to: d.to || upd(d.name)?.candidate || null, actions: false });
      } else if (t.dataset.planFull) {
        showChangelog(host, t.dataset.planFull);
      } else if (t.hasAttribute('data-plan-all')) {
        const open = !extras.some((d) => get(d.name).open);
        const shown = extras.slice(0, PLAN_CAP);
        shown.forEach((d) => { get(d.name).open = open; });
        render();
        if (open) shown.forEach((d) => load(d.name));
      }
    });
    render();
  }

  // Parse `apt-get -s` plan text into the packages it would install/upgrade/remove.
  function parseAptPlan(plan) {
    const out = { install: [], upgrade: [], remove: [] };
    for (const line of String(plan || '').split('\n')) {
      let m;
      if ((m = line.match(/^Inst\s+(\S+)/))) {
        out[/\[/.test(line) ? 'upgrade' : 'install'].push(m[1]);
      } else if ((m = line.match(/^Remv\s+(\S+)/))) {
        out.remove.push(m[1]);
      }
    }
    return out;
  }

  function startUpgrade(host, { packages = null, full = false, label, onComplete = null }) {
    if (streaming) { toast('info', 'Updates', 'An upgrade is already running'); return; }
    if (!full && (!packages || !packages.length)) return;
    streaming = true;
    const pkgList = full ? [] : (packages || []);
    // Render the install flow as an overlay above the page.
    const ov = el('div', 'wizard-overlay up-install-overlay');
    ov.innerHTML = `
      <div class="up-install-card" role="dialog" aria-modal="true">
        <div class="up-install-head">
          <div class="up-install-title"><span class="up-spinner"></span><b>Installing ${esc(label)}</b></div>
          <button class="up-install-close" data-up="close" hidden title="Close">✕</button>
        </div>
        <div class="up-install-bar"><div class="up-install-bar-fill" data-up="bar"></div></div>
        <div class="up-install-status"><span data-up="status">Starting…</span><span class="up-install-pct" data-up="pct" hidden></span></div>
        <button class="up-install-toggle" data-up="toggle">▸ Show details</button>
        <div class="up-install-log" data-up="log" hidden></div>
        <div class="up-install-result" data-up="result" hidden></div>
      </div>`;
    document.body.appendChild(ov);
    const card = ov.querySelector('.up-install-card');
    const logEl = card.querySelector('[data-up=log]');
    // Shell-style panel: the prompt shows the node being upgraded and the
    // apt-get command the agent runs for this request.
    const nodeName = document.getElementById('hostname')?.textContent || currentNode()?.name || 'pi';
    const term = createTermLog({
      host: nodeName,
      cmd: full ? 'apt-get dist-upgrade -y' : `apt-get install --only-upgrade -y ${pkgList.join(' ')}`,
    });
    logEl.appendChild(term.el);
    const showLog = () => { logEl.removeAttribute('hidden'); toggleEl.textContent = '▾ Hide details'; };
    const barEl = card.querySelector('[data-up=bar]');
    const statusEl = card.querySelector('[data-up=status]');
    const pctEl = card.querySelector('[data-up=pct]');
    const toggleEl = card.querySelector('[data-up=toggle]');
    const resultEl = card.querySelector('[data-up=result]');
    const closeBtn = card.querySelector('[data-up=close]');
    // click-to-expand the detailed apt log
    toggleEl.onclick = () => {
      const show = logEl.hasAttribute('hidden');
      if (show) { logEl.removeAttribute('hidden'); toggleEl.textContent = '▾ Hide details'; }
      else { logEl.setAttribute('hidden', ''); toggleEl.textContent = '▸ Show details'; }
    };
    // Real progress from apt's own plan line and per-package steps. Without
    // the plan line (lost to a reconnect gap), fall back to a soft estimate
    // that only moves on package work, with no percent shown.
    const progress = createAptProgress();
    const PHASE_LABEL = { Downloading: 'Downloading', Unpacking: 'Unpacking', Configuring: 'Configuring', Removing: 'Removing', 'Finishing up': 'Finishing up…' };
    let pct = 2; barEl.style.width = pct + '%';
    const hidePct = () => { pctEl.hidden = true; };
    const bump = (line) => {
      const s = progress.line(line);
      if (s.pct == null) {
        if (/^(Get:|Unpacking |Setting up |Removing )/.test(line)) { pct = Math.min(90, pct + 1.5); barEl.style.width = pct + '%'; }
        return false;
      }
      barEl.style.width = Math.max(2, s.pct) + '%';
      pctEl.hidden = false; pctEl.textContent = `${s.pct}%`;
      const label = PHASE_LABEL[s.phase];
      if (label) statusEl.innerHTML = esc(label) + (s.of ? ` <span class="up-install-count">${s.done} of ${s.of}</span>` : '');
      return true;
    };

    let finished = false;
    const closeAndRefresh = () => { ov.remove(); load(host); };
    // closing the card (only once finished) refreshes Available Updates so
    // upgraded packages drop off the list.
    closeBtn.onclick = closeAndRefresh;
    ov.addEventListener('click', (e) => { if (e.target === ov && finished) closeAndRefresh(); });

    // Shared completion: shows the result state + close button and releases the
    // streaming lock. Reused by the apt phase and any chained follow-up phase.
    const finalize = (ok, d = {}) => {
      card.querySelector('.up-spinner')?.remove();
      term.exit(d.code ?? (ok ? 0 : 1));
      barEl.style.width = '100%';
      barEl.classList.add(ok ? 'up-install-bar-ok' : 'up-install-bar-err');
      if (ok && !pctEl.hidden) { pctEl.textContent = '100%'; pctEl.classList.add('up-install-pct-ok'); } else hidePct();
      statusEl.textContent = ok ? 'Done' : `Finished with errors${d.code != null ? ` (code ${d.code})` : ''}`;
      resultEl.removeAttribute('hidden');
      resultEl.innerHTML = ok
        ? '<span class="up-install-success">✓ Completed successfully</span>'
        : `<span class="up-install-fail">✗ Finished with errors${d.code != null ? ` (code ${d.code})` : ''}</span>`;
      closeBtn.hidden = false; finished = true;
      toast(ok ? 'success' : 'error', 'Updates', ok ? 'Upgrade complete' : 'Upgrade had errors');
      streaming = false; selected.clear();
      if (d.reboot) {
        applyRebootStatus(host, d.reboot, term);
        if (d.reboot.level === 'reboot') {
          resultEl.insertAdjacentHTML('beforeend', '<div class="up-log-reboot">↻ Reboot required to finish installing</div>');
          promptReboot(host, d.reboot);
        }
      }
    };

    // The page's id for this run: if the stream drops, the agent's record of
    // the run (looked up by this id) says how it ended and what we missed.
    const runId = [...crypto.getRandomValues(new Uint8Array(12))].map((b) => b.toString(16).padStart(2, '0')).join('');
    let received = 0;   // output lines shown so far
    // apt.done for the stream and the recovery path alike.
    const complete = (d) => {
      if (onComplete && d.ok) {
        hidePct();
        term.note('firmware packages updated', 'ok');
        statusEl.textContent = 'Flashing bootloader EEPROM…';
        onComplete(host, { card, term, barEl, statusEl, resultEl, closeBtn, finalize });
        return;
      }
      finalize(d.ok, d);
    };
    const qs = (full ? 'full=1' : `packages=${encodeURIComponent(pkgList.join(','))}`) + `&run=${runId}`;
    const ev = new EventSource(`/api/updates/stream?${qs}`);
    ev.addEventListener('line', (e) => {
      const line = JSON.parse(e.data).line;
      received++;
      term.line(line);
      if (bump(line)) return;
      if (/^(Get:|Fetched|Reading)/.test(line)) statusEl.textContent = 'Downloading packages…';
      else if (/Unpacking/.test(line)) statusEl.textContent = 'Unpacking…';
      else if (/Setting up|Preparing to/.test(line)) statusEl.textContent = 'Installing…';
      else if (/Processing triggers/.test(line)) statusEl.textContent = 'Finishing up…';
    });
    ev.addEventListener('done', (e) => {
      ev.close();
      complete(JSON.parse(e.data));
    });
    ev.addEventListener('failed', (e) => {
      if (finished) return;
      let m = 'upgrade failed'; try { m = JSON.parse(e.data).message || m; } catch { /* */ }
      showLog(); term.note(`✗ ${m}`, 'err'); term.stop(); hidePct();
      card.querySelector('.up-spinner')?.remove();
      barEl.style.width = '100%'; barEl.classList.add('up-install-bar-err');
      statusEl.textContent = 'Error';
      resultEl.removeAttribute('hidden');
      resultEl.innerHTML = `<span class="up-install-fail">✗ ${esc(m)}</span>`
        + (/already running/.test(m) ? '<div class="up-install-note">Nothing was changed. Wait for it to finish, then try again.</div>' : '');
      closeBtn.hidden = false; finished = true;
      ev.close(); streaming = false;
    });
    ev.addEventListener('error', () => {
      // Native EventSource error also fires on normal connection close — if the
      // upgrade already finished (done/failed), this is just that close: ignore.
      if (finished) { ev.close(); return; }
      // Never let EventSource reconnect: that re-sends the GET, which starts the
      // same upgrade a second time. The run goes on at the host; ask about it.
      ev.close();
      if (!recovering) recover();
    });

    // Upgrading the Docker engine restarts every container, RaPiSys included.
    const dockerEngine = pkgList.some((p) => /^(docker-ce|containerd\.io)$/.test(p));
    const WAIT_LIMIT_MS = 3 * 60 * 1000;
    let recovering = false;
    function recover(again = false) {
      recovering = true;
      showLog(); term.stop();
      if (!again) term.note(dockerEngine ? '↻ Stream closed: Docker is restarting RaPiSys' : '↻ Stream closed: connection to RaPiSys lost', 'warn');
      barEl.classList.add('up-install-bar-wait');
      statusEl.textContent = 'Waiting for RaPiSys…';
      const waitEl = el('div', 'up-install-wait');
      waitEl.innerHTML = `${RESTART_ICON}<div>${dockerEngine
        ? '<b>Docker restarted, so RaPiSys restarted with it.</b> The upgrade keeps running on the host. Waiting for RaPiSys to come back'
        : '<b>Lost the connection to RaPiSys.</b> The upgrade keeps running on the host. Reconnecting'} <span class="up-install-wait-time">0s</span></div>`;
      statusEl.parentElement.after(waitEl);
      const timeEl = waitEl.querySelector('.up-install-wait-time');
      let since = Date.now();          // reset whenever the host answers
      let reconnected = false;
      const t0 = Date.now();
      const tick = setInterval(() => { timeEl.textContent = `${Math.round((Date.now() - t0) / 1000)}s`; }, 1000);
      const stop = () => { clearInterval(tick); waitEl.remove(); };

      const poll = async () => {
        if (!ov.isConnected) { stop(); return; }
        let st = null;
        try { st = await api(`/updates/run/${runId}?after=${received}`); } catch { /* still restarting */ }
        if (st) {
          since = Date.now();
          if (!reconnected) {
            reconnected = true;
            waitEl.remove();
            term.note('↻ Reconnected. Output from the host while disconnected:', 'info');
          }
          if (!st.found) { stop(); lost(); return; }
          if (st.gap) term.note(`… ${st.gap} lines not kept by the host …`, 'info');
          for (const l of st.lines || []) { term.line(l); bump(l); }
          received = (st.total ?? received);
          if (!st.running) {
            stop();
            const ok = st.code === 0;
            barEl.classList.remove('up-install-bar-wait');
            complete({ ok, code: st.code ?? 1, reboot: st.reboot || null });
            if (!(onComplete && ok)) resultEl.insertAdjacentHTML('beforeend', `<div class="up-install-note">${dockerEngine
              ? 'RaPiSys restarted during the install because Docker was upgraded.'
              : 'The connection dropped during the install. The result above was read from the host.'}</div>`);
            return;
          }
          statusEl.textContent = 'Reconnected. The upgrade is still running on the host…';
        }
        if (Date.now() - since > WAIT_LIMIT_MS) { stop(); noAnswer(); return; }
        setTimeout(poll, 3000);
      };
      setTimeout(poll, 3000);
    }
    // The host has no record of this run: the request never reached the agent.
    function lost() {
      term.note('✗ connection lost', 'err'); hidePct();
      card.querySelector('.up-spinner')?.remove();
      barEl.classList.remove('up-install-bar-wait'); barEl.style.width = '100%'; barEl.classList.add('up-install-bar-err');
      statusEl.textContent = 'Error';
      resultEl.removeAttribute('hidden');
      resultEl.innerHTML = '<span class="up-install-fail">✗ connection lost during upgrade</span>';
      closeBtn.hidden = false; finished = true; streaming = false;
    }
    // RaPiSys did not answer in time: say so, and let the user ask again.
    function noAnswer() {
      term.note('✗ No answer from RaPiSys after 3 minutes', 'err'); hidePct();
      barEl.classList.remove('up-install-bar-wait'); barEl.style.width = '100%'; barEl.classList.add('up-install-bar-err');
      statusEl.textContent = 'RaPiSys has not come back';
      resultEl.removeAttribute('hidden');
      resultEl.innerHTML = `<span class="up-install-fail">✗ Could not confirm the result</span>
        <div class="up-install-note">The upgrade may still be running on the host. Check again once RaPiSys is back, or open Updates later: History records the result.</div>
        <div class="up-install-actions">
          <button class="set-btn set-btn-detect" data-up="recheck">${DETECT_ICON}<span>Check again</span></button>
          <button class="set-btn set-btn-cancel" data-up="dismiss">${CANCEL_ICON}<span>Close</span></button>
        </div>`;
      closeBtn.hidden = false; finished = true; streaming = false;
      resultEl.querySelector('[data-up=dismiss]').onclick = closeAndRefresh;
      resultEl.querySelector('[data-up=recheck]').onclick = () => {
        resultEl.setAttribute('hidden', ''); resultEl.innerHTML = '';
        barEl.classList.remove('up-install-bar-err');
        closeBtn.hidden = true; finished = false; streaming = true;
        recover(true);
      };
    }
  }

  // The "Update Firmware" action button folds both firmware paths: it upgrades
  // the firmware apt packages (streamed, with the same dependency-analysis
  // confirm as Update Selected) and, if the bootloader EEPROM flash is also
  // pending, flashes it at the end of the same run. Falls back to a bare
  // bootloader flash when there are no firmware packages to upgrade.
  function updateFirmware(host) {
    if (streaming) return;
    const fwPkgs = updates.filter((u) => u.firmware).map((u) => u.package);
    const eepromPending = !!(firmware && firmware.updateAvailable);
    if (fwPkgs.length) {
      confirmUpgrade(host, { packages: fwPkgs, label: 'firmware packages', onComplete: eepromPending ? flashBootloaderInCard : null });
    } else if (eepromPending) {
      flashBootloader(host);
    }
  }

  // Chained bootloader flash that continues inside an existing upgrade card,
  // appending to its log and finalizing it when the flash completes.
  function flashBootloaderInCard(host, refs) {
    const { term, statusEl, finalize } = refs;
    const ev = new EventSource('/api/updates/firmware/stream');
    ev.addEventListener('line', (e) => { term.line(JSON.parse(e.data).line); });
    ev.addEventListener('done', (e) => { const d = JSON.parse(e.data); term.note(`✓ ${d.note || 'bootloader staged'}`, 'ok'); ev.close(); statusEl.textContent = d.note || 'Bootloader staged'; finalize(true, d); });
    ev.addEventListener('error', () => { term.note('✗ bootloader flash error', 'err'); ev.close(); finalize(false, {}); });
  }

  // Standalone bootloader flash (no firmware packages to upgrade) using the
  // inline progress panel.
  function flashBootloader(host) {
    if (streaming) return;
    streaming = true;
    const panel = $('[data-up=progress]', host);
    panel.style.display = 'block';
    panel.className = 'up-progress';
    panel.innerHTML = `<div class="up-progress-head"><b>Flashing bootloader EEPROM (rpi-eeprom)</b><span class="up-spinner"></span></div><pre class="up-log" data-up="log"></pre>`;
    const logEl = panel.querySelector('[data-up=log]');
    const ev = new EventSource('/api/updates/firmware/stream');
    ev.addEventListener('line', (e) => { logEl.textContent += JSON.parse(e.data).line + '\n'; logEl.scrollTop = logEl.scrollHeight; });
    ev.addEventListener('done', (e) => {
      const d = JSON.parse(e.data); logEl.textContent += `\n✓ ${d.note || 'done'}\n`; toast('success', 'Firmware', d.note || 'Staged'); ev.close(); streaming = false;
      if (d.reboot) { applyRebootStatus(host, d.reboot, logEl); if (d.reboot.level === 'reboot') promptReboot(host, d.reboot); }
    });
    ev.addEventListener('error', () => { logEl.textContent += '\n✗ error\n'; ev.close(); streaming = false; });
  }

  async function loadHistory(host) {
    let h;
    try { h = await api(`/updates/history?limit=${HIST_LIMIT}&offset=${hOffset}`); } catch { return; }
    hTotal = h.total || 0;
    const target = $('[data-up=history]', host);
    if (!target) return;
    target.innerHTML = h.history.length ? `
      <div class="up-table-scroll">
      <table class="inv-table"><thead><tr><th>When</th><th>Package</th><th>Description</th><th>Version</th><th>Tags</th><th>Result</th></tr></thead>
      <tbody>${h.history.map((e) => {
        const ver = e.fromV || e.toV
          ? `<span class="inv-dim">${esc(e.fromV || '—')}</span> <span class="up-new">\u2192 ${esc(e.toV || '—')}</span>`
          : '<span class="inv-dim">—</span>';
        // Prefer the real tags captured at upgrade time (stored on the history
        // row). Older rows predating this have null flags — fall back to the
        // best-effort log/name heuristic for those only.
        const tags = [];
        if (e.security != null || e.cves != null || e.kernel != null || e.firmware != null || e.rpi != null) {
          if (e.security) tags.push('<span class="up-tag up-tag-sec">Security</span>');
          if (e.cves) tags.push(`<span class="up-tag up-tag-cve">${e.cves} CVE${e.cves > 1 ? 's' : ''}</span>`);
          if (e.kernel) tags.push('<span class="up-tag up-tag-kern">Kernel</span>');
          if (e.firmware) tags.push('<span class="up-tag up-tag-fw">Firmware</span>');
          if (e.rpi) tags.push('<span class="up-tag up-tag-rpi">Raspberry Pi</span>');
        } else {
          const log = (e.log || '').toLowerCase();
          const isKernel = /linux-image|kernel/.test(log) || /kernel/i.test(e.package);
          const isFirmware = /^(rpi-eeprom|rpieeprom|rpifw|librpieeprom|librpifw|raspi-firmware|raspberrypi-bootloader|firmware-)/.test(e.package) || /firmware/i.test(e.description || '');
          if (/security|-security/.test(log)) tags.push('<span class="up-tag up-tag-sec">Security</span>');
          if (/cve-\d/.test(log)) tags.push('<span class="up-tag up-tag-cve">CVE</span>');
          if (isKernel) tags.push('<span class="up-tag up-tag-kern">Kernel</span>');
          if (isFirmware) tags.push('<span class="up-tag up-tag-fw">Firmware</span>');
          if (!isKernel && !isFirmware && (/^(raspberrypi-|libraspberrypi|raspi-|rpi-|pi-bluetooth|wiringpi|pigpio|python3-rpi\.gpio|python3-rpi-lgpio|python3-gpiozero|python3-picamera|libcamera|rpicam-)/.test(e.package) || /raspberry\s*pi|raspi-config/i.test(e.description || ''))) tags.push('<span class="up-tag up-tag-rpi">Raspberry Pi</span>');
        }
        // Derived from the recorded versions, so it applies to both branches
        // above and to history rows written before this tag existed.
        const stripB = (v) => String(v || '').replace(/\+b\d+$/, '');
        if (e.fromV && e.toV && e.fromV !== e.toV && /\+b\d+$/.test(e.toV) && stripB(e.fromV) === stripB(e.toV)) {
          tags.push('<span class="up-tag up-tag-rebuild">Rebuild</span>');
        }
        return `<tr>
        <td class="inv-dim">${rapisysFmtTime(e.ts)}</td>
        <td><b>${esc(e.package)}</b></td>
        <td class="inv-dim inv-desc">${esc(e.description || '—')}</td>
        <td>${ver}</td>
        <td class="up-tags-cell"><div class="up-tags-stack">${tags.join('') || '<span class="inv-dim">—</span>'}</div></td>
        <td><span class="inv-badge ${e.result === 'success' ? 'inv-ok' : 'inv-err'}">${esc(e.result)}</span></td>
      </tr>`;
      }).join('')}</tbody></table></div>` : '<p class="sess-empty">No update history yet.</p>';
    const to = Math.min(hOffset + HIST_LIMIT, hTotal);
    target.innerHTML += hTotal > 0 ? `
      <div class="inv-pager">
        <span class="inv-count">${hOffset + 1}\u2013${to} of ${hTotal}</span>
        <button class="net-toggle" data-hist="prev" ${hOffset === 0 ? 'disabled' : ''}>Prev</button>
        <button class="net-toggle" data-hist="next" ${to >= hTotal ? 'disabled' : ''}>Next</button>
      </div>` : '';
    const prevBtn = $('[data-hist=prev]', host), nextBtn = $('[data-hist=next]', host);
    if (prevBtn) prevBtn.onclick = () => { hOffset = Math.max(0, hOffset - HIST_LIMIT); loadHistory(host); };
    if (nextBtn) nextBtn.onclick = () => { hOffset += HIST_LIMIT; loadHistory(host); };
  }

  // Auto-check schedule tab: read config, render a small form, wire save + run.
  async function loadSchedule(host) {
    const target = $('[data-up=schedule]', host);
    if (!target) return;
    let cfg;
    try { cfg = await api('/updates/schedule'); } catch { target.innerHTML = '<p class="sess-empty">Could not load schedule.</p>'; return; }
    // present the stored 24h "HH:MM" as 12h hour/minute/AM-PM
    const to12 = (hhmm) => {
      const [H, M] = String(hhmm || '03:00').split(':').map(Number);
      const ampm = H >= 12 ? 'PM' : 'AM';
      const hour = ((H % 12) || 12);
      return { hour, min: M || 0, ampm };
    };
    const t12 = to12(cfg.time);
    const dayNames = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
    const scheduleText = cfg.frequency === 'daily' ? 'Daily'
      : cfg.frequency === 'weekly' ? `Weekly on ${dayNames[cfg.dayOfWeek]}`
      : `Monthly on day ${cfg.dayOfMonth}`;
    const timeText = `${t12.hour}:${String(t12.min).padStart(2, '0')} ${t12.ampm}`;

    // compute the next fire time in the user's local timezone (matches how the
    // server evaluates it: at the chosen hour, on the matching day)
    const nextRunText = (() => {
      const [H, M] = String(cfg.time || '03:00').split(':').map(Number);
      const now = new Date();
      const cand = new Date(now);
      cand.setHours(H, M, 0, 0);
      const bump = () => cand.setDate(cand.getDate() + 1);
      if (cand <= now) bump();
      // advance to the matching weekday / day-of-month
      for (let i = 0; i < 366; i++) {
        if (cfg.frequency === 'daily') break;
        if (cfg.frequency === 'weekly' && cand.getDay() === cfg.dayOfWeek) break;
        if (cfg.frequency === 'monthly' && cand.getDate() === cfg.dayOfMonth) break;
        bump();
      }
      return cand.toLocaleString([], { weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
    })();

    // run history list — status column distinguishes a real zero-update
    // result from a failed check or a flagged/suspicious one, so a run of
    // "0 updates" rows can't be mistaken for a run of failures (or vice
    // versa) at a glance.
    const history = cfg.runHistory || [];
    const statusBadge = (h) => {
      if (h.ok === false) return `<span class="up-hist-badge up-hist-fail" title="${esc(h.error || 'check failed')}">Failed</span>`;
      if (h.flagged) return `<span class="up-hist-badge up-hist-warn" title="${esc(h.flagReason || 'unusual result')}">Flagged</span>`;
      return '<span class="up-hist-badge up-hist-ok">OK</span>';
    };
    const historyHtml = history.length ? `
      <h4 class="sess-h">Run history</h4>
      <div class="up-table-scroll">
      <table class="inv-table"><thead><tr><th>When</th><th>Status</th><th>Updates</th><th>Security</th><th>Email</th><th>Telegram</th></tr></thead>
      <tbody>${history.map((h) => `<tr>
        <td class="inv-dim">${rapisysFmtTime(h.ts)}</td>
        <td>${statusBadge(h)}</td>
        <td><b>${h.checked == null ? '—' : h.checked}</b></td>
        <td><b class="${h.security ? 'sched-sec' : ''}">${h.security == null ? '—' : h.security}</b></td>
        <td>${h.emailed ? '<span class="inv-badge inv-ok">sent</span>' : '<span class="inv-dim">—</span>'}</td>
        <td>${h.telegrammed ? '<span class="inv-badge inv-ok">sent</span>' : '<span class="inv-dim">—</span>'}</td>
      </tr>`).join('')}</tbody></table></div>` : '<p class="sess-empty">No automatic checks have run yet.</p>';

    // VIEW MODE: a schedule is configured and we're not editing → summary + glyphs
    const showForm = editSchedule || !cfg.enabled;
    if (!showForm) {
      const running = cfg._running?.running;
      target.innerHTML = `
        <p class="up-sec-hint">Periodically run a security check in the background and email you new security updates. Uses the SMTP settings from Settings \u2192 Email (SMTP).</p>
        ${running ? `<div class="sched-checking"><span class="up-spinner-sm"></span><span>Checking for updates now…</span></div>` : ''}
        <div class="set-summary sched-summary">
          <div class="sched-sum-main">
            <div class="set-kv"><span>Status</span><b class="set-ok">● Enabled</b></div>
            <div class="set-kv"><span>Schedule</span><b>${scheduleText} at ${timeText}</b></div>
            <div class="set-kv"><span>Next run</span><b class="sched-next">${nextRunText}</b></div>
            <div class="set-kv"><span>Notify via</span><b>${[cfg.emailEnabled ? 'Email' : null, cfg.telegramEnabled ? 'Telegram' : null].filter(Boolean).join(' + ') || 'None'}</b></div>
            <div class="set-kv"><span>Last run</span><b>${cfg.lastRun ? (
              cfg.lastRun.ok === false ? `<span class="up-hist-fail-text">${fmtChecked(cfg.lastRun.ts)} \u2014 check failed</span>`
              : cfg.lastRun.flagged ? `<span class="up-hist-warn-text">${fmtChecked(cfg.lastRun.ts)} \u2014 ${cfg.lastRun.security} security of ${cfg.lastRun.checked} (flagged)</span>`
              : `${fmtChecked(cfg.lastRun.ts)} \u2014 ${cfg.lastRun.security} security of ${cfg.lastRun.checked}`
            ) : 'not yet'}</b></div>
          </div>
          <div class="sched-sum-acts">
            <button class="inv-act" data-sch="edit" title="Edit schedule"><svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 20h9"/><path d="M16.5 3.5a2.12 2.12 0 0 1 3 3L7 19l-4 1 1-4z"/></svg></button>
            <button class="inv-act inv-act-danger" data-sch="disable" title="Disable schedule"><svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M18.36 6.64a9 9 0 1 1-12.73 0"/><line x1="12" y1="2" x2="12" y2="12"/></svg></button>
          </div>
        </div>
        <div class="set-actions" style="border:none;padding:0;margin:8px 0 18px">
          <button class="set-btn set-btn-test" data-sch="run"><svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 2v6h-6M3 12a9 9 0 0 1 15-6.7L21 8"/><path d="M3 22v-6h6M21 12a9 9 0 0 1-15 6.7L3 16"/></svg><span>Run check now</span></button>
          <span data-sch="msg"></span>
        </div>
        ${historyHtml}`;
      // Always poll while viewing the schedule (view mode): show the banner the
      // moment a background check starts, and re-render when it finishes so the
      // run history + last-run update without a manual refresh.
      if (!host._schedPoll) {
        schedPollHost = host;
        let wasRunning = running;
        host._schedPoll = poll(async () => {
          try {
            const c = await api('/updates/schedule');
            const now = !!c?._running?.running;
            if (now !== wasRunning) {   // state changed → re-render to reflect it
              wasRunning = now;
              loadSchedule(host);
            }
          } catch { /* keep polling */ }
        }, 4000);
      }
      $('[data-sch=edit]', host).onclick = () => { editSchedule = true; loadSchedule(host); };
      $('[data-sch=disable]', host).onclick = async () => {
        if (!await rapisysConfirm('Disable automatic update checks?', { danger: true, confirmLabel: 'Disable' })) return;
        try { await api('/updates/schedule', { method: 'PUT', body: { enabled: false } }); toast('success', 'Updates', 'Auto-check disabled'); editSchedule = false; loadSchedule(host); }
        catch (err) { toast('error', 'Updates', err.message); }
      };
      wireRunNow(host);
      return;
    }

    // EDIT MODE: show the configuration form
    target.innerHTML = `
      <p class="up-sec-hint">Periodically run a security check in the background and email you the list of new security updates that need patching. Uses the SMTP settings from Settings \u2192 Email (SMTP).</p>
      <div class="wz-form up-sched">
        <label class="wz-inline"><input type="checkbox" data-sch="enabled" ${cfg.enabled ? 'checked' : ''}> Enable automatic update checks</label>

        <div class="sched-row">
          <label>Frequency
            <select data-sch="freq">
              <option value="daily" ${cfg.frequency === 'daily' ? 'selected' : ''}>Daily</option>
              <option value="weekly" ${cfg.frequency === 'weekly' ? 'selected' : ''}>Weekly</option>
              <option value="monthly" ${cfg.frequency === 'monthly' ? 'selected' : ''}>Monthly</option>
            </select>
          </label>
          <label data-sch-dow ${cfg.frequency === 'weekly' ? '' : 'hidden'}>Day of week
            <select data-sch="dow">
              ${dayNames.map((d, i) => `<option value="${i}" ${cfg.dayOfWeek === i ? 'selected' : ''}>${d}</option>`).join('')}
            </select>
          </label>
          <label data-sch-dom ${cfg.frequency === 'monthly' ? '' : 'hidden'}>Day of month
            <select data-sch="dom">
              ${Array.from({ length: 28 }, (_, i) => i + 1).map((d) => `<option value="${d}" ${cfg.dayOfMonth === d ? 'selected' : ''}>${d}</option>`).join('')}
            </select>
          </label>
          <label>Time
            <span class="sched-time">
              <input type="number" data-sch="hour" min="1" max="12" value="${esc(t12.hour)}" aria-label="Hour">
              <span class="sched-colon">:</span>
              <input type="number" data-sch="min" min="0" max="59" value="${esc(String(t12.min).padStart(2, '0'))}" aria-label="Minute">
              <select data-sch="ampm">
                <option value="AM" ${t12.ampm === 'AM' ? 'selected' : ''}>AM</option>
                <option value="PM" ${t12.ampm === 'PM' ? 'selected' : ''}>PM</option>
              </select>
            </span>
          </label>
        </div>

        <div class="sched-notif">
          <label class="sched-toggle sched-toggle-main">
            <span class="set-switch"><input type="checkbox" data-sch="notify" ${(cfg.emailEnabled || cfg.telegramEnabled) ? 'checked' : ''}><span class="set-switch-track"><span class="set-switch-thumb"></span></span></span>
            <svg class="sched-tg-icon" viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M18 8a6 6 0 0 0-12 0c0 7-3 9-3 9h18s-3-2-3-9"/><path d="M13.73 21a2 2 0 0 1-3.46 0"/></svg>
            <span>Enable notifications</span>
          </label>
          <div class="sched-subnotif" data-sch-subnotif ${(cfg.emailEnabled || cfg.telegramEnabled) ? '' : 'hidden'}>
            <label class="sched-toggle">
              <span class="set-switch"><input type="checkbox" data-sch="email" ${cfg.emailEnabled ? 'checked' : ''}><span class="set-switch-track"><span class="set-switch-thumb"></span></span></span>
              <svg class="sched-tg-icon" viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="2" y="4" width="20" height="16" rx="2"/><path d="m22 7-10 5L2 7"/></svg>
              <span>Email</span>
            </label>
            <label class="sched-toggle">
              <span class="set-switch"><input type="checkbox" data-sch="telegram" ${cfg.telegramEnabled ? 'checked' : ''}><span class="set-switch-track"><span class="set-switch-thumb"></span></span></span>
              <svg class="sched-tg-icon" viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M22 2 11 13M22 2l-7 20-4-9-9-4 20-7z"/></svg>
              <span>Telegram</span>
            </label>
            <label class="sched-toggle">
              <span class="set-switch"><input type="checkbox" data-sch="onlysec" ${cfg.onlySecurity ? 'checked' : ''}><span class="set-switch-track"><span class="set-switch-thumb"></span></span></span>
              <svg class="sched-tg-icon" viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/></svg>
              <span>Security updates only</span>
            </label>
          </div>
        </div>
        <div class="set-actions">
          <button class="set-btn set-btn-primary" data-sch="save"><svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M19 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11l5 5v11a2 2 0 0 1-2 2z"/><path d="M17 21v-8H7v8M7 3v5h8"/></svg><span>Save schedule</span></button>
          ${cfg.enabled ? `<button class="set-btn set-btn-cancel" data-sch="cancel"><svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M18 6 6 18M6 6l12 12"/></svg><span>Cancel</span></button>` : ''}
          <button class="set-btn set-btn-test" data-sch="run"><svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 2v6h-6M3 12a9 9 0 0 1 15-6.7L21 8"/><path d="M3 22v-6h6M21 12a9 9 0 0 1-15 6.7L3 16"/></svg><span>Run check now</span></button>
          <span data-sch="msg"></span>
        </div>
      </div>`;
    enhanceSelects(host);
    const cancelBtn = $('[data-sch=cancel]', host);
    if (cancelBtn) cancelBtn.onclick = () => { editSchedule = false; loadSchedule(host); };
    // show the day picker that matches the chosen frequency
    const freqSel = $('[data-sch=freq]', host);
    const syncFreq = () => {
      const f = freqSel.value;
      const dow = $('[data-sch-dow]', host), dom = $('[data-sch-dom]', host);
      if (dow) dow.hidden = f !== 'weekly';
      if (dom) dom.hidden = f !== 'monthly';
    };
    freqSel.addEventListener('change', syncFreq); syncFreq();
    // master "Enable notifications" toggle reveals the email/telegram/security sub-toggles
    const notifyMain = $('[data-sch=notify]', host);
    const subNotif = $('[data-sch-subnotif]', host);
    if (notifyMain && subNotif) {
      notifyMain.addEventListener('change', () => {
        subNotif.hidden = !notifyMain.checked;
        if (!notifyMain.checked) {
          // turning the master off disables the channels
          const e = $('[data-sch=email]', host), t = $('[data-sch=telegram]', host);
          if (e) e.checked = false; if (t) t.checked = false;
        }
      });
    }
    const msg = $('[data-sch=msg]', host);
    $('[data-sch=save]', host).onclick = async () => {
      let h = Number($('[data-sch=hour]', host).value) % 12;
      if ($('[data-sch=ampm]', host).value === 'PM') h += 12;
      const mm = Math.max(0, Math.min(59, Number($('[data-sch=min]', host).value) || 0));
      const time24 = `${String(h).padStart(2, '0')}:${String(mm).padStart(2, '0')}`;
      const body = {
        enabled: $('[data-sch=enabled]', host).checked,
        frequency: $('[data-sch=freq]', host).value,
        time: time24,
        dayOfWeek: Number($('[data-sch=dow]', host).value),
        dayOfMonth: Number($('[data-sch=dom]', host).value),
        emailEnabled: $('[data-sch=email]', host).checked,
        telegramEnabled: $('[data-sch=telegram]', host).checked,
        onlySecurity: $('[data-sch=onlysec]', host).checked,
        // minutes to ADD to UTC to get local time (Doha UTC+3 → +180)
        tzOffsetMinutes: -new Date().getTimezoneOffset(),
      };
      const b = $('[data-sch=save]', host); b.disabled = true; msg.textContent = 'Saving…';
      try { await api('/updates/schedule', { method: 'PUT', body }); toast('success', 'Updates', 'Auto-check schedule saved'); editSchedule = false; loadSchedule(host); }
      catch (err) { msg.textContent = `✗ ${err.message}`; b.disabled = false; }
    };
    wireRunNow(host);
  }

  // shared "Run check now" wiring (used by both view and edit modes)
  function wireRunNow(host) {
    const runBtn = $('[data-sch=run]', host);
    if (!runBtn) return;
    const msg = $('[data-sch=msg]', host);
    const original = runBtn.innerHTML;
    runBtn.onclick = async () => {
      runBtn.disabled = true;
      runBtn.classList.add('up-btn-busy', 'up-btn-glow');
      runBtn.innerHTML = '<span class="up-spinner-sm"></span><span>Checking…</span>';
      if (msg) msg.textContent = '';
      try {
        const r = await api('/updates/schedule/run', { method: 'POST', body: {} });
        if (r.skipped) {
          if (msg) msg.textContent = r.skipped === 'disabled' ? '✗ enable the schedule first' : `✗ ${r.skipped}`;
          runBtn.innerHTML = original;
        } else if (r.ok === false) {
          if (msg) msg.textContent = `✗ check failed — ${r.error || 'apt error'}`;
          runBtn.innerHTML = original;
        } else {
          if (msg) msg.textContent = `${r.flagged ? '⚠' : '✓'} ${r.security} security of ${r.checked} updates${r.flagged ? ' (flagged — unusual result)' : ''}${r.emailed ? ' · emailed' : ''}${r.telegrammed ? ' · telegrammed' : ''}`;
          runBtn.innerHTML = '<span>✓ Done</span>';
          setTimeout(() => loadSchedule(host), 1400);
        }
      } catch (err) {
        if (msg) msg.textContent = `✗ ${err.message}`;
        runBtn.innerHTML = original;
      } finally {
        runBtn.disabled = false;
        runBtn.classList.remove('up-btn-busy', 'up-btn-glow');
      }
    };
  }

  return {
    mount(host) {
      mountedHost = host;
      host.innerHTML = `
      <div class="page-lead">${pageHeader('updates', 'Software Updates')}</div>
      <div class="rapisys-grid">
        <div class="card sess-span">
          ${pageTabs([{ id: 'available', label: 'Available Updates' }, { id: 'history', label: 'Update History' }, { id: 'schedule', label: 'Auto-Check' }])}
          <div class="card-body" data-pane="available">
            <div data-up="banner"></div>
            <div class="up-chips" data-up="chips"></div>
            <div class="up-actions" data-up="actions"></div>
            <div class="up-progress" data-up="progress" style="display:none"></div>
            <div data-up="apps"></div>
            <div data-up="table"></div>
          </div>
          <div class="card-body" data-pane="history" style="display:none">
            <div data-up="history"></div>
          </div>
          <div class="card-body" data-pane="schedule" style="display:none">
            <div data-up="schedule"></div>
          </div>
        </div>
      </div>`;
      wirePageTabs(host, (tab) => {
        // leaving the schedule tab stops its poll
        if (tab !== 'schedule' && host._schedPoll) { clearInterval(host._schedPoll); host._schedPoll = null; }
        if (tab === 'history') { hOffset = 0; loadHistory(host); }
        if (tab === 'schedule') loadSchedule(host);
      });
      // Draw the action toolbar immediately so "Check for updates" is always
      // available, even before (or without) a cached upgrade list.
      $('[data-up=chips]', host).innerHTML = '<span class="up-chip up-checking"><span class="up-spinner-sm"></span>checking…</span>';
      $('[data-up=actions]', host).innerHTML = ACTION_BTN('refresh', ICN.refresh, 'Check for updates');
      wireActions(host);
      $('[data-up=table]', host).innerHTML = '<div class="up-scanbar"><span></span></div><p class="sess-empty">Click \u201cCheck for updates\u201d to scan for available updates.</p>';
      load(host);
    },
    unmount() { streaming = false; if (schedPollHost?._schedPoll) { clearInterval(schedPollHost._schedPoll); schedPollHost._schedPoll = null; } },
  };
})();

// ---------------------------------------------------------------------------
// First-run setup wizard
// ---------------------------------------------------------------------------

async function maybeShowWizard() {
  let status;
  try { status = await api('/setup/status'); } catch { return; }
  if (status.completed) return;

  // Freeze the animated dashboard underneath: continuous canvas repaints
  // beneath a backdrop-filter make every wizard interaction janky.
  document.body.classList.add('wizard-open');
  const wiz = el('div', 'wizard-overlay');
  wiz.innerHTML = `
    <div class="wizard card">
      <div class="wizard-head">
        <h2><span class="wz-cyan">Ra</span><span class="wz-purple">Pi</span>Sys setup</h2>
        <div class="wizard-steps">
          ${['Welcome', 'Mode', 'Storage', 'Retention', 'Email', 'Done'].map((s, i) =>
            `<span class="wz-step" data-step="${i}">${s}</span>`).join('<span class="wz-sep">›</span>')}
        </div>
      </div>
      <div class="wizard-body"></div>
      <div class="wizard-foot">
        <button class="action-btn" data-wz="back" style="visibility:hidden">Back</button>
        <button class="action-btn wz-primary" data-wz="next">Get started</button>
      </div>
    </div>`;
  document.body.appendChild(wiz);

  const body = $('.wizard-body', wiz);
  const backBtn = $('[data-wz=back]', wiz);
  const nextBtn = $('[data-wz=next]', wiz);
  let step = 0;
  const state = { nas: null, dbDir: '', retention: status.retentionDays || 90,
    mode: 'monitor', adminReady: false };
  let stCheck = null;   // database location check on the Storage step

  const steps = [
    // 0 — Welcome / environment
    {
      render() {
        body.innerHTML = `
          <p class="wz-lead">Let's configure where RaPiSys stores its history, how long to keep it, and how it reaches you.</p>
          <div class="wz-checks">
            <div class="wz-check ${status.agent ? 'ok' : 'warn'}">Host agent ${status.agent ? 'connected' : 'not detected — fan control, NAS mounting and updates need <code>deploy.sh</code> on the Pi'}</div>
            <div class="wz-check ${status.encryption ? 'ok' : 'warn'}">Secret key ${status.encryption ? 'present — credentials will be encrypted at rest' : 'missing — set SECRET_KEY before storing SMTP passwords'}</div>
            <div class="wz-check ok">Database: ${status.storage.engine} (${status.storage.journalMode}) at ${status.storage.path}</div>
          </div>`;
        nextBtn.textContent = 'Get started';
      },
      async next() { return true; },
    },
    // 1 — Operating mode (+ admin registration with MFA for full control)
    {
      async render() {
        // Recover server-side state: a reload mid-wizard must not forget an
        // already-registered admin (the flag lived only in page memory).
        try {
          const me = await api('/auth/me');
          if (me.adminConfigured) { state.adminReady = true; state.mode = 'full'; }
        } catch { /* older server */ }
        body.innerHTML = `
          <p class="wz-lead">How much should this dashboard be able to do?</p>
          <div class="wz-modes">
            <button class="wz-mode ${state.mode === 'monitor' ? 'sel' : ''}" data-mode="monitor">
              <b>Monitor only</b>
              <span>Read-only dashboard, like the original Pi-Dashboard. No fan control, no NAS changes, no updates from the UI. No account needed.</span>
            </button>
            <button class="wz-mode ${state.mode === 'full' ? 'sel' : ''}" data-mode="full">
              <b>Full control</b>
              <span>Fan control, NAS management, software updates and reboot from the UI — protected by a local admin account with two-factor authentication.</span>
            </button>
          </div>
          <div class="wz-admin" data-adm="panel" ${state.mode === 'full' ? '' : 'hidden'}>
            <h4 class="sess-h">Administrator account</h4>
            <div class="wz-https-gate" data-adm="httpsgate" ${(location.protocol === 'https:' || state.adminReady) ? 'hidden' : ''}>
              <p class="wz-hint">⚠ This connection is <b>not encrypted</b>. Creating an administrator account sends a password, so HTTPS must be enabled first — your password is never transmitted in clear text.</p>
              <div class="wz-row">
                <button class="action-btn wz-primary" data-adm="enablehttps">Enable HTTPS &amp; continue securely</button>
                <span data-adm="httpsmsg"></span>
              </div>
              <p class="wz-hint" style="margin-top:8px">A self-signed certificate is generated on the Pi; your browser shows a one-time warning you accept once. You'll be redirected to the secure address to finish setup.</p>
            </div>
            <div class="wz-form" data-adm="step1" ${(state.adminReady || location.protocol !== 'https:') ? 'hidden' : ''}>
              <label>Username <input data-adm="user" autocomplete="off" maxlength="32" placeholder="admin"></label>
              <label>Password <input data-adm="pass" type="password" autocomplete="new-password" placeholder="min. 8 characters"></label>
              <label>Confirm password <input data-adm="pass2" type="password" autocomplete="new-password"></label>
              <label class="wz-inline"><input type="checkbox" data-adm="mfa" checked> Protect with two-factor authentication (recommended)</label>
              <div class="wz-row">
                <button class="action-btn" data-adm="create">Create account</button>
                <span data-adm="status1"></span>
              </div>
            </div>
            <div class="wz-form" data-adm="step2" hidden>
              <p class="wz-hint">Scan this QR code with your authenticator app (Google Authenticator, Authy, 1Password, Bitwarden, Apple Passwords…), then enter the 6-digit code it shows. Everything stays on your Pi — no cloud involved.</p>
              <div class="wz-qr"><img data-adm="qr" alt="TOTP QR code"><code data-adm="secret"></code></div>
              <label>Code from the app <input data-adm="code" inputmode="numeric" maxlength="6" placeholder="123456"></label>
              <div class="wz-row">
                <button class="action-btn" data-adm="verify">Verify & activate</button>
                <span data-adm="status2"></span>
              </div>
            </div>
            <p class="wz-status-ok" data-adm="done" ${state.adminReady ? '' : 'hidden'}>✓ Administrator account active — this browser is signed in.</p>
          </div>`;

        body.querySelectorAll('.wz-mode').forEach((btn) => btn.onclick = () => {
          state.mode = btn.dataset.mode;
          body.querySelectorAll('.wz-mode').forEach((x) => x.classList.toggle('sel', x === btn));
          $('[data-adm=panel]', body).hidden = state.mode !== 'full';
        });

        // Full-control needs HTTPS before a password is entered. Over plain HTTP,
        // show the gate and hide the registration form until HTTPS is on.
        $('[data-adm=enablehttps]', body)?.addEventListener('click', async (e) => {
          const btn = e.currentTarget; const stat = $('[data-adm=httpsmsg]', body);
          btn.disabled = true; setStatus(stat, true, 'Generating certificate…');
          try {
            const r = await api('/tls/enable', { method: 'POST', body: { mode: 'selfsigned' } });
            const port = r.listener?.port || 3443;
            setStatus(stat, true, '✓ HTTPS enabled — redirecting…');
            // jump to the secure URL; the wizard resumes there (setup still open)
            setTimeout(() => { location.href = `https://${location.hostname}:${port}/`; }, 700);
          } catch (err) {
            btn.disabled = false;
            setStatus(stat, false, '✗ ' + (err.message || 'could not enable HTTPS'));
          }
        });

        $('[data-adm=create]', body)?.addEventListener('click', async () => {
          const stat = $('[data-adm=status1]', body);
          const pass = $('[data-adm=pass]', body).value;
          if (pass !== $('[data-adm=pass2]', body).value) {
            return setStatus(stat, false, '✗ passwords do not match');
          }
          try {
            const r = await api('/auth/register', { method: 'POST', body: {
              username: $('[data-adm=user]', body).value.trim(), password: pass,
              mfa: $('[data-adm=mfa]', body).checked,
            }});
            $('[data-adm=step1]', body).hidden = true;
            if (r.mfa === false) {
              // MFA declined — account is active and this browser signed in.
              state.adminReady = true;
              $('[data-adm=done]', body).hidden = false;
              refreshAuthBadge();
            } else {
              $('[data-adm=qr]', body).src = r.qrDataUrl;
              $('[data-adm=secret]', body).textContent = r.secret;
              $('[data-adm=step2]', body).hidden = false;
            }
          } catch (err) {
            // Safety net: if the server rejects for lack of HTTPS, re-show the gate.
            if (/https/i.test(err.message)) {
              $('[data-adm=step1]', body).hidden = true;
              const gate = $('[data-adm=httpsgate]', body); if (gate) gate.hidden = false;
              setStatus($('[data-adm=httpsmsg]', body), false, '✗ HTTPS required before creating an account');
            } else {
              setStatus(stat, false, `✗ ${err.message}`);
            }
          }
        });

        $('[data-adm=verify]', body)?.addEventListener('click', async () => {
          const stat = $('[data-adm=status2]', body);
          try {
            await api('/auth/verify-mfa', { method: 'POST', body: { code: $('[data-adm=code]', body).value.trim() } });
            state.adminReady = true;
            $('[data-adm=step2]', body).hidden = true;
            $('[data-adm=done]', body).hidden = false;
            refreshAuthBadge();
          } catch (err) { setStatus(stat, false, `✗ ${err.message}`); }
        });

        nextBtn.textContent = 'Continue';
      },
      async next() {
        if (state.mode === 'full' && !state.adminReady) {
          toast('error', 'Setup', 'Create and verify the administrator account first (or choose Monitor only).');
          return false;
        }
        await api('/setup/mode', { method: 'POST', body: { mode: state.mode } });
        return true;
      },
    },
    // 2 — Storage
    {
      render() {
        body.innerHTML = `
          <p class="wz-lead">The metrics database stays on this Pi's own storage, where it is fast and safe. If you have a NAS, RaPiSys can keep compressed backups of it there.</p>
          ${status.agent ? `
          <details class="wz-nas" open>
            <summary>Mount a NAS share for backups (optional)</summary>
            <div class="wz-form">
              <label>Label <input data-nas="label" placeholder="mybook" maxlength="32"></label>
              <label>Protocol <select data-nas="proto"><option value="cifs">SMB/CIFS</option><option value="nfs">NFS</option></select></label>
              <label>Host <input data-nas="host" placeholder="192.168.1.20"></label>
              <label>Share <input data-nas="share" placeholder="rapisys"></label>
              <label data-smb>SMB version <select data-nas="vers">
                <option value="3.0">3.0 (EX2 Ultra & modern NAS)</option>
                <option value="2.1">2.1</option>
                <option value="2.0">2.0</option>
                <option value="1.0">1.0 (My Book World Edition II ⚠️)</option>
              </select></label>
              <label data-nfs style="display:none">NFS version <select data-nas="nfsvers">
                <option value="4.1">4.1 (default)</option>
                <option value="4">4</option>
                <option value="3">3 (older NAS, incl. WD EX2)</option>
                <option value="4.2">4.2</option>
              </select></label>
              <label data-smb>Username <input data-nas="user"></label>
              <label data-smb>Password <input data-nas="pass" type="password"></label>
              <p class="wz-warn" data-smb1 hidden>⚠ SMB1 is insecure; only use it on a trusted LAN/VLAN. Required by the WD My Book World Edition II.</p>
              <button class="action-btn" data-nas="mount">Mount share</button>
              <span class="wz-mount-status" data-nas="status"></span>
              <div class="wz-backup" data-nas="backupbox" hidden>
                <label class="wz-inline"><input type="checkbox" data-nas="backup" checked> Back up the database to this share daily (keep 14)</label>
                <p class="wz-hint">Change the schedule later in Settings → Storage.</p>
              </div>
            </div>
          </details>` : `<p class="wz-warn">⚠ Host agent not detected. NAS mounting from here is unavailable. Keep the database on this Pi; you can mount a NAS for backups later in Settings → Storage.</p>`}
          <details class="wz-adv">
            <summary>Advanced: keep the database somewhere else</summary>
            <div class="wz-form">
              <label>Database directory
                <input data-st="dir" placeholder="leave empty for this Pi's storage (recommended)" value="">
              </label>
              <div class="st-check" data-st="check"></div>
            </div>
          </details>`;
        stCheck = wireStorageCheck({ input: $('[data-st=dir]', body), box: $('[data-st=check]', body), goBtn: nextBtn });
        const versSel = $('[data-nas=vers]', body);
        versSel?.addEventListener('change', () => {
          $('[data-smb1]', body).hidden = versSel.value !== '1.0';
        });
        $('[data-nas=proto]', body)?.addEventListener('change', (e) => {
          const cifs = e.target.value === 'cifs';
          body.querySelectorAll('[data-smb]').forEach((n) => { n.style.display = cifs ? '' : 'none'; });
          body.querySelectorAll('[data-nfs]').forEach((n) => { n.style.display = cifs ? 'none' : ''; });
        });
        $('[data-nas=mount]', body)?.addEventListener('click', async () => {
          const stat = $('[data-nas=status]', body);
          stat.classList.remove('wz-status-ok', 'wz-status-err');
          stat.textContent = 'Mounting…';
          try {
            const r = await api('/setup/nas/mount', { method: 'POST', body: {
              label: $('[data-nas=label]', body).value.trim() || 'nas',
              proto: $('[data-nas=proto]', body).value,
              host: $('[data-nas=host]', body).value.trim(),
              share: $('[data-nas=share]', body).value.trim(),
              smbVersion: $('[data-nas=vers]', body)?.value,
              nfsVersion: $('[data-nas=nfsvers]', body)?.value,
              username: $('[data-nas=user]', body)?.value,
              password: $('[data-nas=pass]', body)?.value,
            }});
            setStatus(stat, true, `✓ mounted at ${r.mountpoint}`);
            // The share is for backups; the database directory is left alone.
            $('[data-nas=backupbox]', body).hidden = false;
            state.nas = r.mountpoint;
          } catch (err) { setStatus(stat, false, `✗ ${err.message}`); }
        });
        nextBtn.textContent = 'Continue';
      },
      busyLabel: 'Relocating database…',
      async next() {
        if (state.nas && $('[data-nas=backup]', body)?.checked) {
          // Never block setup on this; it can be switched on later in Settings.
          try { await api('/storage/backup/config', { method: 'POST', body: { enabled: true, frequency: 'daily', retain: 14 } }); }
          catch (e) { toast('warning', 'Storage', `Backups not switched on: ${e.message}. Set them up in Settings → Storage.`); }
        }
        const dir = $('[data-st=dir]', body).value.trim();
        if (!dir) return true; // keep local default
        const answers = await stCheck.answers();
        if (!answers) throw new Error('Answer the warning under Advanced first, or clear the directory');
        const r = await api('/setup/storage', { method: 'POST', body: { dbDir: dir, ...answers } });
        toast('success', 'Storage', `Database now at ${r.path} (${r.journalMode}${r.degraded ? ', DEGRADED' : ''})`);
        return true;
      },
    },
    // 2 — Retention
    {
      render() {
        body.innerHTML = `
          <p class="wz-lead">How long should RaPiSys keep detailed history? Older data is downsampled in tiers before it is removed.</p>
          <div class="wz-retention">
            ${[7, 30, 90, 180, 365].map((d) =>
              `<button class="action-btn wz-ret ${state.retention === d ? 'sel' : ''}" data-ret="${d}">${d} days</button>`).join('')}
            <label class="wz-custom">Custom <input type="number" min="1" max="3650" data-ret-custom placeholder="days"></label>
          </div>`;
        body.querySelectorAll('[data-ret]').forEach((b) => b.addEventListener('click', () => {
          state.retention = Number(b.dataset.ret);
          body.querySelectorAll('.wz-ret').forEach((x) => x.classList.toggle('sel', x === b));
          $('[data-ret-custom]', body).value = '';
        }));
        $('[data-ret-custom]', body).addEventListener('input', (e) => {
          const v = Number(e.target.value);
          if (v >= 1) { state.retention = v; body.querySelectorAll('.wz-ret').forEach((x) => x.classList.remove('sel')); }
        });
        nextBtn.textContent = 'Continue';
      },
      async next() {
        await api('/setup/retention', { method: 'POST', body: { days: state.retention } });
        return true;
      },
    },
    // 3 — SMTP
    {
      render() {
        body.innerHTML = `
          <p class="wz-lead">Email for alerts (optional — you can skip and configure later).</p>
          <div class="wz-form">
            <label>SMTP host <input data-sm="host" placeholder="smtp-relay.brevo.com"></label>
            <label>Port <input data-sm="port" type="number" value="587"></label>
            <label class="wz-inline"><input type="checkbox" data-sm="secure"> Implicit TLS (port 465)</label>
            <label>Username <input data-sm="user" autocomplete="off"></label>
            <label>Password <input data-sm="pass" type="password" autocomplete="new-password"></label>
            <label>From <input data-sm="from" placeholder="rapisys@yourdomain"></label>
            <label>Alert recipient <input data-sm="to" placeholder="you@example.com"></label>
            <div class="wz-row">
              <button class="action-btn" data-sm="save">Save</button>
              <button class="action-btn" data-sm="test" disabled>Send test email</button>
              <span data-sm="status"></span>
            </div>
            <p class="wz-hint">Free options: <b>Brevo</b> (300/day) or <b>SMTP2GO</b> (1000/mo) — recommended. Gmail works with an App Password (2FA required). Outlook/Microsoft 365 no longer supports password SMTP (retired April 2026).</p>
          </div>`;
        $('[data-sm=save]', body).addEventListener('click', async () => {
          const stat = $('[data-sm=status]', body);
          try {
            await api('/setup/smtp', { method: 'POST', body: {
              host: $('[data-sm=host]', body).value.trim(),
              port: Number($('[data-sm=port]', body).value),
              secure: $('[data-sm=secure]', body).checked,
              user: $('[data-sm=user]', body).value.trim(),
              password: $('[data-sm=pass]', body).value,
              from: $('[data-sm=from]', body).value.trim(),
              to: $('[data-sm=to]', body).value.trim(),
            }});
            setStatus(stat, true, '✓ saved');
            $('[data-sm=test]', body).disabled = false;
          } catch (err) { setStatus(stat, false, `✗ ${err.message}`); }
        });
        $('[data-sm=test]', body).addEventListener('click', async () => {
          const stat = $('[data-sm=status]', body);
          stat.classList.remove('wz-status-ok', 'wz-status-err');
          stat.textContent = 'Sending…';
          try {
            await api('/setup/smtp/test', { method: 'POST', body: { to: $('[data-sm=to]', body).value.trim() } });
            setStatus(stat, true, '✓ test email sent');
          } catch (err) { setStatus(stat, false, `✗ ${err.message}`); }
        });
        nextBtn.textContent = 'Continue';
      },
      async next() { return true; },
    },
    // 4 — Done
    {
      render() {
        body.innerHTML = `
          <p class="wz-lead">All set. RaPiSys is now recording history in the background — charts fill in as data arrives.</p>
          <p class="wz-hint">Everything here can be changed later from Settings.</p>`;
        nextBtn.textContent = 'Finish';
      },
      async next() {
        await api('/setup/complete', { method: 'POST', body: {} });
        wiz.remove();
        document.body.classList.remove('wizard-open');
        toast('success', 'Welcome to RaPiSys', 'Setup complete');
        return false;
      },
    },
  ];

  async function show(i) {
    nextBtn.disabled = false;   // the Storage step's location check may have disabled it
    step = i;
    wiz.querySelectorAll('.wz-step').forEach((s, idx) => s.classList.toggle('active', idx === step));
    backBtn.style.visibility = step === 0 ? 'hidden' : 'visible';
    await steps[step].render();
    enhanceSelects(body);
  }
  backBtn.addEventListener('click', () => show(Math.max(0, step - 1)));
  nextBtn.addEventListener('click', async () => {
    // Slow steps (DB relocation onto a NAS can take a while over SMB1)
    // need visible progress, or people understandably click again.
    const label = nextBtn.textContent;
    nextBtn.disabled = true;
    nextBtn.classList.add('wz-busy');
    nextBtn.textContent = steps[step].busyLabel || 'Working…';
    try {
      const advance = await steps[step].next();
      if (advance && step < steps.length - 1) show(step + 1);
    } catch (err) {
      toast('error', 'Setup', err.message);
    } finally {
      nextBtn.disabled = false;
      nextBtn.classList.remove('wz-busy');
      if (nextBtn.textContent === (steps[step].busyLabel || 'Working…')) nextBtn.textContent = label;
    }
  });
  show(0);
}

// ---------------------------------------------------------------------------
// Containers card: Docker health pill + alert bell per container
// ---------------------------------------------------------------------------
// The card itself is rendered by the upstream main.js on every stats tick, so
// this decorates it after each render instead of changing that renderer. A
// bell adds or removes the container from the bell-managed "Container
// health" alert rule (created with defaults on first use).

const containerBells = (() => {
  let byName = new Map();
  let grid = null;
  const BELL_ON = '<path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9"/><path d="M10.3 21a1.94 1.94 0 0 0 3.4 0"/>';
  const BELL_OFF = '<path d="M8.7 3A6 6 0 0 1 18 8a21.3 21.3 0 0 0 .6 5"/><path d="M17 17H3s3-2 3-9a4.67 4.67 0 0 1 .3-1.7"/><path d="M10.3 21a1.94 1.94 0 0 0 3.4 0"/><path d="m2 2 20 20"/>';
  const PILL = { healthy: ['ch-healthy', 'Healthy'], unhealthy: ['ch-unhealthy', 'Unhealthy'], starting: ['ch-starting', 'Starting'] };
  const escA = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  function decorate() {
    if (!grid || !byName.size) return;
    grid.querySelectorAll('.container-card').forEach((card) => {
      const name = card.querySelector('.container-name')?.textContent.trim();
      const c = byName.get(name);
      const header = card.querySelector('.container-header');
      if (!c || !header) return;
      let badges = header.querySelector('.container-badges');
      if (!badges) {
        badges = el('span', 'container-badges');
        const status = header.querySelector('.container-status');
        header.appendChild(badges);
        if (status) badges.appendChild(status);
      }
      badges.querySelectorAll('.ch-pill, .ch-bell').forEach((n) => n.remove());
      // Only images with a HEALTHCHECK get a pill; the status badge already says running/exited.
      const p = c.state === 'running' && PILL[c.health];
      if (p) badges.insertAdjacentHTML('afterbegin', `<span class="ch-pill ${p[0]}">${p[1]}</span>`);
      const others = c.bell ? [] : c.watchedBy;
      const title = c.bell
        ? 'Health alerts on. Click to stop alerting for this container.'
        : others.length
          ? `Watched by the rule "${others.map((r) => r.name).join('", "')}". Click to also add it to the bell rule.`
          : 'Alert me if this container stops running or turns unhealthy';
      badges.insertAdjacentHTML('beforeend', `<button type="button" class="inv-act ch-bell ${c.bell ? 'on' : others.length ? 'other' : ''}"
        data-ch-bell="${escA(c.slug)}" data-on="${c.bell ? 1 : 0}" title="${escA(title)}" aria-label="${escA(title)}">
        <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${c.bell || others.length ? BELL_ON : BELL_OFF}</svg></button>`);
    });
  }

  async function load() {
    try {
      // Plain fetch: a signed-out viewer just gets no bells, never a login prompt.
      const r = await fetch(`${API}/alerts/containers`, { credentials: 'same-origin' });
      if (!r.ok) { byName = new Map(); return; }
      const d = await r.json();
      byName = new Map((d.containers || []).map((c) => [c.name, c]));
      decorate();
    } catch { /* offline: keep the last state */ }
  }

  async function toggle(btn) {
    const c = [...byName.values()].find((x) => x.slug === btn.dataset.chBell);
    const watch = btn.dataset.on !== '1';
    btn.disabled = true;
    try {
      const res = await api(`/alerts/containers/${encodeURIComponent(btn.dataset.chBell)}/watch`, { method: 'POST', body: { watch } });
      const name = c?.name || btn.dataset.chBell;
      const still = (c?.watchedBy || []).filter((r) => r.id !== res.ruleId);
      toast('success', 'Container health', watch
        ? `✓ Alerting when ${name} stops or turns unhealthy${res.created ? '. Rule "Container health" created; fine-tune it in Alerts.' : ''}`
        : `Stopped bell alerts for ${name}${still.length ? `. Still watched by "${still.map((r) => r.name).join('", "')}".` : ''}`);
      await load();
    } catch (err) {
      toast('error', 'Container health', err.message);
      btn.disabled = false;
    }
  }

  function init() {
    grid = document.getElementById('containers-grid');
    if (!grid) return;
    new MutationObserver(decorate).observe(grid, { childList: true });
    // main.js re-renders the cards every stats tick, which can swap the bell
    // out between mousedown and mouseup and swallow a click. Act on the
    // press for pointers; `click` still covers the keyboard (detail 0).
    const onBell = (e) => {
      const b = e.target.closest('[data-ch-bell]');
      if (!b || b.disabled) return;
      if (e.type === 'pointerdown' && e.button !== 0) return;
      if (e.type === 'click' && e.detail !== 0) return;
      e.preventDefault();
      toggle(b);
    };
    grid.addEventListener('pointerdown', onBell);
    grid.addEventListener('click', onBell);
    load();
    poll(load, 15000);
  }
  return { init, load };
})();

// ---------------------------------------------------------------------------
// Boot
// ---------------------------------------------------------------------------

window.addEventListener('DOMContentLoaded', () => {
  buildNav();
  setLayoutToast(toast);
  setLayoutGlyphs(ICONS);
  window.addEventListener('hashchange', route);
  route();
  maybeShowWizard();
  refreshAuthBadge();
  nodeSwitcher = initNodeSwitcher({ onManage: () => { window.location.hash = '#/settings?tab=nodes'; } });
  containerBells.init();
  agentBanner.start();
});
