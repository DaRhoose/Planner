// Body tab: food log, saved meals, exercise and the calorie goal.
const Body = (() => {
  const KEYS = ['kcal', 'p', 'c', 'f', 'fib', 'sug'];
  const NAMES = { kcal: 'Calories', p: 'Protein', c: 'Carbs', f: 'Fat', fib: 'Fibre', sug: 'Sugar' };
  const round = (v, k) => k === 'kcal' ? Math.round(v) : Math.round(v * 10) / 10;
  const scale = (per, factor) => Object.fromEntries(KEYS.map(k => [k, round((per[k] || 0) * factor, k)]));
  const sum = list => Object.fromEntries(KEYS.map(k => [k, round(list.reduce((n, x) => n + (x[k] || 0), 0), k)]));
  const line = n => `${n.kcal} kcal · P ${n.p} · C ${n.c} · F ${n.f} · Fibre ${n.fib} · Sugar ${n.sug}`;
  // Foods are [name, [kJ, protein, carbs, fat, fibre, sugar] per 100 g, [[serving, grams]]].
  // 'trace' and blank cells in the published table count as zero.
  const per100 = f => Object.fromEntries(KEYS.map((k, i) => [k, (Number(f[1][i]) || 0) / (i ? 1 : 4.184)]));
  const search = q => {
    // The table groups potatoes by type, not variety.
    const TYPE = { agria: 'floury', rua: 'floury', nadine: 'waxy' };
    const words = q.toLowerCase().split(/\s+/).filter(Boolean).map(w => TYPE[w] || w), first = f => f[0].toLowerCase().startsWith(words[0]) ? 0 : 1;
    return words.length ? FOODS.filter(f => words.every(w => f[0].toLowerCase().includes(w))).sort((x, y) => first(x) - first(y)).slice(0, 40) : [];
  };

  // Mifflin St Jeor for resting energy, an activity multiplier, then a daily gap for the chosen weekly loss.
  function goals(m) {
    const rest = 10 * m.weight + 6.25 * m.height - 5 * m.age + (m.sex === 'female' ? -161 : 5);
    const burn = rest * m.activity;
    const rate = m.goal < m.weight ? Math.min(m.rate, m.weight * 0.01) : 0;
    const floor = m.sex === 'female' ? 1200 : 1500;
    const kcal = Math.round(Math.max(floor, burn - rate * 7700 / 7) / 10) * 10;
    const realRate = Math.max(0, (burn - kcal) * 7 / 7700);
    const p = Math.round(1.6 * Math.min(m.weight, Math.max(m.goal, 40)));
    const f = Math.round(kcal * 0.28 / 9);
    const c = Math.max(0, Math.round((kcal - p * 4 - f * 9) / 4));
    return { rest: Math.round(rest), burn: Math.round(burn), kcal, p, c, f, fib: m.sex === 'female' ? 25 : 30, rate: Math.round(realRate * 100) / 100,
      weeks: rate && realRate ? Math.ceil((m.weight - m.goal) / realRate) : 0, limited: realRate < m.rate - 0.01 && m.goal < m.weight };
  }

  // MET values (effort compared with sitting still), rounded from the Compendium of Physical Activities.
  const MOVES = [['Walk, easy', 3], ['Walk, brisk', 4.3], ['Hike', 6]];
  const burned = (met, kg, mins) => Math.round(met * 3.5 * kg / 200 * mins);
  let move = 'Walk, brisk', mins = '', handOpen = false;
  let q = '', picked = null, online = [], note = '', recipe = [];
  const num = (value, ph) => el('input', { type: 'number', min: 0, step: 'any', value: value ?? '', placeholder: ph || '' });
  const logFood = (name, qty, n, more) => act('put', { list: 'food', item: { at: stampFor(), name, qty, ...n, ...more } });
  // Products already fetched from Open Food Facts are kept with the log entry, so they can be found again without going online.
  const remembered = words => {
    const seen = new Map(S.food.filter(x => x.per && words.every(w => x.name.toLowerCase().includes(w))).map(x => [x.name, x]));
    return [...seen.values()].map(x => ({ name: x.name, per: x.per, servings: x.servings.map(s => [s.name, s.g]), src: x.src }));
  };
  // Common drinks, straight from the NZ tables: [button, food name, serving number].
  const DRINKS = [['Beer can', 'Beer, full-strength, 5% alcohol by volume', 1], ['Wine glass', 'Wine, white, dry, 12% alcohol by volume, Sauvignon Blanc', 1],
    ['RTD 7%', 'Vodka & non-cola flavoured soft drink, 7% alcohol by volume, pre-mixed', 2], ['Bourbon and cola 7%', 'Bourbon & regular cola, 7% alcohol by volume, pre-mixed', 2],
    ['Cider', 'Cider, apple, 5% alcohol by volume', 1], ['Shot', 'Spirit, vodka, 80 proof', 0]];
  const stdOf = label => Number((String(label).match(/([\d.]+) standard drink/) || [])[1]) || 0;
  function logDrink([, name, i]) {
    const f = FOODS.find(x => x[0] === name); if (!f) return;
    const [serve, g] = f[2][i];
    logFood(name, serve.replace(/ \(.*/, ''), scale(per100(f), g / 100), { src: 'NZ tables', std: stdOf(serve) });
  }
  const WATER = 8;
  // A day with no drinks logged counts as alcohol-free.
  function dry(n) {
    const days = Array.from({ length: n }, (_, i) => L.day(new Date(Date.now() - (n - 1 - i) * 864e5)));
    const wet = new Set(S.food.filter(x => x.std).map(x => x.at.slice(0, 10)));
    return days.map(d => ({ d, dry: !wet.has(d), std: Math.round(S.food.filter(x => x.std && x.at.startsWith(d)).reduce((a, x) => a + x.std, 0) * 10) / 10 }));
  }
  function dryStrip() {
    const w = dry(7), m = dry(30);
    return el('div', {}, el('p', { className: 'big2', textContent: `${w.filter(x => x.dry).length} of 7 days alcohol-free` }),
      el('p', { className: 'm small', textContent: `${m.filter(x => x.dry).length} of the last 30 days. Days with nothing logged count as alcohol-free.` }),
      el('div', { className: 'drydots' }, ...m.map(x => el('span', { className: x.dry ? 'on' : '', title: `${nice(x.d)}: ${x.dry ? 'alcohol-free' : x.std + ' standard drinks'}` }))));
  }
  function summary(key = L.day(new Date())) {
    const me = S.profile[0], eaten = S.food.filter(x => x.at.startsWith(key));
    return { eaten: sum(eaten), g: me && goals(me), steps: S.health.find(x => x.id === key)?.steps || 0,
      water: S.water.find(x => x.id === key)?.n || 0, waterGoal: WATER, std: Math.round(eaten.reduce((n, x) => n + (x.std || 0), 0) * 10) / 10 };
  }
  // The last few different things eaten, to log again in one tap.
  function recent() {
    const seen = new Map();
    for (let i = S.food.length - 1; i >= 0 && seen.size < 8; i--) { const x = S.food[i], k = x.name + '|' + x.qty; if (!seen.has(k)) seen.set(k, x); }
    return [...seen.values()];
  }
  const again = x => { const { id, mod, at, ...rest } = x; return act('put', { list: 'food', item: { ...rest, at: stampFor() } }); };
  let focus = false;
  const focusSearch = () => { focus = true; go('body.add'); };
  const del = (list, id) => btn('Remove', () => act('drop', { list, id }));
  const info = (title, sub, ...buttons) => el('div', { className: 'row' }, el('div', {}, el('strong', { textContent: title }), el('span', { className: 'm', textContent: sub })), ...buttons);

  function amountPanel() {
    if (!picked) return el('div');
    const food = picked, units = [['g', 'grams'], ...picked.servings.map((s, i) => [i, `${s[0]} (${s[1]} g)`])];
    const unit = select(units, picked.servings.length ? 0 : 'g'), amount = num(picked.servings.length ? 1 : 100), preview = el('p', { className: 'm' });
    const grams = () => (parseFloat(amount.value) || 0) * (unit.value === 'g' ? 1 : food.servings[unit.value][1]);
    const update = () => { preview.textContent = `${Math.round(grams())} g: ${line(scale(picked.per, grams() / 100))}`; };
    unit.onchange = () => { amount.value = unit.value === 'g' ? 100 : 1; update(); }; amount.oninput = update; update();
    return el('div', { className: 'reply say' }, el('strong', { textContent: picked.name }), field('Measured in', unit), field('How many', amount), preview,
      btn('Add to today', async () => { const g = grams(), x = picked; if (!g) return; picked = null; q = ''; online = []; note = ''; const std = unit.value === 'g' ? 0 : stdOf(food.servings[unit.value][0]) * (parseFloat(amount.value) || 0);
        await logFood(x.name, `${Math.round(g)} g`, scale(x.per, g / 100), { ...(x.src === 'Open Food Facts' ? { src: x.src, per: x.per, servings: x.servings.map(s => ({ name: s[0], g: s[1] })) } : { src: x.src }), ...(std ? { std: Math.round(std * 10) / 10 } : {}) }); draw(); }, 'pri'),
      ' ', btn('Add to a recipe', () => { const g = grams(); if (!g) return; recipe.push({ name: picked.name, qty: `${Math.round(g)} g`, ...scale(picked.per, g / 100) }); picked = null; q = ''; online = []; note = ''; draw(); }),
      ' ', btn('Cancel', () => { picked = null; draw(); }));
  }
  async function searchOnline() {
    note = 'Searching...'; draw();
    try {
      const url = /^\d{8,14}$/.test(q.trim()) ? `https://world.openfoodfacts.org/api/v2/product/${q.trim()}.json`
        : `https://nz.openfoodfacts.org/cgi/search.pl?search_simple=1&action=process&json=1&page_size=20&fields=product_name,brands,quantity,serving_quantity,nutriments&search_terms=${encodeURIComponent(q)}`;
      const j = await (await fetch(url, { signal: AbortSignal.timeout(20000) })).json();
      online = (j.products || (j.product ? [j.product] : [])).filter(x => x.nutriments?.['energy-kcal_100g'] != null).map(x => {
        const n = x.nutriments, serve = parseFloat(x.serving_quantity);
        return { src: 'Open Food Facts', name: [x.brands, x.product_name, x.quantity].filter(Boolean).join(' '), servings: serve ? [['1 serve or pack as listed', serve]] : [],
          per: { kcal: n['energy-kcal_100g'], p: n.proteins_100g, c: n.carbohydrates_100g, f: n.fat_100g, fib: n.fiber_100g, sug: n.sugars_100g } };
      });
      note = online.length ? 'From Open Food Facts. Check it against the packet.' : 'Nothing found. Add it as your own item below.';
    } catch (e) { note = 'Could not search online just now.'; }
    draw();
  }
  function ownItem() {
    const name = el('input', { maxLength: 80 }), boxes = Object.fromEntries(KEYS.map(k => [k, num(null)]));
    modal('Add your own item', [el('p', { className: 'm', textContent: 'Figures for one serve, from the packet or the shop\'s nutrition page.' }), field('Name', name), ...KEYS.map(k => field(NAMES[k], boxes[k]))], 'Save', async () => {
      if (!name.value.trim() || boxes.kcal.value === '') return 'Needs a name and calories.';
      await act('put', { list: 'meals', item: { src: 'Mine', name: name.value.trim(), ...Object.fromEntries(KEYS.map(k => [k, parseFloat(boxes[k].value) || 0])) } });
    });
  }
  function makeMeal(today) {
    const name = el('input', { maxLength: 80, placeholder: 'Medium Big Mac combo' });
    const boxes = today.map(() => el('input', { type: 'checkbox' }));
    modal('Save a meal from today', [field('Meal name', name), ...today.map((x, i) => el('label', { className: 'inl full' }, boxes[i], ` ${x.name} (${x.qty})`))], 'Save', async () => {
      const chosen = today.filter((_, i) => boxes[i].checked);
      if (!name.value.trim() || !chosen.length) return 'Name it and tick at least one thing.';
      await act('put', { list: 'meals', item: { src: 'My recipe', name: name.value.trim(), ...sum(chosen) } });
    });
  }
  let rName = '', rParts = 1;
  function recipeCard() {
    if (!recipe.length) return '';
    const name = el('input', { maxLength: 80, placeholder: 'Homemade burger', value: rName }), parts = num(rParts), totals = el('p');
    const each = () => scale(sum(recipe), 1 / (rParts > 0 ? rParts : 1));
    const refresh = () => {
      rName = name.value; rParts = +parts.value;
      totals.textContent = `All of it: ${sum(recipe).kcal} kcal.` + (rParts > 0 && rParts !== 1 ? ` Split ${rParts} ways, each portion is ${each().kcal} kcal, and one portion is what gets added.` : '');
    };
    name.oninput = parts.oninput = refresh; refresh();
    const finish = async (save, eat) => {
      if (!(rParts > 0) || (save && !rName.trim())) { totals.textContent = save ? 'Give it a name first.' : 'Portions must be more than zero.'; return; }
      const n = each(), title = rName.trim() || 'Meal', src = 'My recipe';
      recipe = []; rName = ''; rParts = 1;
      if (save) await act('put', { list: 'meals', item: { src, name: title, ...n } });
      if (eat) await logFood(title, 'x 1', n, { src });
      draw();
    };
    return el('div', { className: 'reply say' }, el('strong', { textContent: 'Recipe so far' }),
      ...recipe.map((x, i) => info(`${x.name} (${x.qty})`, line(x), btn('Remove', () => { recipe.splice(i, 1); draw(); }))),
      field('Name', name), field('Split into how many portions? (1 if you eat the lot)', parts), totals,
      el('p', {}, btn('Save and add to today', () => finish(true, true), 'pri'), ' ', btn('Add to today only', () => finish(false, true)), ' ', btn('Save for later', () => finish(true, false))));
  }
  function details(m) {
    const sex = select([['male', 'Male'], ['female', 'Female']], m?.sex || 'male');
    const age = num(m?.age), height = num(m?.height), weight = num(m?.weight), goal = num(m?.goal);
    const activity = select([[1.2, 'Mostly sitting'], [1.375, 'Light: 1 to 3 sessions a week'], [1.55, 'Moderate: 3 to 5 a week'], [1.725, 'Very active']], m?.activity || 1.2);
    const rate = select([[0.25, '0.25 kg a week'], [0.5, '0.5 kg a week'], [0.75, '0.75 kg a week'], [1, '1 kg a week']], m?.rate || 0.5);
    modal('My details', [field('Sex used in the formula', sex), field('Age', age), field('Height (cm)', height), field('Weight now (kg)', weight), field('Goal weight (kg)', goal), field('Activity', activity), field('Aim to lose', rate)], 'Save', async () => {
      const v = { sex: sex.value, age: +age.value, height: +height.value, weight: +weight.value, goal: +goal.value, activity: +activity.value, rate: +rate.value };
      if (!(v.age >= 18 && v.height > 100 && v.weight > 30 && v.goal > 30)) return 'Fill in every box with realistic numbers.';
      const history = [...(m?.history || []).filter(h => h[0] !== L.day(new Date())), [L.day(new Date()), v.weight]];
      await act('put', { list: 'profile', item: { id: 'me', ...v, history } });
    });
  }
  function page(sub, narrow) {
    const day = logDay, me = S.profile[0], g = me && goals(me);
    const today = S.food.filter(x => x.at.startsWith(day)), total = sum(today), since = L.day(new Date(Date.now() - 6 * 864e5));
    const meters = el('div', { className: 'stats' }, ...KEYS.map(k => meter(NAMES[k], total[k], g?.[k], k === 'kcal' ? '' : ' g')));

    const results = el('div');
    const words = () => q.toLowerCase().split(/\s+/).filter(Boolean);
    const show = () => results.replaceChildren(...[...(q.trim() ? remembered(words()) : []), ...search(q).map(f => ({ name: f[0], per: per100(f), servings: f[2], src: 'NZ tables' })), ...online].map(x =>
      info(x.name, `${Math.round(x.per.kcal)} kcal per 100 g · ${x.src}`, btn('Pick', () => { picked = x; draw(); }))));
    const box = el('input', { className: 'full search', value: q, placeholder: 'Search food or type a barcode number' });
    box.oninput = () => { q = box.value; online = []; note = ''; show(); };
    box.onkeydown = e => { if (e.key === 'Enter') searchOnline(); };
    show();
    if (focus) { focus = false; setTimeout(() => box.focus(), 0); }
    const chips = recent();

    const kind = select(MOVES.map(m => [m[0], m[0]]), move), length = num(mins, 'minutes');
    const estimate = el('p', { className: 'm' });
    const refresh = () => {
      move = kind.value; mins = length.value;
      estimate.textContent = !me ? 'Add your details under Goal to see calories burned.' : +mins > 0 ? `About ${burned(MOVES.find(m => m[0] === move)[1], me.weight, +mins)} kcal at ${me.weight} kg.` : '';
    };
    kind.onchange = length.oninput = refresh; refresh();
    const logMove = () => {
      if (!(+mins > 0)) return;
      const item = { at: stampFor(), name: move, mins: +mins, ...(me ? { kcal: burned(MOVES.find(m => m[0] === move)[1], me.weight, +mins) } : {}) };
      mins = ''; act('put', { list: 'exercise', item });
    };
    const watch = S.health.find(x => x.id === day), moved = S.exercise.filter(x => x.at.startsWith(day));
    const sumUp = (watched, typed) => {
      const all = [...watched.flatMap(d => d.walks), ...typed];
      return `${all.reduce((n, x) => n + x.mins, 0)} minutes of walks, about ${all.reduce((n, x) => n + (x.kcal || 0), 0)} kcal`;
    };
    const week = S.health.filter(x => x.id >= since), steps = week.reduce((n, d) => n + d.steps, 0);
    const clock = ms => new Date(ms).toLocaleTimeString('en-NZ', { hour: 'numeric', minute: '2-digit' });
    const km = m => m ? `, ${(m / 1000).toFixed(1)} km` : '';
    const link = S.watch === 'ask' ? el('p', {}, btn('Connect my watch', () => act('connectWatch'), 'pri'))
      : S.watch === 'update' ? el('p', { className: 'm', textContent: 'Install the app update to connect your watch.' })
      : watch ? '' : el('p', { className: 'm', textContent: S.watch === 'none' ? 'This phone is too old for the watch link.' : 'No steps from your watch yet today.' });
    const byHand = el('details', { open: handOpen }, el('summary', { textContent: 'Add a walk by hand' }), field('Activity', kind), field('Minutes', length), estimate, el('p', {}, btn('Log walk', logMove)));
    byHand.ontoggle = () => { handOpen = byHand.open; };

    const water = summary(day).water, setWater = n => act('put', { list: 'water', item: { id: day, n: Math.max(0, n) } });
    const alcohol = today.filter(x => x.std), weekStd = Math.round(S.food.filter(x => x.std && x.at.slice(0, 10) >= since).reduce((n, x) => n + x.std, 0) * 10) / 10;

    const C = {
      add: el('section', { className: 'card' }, el('h2', { textContent: 'Add food' }), box,
        chips.length && !q ? el('div', { className: 'chips' }, ...chips.map(x => btn(`${x.name} (${x.qty})`, () => again(x), 'chip'))) : '',
        el('p', {}, btn('Search packaged food online', searchOnline), ' ', btn('Add my own item', ownItem)), amountPanel(), recipeCard(), el('p', { className: 'm', textContent: note }), results),
      eaten: el('section', { className: 'card' }, el('div', { className: 'between' }, el('h2', { textContent: isToday() ? 'Eaten today' : `Eaten on ${nice(day)}` }), btn('+ Add food', () => go('body.add'), 'pri')),
        el('p', { className: 'm small', textContent: `Food ${Math.round(today.filter(x => !x.std).reduce((n, x) => n + (x.kcal || 0), 0))} kcal · Drinks ${Math.round(today.filter(x => x.std).reduce((n, x) => n + (x.kcal || 0), 0))} kcal` }), ...today.map(x => info(`${x.name} (${x.qty})`, line(x) + (x.src ? ` · ${x.src}` : ''), del('food', x.id))),
        today.length ? el('p', {}, btn('Save some of these as a meal', () => makeMeal(today))) : el('p', { className: 'm', textContent: 'Nothing yet.' })),
      meals: el('section', { className: 'card' }, el('h2', { textContent: 'My meals and items' }), ...S.meals.map(m => {
        const times = num(1); times.style.width = '70px';
        return info(m.name, line(m) + (m.src ? ` · ${m.src}` : ''), times, btn('Log', () => { const n = parseFloat(times.value) || 0; if (n) logFood(m.name, `x ${n}`, scale(m, n), { src: m.src }); }, 'pri'), del('meals', m.id));
      }), S.meals.length ? '' : el('p', { className: 'm', textContent: 'Save your usuals here and log them in one tap.' })),
      move: el('section', { className: 'card' }, el('h2', { textContent: isToday() ? 'Exercise today' : `Exercise on ${nice(day)}` }),
        watch ? el('p', { className: 'big', textContent: `${watch.steps.toLocaleString('en-NZ')} steps` }) : '', watch ? el('p', { className: 'm', textContent: `${km(watch.metres).slice(2)}${watch.kcal ? ` · ${watch.kcal} active kcal` : ''}` }) : '', link,
        ...(watch?.walks || []).map(w => info(`${w.name} at ${clock(w.start)}`, `${w.mins} minutes${km(w.metres)}${w.kcal ? `, about ${w.kcal} kcal` : ''} · Watch`)),
        ...moved.map(x => info(x.name, `${x.mins} minutes${x.kcal ? `, about ${x.kcal} kcal` : ''} · By hand`, del('exercise', x.id))),
        el('p', { textContent: `Today: ${sumUp(watch ? [watch] : [], moved)}.` }),
        el('p', { className: 'm', textContent: `Last 7 days: ${steps.toLocaleString('en-NZ')} steps, ${sumUp(week, S.exercise.filter(x => x.at.slice(0, 10) >= since))}.` }),
        byHand, el('p', { className: 'm', textContent: 'Your food target already allows for your activity level, so exercise is not added to it.' })),
      water: el('section', { className: 'card' }, el('h2', { textContent: isToday() ? 'Water today' : `Water on ${nice(day)}` }),
        el('div', { className: 'dots' }, ...Array.from({ length: WATER }, (_, i) => el('span', { className: i < water ? 'on' : '' }))),
        el('p', { className: 'm', textContent: `${water} of ${WATER} glasses` }),
        el('p', {}, btn('- Glass', () => setWater(water - 1)), ' ', btn('+ Glass', () => setWater(water + 1), 'pri'))),
      booze: el('section', { className: 'card' }, el('h2', { textContent: 'Drinks today' }),
        el('p', { textContent: `Today ${summary().std} standard drinks. Last 7 days ${weekStd}.` }),
        dryStrip(),
        el('div', { className: 'chips' }, ...DRINKS.map(d => btn('+ ' + d[0], () => logDrink(d), 'chip'))),
        ...alcohol.map(x => info(`${x.name} (${x.qty})`, `${x.std} standard drinks · ${x.kcal} kcal`, del('food', x.id))),
        el('p', { className: 'm', textContent: 'Anything else: search it under Food and pick a serving size. Drinks count towards your calories too.' })),
      goal: el('section', { className: 'card' }, el('h2', { textContent: 'My goal' }), ...(g ? [
        el('p', { textContent: `Eat about ${g.kcal} kcal a day. Protein ${g.p} g, carbs ${g.c} g, fat ${g.f} g, fibre ${g.fib} g.` }),
        el('p', { className: 'm', textContent: g.weeks ? `About ${g.rate} kg a week, reaching ${me.goal} kg in roughly ${g.weeks} weeks.` : 'Set to hold your current weight.' }),
        g.limited ? el('p', { className: 'm', textContent: 'Your chosen pace was eased back to stay within the app\'s limits.' }) : '',
        el('p', { className: 'm', textContent: `Resting ${g.rest} kcal x activity ${me.activity} = ${g.burn} kcal burned a day. An estimate, so adjust from what your weight actually does.` }),
        ...me.history.slice(-8).reverse().map(h => el('div', { className: 'm', textContent: `${h[0]}: ${h[1]} kg` }))] : [el('p', { className: 'm', textContent: 'Add your details to get a daily target.' })]),
        el('p', {}, btn(me ? 'Update weight or details' : 'Add my details', () => details(me), 'pri')))
    };
    const credit = el('p', { className: 'm small', textContent: 'Food data: New Zealand Food Composition Database (Bioeconomy Science Institute and Ministry of Health), subject to the terms at foodcomposition.co.nz/terms. Packaged food: Open Food Facts (ODbL).' });
    const pick = dayPicker();
    const P = { food: [pick, meters, C.eaten], add: [pick, C.add, credit], meals: [pick, recipeCard(), C.meals], water: [pick, C.water], booze: [C.booze], exercise: [pick, C.move], goal: [C.goal] };
    return P[sub] || P.food;
  }
  return { page, goals, search, per100, scale, burned, summary, focusSearch, stdOf, dry };
})();
if (typeof module !== 'undefined') module.exports = Body;
