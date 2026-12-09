// Graphs and history: the rap sheet for a week or month, then trends over time.
const G = (() => {
  const DAY = 864e5;
  let period = 'Week', back = 0;
  const add = (d, n) => { const x = new Date(d); x.setDate(x.getDate() + n); return x; };
  const round1 = v => Math.round(v * 10) / 10;
  // Weeks run Monday to Sunday, so Sunday night shows the whole week.
  function range() {
    const now = new Date();
    if (period === 'Week') { const mon = add(now, -((now.getDay() + 6) % 7) - 7 * back); return [L.day(mon), L.day(add(mon, 6))]; }
    const first = new Date(now.getFullYear(), now.getMonth() - back, 1);
    return [L.day(first), L.day(new Date(first.getFullYear(), first.getMonth() + 1, 0))];
  }
  const days = (from, to) => { const out = []; for (let d = new Date(from + 'T12:00'); L.day(d) <= to; d = add(d, 1)) out.push(L.day(d)); return out; };

  // Bar chart. series: [{ values, color, name }], stacked on top of each other.
  function bars(labels, series, opts = {}) {
    const W = 600, H = 200, T = 16, B = 28, n = labels.length, bw = W / n;
    const totals = labels.map((_, i) => series.reduce((s, x) => s + (x.values[i] || 0), 0));
    const max = Math.max(1, ...totals, opts.target || 0) * 1.12, y = v => H - B - v / max * (H - T - B);
    const g = [];
    labels.forEach((lab, i) => {
      let base = 0;
      for (const s of series) {
        const v = s.values[i] || 0; if (!v) continue;
        g.push(sv('rect', { x: i * bw + bw * 0.16, y: y(base + v), width: bw * 0.68, height: Math.max(1, y(base) - y(base + v)), rx: 5, fill: s.color },
          sv('title', {}, `${lab}: ${(opts.fmt || String)(v)}${s.name ? ' ' + s.name : ''}`)));
        base += v;
      }
      if (n <= 16 || i % 2 === 0) g.push(sv('text', { x: i * bw + bw / 2, y: H - 8, 'text-anchor': 'middle', class: 'ax' }, lab));
    });
    if (opts.target) g.push(sv('line', { x1: 0, x2: W, y1: y(opts.target), y2: y(opts.target), class: 'tg' }));
    return sv('svg', { viewBox: `0 0 ${W} ${H}`, class: 'chart', role: 'img', 'aria-label': opts.label || 'Chart' }, ...g);
  }
  function lineChart(points, color, opts = {}) {
    const W = 600, H = 200, T = 16, B = 28, L0 = 36;
    const vals = points.map(p => p[1]).concat(opts.target ? [opts.target] : []);
    const lo = Math.min(...vals) - 1, hi = Math.max(...vals) + 1;
    const x = i => L0 + (points.length < 2 ? (W - 2 * L0) / 2 : i * (W - 2 * L0) / (points.length - 1)), y = v => H - B - (v - lo) / (hi - lo) * (H - T - B);
    const g = [sv('polyline', { points: points.map((p, i) => `${x(i)},${y(p[1])}`).join(' '), fill: 'none', stroke: color, 'stroke-width': 4, 'stroke-linejoin': 'round' })];
    points.forEach((p, i) => {
      g.push(sv('circle', { cx: x(i), cy: y(p[1]), r: 6, fill: color }, sv('title', {}, `${p[0]}: ${p[1]} ${opts.unit ?? 'kg'}`)));
      if (points.length <= 8 || i % Math.ceil(points.length / 8) === 0) g.push(sv('text', { x: x(i), y: H - 8, 'text-anchor': 'middle', class: 'ax' }, p[0].slice(5)));
    });
    if (opts.target) g.push(sv('line', { x1: 0, x2: W, y1: y(opts.target), y2: y(opts.target), class: 'tg' }), sv('text', { x: W - 4, y: y(opts.target) - 6, 'text-anchor': 'end', class: 'ax' }, `Goal ${opts.target} kg`));
    return sv('svg', { viewBox: `0 0 ${W} ${H}`, class: 'chart', role: 'img', 'aria-label': opts.label || 'Chart' }, ...g);
  }
  const chartCard = (title, note, chart, legend) => el('section', { className: 'card' }, el('h2', { textContent: title }), note ? el('p', { className: 'm small', textContent: note }) : '', chart,
    legend ? el('div', { className: 'legend' }, ...legend.map(([n, c]) => el('span', {}, el('i', { style: `background:${c}` }), n))) : '');

  function rap() {
    const [from, to] = range(), today = L.day(new Date()), inR = d => d >= from && d <= to, list = days(from, to).filter(d => d <= today), seen = list.length || 1;
    const log = S.log.filter(l => inR(l.at.slice(0, 10)));
    const count = t => log.filter(l => l.type === t).length;
    const food = S.food.filter(x => inR(x.at.slice(0, 10))), logged = new Set(food.map(x => x.at.slice(0, 10))).size;
    const me = S.profile[0], g = me && Body.goals(me);
    const kcalAvg = logged ? Math.round(food.reduce((n, x) => n + (x.kcal || 0), 0) / logged) : 0, pAvg = logged ? Math.round(food.reduce((n, x) => n + (x.p || 0), 0) / logged) : 0;
    const health = S.health.filter(x => inR(x.id)), steps = health.reduce((n, x) => n + x.steps, 0);
    const walkMins = health.reduce((n, x) => n + x.walks.reduce((m, w) => m + w.mins, 0), 0) + S.exercise.filter(x => inR(x.at.slice(0, 10))).reduce((n, x) => n + x.mins, 0);
    const water = S.water.filter(x => inR(x.id)).reduce((n, x) => n + x.n, 0), std = round1(food.reduce((n, x) => n + (x.std || 0), 0));
    const money = Money.real(S.money.filter(x => inR(x.at))), spent = Money.total(money.filter(x => x.dir === 'out')), got = Money.total(money.filter(x => x.dir === 'in'));
    const cats = {}; for (const x of money.filter(x => x.dir === 'out')) cats[x.cat] = (cats[x.cat] || 0) + x.amount;
    const top = Object.entries(cats).sort((a, b) => b[1] - a[1])[0];
    const nights = new Set(S.journal.filter(e => inR(e.at.slice(0, 10))).map(e => e.at.slice(0, 10))).size;
    const weights = (me?.history || []).filter(h => inR(h[0]));
    const dodged = {}; for (const l of log.filter(l => l.type !== 'done')) { dodged[l.title] ||= { missed: 0, snoozed: 0 }; dodged[l.title][l.type]++; }
    const worst = Object.entries(dodged).sort((a, b) => (b[1].missed + b[1].snoozed) - (a[1].missed + a[1].snoozed)).slice(0, 5);
    const tile = (cls, label, value, sub) => el('div', { className: 'stat ' + cls }, el('span', { className: 'm', textContent: label }), el('b', { textContent: value }), sub ? el('small', { className: 'm', textContent: sub }) : '');
    const label = period === 'Week' ? `${nice(from)} to ${nice(to)}` : new Date(from + 'T12:00').toLocaleDateString('en-NZ', { month: 'long', year: 'numeric' });
    return [
      el('div', { className: 'month' }, btn('Earlier', () => { back++; draw(); }), el('strong', { textContent: label }), back ? btn('Later', () => { back--; draw(); }) : ''),
      el('div', { className: 'stats rap' },
        tile('c-life', 'Tasks done', count('done'), `${count('missed')} missed, ${count('snoozed')} snoozed`),
        tile('c-body', 'Average eaten', logged ? `${kcalAvg.toLocaleString('en-NZ')} kcal` : 'Not logged', logged ? `${g ? `target ${g.kcal}, ` : ''}${Math.round(food.filter(x => x.std).reduce((n, x) => n + (x.kcal || 0), 0) / logged)} of it from drinks, protein ${pAvg} g` : ''),
        tile('c-body', 'Steps', steps.toLocaleString('en-NZ'), `${Math.round(steps / seen).toLocaleString('en-NZ')} a day, ${walkMins} minutes walking`),
        tile('c-body', 'Water a day', `${round1(water / seen)} glasses`, `${std} standard drinks in total`),
        tile('c-body', 'Sleep', (() => { const n = S.sleep.filter(x => inR(x.id)); return n.length ? `${Sleep.hm(Math.round(n.reduce((a, x) => a + x.mins, 0) / n.length / 5) * 5)} a night` : 'Not logged'; })(), (() => { const n = S.sleep.filter(x => inR(x.id)); return n.length ? `quality ${round1(n.reduce((a, x) => a + x.quality, 0) / n.length)} of 5, ${n.length} nights logged` : ''; })()),
        J.isOpen() ? tile('c-mind', 'Anxiety', (() => { const c = J.plain('checkin').filter(x => inR(x.id)); return c.length ? `${round1(c.reduce((a, x) => a + x.anx, 0) / c.length)} of 10` : 'No check-ins'; })(), (() => { const c = J.plain('checkin').filter(x => inR(x.id)); return c.length ? `peak averaged ${round1(c.reduce((a, x) => a + x.peak, 0) / c.length)}, ${c.filter(x => x.exercised).length} days exercised` : ''; })()) : '',
        tile('c-money', 'Spent', Money.fmt(spent), `${top ? `most on ${top[0]} (${Money.fmt(top[1])}), ` : ''}${Money.fmt(got)} in`),
        tile('c-journal', 'Journal', `${nights} ${nights === 1 ? 'night' : 'nights'}`, weights.length > 1 ? `Weight ${round1(weights.at(-1)[1] - weights[0][1]) > 0 ? '+' : ''}${round1(weights.at(-1)[1] - weights[0][1])} kg` : '')),
      worst.length ? el('section', { className: 'card' }, el('h2', { textContent: 'Dodged most' }),
        ...worst.map(([t, v]) => el('div', { className: 'row' }, el('div', {}, el('strong', { textContent: t }), el('span', { className: 'm', textContent: [v.missed && `missed ${v.missed}`, v.snoozed && `snoozed ${v.snoozed}`].filter(Boolean).join(', ') }))))) : ''];
  }

  function trends() {
    const now = new Date(), last = n => Array.from({ length: n }, (_, i) => L.day(add(now, i - n + 1)));
    const d14 = last(14), me = S.profile[0], g = me && Body.goals(me);
    const kcalOf = (d, drink) => Math.round(S.food.filter(x => x.at.startsWith(d) && !!x.std === drink).reduce((n, x) => n + (x.kcal || 0), 0));
    const kcal = d14.map(d => kcalOf(d, false)), dkcal = d14.map(d => kcalOf(d, true));
    const steps = d14.map(d => S.health.find(x => x.id === d)?.steps || 0);
    const months = Array.from({ length: 6 }, (_, i) => L.day(new Date(now.getFullYear(), now.getMonth() - 5 + i, 1)).slice(0, 7));
    const spend = months.map(m => Money.total(Money.real(S.money.filter(x => x.dir === 'out' && x.at.startsWith(m)))));
    const weeks = Array.from({ length: 8 }, (_, i) => { const mon = add(now, -((now.getDay() + 6) % 7) - 7 * (7 - i)); return [L.day(mon), L.day(add(mon, 6))]; });
    const kinds = t => weeks.map(([a, b]) => S.log.filter(l => l.type === t && l.at.slice(0, 10) >= a && l.at.slice(0, 10) <= b).length);
    const hist = (me?.history || []).slice(-20);
    const dl = d => String(+d.slice(8));
    return [
      chartCard('Weight', me ? `Goal ${me.goal} kg. Update it under Body, Goal.` : '', hist.length ? lineChart(hist, 'var(--body)', { target: me.goal, label: 'Weight over time' }) : el('p', { className: 'm', textContent: 'Weigh in a few times under Body, Goal to see your trend.' })),
      chartCard('Calories, last 14 days', g ? `Line is your target of ${g.kcal} kcal.` : '', bars(d14.map(dl), [{ values: kcal, color: 'var(--body)', name: 'kcal from food' }, { values: dkcal, color: 'var(--goals)', name: 'kcal from drinks' }], { target: g?.kcal, label: 'Calories per day, food and drinks' }), [['Food', 'var(--body)'], ['Drinks', 'var(--goals)']]),
      chartCard('Steps, last 14 days', '', bars(d14.map(dl), [{ values: steps, color: 'var(--body)', name: 'steps' }], { fmt: v => v.toLocaleString('en-NZ'), label: 'Steps per day' })),
      chartCard('Spending, last 6 months', '', bars(months.map(m => new Date(m + '-15').toLocaleDateString('en-NZ', { month: 'short' })), [{ values: spend, color: 'var(--money)' }], { fmt: Money.fmt, label: 'Spending per month' })),
      chartCard('Tasks, last 8 weeks', '', bars(weeks.map(w => nice(w[0]).replace(/^\w+ /, '')), [{ values: kinds('done'), color: 'var(--life)', name: 'done' }, { values: kinds('snoozed'), color: 'var(--m)', name: 'snoozed' }, { values: kinds('missed'), color: 'var(--warn)', name: 'missed' }], { label: 'Tasks per week' }),
        [['Done', 'var(--life)'], ['Snoozed', 'var(--m)'], ['Missed', 'var(--warn)']])];
  }

  // ---- Week by week: pick any week and see how it went ----
  let wkBack = 0;
  const W = 600, H = 200, T0 = 16, B0 = 28;
  // Lines on a fixed 0..max scale (anxiety out of 10). Days with no rating leave a gap.
  function lines(labels, series, max, label) {
    const n = labels.length, x = i => 30 + i * (W - 60) / (n - 1), y = v => H - B0 - v / max * (H - T0 - B0), g = [];
    for (const v of [0, max / 2, max]) g.push(sv('line', { x1: 20, x2: W - 10, y1: y(v), y2: y(v), stroke: 'var(--l)' }), sv('text', { x: 4, y: y(v) + 5, class: 'ax' }, String(v)));
    for (const s of series) {
      const pts = s.values.map((v, i) => v == null ? null : [x(i), y(v), v]);
      let path = ''; pts.forEach((p, i) => { if (p) path += `${path && pts[i - 1] ? 'L' : 'M'}${p[0]},${p[1]}`; });
      g.push(sv('path', { d: path, fill: 'none', stroke: s.color, 'stroke-width': 4, 'stroke-linejoin': 'round' }));
      pts.forEach((p, i) => p && g.push(sv('circle', { cx: p[0], cy: p[1], r: 6, fill: s.color }, sv('title', {}, `${labels[i]}: ${p[2]} ${s.name}`))));
    }
    labels.forEach((l, i) => g.push(sv('text', { x: x(i), y: H - 8, 'text-anchor': 'middle', class: 'ax' }, l)));
    return sv('svg', { viewBox: `0 0 ${W} ${H}`, class: 'chart', role: 'img', 'aria-label': label }, ...g);
  }
  // Bars for one measure with a line for another on its own 0..10 scale, to compare the two day by day.
  function combo(labels, bv, bColor, bName, lv, lColor, lName, label) {
    const n = labels.length, bw = W / n, bmax = Math.max(1, ...bv) * 1.15, yb = v => H - B0 - v / bmax * (H - T0 - B0), yl = v => H - B0 - v / 10 * (H - T0 - B0), g = [];
    bv.forEach((v, i) => v && g.push(sv('rect', { x: i * bw + bw * 0.2, y: yb(v), width: bw * 0.6, height: H - B0 - yb(v), rx: 5, fill: bColor, opacity: 0.85 }, sv('title', {}, `${labels[i]}: ${v} ${bName}`))));
    const pts = lv.map((v, i) => v == null ? null : [i * bw + bw / 2, yl(v), v]);
    let path = ''; pts.forEach((p, i) => { if (p) path += `${path && pts[i - 1] ? 'L' : 'M'}${p[0]},${p[1]}`; });
    g.push(sv('path', { d: path, fill: 'none', stroke: lColor, 'stroke-width': 4 }));
    pts.forEach((p, i) => p && g.push(sv('circle', { cx: p[0], cy: p[1], r: 6, fill: lColor }, sv('title', {}, `${labels[i]}: ${p[2]} ${lName}`))));
    labels.forEach((l, i) => g.push(sv('text', { x: i * bw + bw / 2, y: H - 8, 'text-anchor': 'middle', class: 'ax' }, l)));
    return sv('svg', { viewBox: `0 0 ${W} ${H}`, class: 'chart', role: 'img', 'aria-label': label }, ...g);
  }
  // Where the mood dot sits between happy, sad and angry, as three shares that add to one.
  const C = { h: [120, 14], s: [14, 196], a: [226, 196] };
  function moodMix([x, y]) {
    const [h, s2, a] = [C.h, C.s, C.a], den = (s2[1] - a[1]) * (h[0] - a[0]) + (a[0] - s2[0]) * (h[1] - a[1]);
    const wh = ((s2[1] - a[1]) * (x - a[0]) + (a[0] - s2[0]) * (y - a[1])) / den, ws = ((a[1] - h[1]) * (x - a[0]) + (h[0] - a[0]) * (y - a[1])) / den, wa = 1 - wh - ws;
    const c = v => Math.max(0, v), t = c(wh) + c(ws) + c(wa) || 1;
    return { happy: c(wh) / t, sad: c(ws) / t, angry: c(wa) / t };
  }
  function weekly() {
    const mon = add(new Date(), -((new Date().getDay() + 6) % 7) - 7 * wkBack), days = Array.from({ length: 7 }, (_, i) => L.day(add(mon, i)));
    const lab = days.map(d => new Date(d + 'T12:00').toLocaleDateString('en-NZ', { weekday: 'short' }));
    const me = S.profile[0], g = me && Body.goals(me), sleep = Object.fromEntries(S.sleep.map(x => [x.id, x]));
    const kcal = drink => days.map(d => Math.round(S.food.filter(x => x.at.startsWith(d) && !!x.std === drink).reduce((n, x) => n + (x.kcal || 0), 0)));
    const std = days.map(d => round1(S.food.filter(x => x.std && x.at.startsWith(d)).reduce((n, x) => n + x.std, 0)));
    const nav = el('div', { className: 'month' }, btn('Earlier', () => { wkBack++; draw(); }), el('strong', { textContent: `${nice(days[0])} to ${nice(days[6])}` }), wkBack ? btn('Later', () => { wkBack--; draw(); }) : '');
    const body = [
      chartCard('Sleep', 'Hours each night (the morning you woke). Line is 8 hours.', bars(lab, [{ values: days.map(d => sleep[d] ? sleep[d].mins / 60 : 0), color: 'var(--body)', name: 'hours' }], { target: 8, fmt: v => v.toFixed(1), label: 'Hours slept' })),
      chartCard('Sleep quality and bedtime anxiety', 'Quality out of 5 doubled to share the 10 scale.', lines(lab, [{ values: days.map(d => sleep[d] ? sleep[d].quality * 2 : null), color: 'var(--body)', name: 'quality (x2)' }, { values: days.map(d => sleep[d]?.anx ?? null), color: 'var(--mind)', name: 'bedtime anxiety' }], 10, 'Sleep quality and bedtime anxiety'),
        [['Quality x2', 'var(--body)'], ['Bedtime anxiety', 'var(--mind)']]),
      chartCard('Calories', g ? `Line is your target of ${g.kcal} kcal.` : '', bars(lab, [{ values: kcal(false), color: 'var(--body)', name: 'kcal from food' }, { values: kcal(true), color: 'var(--goals)', name: 'kcal from drinks' }], { target: g?.kcal, label: 'Calories, food and drinks' }), [['Food', 'var(--body)'], ['Drinks', 'var(--goals)']]),
      chartCard('Steps', '', bars(lab, [{ values: days.map(d => S.health.find(x => x.id === d)?.steps || 0), color: 'var(--body)', name: 'steps' }], { fmt: v => v.toLocaleString('en-NZ'), label: 'Steps' }))];
    if (!J.isOpen()) return [nav, el('div', { className: 'cols' }, ...body), el('section', { className: 'card c-mind' }, el('h2', { textContent: 'Mood, anxiety, vaping and drinks against mood' }), el('p', { className: 'm', textContent: 'These come from your check-ins, which are locked with Mind.' }), btn('Unlock Mind', () => go('mind'), 'pri'))];
    const ck = Object.fromEntries(J.plain('checkin').map(x => [x.id, x])), mix = days.map(d => ck[d] ? moodMix(ck[d].mood) : null);
    const VAPE = ['None', 'Light', 'Moderate', 'Heavy', 'Very heavy'];
    return [nav, el('div', { className: 'cols' }, ...body,
      chartCard('Mood', 'Share of each day between happy, sad and angry. Even thirds is neutral.', bars(lab, [{ values: mix.map(m => m ? Math.round(m.happy * 100) : 0), color: 'var(--body)', name: '% happy' }, { values: mix.map(m => m ? Math.round(m.sad * 100) : 0), color: 'var(--life)', name: '% sad' }, { values: mix.map(m => m ? Math.round(m.angry * 100) : 0), color: 'var(--warn)', name: '% angry' }], { label: 'Mood mix per day' }),
        [['Happy', 'var(--body)'], ['Sad', 'var(--life)'], ['Angry', 'var(--warn)']]),
      chartCard('Anxiety', 'Out of 10.', lines(lab, [{ values: days.map(d => ck[d]?.anx ?? null), color: 'var(--mind)', name: 'overall' }, { values: days.map(d => ck[d]?.peak ?? null), color: 'var(--warn)', name: 'peak' }], 10, 'Anxiety overall and peak'), [['Overall', 'var(--mind)'], ['Peak', 'var(--warn)']]),
      chartCard('Drinks against anxiety', 'Bars are standard drinks; the line is overall anxiety out of 10.', combo(lab, std, 'var(--goals)', 'standard drinks', days.map(d => ck[d]?.anx ?? null), 'var(--mind)', 'anxiety', 'Standard drinks and anxiety by day'), [['Standard drinks', 'var(--goals)'], ['Anxiety', 'var(--mind)']]),
      el('section', { className: 'card' }, el('h2', { textContent: 'Day by day' }),
        el('div', { className: 'daygrid' }, el('b', { textContent: '' }), el('b', { textContent: 'Vaping' }), el('b', { textContent: 'Exercised' }), el('b', { textContent: 'Drinks' }),
          ...days.flatMap((d, i) => [el('span', { textContent: lab[i] }), el('span', { className: 'm', textContent: ck[d] ? VAPE[ck[d].vape || 0] : '-' }), el('span', { className: 'm', textContent: ck[d] ? (ck[d].exercised ? 'Yes' + (ck[d].what ? `: ${ck[d].what}` : '') : 'No') : '-' }), el('span', { className: 'm', textContent: std[i] ? `${std[i]} std` : 'None' })]))))];
  }

  function page(sub) {
    if (sub === 'charts') return [el('div', { className: 'cols' }, ...trends())];
    if (sub === 'weekly') return weekly();
    const want = sub === 'month' ? 'Month' : 'Week'; if (want !== period) { period = want; back = 0; }
    return rap();
  }
  return { page, bars, lineChart, reset: () => { back = 0; } };
})();
