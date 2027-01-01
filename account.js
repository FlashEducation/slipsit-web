// Accounts: email codes and Sign in with Apple, against the same Supabase project as the iOS app.
// The key below is the public anon key. Row level security decides what a signed-in person can read.
const $ = (s, r = document) => r.querySelector(s);
const { base = '/', api: API, key: KEY } = document.documentElement.dataset;
const STORE = 'slipsit.session', VERIFIER = 'slipsit.pkce', MIN_AGE = 21;
const OFFLINE = 'Accounts are offline right now. Try again later. You can still make a slip without one.';

class ApiError extends Error { constructor(message, status, code) { super(message); this.status = status; this.code = code; } }

async function call(path, { method = 'GET', body, token } = {}) {
  let res;
  try {
    res = await fetch(API + path, { method, signal: AbortSignal.timeout(15000),
      headers: { apikey: KEY, Authorization: 'Bearer ' + (token || KEY), ...(body && { 'Content-Type': 'application/json' }) },
      body: body && JSON.stringify(body) });
  } catch { throw new ApiError(OFFLINE, 0); }
  const text = await res.text();
  let data = null;
  try { data = text ? JSON.parse(text) : null; } catch { /* not JSON */ }
  if (!res.ok) {
    if (res.status >= 500) throw new ApiError(OFFLINE, res.status);
    throw new ApiError(data?.msg || data?.message || data?.error_description || 'Something went wrong. Try again.', res.status, data?.error_code || data?.code);
  }
  return data;
}

// Session
const load = () => { try { return JSON.parse(localStorage.getItem(STORE)); } catch { return null; } };
const clear = () => localStorage.removeItem(STORE);
function save(t) {
  const s = { access: t.access_token, refresh: t.refresh_token, expires: Date.now() + t.expires_in * 1000, id: t.user.id, email: t.user.email || '' };
  localStorage.setItem(STORE, JSON.stringify(s));
  return s;
}
async function session() {
  const s = load();
  if (!s) return null;
  if (s.expires - Date.now() > 60000) return s;
  try { return save(await call('/auth/v1/token?grant_type=refresh_token', { method: 'POST', body: { refresh_token: s.refresh } })); }
  catch (e) { if (e.status >= 400 && e.status < 500) { clear(); return null; } throw e; }
}

// PKCE, so a sign-in link made by someone else can't be finished in this browser.
const b64 = bytes => btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
async function startApple() {
  const verifier = b64(crypto.getRandomValues(new Uint8Array(48)));
  sessionStorage.setItem(VERIFIER, verifier);
  const challenge = b64(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier))));
  location.href = API + '/auth/v1/authorize?' + new URLSearchParams({ provider: 'apple', redirect_to: location.origin + base + 'account/', code_challenge: challenge, code_challenge_method: 's256' });
}

const say = (root, text) => { $('.err', root).textContent = text; };
async function busy(button, label, fn) {
  const was = button.textContent;
  button.disabled = true; button.textContent = label;
  try { return await fn(); } finally { button.disabled = false; button.textContent = was; }
}

// Log in and sign up share one form. Sign up may create an account, log in never does.
async function initAuth(root) {
  const signup = root.dataset.mode === 'signup';
  const emailForm = $('#email-form'), codeForm = $('#code-form'), apple = $('#apple'), or = $('.or', root);
  try { if (await session()) { location.replace(base + 'account/'); return; } } catch { /* shown below */ }

  // Offer only the methods the backend has switched on.
  let on;
  try { on = (await call('/auth/v1/settings')).external || {}; }
  catch (e) { say(root, e.status === 0 || e.status >= 500 ? OFFLINE : e.message); $('.loading', root).hidden = true; return; }
  $('.loading', root).hidden = true;
  apple.hidden = !on.apple; emailForm.hidden = !on.email; or.hidden = !(on.apple && on.email);
  if (!on.apple && !on.email) say(root, OFFLINE);

  apple.onclick = () => startApple().catch(() => say(root, 'Apple sign-in couldn’t start. Try again.'));
  let email = '';
  const send = () => call('/auth/v1/otp', { method: 'POST', body: { email, create_user: signup } });
  const explain = e => {
    if (e.status === 429) return 'Too many tries. Wait a minute, then ask for another code.';
    if (!signup && (e.code === 'otp_disabled' || /signups not allowed/i.test(e.message))) return 'There’s no account with that email yet. Sign up instead.';
    return e.message;
  };
  emailForm.onsubmit = async e => {
    e.preventDefault(); say(root, '');
    email = emailForm.elements.email.value.trim();
    if (!/^\S+@\S+\.\S+$/.test(email)) { say(root, 'Enter your email address, like maya@example.com.'); emailForm.elements.email.focus(); return; }
    try {
      await busy($('button', emailForm), 'Sending...', send);
      emailForm.hidden = true; apple.hidden = true; or.hidden = true; codeForm.hidden = false;
      $('#sent-to').textContent = email; codeForm.elements.code.focus();
    } catch (err) { say(root, explain(err)); }
  };
  codeForm.onsubmit = async e => {
    e.preventDefault(); say(root, '');
    const token = codeForm.elements.code.value.replace(/\D/g, '');
    if (token.length < 6) { say(root, 'Enter the whole code from the email.'); return; }
    try {
      save(await busy($('button[type=submit]', codeForm), 'Checking...', () => call('/auth/v1/verify', { method: 'POST', body: { type: 'email', email, token } })));
      location.replace(base + 'account/');
    } catch (err) { say(root, err.code === 'otp_expired' || err.status === 403 ? 'That code is wrong or has expired. Check it, or ask for a new one.' : explain(err)); }
  };
  $('#resend').onclick = async e => {
    say(root, '');
    try { await busy(e.target, 'Sending...', send); $('#resent').textContent = 'Sent. Use the newest code.'; } catch (err) { say(root, explain(err)); }
  };
  $('#change').onclick = () => { codeForm.hidden = true; codeForm.reset(); say(root, ''); emailForm.hidden = false; apple.hidden = !on.apple; or.hidden = !on.apple; emailForm.elements.email.focus(); };
}

function el(tag, props = {}, ...kids) { const n = Object.assign(document.createElement(tag), props); n.append(...kids); return n; }
const STATUS = { pending: 'Waiting to be matched', active: 'It’s on', awaiting_release: 'Waiting for both to agree', disputed: 'Results don’t match', settled: 'Settled', declined: 'Passed', cancelled: 'Cancelled', expired: 'Expired' };
const CHECK = { verified: 'Verified', pending: 'In review', rejected: 'Not passed', unverified: 'Not started' };
const show = id => { for (const s of document.querySelectorAll('[data-view]')) s.hidden = s.dataset.view !== id; };

async function finishApple() {
  const q = new URLSearchParams(location.search);
  if (!q.has('code') && !q.has('error')) return;
  history.replaceState(null, '', location.pathname);
  const verifier = sessionStorage.getItem(VERIFIER);
  sessionStorage.removeItem(VERIFIER);
  if (q.has('error') || !verifier) throw new ApiError('That sign-in didn’t finish. Start again from the log in page.', 400);
  save(await call('/auth/v1/token?grant_type=pkce', { method: 'POST', body: { auth_code: q.get('code'), code_verifier: verifier } }));
}

async function initAccount(root) {
  const fail = e => { $('#problem').textContent = e.message; show('error'); };
  $('#retry').onclick = () => location.reload();
  const signOut = async () => {
    const s = load(); clear();
    if (s) await call('/auth/v1/logout?scope=local', { method: 'POST', token: s.access }).catch(() => {});
    location.href = base;
  };
  for (const b of document.querySelectorAll('.signout')) b.onclick = signOut;

  async function draw() {
    const s = await session();
    if (!s) { location.replace(base + 'login/'); return; }
    const [me] = await call('/rest/v1/profiles?select=display_name,handle,kyc_status&id=eq.' + s.id, { token: s.access });
    if (!me) { show('setup'); $('#setup').elements.name.focus(); return; }
    $('#who').textContent = me.display_name; $('#handle').textContent = '@' + me.handle;
    $('#email').textContent = s.email || 'Apple account'; $('#check').textContent = CHECK[me.kyc_status] || me.kyc_status;
    show('profile');
    const bets = await call('/rest/v1/bets?select=id,terms,status&order=created_at.desc&limit=50', { token: s.access });
    $('#bets').replaceChildren(...(bets.length ? bets.map(b => el('li', {}, el('b', { textContent: b.terms }), el('span', { textContent: STATUS[b.status] || b.status }))) : [el('li', {}, el('span', { textContent: 'Slips you make in the app will show up here.' }))]));
  }

  const form = $('#setup');
  const clean = v => v.toLowerCase().replace(/[^a-z0-9._]/g, '').slice(0, 20);
  let edited = false;
  form.elements.name.oninput = () => { if (!edited) form.elements.handle.value = clean(form.elements.name.value); };
  form.elements.handle.oninput = () => { edited = true; };
  form.elements.dob.max = new Date().toISOString().slice(0, 10);
  form.onsubmit = async e => {
    e.preventDefault(); say(form, '');
    const name = form.elements.name.value.trim(), handle = clean(form.elements.handle.value), dob = form.elements.dob.value;
    form.elements.handle.value = handle;
    if (!name) { say(form, 'Add your name.'); form.elements.name.focus(); return; }
    if (handle.length < 3) { say(form, 'Your username needs at least 3 letters or numbers.'); form.elements.handle.focus(); return; }
    if (!dob) { say(form, 'Add your date of birth.'); form.elements.dob.focus(); return; }
    const [y, m, d] = dob.split('-').map(Number), now = new Date();
    const age = now.getFullYear() - y - (now.getMonth() + 1 < m || (now.getMonth() + 1 === m && now.getDate() < d) ? 1 : 0);
    if (age < MIN_AGE) { say(form, 'SlipSit accounts are for people 21 and over. You can still make slips on this site without one.'); return; }
    try {
      await busy($('button[type=submit]', form), 'Saving...', async () => {
        const s = await session();
        if (!s) { location.replace(base + 'login/'); return; }
        await call('/rest/v1/rpc/create_my_profile', { method: 'POST', token: s.access, body: { p_name: name, p_handle: handle, p_dob: dob } });
        await draw();
      });
    } catch (err) {
      if (/profiles_handle_key/.test(err.message)) { say(form, '@' + handle + ' is taken. Try another.'); form.elements.handle.focus(); } else say(form, err.message);
    }
  };
  try { await finishApple(); await draw(); } catch (e) { fail(e); }
}

const auth = $('#auth'), account = $('#account');
if (auth) initAuth(auth);
if (account) initAccount(account);
