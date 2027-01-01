// Football squares, the bet generator and the "what are the odds" game. Nothing here leaves the page.
const $ = (s, r = document) => r.querySelector(s);
const rand = n => { const max = Math.floor(2 ** 32 / n) * n, x = new Uint32Array(1); do crypto.getRandomValues(x); while (x[0] >= max); return x[0] % n; };
const shuffle = a => { for (let i = a.length - 1; i > 0; i--) { const j = rand(i + 1); [a[i], a[j]] = [a[j], a[i]]; } return a; };

function squares(form) {
  const grid = $('#grid'), cells = [...grid.querySelectorAll('td')], cols = [...grid.querySelectorAll('.dc')], rows = [...grid.querySelectorAll('.dr')];
  const teams = () => { $('#team-x').textContent = form.elements.x.value.trim() || 'Team across'; $('#team-y').textContent = form.elements.y.value.trim() || 'Team down'; };
  form.elements.x.oninput = form.elements.y.oninput = teams;
  const names = () => form.elements.names.value.split(/[\n,]/).map(s => s.trim().slice(0, 24)).filter(Boolean).slice(0, 100);
  form.onsubmit = e => {
    e.preventDefault(); teams();
    const list = names();
    if (!list.length) { $('.err', form).textContent = 'Add at least one name, or print the grid blank.'; form.elements.names.focus(); return; }
    $('.err', form).textContent = '';
    const each = Math.floor(100 / list.length), left = 100 - each * list.length;
    const fill = shuffle([...list.flatMap(n => Array(each).fill(n)), ...Array(left).fill('')]);
    cells.forEach((c, i) => { c.textContent = fill[i]; });
    $('#share').textContent = list.length + (list.length === 1 ? ' person gets ' : ' people get ') + each + (each === 1 ? ' square' : ' squares') + (list.length > 1 ? ' each' : '') + (left ? ', and ' + left + ' stay open.' : '.');
    grid.scrollIntoView({ block: 'nearest' });
  };
  $('#numbers').onclick = () => { for (const set of [cols, rows]) { const n = shuffle([0, 1, 2, 3, 4, 5, 6, 7, 8, 9]); set.forEach((c, i) => { c.textContent = n[i]; }); } };
  $('#clear').onclick = () => { for (const c of [...cells, ...cols, ...rows]) c.textContent = ''; $('#share').textContent = ''; };
  $('#print-grid').onclick = () => print();
}

function generator(box) {
  const ideas = JSON.parse($('#ideas').textContent), kind = $('select', box), out = $('output', box), use = $('#use'); let last;
  $('button', box).onclick = () => {
    const pool = ideas.filter(i => !kind.value || i.k === kind.value); let pick;
    do pick = pool[rand(pool.length)]; while (pool.length > 1 && pick === last);
    last = pick;
    out.replaceChildren(Object.assign(document.createElement('b'), { textContent: pick.t }), Object.assign(document.createElement('span'), { textContent: pick.s }));
    use.hidden = false; use.href = box.dataset.home + '#' + new URLSearchParams({ t: pick.t, s: pick.s });
  };
}

function odds(form) {
  const stages = [...form.querySelectorAll('[data-step]')], show = i => stages.forEach((s, j) => { s.hidden = i !== j; });
  let max, first;
  const read = (name, hi) => { const n = Number(form.elements[name].value); return Number.isInteger(n) && n >= 1 && n <= hi ? n : null; };
  const err = t => { $('.err', form).textContent = t; };
  form.onsubmit = e => {
    e.preventDefault(); err('');
    const step = stages.findIndex(s => !s.hidden);
    if (step === 0) {
      max = read('max', 1000); if (!max || max < 2) { err('Pick a whole number from 2 to 1000.'); return; }
      for (const s of form.querySelectorAll('.max')) s.textContent = max;
      show(1); form.elements.one.focus();
    } else if (step === 1) {
      first = read('one', max); if (!first) { err('Pick a whole number from 1 to ' + max + '.'); return; }
      form.elements.one.value = ''; show(2); form.elements.two.focus();
    } else if (step === 2) {
      const second = read('two', max); if (!second) { err('Pick a whole number from 1 to ' + max + '.'); return; }
      const dare = form.elements.dare.value.trim();
      $('#verdict').textContent = first === second ? 'You both said ' + first + '. Time to do it' + (dare ? ': ' + dare : '.') : first + ' and ' + second + '. You’re off the hook.';
      form.elements.two.value = ''; show(3);
    } else { show(0); form.elements.max.focus(); }
  };
}

if ($('#squares')) squares($('#squares'));
if ($('#generator')) generator($('#generator'));
if ($('#odds')) odds($('#odds'));
