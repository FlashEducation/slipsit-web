// Slips live entirely in the link's #fragment, which browsers never send to a server.
const $ = (s, r = document) => r.querySelector(s);
const LIMITS = { a: 30, b: 30, t: 200, pa: 80, pb: 80, s: 100 };

export function encode(slip) {
  const bytes = new TextEncoder().encode(JSON.stringify(slip));
  let bin = '';
  for (const x of bytes) bin += String.fromCharCode(x);
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}
export function decode(str) {
  try {
    const bin = atob(str.replace(/-/g, '+').replace(/_/g, '/'));
    const raw = JSON.parse(new TextDecoder().decode(Uint8Array.from(bin, c => c.charCodeAt(0))));
    const slip = {};
    for (const k in LIMITS) {
      if (typeof raw[k] !== 'string') return null;
      slip[k] = raw[k].trim().slice(0, LIMITS[k]);
    }
    if (!slip.a || !slip.b || !slip.t || !slip.s) return null;
    slip.st = ['sent', 'on', 'called', 'disputed', 'settled', 'passed'].includes(raw.st) ? raw.st : 'sent';
    if (['called', 'disputed', 'settled'].includes(slip.st)) {
      if (!['a', 'b', 'tie'].includes(raw.o) || !['a', 'b'].includes(raw.by)) return null;
      slip.o = raw.o; slip.by = raw.by;
    }
    return slip;
  } catch { return null; }
}

function el(tag, props = {}, ...kids) {
  const n = Object.assign(document.createElement(tag), props);
  n.append(...kids.filter(k => k != null));
  return n;
}
const btn = (text, fn, alt) => el('button', { type: 'button', className: 'btn' + (alt ? ' alt' : ''), textContent: text, onclick: fn });

function card(slip, label, cls) {
  const side = (n, p) => el('div', {}, el('strong', { textContent: n }), el('span', { textContent: p }));
  return [
    el('span', { className: 'status ' + (cls || ''), textContent: label }),
    el('p', { className: 'terms', textContent: slip.t }),
    el('div', { className: 'tear' }),
    el('div', { className: 'sides' }, side(slip.a, slip.pa || 'says yes'), side(slip.b, slip.pb || 'says no')),
    el('div', { className: 'tear' }),
    el('span', { className: 'lab', textContent: 'On the line' }),
    el('p', { className: 'stake', textContent: slip.s }),
  ];
}

function sharePanel(url, to, message) {
  const field = el('input', { readOnly: true, value: url, onclick() { this.select(); } });
  field.setAttribute('aria-label', 'Slip link');
  const copy = btn('Copy link', async () => {
    try { await navigator.clipboard.writeText(url); copy.textContent = 'Copied'; }
    catch { field.focus(); field.select(); copy.textContent = 'Press copy on your keyboard'; }
    setTimeout(() => { copy.textContent = 'Copy link'; }, 2500);
  }, !!navigator.share);
  const row = el('div', { className: 'row' });
  if (navigator.share) row.append(btn('Send to ' + to, () => navigator.share({ text: message, url }).catch(() => {})));
  row.append(copy);
  return el('div', {}, el('div', { className: 'f' }, field), row);
}

const base = document.documentElement.dataset.base || '/';
const slipURL = s => location.origin + base + 'slip/#' + encode(s);

function initMaker(form) {
  const preset = new URLSearchParams(location.hash.slice(1));
  const fill = p => {
    if (!p.get('t') && !p.get('s')) return;
    for (const k of ['t', 's', 'pa', 'pb']) if (p.get(k)) form.elements[k].value = p.get(k).slice(0, LIMITS[k]);
    form.scrollIntoView({ block: 'nearest' });
    form.elements.a.focus({ preventScroll: true });
  };
  fill(preset);
  addEventListener('hashchange', () => fill(new URLSearchParams(location.hash.slice(1))));
  form.addEventListener('submit', e => {
    e.preventDefault();
    const slip = { st: 'sent' };
    for (const k in LIMITS) slip[k] = form.elements[k].value.trim().slice(0, LIMITS[k]);
    const names = { a: 'your name', b: "your friend's name", t: 'the bet', s: "what's on the line" };
    const missing = Object.keys(names).find(k => !slip[k]);
    if (missing) { $('.err', form).textContent = 'Add ' + names[missing] + ' to finish the slip.'; form.elements[missing].focus(); return; }
    $('.err', form).textContent = '';
    const done = el('div', { className: 'slip', tabIndex: -1 }, ...card(slip, 'Ready to send'),
      el('div', { className: 'tear' }),
      sharePanel(slipURL(slip), slip.b, slip.a + ' sent you a slip: ' + slip.t),
      el('p', { className: 'fine', textContent: 'The bet is on once ' + slip.b + ' opens the link and matches it.' }),
      el('div', { className: 'row', style: 'margin-top:14px' }, btn('Edit this slip', () => { done.replaceWith(form); form.elements.t.focus(); }, true)));
    form.replaceWith(done); done.focus({ preventScroll: true }); done.scrollIntoView({ block: 'nearest' });
  });
}

function initSlip(root) {
  let me = null, sent = false;
  const load = () => { me = null; sent = false; draw(decode(location.hash.slice(1))); };
  const go = (slip, change, to) => {
    const next = { ...slip, ...change };
    history.replaceState(null, '', '#' + encode(next));
    sent = to; draw(next);
  };
  const draw = slip => {
    root.replaceChildren();
    if (!slip) {
      root.append(el('p', { className: 'terms', textContent: "This link doesn't hold a complete slip." }),
        el('p', { className: 'fine', textContent: 'Part of it may have been cut off when it was sent. Ask for the link again, or start a new slip.' }),
        el('a', { className: 'btn', href: base, textContent: 'Make a slip', style: 'margin-top:16px' }));
      return;
    }
    const name = r => slip[r], other = r => (r === 'a' ? 'b' : 'a');
    const result = slip.o === 'tie' ? 'a tie' : slip.o && name(slip.o) + ' won';
    const label = {
      sent: ['Waiting to be matched'], on: ["It's on"], called: ['Waiting for both to agree'],
      disputed: ["Results don't match", 'bad'], passed: ['Passed'],
      settled: [slip.o === 'tie' ? 'Settled as a tie' : 'Settled, ' + result, 'win'],
    }[slip.st];
    root.append(...card(slip, ...label), el('div', { className: 'tear' }));
    const ask = (text, ...buttons) => root.append(el('h2', { textContent: text, style: 'font-size:21px;margin-bottom:14px' }), el('div', { className: 'row' }, ...buttons));

    if (sent) {
      const what = { on: 'matched the slip', called: 'called the result', disputed: 'sees it differently', settled: 'agreed on the result', passed: 'passed on the slip' }[slip.st];
      root.append(el('h2', { textContent: 'Now send the updated slip to ' + name(sent) + '.', style: 'font-size:21px;margin-bottom:14px' }),
        sharePanel(slipURL(slip), name(sent), name(other(sent)) + ' ' + what + ': ' + slip.t),
        el('p', { className: 'fine', textContent: 'The slip lives in the link, so ' + name(sent) + " won't see this change until you send it." }));
      return;
    }
    if (slip.st === 'sent') {
      ask(slip.b + ', are you in?', btn('Match it', () => go(slip, { st: 'on' }, 'a')), btn('Pass', () => go(slip, { st: 'passed' }, 'a'), true));
    } else if (slip.st === 'on' || slip.st === 'disputed') {
      if (slip.st === 'disputed') root.append(el('p', { textContent: name(slip.by) + ' called it as ' + result + ', and ' + name(other(slip.by)) + ' disagreed. Talk it over, then call it again.' }));
      if (!me) ask('Result in? Say who you are.', btn("I'm " + slip.a, () => { me = 'a'; draw(slip); }, true), btn("I'm " + slip.b, () => { me = 'b'; draw(slip); }, true));
      else {
        const call = o => go(slip, { st: 'called', o, by: me }, other(me));
        ask('Who won?', btn(slip.a, () => call('a'), true), btn(slip.b, () => call('b'), true), btn('Tie', () => call('tie'), true));
      }
    } else if (slip.st === 'called') {
      const r = other(slip.by);
      ask(name(slip.by) + ' says ' + (slip.o === 'tie' ? 'it was a tie' : result) + '. ' + name(r) + ', do you agree?',
        btn('Agree', () => go(slip, { st: 'settled' }, slip.by)), btn('Disagree', () => go(slip, { st: 'disputed' }, slip.by), true));
    } else {
      root.append(el('p', { textContent: slip.st === 'passed' ? slip.b + ' passed on this one.' : slip.o === 'tie' ? 'You both agreed on a tie, so nobody owes anything.' : 'You both agreed. ' + name(other(slip.o)) + ', time to pay up.' }),
        el('a', { className: 'btn full', href: base, textContent: slip.st === 'passed' ? 'Make a new slip' : 'Go again' }));
    }
  };
  addEventListener('hashchange', load); load();
}

function initPicker(box) {
  const items = [...document.querySelectorAll('.ideas h3')].map(h => h.textContent);
  const out = $('output', box); let last = -1;
  $('button', box).onclick = () => { let i; do i = Math.floor(Math.random() * items.length); while (i === last); last = i; out.textContent = items[i]; };
}

if (typeof document !== 'undefined') {
  const maker = $('#maker'), slip = $('#slip'), picker = $('.picker'), print = $('#print');
  if (maker) initMaker(maker);
  if (slip) initSlip(slip);
  if (picker) initPicker(picker);
  if (print) print.onclick = () => window.print();
  // Signed in already? Point the menu at the account instead.
  let signedIn = false;
  try { signedIn = !!localStorage.getItem('slipsit.session'); } catch { /* storage blocked */ }
  if (signedIn) { $('#nav-login').remove(); Object.assign($('#nav-signup'), { textContent: 'Account', href: base + 'account/' }); }
}
