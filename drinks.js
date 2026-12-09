// Body > Booze: log drinks from the NZ tables or your own saved drinks. Each log keeps calories, standard drinks and grams of alcohol.
// One NZ standard drink is 10 g of pure alcohol. Drink calories count towards your daily calories like food.
const Drinks = (() => {
  const KEYS = ['kcal', 'p', 'c', 'f', 'fib', 'sug'];
  const r1 = v => Math.round(v * 10) / 10;
  const isDrink = f => f[2].some(s => /standard drink/.test(s[0]));
  const grams = x => x.alc ?? r1((x.std || 0) * 10);
  const drinksOn = d => S.food.filter(x => x.std && x.at.startsWith(d));
  const totals = list => ({ std: r1(list.reduce((n, x) => n + x.std, 0)), g: r1(list.reduce((n, x) => n + grams(x), 0)), kcal: Math.round(list.reduce((n, x) => n + (x.kcal || 0), 0)) });
  const since = n => L.day(new Date(Date.now() - (n - 1) * 864e5));
  const inLast = n => S.food.filter(x => x.std && x.at.slice(0, 10) >= since(n));
  const log = (item, times = 1) => act('put', { list: 'food', item: { name: item.name, qty: times === 1 ? item.serve : `${times} x ${item.serve}`, ...Object.fromEntries(KEYS.map(k => [k, r1((item[k] || 0) * times)])),
    std: r1(item.std * times), alc: r1(grams(item) * times), drink: true, src: item.src || 'My drinks', at: stampFor() } });

  let q = '', picked = null;
  function find(text) {
    const words = text.toLowerCase().split(/\s+/).filter(Boolean);
    return words.length ? FOODS.filter(f => isDrink(f) && words.every(w => f[0].toLowerCase().includes(w))).slice(0, 30) : [];
  }
  // One serve of a table drink, worked out from its per-100 g values and the serving size.
  const serveOf = (f, i) => { const [label, g] = f[2][i], per = Body.per100(f), std = Body.stdOf(label);
    return { name: f[0], serve: label.replace(/ \(.*/, '').replace(/^1 /, ''), ...Body.scale(per, g / 100), std, alc: r1(std * 10), src: 'NZ tables' }; };
  const describe = x => `${x.std} std · ${grams(x)} g alcohol · ${Math.round(x.kcal)} kcal`;
  const strip = () => { const t = totals(drinksOn(logDay)), dry = Body.dry(7).filter(d => d.dry).length;
    return el('div', { className: 'stats' }, stat('Standard drinks', t.std), stat('Alcohol', `${t.g} g`), stat('Drink calories', t.kcal), stat('Alcohol-free days', `${dry} of 7`)); };

  function pickPanel() {
    if (!picked) return '';
    const f = picked, opts = f[2].map((s, i) => [i, s[0]]).filter(([i]) => Body.stdOf(f[2][i][0]));
    const unit = select(opts, opts[0][0]), count = el('input', { type: 'number', min: 1, step: 1, value: 1 }), preview = el('p', { className: 'm' });
    const now = () => serveOf(f, +unit.value), upd = () => { const x = now(), n = +count.value || 0; preview.textContent = describe({ ...x, std: x.std * n, alc: x.alc * n, kcal: x.kcal * n }); };
    unit.onchange = count.oninput = upd; upd();
    return el('div', { className: 'reply say' }, el('strong', { textContent: f[0] }), field('Size', unit), field('How many', count), preview,
      el('div', { className: 'actions' }, btn('Log it', async () => { const n = +count.value; if (!(n > 0)) return; await log(now(), n); picked = null; q = ''; draw(); }, 'pri'),
        btn('Save to my drinks', async () => { await act('put', { list: 'mydrinks', item: now() }); picked = null; draw(); }), btn('Cancel', () => { picked = null; draw(); })));
  }
  function logPage() {
    const results = el('div'), box = el('input', { className: 'full search', value: q, placeholder: 'Search drinks: beer, cider, vodka, wine...' });
    const show = () => results.replaceChildren(...find(q).map(f => el('div', { className: 'row' }, el('div', {}, el('strong', { textContent: f[0] }), el('span', { className: 'm', textContent: f[2].filter(s => Body.stdOf(s[0])).map(s => s[0].replace(/^1 /, '')).slice(0, 2).join(' · ') })), btn('Pick', () => { picked = f; draw(); }))));
    box.oninput = () => { q = box.value; show(); }; show();
    const mine = S.mydrinks, today = drinksOn(logDay);
    return [dayPicker(), strip(),
      el('section', { className: 'card' }, el('h2', { textContent: 'My drinks' }),
        ...mine.map(x => { const n = el('input', { type: 'number', min: 1, step: 1, value: 1 }); n.style.width = '70px';
          return el('div', { className: 'row' }, el('div', {}, el('strong', { textContent: `${x.name}` }), el('span', { className: 'm', textContent: `${x.serve} · ${describe(x)}` })), n, btn('Log', () => log(x, +n.value || 1), 'pri')); }),
        mine.length ? '' : el('p', { className: 'm', textContent: 'Save the drinks you usually have and log them in one tap. Search below, or make your own.' }),
        el('p', {}, btn('+ Make my own drink', () => editMine()))),
      el('section', { className: 'card' }, el('h2', { textContent: 'Search the NZ tables' }), box, pickPanel(), results),
      el('section', { className: 'card' }, el('h2', { textContent: isToday() ? 'Drinks today' : `Drinks on ${nice(logDay)}` }),
        ...today.map(x => el('div', { className: 'row' }, el('div', {}, el('strong', { textContent: `${x.name} (${x.qty})` }), el('span', { className: 'm', textContent: describe(x) })), btn('Remove', () => act('drop', { list: 'food', id: x.id })))),
        today.length ? '' : el('p', { className: 'm', textContent: 'Nothing today.' }))];
  }
  // Your own drink: size and strength give standard drinks and grams; calories from the label, or estimated from the alcohol alone.
  function editMine(x) {
    const name = el('input', { value: x?.name || '', maxLength: 60, placeholder: 'Codys 7% can' }), ml = el('input', { type: 'number', min: 1, value: x?.ml || 330 }), abv = el('input', { type: 'number', min: 0, step: 0.1, value: x?.abv || 5 });
    const kcal = el('input', { type: 'number', min: 0, value: x && !x.est ? x.kcal : '', placeholder: 'From the label, or leave blank' }), carbs = el('input', { type: 'number', min: 0, step: 0.1, value: x?.c || '' });
    modal(x ? 'Edit drink' : 'Make my own drink', [field('Name', name), field('Size (mL)', ml), field('Alcohol (%)', abv), field('Calories per drink', kcal), field('Carbs per drink, g (optional)', carbs),
      el('p', { className: 'm small', textContent: 'Standard drinks = mL x % x 0.789 / 1000. Blank calories are estimated from the alcohol at 7 kcal a gram, so sweet drinks will read low.' })], 'Save', async () => {
      const v = +ml.value, a = +abv.value; if (!name.value.trim() || !(v > 0)) return 'Needs a name and a size.';
      const g = v * a / 100 * 0.789, est = kcal.value === '';
      await act('put', { list: 'mydrinks', item: { id: x?.id, name: name.value.trim(), serve: `${v} mL, ${a}%`, ml: v, abv: a, std: r1(g / 10), alc: r1(g), kcal: est ? Math.round(g * 7) : +kcal.value, est, c: +carbs.value || 0, sug: +carbs.value || 0, p: 0, f: 0, fib: 0, src: 'My drinks' } });
    });
  }
  function minePage() {
    return [el('div', { className: 'actions' }, btn('+ Make my own drink', () => editMine(), 'pri')),
      card(`${S.mydrinks.length} saved`, S.mydrinks.map(x => el('div', { className: 'row' }, el('div', {}, el('strong', { textContent: x.name }), el('span', { className: 'm', textContent: `${x.serve} · ${describe(x)}${x.est ? ' (calories estimated)' : ''}` })),
        x.ml ? btn('Edit', () => editMine(x)) : '', btn('Delete', () => act('drop', { list: 'mydrinks', id: x.id })))), 'Nothing saved yet. Pick a drink in Log a drink and tap Save to my drinks, or make your own.')];
  }
  function historyPage() {
    const w = totals(inLast(7)), m = totals(inLast(30)), d7 = Body.dry(7), d30 = Body.dry(30);
    const tile = (label, v, sub) => el('div', { className: 'stat' }, el('span', { className: 'm', textContent: label }), el('b', { textContent: v }), sub ? el('small', { className: 'm', textContent: sub }) : '');
    const d14 = Body.dry(14);
    return [el('div', { className: 'stats' },
        tile('Alcohol-free days', `${d7.filter(x => x.dry).length} of 7`, `${d30.filter(x => x.dry).length} of the last 30`),
        tile('Standard drinks', w.std, `${m.std} over 30 days`), tile('Alcohol', `${w.g} g`, `${m.g} g over 30 days`), tile('Drink calories', w.kcal.toLocaleString('en-NZ'), `${m.kcal.toLocaleString('en-NZ')} over 30 days`)),
      el('section', { className: 'card' }, el('h2', { textContent: 'Last 30 days' }), el('p', { className: 'm small', textContent: 'Filled dots are alcohol-free days. Days with nothing logged count as alcohol-free.' }),
        el('div', { className: 'drydots' }, ...d30.map(x => el('span', { className: x.dry ? 'on' : '', title: `${nice(x.d)}: ${x.dry ? 'alcohol-free' : x.std + ' standard drinks'}` })))),
      el('section', { className: 'card' }, el('h2', { textContent: 'Standard drinks, last 14 days' }),
        G.bars(d14.map(x => String(+x.d.slice(8))), [{ values: d14.map(x => x.std), color: 'var(--body)', name: 'standard drinks' }], { label: 'Standard drinks per day' }))];
  }
  return { page: sub => sub === 'mine' ? minePage() : sub === 'history' ? historyPage() : logPage(), totals, inLast, drinksOn };
})();
