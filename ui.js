let S, filter = 'All';
const nav = document.querySelector('nav'), main = document.querySelector('main'), dlg = document.querySelector('dialog');
const CATS = ['Life', 'Body', 'Money', 'Work'], DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
function el(tag, props = {}, ...kids) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) { if (k in e) e[k] = v; else e.setAttribute(k, v); }
  e.append(...kids.filter(x => x != null && x !== false)); return e;
}
const btn = (text, fn, cls = '') => el('button', { textContent: text, onclick: fn, className: cls, type: 'button' });
const act = (n, a) => api.act(n, a);
const nice = d => new Date(d.length === 10 ? d + 'T12:00' : d).toLocaleDateString('en-NZ', { weekday: 'short', day: 'numeric', month: 'short' });
const every = t => t.unit === 'once' ? 'One off' : t.unit === 'weekdays' ? t.weekdays.map(d => DAYS[d]).join(', ') : `Every ${t.every > 1 ? t.every + ' ' + t.unit : t.unit.slice(0, -1)}`;
function modal(title, body, ok, onOk) {
  const err = el('div', { className: 'w' });
  dlg.replaceChildren(el('h2', { textContent: title }), ...body, err, el('div', { className: 'acts' }, btn('Cancel', () => dlg.close()),
    btn(ok, async () => { const msg = await onOk(); if (msg) err.textContent = msg; else { dlg.close(); draw(); } }, 'pri')));
  dlg.showModal();
}
const field = (label, input) => { input.classList.add('full'); return el('div', {}, el('label', { textContent: label }), input); };
const select = (opts, val) => { const s = el('select', {}, ...opts.map(([v, t]) => el('option', { value: v, textContent: t }))); s.value = val; return s; };

function urgency(item, fallback, options) {
  const level = select([['low', options[0]], ['mid', 'Medium: repeats more often'], ['high', 'High: rings until I stop it']], item?.urgency || fallback);
  const mins = select(options[1].map(m => [m, `Every ${m} minutes`]), item?.everyMins || options[1][1]);
  const minsF = field('Medium repeats', mins), sync = () => { minsF.hidden = level.value !== 'mid'; };
  level.onchange = sync; sync();
  return { parts: [field('Urgency', level), minsF], value: () => ({ urgency: level.value, everyMins: +mins.value }) };
}
function editTask(t) {
  const now = new Date(); const d = t ? t.due : L.stamp(now);
  const title = el('input', { value: t?.title || '', maxLength: 120 });
  const cat = select(CATS.map(c => [c, c]), t?.cat || 'Life');
  const unit = select([['once', 'Just once'], ['hours', 'Every X hours'], ['days', 'Every X days'], ['weeks', 'Every X weeks'], ['months', 'Every X months'], ['years', 'Every X years'], ['weekdays', 'On certain weekdays']], t?.unit || 'once');
  const num = el('input', { type: 'number', min: 1, value: t?.every || 1 });
  const boxes = DAYS.map((n, i) => el('input', { type: 'checkbox', checked: !!t?.weekdays?.includes(i) }));
  const week = el('div', {}, el('label', { textContent: 'Which days' }), ...boxes.map((b, i) => el('label', { className: 'inl' }, b, DAYS[i])));
  const date = el('input', { type: 'date', value: d.slice(0, 10) }), time = el('input', { type: 'time', value: d.slice(11) });
  const carry = select([['keep', 'Keep it on my list until I do it'], ['miss', 'Count it as missed and move on']], t && !t.carry ? 'miss' : 'keep');
  const numF = field('X =', num);
  const urg = urgency(t, 'low', ['Low: one buzz each reminder', [5, 10, 15, 30, 45].filter(m => m < S.settings.remindMins)]);
  const sync = () => { numF.hidden = ['once', 'weekdays'].includes(unit.value); week.hidden = unit.value !== 'weekdays'; };
  unit.onchange = sync; sync();
  modal(t ? 'Edit task' : 'Add task', [field('What', title), field('Area', cat), field('How often', unit), numF, week, field('Next due', date), field('Time', time),
    field("If I don't do it that day", carry), ...urg.parts], 'Save', async () => {
    const weekdays = boxes.flatMap((b, i) => b.checked ? [i] : []);
    if (!title.value.trim()) return 'Give it a name.';
    if (!date.value || !time.value) return 'Pick a date and time.';
    if (unit.value === 'weekdays' && !weekdays.length) return 'Pick at least one day.';
    await act('save', { id: t?.id, title: title.value.trim(), cat: cat.value, unit: unit.value, every: Math.max(1, parseInt(num.value) || 1), weekdays, due: `${date.value}T${time.value}`, carry: carry.value === 'keep', ...urg.value(), snooze: t?.snooze || null, ...(t?.money ? { money: t.money } : {}) });
  });
}
function snoozeTask(t) {
  const tm = new Date(); tm.setDate(tm.getDate() + 1);
  const until = el('input', { type: 'date', value: L.day(tm), min: L.day(tm) }), reason = el('input', { maxLength: 200 });
  modal('Snooze: ' + t.title, [field('Back on', until), field('Why? (required)', reason)], 'Snooze', async () =>
    (await act('snooze', { id: t.id, until: until.value, reason: reason.value })) ? '' : 'Needs a reason and a future date.');
}
const CAT = { Life: 'var(--life)', Body: 'var(--body)', Money: 'var(--money)', Work: 'var(--m)' };
function row(t, actions) {
  const today = L.day(new Date()), late = t.due.slice(0, 10) < today;
  const sub = t.snooze ? `Snoozed to ${nice(t.snooze.until)}: ${t.snooze.reason}` : `${t.cat}${t.money ? ' ' + Money.fmt(t.money.amount) : ''} · ${every(t)} · ${late ? 'Overdue since ' + nice(t.due) : nice(t.due) + ' ' + t.due.slice(11)}`;
  const r = el('div', { className: 'row' }, el('span', { className: 'stripe', style: `background:${CAT[t.cat] || 'var(--m)'}` }), el('div', {}, el('strong', { textContent: t.title }), el('span', { className: late ? 'w' : 'm', textContent: sub })), ...actions);
  // On the phone, swipe a task to the right to tick it off.
  let x0 = null;
  r.ontouchstart = e => { x0 = e.touches[0].clientX; };
  r.ontouchmove = e => { if (x0 != null) { const dx = Math.max(0, e.touches[0].clientX - x0); r.style.transform = `translateX(${Math.min(dx, 120)}px)`; r.classList.toggle('going', dx > 90); } };
  r.ontouchend = e => { const dx = e.changedTouches[0].clientX - (x0 ?? 0); x0 = null; r.style.transform = ''; r.classList.remove('going'); if (dx > 90 && !t.snooze) { e.stopPropagation(); act('done', t.id); } };
  return r;
}
const card = (title, rows, empty) => el('section', { className: 'card' }, el('h2', { textContent: title }), ...(rows.length ? rows : [el('p', { className: 'm', textContent: empty })]));
const stat = (k, v) => el('div', { className: 'stat' }, el('span', { className: 'm', textContent: k }), el('b', { textContent: v }));

function editAlarm(a) {
  const label = el('input', { value: a?.label || '', maxLength: 60, placeholder: 'Wake up' }), time = el('input', { type: 'time', value: a?.time || '07:00' });
  const boxes = DAYS.map((n, i) => el('input', { type: 'checkbox', checked: a ? a.days.includes(i) : true }));
  const urg = urgency(a, 'high', ['Low: one buzz', [5, 10, 15, 30]]);
  modal(a ? 'Edit alarm' : 'Add alarm', [field('Name', label), field('Time', time), el('div', {}, el('label', { textContent: 'Days' }), ...boxes.map((b, i) => el('label', { className: 'inl' }, b, DAYS[i]))), ...urg.parts], 'Save', async () => {
    const days = boxes.flatMap((b, i) => b.checked ? [i] : []);
    if (!label.value.trim() || !time.value || !days.length) return 'Needs a name, a time and at least one day.';
    await act('alarm', { id: a?.id, label: label.value.trim(), time: time.value, days, on: a ? a.on : true, ...urg.value() });
  });
}
// ---- Shared pieces ----
const NS = 'http://www.w3.org/2000/svg';
function sv(tag, attrs = {}, ...kids) { const e = document.createElementNS(NS, tag); for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v); e.append(...kids.filter(x => x != null && x !== '')); return e; }
function ring(frac, color, big, small, size = 84) {
  const c = 2 * Math.PI * 34, f = Math.max(0, Math.min(1, frac || 0));
  return sv('svg', { width: size, height: size, viewBox: '0 0 84 84', class: 'ring', role: 'img', 'aria-label': `${big} ${small || ''}` },
    sv('circle', { cx: 42, cy: 42, r: 34, fill: 'none', stroke: 'var(--track)', 'stroke-width': 10 }),
    f ? sv('circle', { cx: 42, cy: 42, r: 34, fill: 'none', stroke: color, 'stroke-width': 10, 'stroke-linecap': 'round', 'stroke-dasharray': `${f * c} ${c}`, transform: 'rotate(-90 42 42)' }) : '',
    sv('text', { x: 42, y: small ? 45 : 49, 'text-anchor': 'middle', class: 'rb' }, String(big)), small ? sv('text', { x: 42, y: 58, 'text-anchor': 'middle', class: 'rs' }, small) : '');
}
const bar = (frac, color) => el('div', { className: 'bar' }, el('i', { style: `width:${Math.max(0, Math.min(100, Math.round((frac || 0) * 100)))}%;background:${color}` }));
const meter = (label, v, max, unit = '') => el('div', { className: 'stat' }, el('span', { className: 'm', textContent: label }), el('b', { textContent: `${v.toLocaleString('en-NZ')}${unit}` }),
  max ? el('small', { className: 'm', textContent: `of ${max.toLocaleString('en-NZ')}${unit}` }) : '', max ? bar(v / max, v > max ? 'var(--warn)' : 'var(--a)') : '');
const ICONS = {
  Life: 'M9 11l3 3 8-8M20 12v7a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h9', Body: 'M13 4a2 2 0 1 0 0 .01M9 21l3-7 3 3v4M7 12l3-4 4 1 3 3',
  Money: 'M2 6h20v13H2zM12 10a2.5 2.5 0 1 0 0 5 2.5 2.5 0 0 0 0-5M6 10v5M18 10v5', Journal: 'M4 4h12a4 4 0 0 1 4 4v12H8a4 4 0 0 1-4-4zM8 9h8M8 13h6',
  Graphs: 'M3 20h18M6 16v-5M11 16V6M16 16v-8M21 16v-3', Today: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18M12 7v5l3 2', Settings: 'M12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6M4 12h2M18 12h2M12 4v2M12 18v2M6.3 6.3l1.4 1.4M16.3 16.3l1.4 1.4M6.3 17.7l1.4-1.4M16.3 7.7l1.4-1.4'
};
const icon = (name, size = 20) => sv('svg', { width: size, height: size, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', 'stroke-width': 2.2, 'stroke-linecap': 'round', 'stroke-linejoin': 'round', 'aria-hidden': 'true' }, sv('path', { d: ICONS[name] }));

// ---- Where we are ----
const narrow = () => innerWidth < 700;
let area = narrow() ? 'Home' : 'Today';
const sub = { Life: 'Today', Body: 'Food', Money: 'Overview', Graphs: 'Week' };
const SHADE = { Life: 'life', Body: 'body', Money: 'money', Journal: 'journal' };
function go(a, s) { area = a; if (s) sub[a] = s; if (dlg.open) dlg.close(); draw(); main.scrollTop = 0; }
const tabs = (a, names) => el('div', { className: 'tabs', role: 'tablist' }, ...names.map(n => btn(n, () => go(a, n), sub[a] === n ? 'on' : '')));
const graphsBtn = () => el('button', { className: 'wide', type: 'button', onclick: () => go('Graphs') }, icon('Graphs', 18), ' Graphs and history');
const quick = () => el('div', { className: 'actions' },
  btn('+ Task', () => editTask(), 'q life'), btn('+ Food', () => Body.focusSearch(), 'q body'), btn('+ Spent', () => Money.entry(null, 'out'), 'q money'), btn('+ Journal', () => go('Journal'), 'q journal'));

// ---- Numbers the dashboard and home share ----
function glance() {
  const now = new Date(), key = L.day(now), left = L.today(S, now), late = left.filter(t => t.due.slice(0, 10) < key);
  const done = S.log.filter(l => l.type === 'done' && l.at.startsWith(key)).length;
  const weekAgo = L.day(new Date(Date.now() - 6 * 864e5));
  return { left, late, done, b: Body.summary(), m: Money.summary(), nights: new Set(S.journal.filter(e => e.at.slice(0, 10) >= weekAgo).map(e => e.at.slice(0, 10))).size,
    wrote: S.journal.some(e => e.at.startsWith(key)) };
}
const taskButtons = t => [btn(t.money ? (t.money.dir === 'in' ? 'Got it' : 'Paid') : 'Done', () => act('done', t.id), 'pri'), btn('Snooze', () => snoozeTask(t))];
function areaCard(name, badge, ...body) {
  return el('section', { className: `card area c-${SHADE[name]}`, onclick: e => { if (!e.target.closest('button')) go(name); } },
    el('div', { className: 'between' }, el('h2', { textContent: name }), el('span', { className: 'badge', textContent: badge })), ...body);
}

const pages = {
  Home() {
    const x = glance(), b = x.b, kcalLeft = b.g ? b.g.kcal - b.eaten.kcal : null;
    const tile = (name, line) => el('button', { className: `tile t-${SHADE[name]}`, type: 'button', onclick: () => go(name) }, icon(name, 30), el('span', {}, el('b', { textContent: name }), el('small', { textContent: line })));
    const nextBill = x.m.next ? `${x.m.next.t.title} ${x.m.next.date === L.day(new Date()) ? 'today' : nice(x.m.next.date)}` : 'Nothing due';
    return [el('div', { className: 'between' }, el('div', {}, el('div', { className: 'm', textContent: new Date().toLocaleDateString('en-NZ', { weekday: 'long', day: 'numeric', month: 'long' }) }),
        el('h1', { textContent: x.left.length ? `${x.left.length} ${x.left.length === 1 ? 'thing' : 'things'} left` : 'All done today' })),
        el('button', { className: 'icon', type: 'button', 'aria-label': 'Settings', onclick: () => go('Settings') }, icon('Settings'))),
      S.update ? btn('Update available', () => act('installUpdate'), 'pri full') : '',
      el('div', { className: 'tiles' },
        tile('Life', x.late.length ? `${x.left.length} left, ${x.late.length} overdue` : `${x.left.length} left today`),
        tile('Body', kcalLeft == null ? 'Set your goal' : kcalLeft >= 0 ? `${kcalLeft} kcal left` : `${-kcalLeft} kcal over`),
        tile('Money', nextBill), tile('Journal', x.wrote ? 'Written today' : 'Write tonight')),
      el('button', { className: 'glance', type: 'button', onclick: () => go('Today') }, el('span', {}, icon('Today'), ' Today at a glance'), el('span', { className: 'm', textContent: 'Swipe left' })),
      graphsBtn()];
  },
  Today() {
    const x = glance(), b = x.b, g = b.g, n = narrow(), total = x.done + x.left.length;
    const lifeRing = ring(total ? x.done / total : 0, 'var(--life)', `${x.done}/${total}`, 'done');
    const kcalRing = ring(g ? b.eaten.kcal / g.kcal : 0, 'var(--body)', b.eaten.kcal.toLocaleString('en-NZ'), g ? `of ${g.kcal.toLocaleString('en-NZ')}` : 'kcal');
    const stepRing = ring(b.steps / 8000, 'var(--body)', b.steps >= 1000 ? (b.steps / 1000).toFixed(1) + 'k' : b.steps, 'steps');
    const worst = x.m.budgets[0];
    const list = card('Today\'s list', x.left.slice(0, n ? 4 : 12).map(t => row(t, taskButtons(t))), 'Nothing left for today. Nice.');
    if (x.left.length > (n ? 4 : 12)) list.append(btn(`See all ${x.left.length} on Life`, () => go('Life', 'Today')));
    if (n) return [
      el('section', { className: 'card rings' }, lifeRing, kcalRing, stepRing),
      el('section', { className: 'card' }, ...(g ? [el('div', { className: 'between' }, el('strong', { textContent: 'Protein' }), el('span', { className: 'm', textContent: `${b.eaten.p} of ${g.p} g` })), bar(b.eaten.p / g.p, 'var(--body)')] : []),
        el('div', { className: 'between', style: 'margin-top:12px' }, el('strong', { textContent: 'Water' }), el('span', { className: 'm', textContent: `${b.water} of ${b.waterGoal} glasses` })),
        el('div', { className: 'dots' }, ...Array.from({ length: b.waterGoal }, (_, i) => el('span', { className: i < b.water ? 'on' : '' })))),
      el('section', { className: 'card c-money between', onclick: () => go('Money') }, el('div', {}, el('div', { className: 'm small', textContent: 'Left after bills this month' }), el('b', { className: 'num accent', textContent: Money.fmt(x.m.left) })),
        worst ? el('div', { className: 'm small', style: 'text-align:right', textContent: `${worst.name}\n${Money.fmt(worst.spent)} of ${Money.fmt(worst.limit)}` }) : ''),
      list, graphsBtn()];
    const soon = L.upcoming(S, new Date(), 7).slice(0, 7);
    return [el('div', { className: 'between top' }, el('div', {}, el('div', { className: 'm', textContent: new Date().toLocaleDateString('en-NZ', { weekday: 'long', day: 'numeric', month: 'long' }) }),
        el('h1', { textContent: x.left.length ? `${x.left.length} ${x.left.length === 1 ? 'thing' : 'things'} left today` : 'All done today' })), quick()),
      el('div', { className: 'grid4' },
        areaCard('Life', `${x.done} of ${total} done`, el('div', { className: 'pair' }, lifeRing, el('div', {}, el('b', { className: 'num', textContent: x.left.length }), el('div', { className: 'm small', textContent: x.late.length ? `left, ${x.late.length} overdue` : 'left, none overdue' })))),
        areaCard('Body', g ? `${Math.max(0, g.kcal - b.eaten.kcal)} kcal left` : 'No goal yet', el('div', { className: 'pair' }, kcalRing, el('div', {}, el('b', { className: 'num', textContent: b.steps.toLocaleString('en-NZ') }), el('div', { className: 'm small', textContent: 'steps' }))),
          el('div', { className: 'm small', textContent: `Water ${b.water} of ${b.waterGoal} · ${b.std} drinks · protein ${b.eaten.p} g` })),
        areaCard('Money', new Date().toLocaleDateString('en-NZ', { month: 'long' }), el('b', { className: 'num', textContent: Money.fmt(x.m.left) }), el('div', { className: 'm small', textContent: 'left after bills this month' }),
          worst ? el('div', {}, el('div', { className: 'between small' }, el('span', { textContent: worst.name }), el('span', { className: 'm', textContent: `${Money.fmt(worst.spent)} of ${Money.fmt(worst.limit)}` })), bar(worst.spent / worst.limit, worst.spent > worst.limit ? 'var(--warn)' : 'var(--money)')) : el('div', { className: 'm small', textContent: 'No budgets set yet' })),
        areaCard('Journal', S.secret ? 'Ready' : 'Not set up', el('b', { className: 'num', textContent: `${x.nights} ${x.nights === 1 ? 'night' : 'nights'}` }), el('div', { className: 'm small', textContent: 'written this week' }),
          btn(x.wrote ? 'Add to tonight' : 'Write tonight', () => go('Journal'), 'outline'))),
      el('div', { className: 'grid3' }, list,
        card('Coming up', soon.map(u => el('div', { className: 'soon' }, el('span', { className: 'm', textContent: nice(u.date).replace(/ \w+$/, '') }), el('span', { textContent: u.title }), el('i', { style: `background:${CAT[u.cat] || 'var(--m)'}` }))), 'Nothing in the next week.')),
      graphsBtn()];
  },
  Life() {
    const views = {
      Today: () => {
        const now = new Date(), key = L.day(now), all = L.today(S, now).filter(t => filter === 'All' || t.cat === filter);
        const done = S.log.filter(l => l.type === 'done' && l.at.startsWith(key));
        const f = select(['All', ...CATS].map(c => [c, c]), filter); f.onchange = () => { filter = f.value; draw(); };
        return [el('div', { className: 'actions' }, btn('+ Add task', () => editTask(), 'pri'), f),
          el('div', { className: 'cols' }, card('To do today', all.map(t => row(t, [...taskButtons(t), btn('Edit', () => editTask(t))])), 'Nothing left for today.'),
            card('Done today', done.map(l => el('div', { className: 'row' }, el('div', {}, el('strong', { textContent: l.title }), el('span', { className: 'm', textContent: l.at.slice(11) })))), 'Nothing ticked off yet.'))];
      },
      'All tasks': () => [el('div', { className: 'actions' }, btn('+ Add task', () => editTask(), 'pri')),
        card('Everything set up', [...S.tasks].sort((a, b) => a.due.localeCompare(b.due)).map(t => row(t, [
          t.snooze ? btn('Wake', () => act('wake', t.id)) : null, btn('Edit', () => editTask(t)),
          btn('Delete', () => modal('Delete ' + t.title + '?', [], 'Delete', () => act('remove', t.id).then(() => '')))].filter(Boolean))), 'No tasks yet.')],
      Timeline: () => {
        const span = (name, days, skip) => card(name, L.upcoming(S, new Date(), days).slice(skip).slice(0, 80).map(u =>
          el('div', { className: 'row' }, el('span', { className: 'stripe', style: `background:${CAT[u.cat] || 'var(--m)'}` }), el('div', {}, el('strong', { textContent: u.title }), el('span', { className: 'm', textContent: `${nice(u.date)} · ${u.cat}` })))), 'Nothing coming.');
        const wk = L.upcoming(S, new Date(), 7).length, mo = L.upcoming(S, new Date(), 31).length;
        return [el('div', { className: 'cols' }, span('Next 7 days', 7, 0), span('Rest of the month', 31, wk), span('Rest of the year', 365, mo))];
      },
      Alarms: () => [S.phone ? '' : el('p', { className: 'm', textContent: 'Alarms ring on your phone only.' }), el('div', { className: 'actions' }, btn('+ Add alarm', () => editAlarm(), 'pri')),
        card('Your alarms', S.alarms.map(a => el('div', { className: 'row' }, el('div', {}, el('strong', { textContent: `${a.time}  ${a.label}` }),
          el('span', { className: 'm', textContent: `${a.on ? 'On' : 'Off'} · ${a.days.map(d => DAYS[d]).join(', ')}` })),
          btn(a.on ? 'Turn off' : 'Turn on', () => act('alarm', { ...a, on: !a.on })), btn('Edit', () => editAlarm(a)), btn('Delete', () => act('removeAlarm', a.id)))), 'No alarms yet.')],
      History: () => [card('Latest 200', S.log.slice(-200).reverse().map(l => el('div', { className: 'row' }, el('div', {},
        el('strong', { textContent: l.title }), el('span', { className: l.type === 'done' ? 'm' : 'w', textContent: `${l.type.toUpperCase()} · ${nice(l.at)} ${l.at.slice(11)}${l.reason ? ' · ' + l.reason : ''}` })))), 'Nothing yet.')]
    };
    return [tabs('Life', Object.keys(views)), ...(views[sub.Life] || views.Today)()];
  },
  Body: () => Body.page(sub.Body, narrow()),
  Money: () => Money.page(sub.Money, narrow()),
  Journal: () => J.page(),
  Graphs: () => G.page(sub.Graphs, narrow()),
  Settings() {
    const s = S.settings;
    const qs = el('input', { type: 'time', value: s.quietStart }), qe = el('input', { type: 'time', value: s.quietEnd });
    const rm = select([[30, 'Every 30 minutes'], [60, 'Every hour'], [120, 'Every 2 hours'], [240, 'Every 4 hours']], s.remindMins);
    const sc = select(S.screens.map((n, i) => [i, n]), s.screen);
    const as = el('input', { type: 'checkbox', checked: s.autoStart });
    const pin = el('input', { type: 'password', inputMode: 'numeric', maxLength: 12, placeholder: s.pin ? 'PIN is set' : 'No PIN yet' });
    const note = el('p', { className: 'm' });
    const url = el('input', { placeholder: 'https://yourcode.supabase.co' }), key = el('input', { placeholder: 'sb_publishable_...' }), email = el('input', { type: 'email' }), pw = el('input', { type: 'password' });
    const msg = el('p', { className: 'w', textContent: S.sync?.error || '' });
    const syncCard = el('section', { className: 'card' }, el('h2', { textContent: 'Sync' }), ...(S.sync?.email
      ? [el('p', { textContent: `Signed in as ${S.sync.email}. ${S.sync.last ? 'Last synced ' + S.sync.last : 'Not synced yet.'}` }), msg, el('div', { className: 'actions' }, btn('Sync now', () => act('syncNow')), btn('Sign out', () => act('signOut')))]
      : [field('Project URL', url), field('Publishable key', key), field('Email', email), field('Password', pw), msg, btn('Sign in', async () => {
          msg.textContent = 'Signing in...';
          const err = await act('signIn', { url: url.value, key: key.value, email: email.value, password: pw.value });
          if (err !== true) msg.textContent = err || 'Could not sign in.'; else { document.activeElement.blur(); draw(); }
        }, 'pri')]));
    const light = s.theme === 'light', bk = S.bank;
    const appTok = el('input', { type: 'password', placeholder: 'app_token_...' }), userTok = el('input', { type: 'password', placeholder: 'user_token_...' }), bmsg = el('p', { className: 'w', textContent: bk?.error || '' });
    const bankCard = el('section', { className: 'card c-money' }, el('h2', { textContent: 'Bank feed' }), ...(S.phone ? [el('p', { className: 'm', textContent: 'Your bank feed runs from the PC. Transactions arrive here through sync.' })]
      : bk ? [el('p', { textContent: bk.busy ? 'Checking the banks...' : bk.last ? `Last checked ${bk.last}.` : 'Not checked yet.' }), bmsg,
          ...bk.accounts.map(a => el('label', { className: 'inl full' }, el('input', { type: 'checkbox', checked: a.on, onchange: e => act('bankAccount', { id: a.id, on: e.target.checked }) }), ` ${a.name}${a.bank ? ' (' + a.bank + ')' : ''}`)),
          el('p', { className: 'm small', textContent: 'Untick savings or other accounts you do not want counted. Checks every 30 minutes.' }),
          el('div', { className: 'actions' }, btn('Check now', () => act('bankSync'), 'pri'), btn('Disconnect', () => modal('Disconnect the bank feed?', [el('p', { textContent: 'Entries already brought in stay.' })], 'Disconnect', async () => { await act('bankDisconnect'); })))]
      : [el('p', { className: 'm', textContent: 'From my.akahu.nz, Developers page. They are stored encrypted on this PC only.' }), field('App ID token', appTok), field('User access token', userTok), bmsg,
          btn('Connect', async () => { bmsg.textContent = 'Connecting...'; const r = await act('bankConnect', { app: appTok.value, user: userTok.value }); if (r !== true) bmsg.textContent = r || 'Could not connect.'; }, 'pri')]));
    return [el('div', { className: 'cols' },
      el('section', { className: 'card' }, el('h2', { textContent: 'Look' }), el('p', {}, btn(light ? 'Switch to dark' : 'Switch to light', () => act('settings', { theme: light ? 'dark' : 'light' }), 'pri')),
        s.pin ? btn('Lock now', () => act('lock')) : ''),
      syncCard, bankCard,
      el('section', { className: 'card' }, el('h2', { textContent: 'Reminders' }),
        ...(S.phone ? [field('Remind me again', rm)] : [field('Quiet from (Mon to Fri)', qs), field('Quiet until', qe), field('Remind me', rm), field('Open on', sc),
        el('p', {}, el('label', { className: 'inl' }, as, ' Start when the computer starts'))]),
        btn('Save settings', async () => { await act('settings', { quietStart: qs.value || '08:00', quietEnd: qe.value || '17:00', remindMins: +rm.value, screen: +sc.value, autoStart: as.checked }); }, 'pri')),
      el('section', { className: 'card' }, el('h2', { textContent: 'PIN' }), field('New PIN (4 digits or more)', pin),
        el('div', { className: 'actions' }, btn('Set PIN', async () => { if (pin.value.length < 4) { note.textContent = 'Too short.'; return; } await act('pin', pin.value); }), btn('Remove PIN', () => act('pin', null))), note))];
  }
};
const TITLES = { Today: 'Today at a glance' };
function draw() {
  document.body.classList.toggle('light', S.settings.theme === 'light');
  if (S.locked) {
    J.lock();
    nav.hidden = true; if (dlg.open) dlg.close(); document.body.dataset.area = '';
    if (main.querySelector('#pin')) return;
    const pin = el('input', { id: 'pin', type: 'password', inputMode: 'numeric' }), note = el('p', { className: 'w' });
    const go = async () => { if (!(await act('unlock', pin.value))) { note.textContent = 'Wrong PIN.'; pin.value = ''; } };
    pin.onkeydown = e => { if (e.key === 'Enter') go(); };
    main.replaceChildren(el('h1', { textContent: 'Locked' }), el('div', { className: 'actions' }, pin, btn('Unlock', go, 'pri')), note); pin.focus(); return;
  }
  const n = narrow();
  if (!n && area === 'Home') area = 'Today';
  document.body.dataset.area = SHADE[area] || '';
  nav.hidden = n;
  if (!n) {
    const muted = Date.now() < S.settings.muteUntil, off = S.settings.dayOff === L.day(new Date()), light = S.settings.theme === 'light';
    const item = a => el('button', { type: 'button', className: 'nav ' + (a === area ? 'on' : ''), onclick: () => go(a) }, el('span', { className: 'sw', style: `background:${SHADE[a] ? `var(--${SHADE[a]})` : 'var(--t)'}` }), a);
    nav.replaceChildren(el('div', { className: 'brand', textContent: 'Planner' }), ...['Today', 'Life', 'Body', 'Money', 'Journal', 'Graphs'].map(item), el('div', { style: 'flex:1' }),
      L.isQuiet(S, new Date()) ? el('p', { className: 'quiet', textContent: `Quiet hours until ${S.settings.quietEnd}. No popups.` }) : '',
      el('button', { type: 'button', className: 'toggle', onclick: () => act('settings', { theme: light ? 'dark' : 'light' }) }, el('span', { textContent: light ? 'Light mode' : 'Dark mode' }), el('span', { className: 'knob' + (light ? ' on' : '') }, el('i'))),
      btn(muted ? 'Unmute' : 'Mute 1 hour', () => act('mute', muted ? 0 : 1), 'nav'),
      btn(off ? 'Back to work day' : 'Today is a day off', () => act('dayOff', !off), 'nav'),
      S.settings.pin ? btn('Lock', () => act('lock'), 'nav') : '',
      item('Settings'),
      S.update ? btn('Restart to update', () => act('installUpdate'), 'pri') : '');
  }
  const head = area === 'Home' ? [] : n ? [el('div', { className: 'topbar' }, el('button', { type: 'button', className: 'icon back', 'aria-label': 'Back', onclick: () => go('Home') }, sv('svg', { width: 22, height: 22, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', 'stroke-width': 2.4, 'aria-hidden': 'true' }, sv('path', { d: 'M15 6l-6 6 6 6' }))), el('h1', { textContent: TITLES[area] || area }))]
    : area === 'Today' ? [] : [el('h1', { className: 'title', textContent: area })];
  const y = main.scrollTop; main.replaceChildren(...head, ...pages[area]()); main.scrollTop = y;
}
// Swipe left on the phone's home screen for today at a glance.
let sx = null;
main.addEventListener('touchstart', e => { sx = e.touches[0].clientX; }, { passive: true });
main.addEventListener('touchend', e => { if (sx == null) return; const dx = e.changedTouches[0].clientX - sx; sx = null; if (area === 'Home' && dx < -80) go('Today'); else if (area === 'Today' && narrow() && dx > 80) go('Home'); });
// Shortcuts on the PC: 1 to 6 for the areas, N new task, F food, S spent.
document.addEventListener('keydown', e => {
  if (!S || S.locked || dlg.open || e.ctrlKey || e.altKey || e.metaKey || /INPUT|TEXTAREA|SELECT/.test(document.activeElement?.tagName)) return;
  const a = ['Today', 'Life', 'Body', 'Money', 'Journal', 'Graphs'][+e.key - 1];
  if (a) go(a); else if (e.key === 'n') editTask(); else if (e.key === 'f') Body.focusSearch(); else if (e.key === 's') Money.entry(null, 'out'); else return;
  e.preventDefault();
});
let wasNarrow = narrow();
addEventListener('resize', () => { if (S && narrow() !== wasNarrow) { wasNarrow = narrow(); draw(); } });
// Do not redraw under the user's hands (open dialog, or typing in settings).
let seen = '', journalSeen = '', bodySeen = '';
const popup = document.body.appendChild(el('dialog'));
function updatePopup(s) {
  if (!s.updatePrompt || s.locked) { if (popup.open) popup.close(); return; }
  if (popup.open) return;
  popup.replaceChildren(el('h2', { textContent: 'Update ready' }), el('p', { textContent: `Version ${s.update} is downloaded. Planner will close, update and reopen.` }),
    el('div', { className: 'acts' }, btn('Later', () => { popup.close(); act('updateLater'); }), btn('Update now', () => act('installUpdate'), 'pri')));
  popup.showModal();
}
const receive = s => {
  const was = S?.locked; S = s;
  updatePopup(s);
  // Leave a half-filled settings form alone unless something it shows has changed.
  const key = JSON.stringify([s.locked, s.sync, s.settings, s.bank]), same = key === seen; seen = key;
  if (area === 'Settings' && same) return;
  // Background syncs must not wipe what is being typed in the journal.
  const entries = s.journal.map(e => e.id + e.mod).join() + !!s.secret + s.locked, unchanged = entries === journalSeen; journalSeen = entries;
  if (area === 'Journal' && unchanged) return;
  const eaten = JSON.stringify([s.food, s.meals, s.exercise, s.profile, s.health, s.watch, s.water, s.locked]), still = eaten === bodySeen; bodySeen = eaten;
  if (area === 'Body' && still) return; if (!was && !s.locked && (dlg.open || (area === 'Settings' && ['INPUT', 'SELECT'].includes(document.activeElement?.tagName)))) return; draw(); };
api.onState(receive); api.state().then(receive);
