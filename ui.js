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
function editTask(t, preset = {}) {
  const now = new Date(); const d = t ? t.due : L.stamp(now);
  const title = el('input', { value: t?.title || '', maxLength: 120 });
  const cat = select(CATS.map(c => [c, c]), t?.cat || 'Life');
  const habit = el('input', { type: 'checkbox', checked: !!(t ? t.habit : preset.habit) }), aim = el('input', { type: 'number', min: 1, max: 7, value: t?.target || '' , placeholder: 'Leave blank to match how often' });
  const aimF = field('Aim for, days a week', aim);
  const unit = select([['once', 'Just once'], ['hours', 'Every X hours'], ['days', 'Every X days'], ['weeks', 'Every X weeks'], ['months', 'Every X months'], ['years', 'Every X years'], ['weekdays', 'On certain weekdays']], t?.unit || (preset.habit ? 'days' : 'once'));
  const num = el('input', { type: 'number', min: 1, value: t?.every || 1 });
  const boxes = DAYS.map((n, i) => el('input', { type: 'checkbox', checked: !!t?.weekdays?.includes(i) }));
  const week = el('div', {}, el('label', { textContent: 'Which days' }), ...boxes.map((b, i) => el('label', { className: 'inl' }, b, DAYS[i])));
  const date = el('input', { type: 'date', value: d.slice(0, 10) }), time = el('input', { type: 'time', value: d.slice(11) });
  const carry = select([['keep', 'Keep it on my list until I do it'], ['miss', 'Count it as missed and move on']], t && !t.carry ? 'miss' : 'keep');
  const numF = field('X =', num);
  const urg = urgency(t, 'low', ['Low: one buzz each reminder', [5, 10, 15, 30, 45].filter(m => m < S.settings.remindMins)]);
  const sync = () => { numF.hidden = ['once', 'weekdays'].includes(unit.value); week.hidden = unit.value !== 'weekdays'; aimF.hidden = !habit.checked; };
  unit.onchange = habit.onchange = sync; sync();
  modal(t ? (t.habit ? 'Edit habit' : 'Edit task') : preset.habit ? 'New habit' : 'Add task', [field('What', title), field('Area', cat), field('How often', unit), numF, week, field('Next due', date), field('Time', time),
    field("If I don't do it that day", carry), ...urg.parts, el('p', {}, el('label', { className: 'inl' }, habit, ' This is a habit (shows under Mind, Habits)')), aimF], 'Save', async () => {
    const weekdays = boxes.flatMap((b, i) => b.checked ? [i] : []);
    if (!title.value.trim()) return 'Give it a name.';
    if (!date.value || !time.value) return 'Pick a date and time.';
    if (unit.value === 'weekdays' && !weekdays.length) return 'Pick at least one day.';
    await act('save', { id: t?.id, title: title.value.trim(), cat: cat.value, unit: unit.value, every: Math.max(1, parseInt(num.value) || 1), weekdays, due: `${date.value}T${time.value}`, carry: carry.value === 'keep', ...urg.value(), snooze: t?.snooze || null, ...(t?.money ? { money: t.money } : {}), habit: habit.checked, target: habit.checked && +aim.value ? Math.min(7, +aim.value) : null, paused: !!t?.paused, ...(t?.goal ? { goal: t.goal } : {}) });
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
  const r = el('div', { className: 'row' }, el('span', { className: 'stripe', style: `background:${t.habit ? 'var(--mind)' : CAT[t.cat] || 'var(--m)'}` }), el('div', {}, el('strong', { textContent: t.title }), el('span', { className: late ? 'w' : 'm', textContent: sub })), ...actions);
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

const ICON2 = {
  Life: ICONS.Life, Body: ICONS.Body, Money: ICONS.Money, Mind: 'M9 4a3 3 0 0 0-3 3 3 3 0 0 0-2 5 3 3 0 0 0 2 5 3 3 0 0 0 6 0V4a3 3 0 0 0-3 0M15 4a3 3 0 0 1 3 3 3 3 0 0 1 2 5 3 3 0 0 1-2 5 3 3 0 0 1-6 0',
  Today: ICONS.Today, Tasks: 'M9 11l3 3 8-8M20 12v7a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h9', Timeline: 'M4 6h16M4 12h10M4 18h13',
  Alarms: 'M12 6a7 7 0 1 0 0 14 7 7 0 0 0 0-14M12 10v3l2 2M5 3L2 6M19 3l3 3', History: 'M3 12a9 9 0 1 0 3-6.7M3 4v5h5M12 8v4l3 2',
  Exercise: ICONS.Body, Nutrition: 'M7 3v8M5 3v5a2 2 0 0 0 4 0V3M7 11v10M16 3c-2 2-2 6 0 8v10', Booze: 'M8 3h8l-1 7a3 3 0 0 1-6 0zM12 13v7M9 21h6',
  Food: 'M4 11h16a8 8 0 0 1-16 0zM8 7c0-2 2-2 2-4M13 7c0-2 2-2 2-4', Add: 'M12 5v14M5 12h14', Meals: 'M5 4h11a3 3 0 0 1 3 3v13H8a3 3 0 0 1-3-3zM9 9h6M9 13h4',
  Water: 'M12 3s6 7 6 11a6 6 0 0 1-12 0c0-4 6-11 6-11z', Goal: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8',
  Overview: ICONS.Money, Spending: 'M4 7h16M4 12h16M4 17h10', Budgets: 'M4 20V10M10 20V4M16 20v-7M22 20H2', Bills: 'M6 3h12v18l-3-2-3 2-3-2-3 2zM9 8h6M9 12h6',
  Savings: 'M5 11a7 6 0 0 1 14 0v5H5zM9 16v4M15 16v4M19 10h2', Sleep: 'M20 14A8 8 0 1 1 10 4a6 6 0 0 0 10 10z', SleepLog: 'M3 18h18M5 18v-6h14v6M7 12V9h4v3', Career: 'M4 8h16v11H4zM9 8V5h6v3', Skills: 'M12 3l2.5 5 5.5.8-4 3.9 1 5.5L12 15.6 7 18.2l1-5.5-4-3.9 5.5-.8z', Wins: 'M8 4h8v5a4 4 0 0 1-8 0zM8 6H5a3 3 0 0 0 3 3M16 6h3a3 3 0 0 1-3 3M12 13v4M9 21h6M10 17h4', Accounts: 'M3 10l9-6 9 6M5 10v8M9 10v8M15 10v8M19 10v8M3 20h18', Habits: 'M4 12a8 8 0 0 1 14-5l2-2v6h-6l2-2a6 6 0 0 0-10 3M20 12a8 8 0 0 1-14 5l-2 2v-6h6l-2 2a6 6 0 0 0 10-3', Journal: ICONS.Journal, Graphs: ICONS.Graphs, Week: ICONS.Graphs, Month: 'M4 5h16v15H4zM4 10h16M9 3v4M15 3v4', Settings: ICONS.Settings
};
const icon2 = (name, size = 22) => sv('svg', { width: size, height: size, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', 'stroke-width': 2.2, 'stroke-linecap': 'round', 'stroke-linejoin': 'round', 'aria-hidden': 'true' }, sv('path', { d: ICON2[name] || ICONS.Today }));

// ---- Logging for a past day: one shared date, never later than today ----
let logDay = L.day(new Date());
const isToday = () => logDay === L.day(new Date());
const stampFor = () => isToday() ? L.stamp(new Date()) : `${logDay}T${L.stamp(new Date()).slice(11)}`;
function dayPicker(label = 'Logging for') {
  const today = L.day(new Date()); if (logDay > today) logDay = today;
  const move = n => { const d = new Date(logDay + 'T12:00'); d.setDate(d.getDate() + n); const k = L.day(d); if (k <= today) { logDay = k; draw(); } };
  const inp = el('input', { type: 'date', value: logDay, max: today, 'aria-label': label });
  inp.onchange = () => { if (inp.value && inp.value <= today) { logDay = inp.value; draw(); } else inp.value = logDay; };
  const next = btn('›', () => move(1), 'icon'); next.disabled = isToday(); next.setAttribute('aria-label', 'Next day');
  const prev = btn('‹', () => move(-1), 'icon'); prev.setAttribute('aria-label', 'Previous day');
  return el('div', { className: 'daypick' + (isToday() ? '' : ' past') }, el('span', { className: 'lbl', textContent: label }), prev, inp, next,
    isToday() ? el('span', { className: 'm small', textContent: 'Today' }) : btn('Back to today', () => { logDay = today; draw(); }));
}

// ---- The screen tree: every screen, its parent, and the live line on its tile ----
const narrow = () => innerWidth < 700;
const kcalLeft = () => { const b = Body.summary(); return b.g ? b.g.kcal - b.eaten.kcal : null; };
const leftToday = () => L.today(S, new Date());
const lifeViews = () => {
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
        const want = weekFilter();
        const span = (name, days, skip) => card(name, L.upcoming(S, new Date(), days).slice(skip).filter(u => want.includes(u.urgency)).slice(0, 80).map(u =>
          el('div', { className: 'row' }, el('span', { className: 'stripe', style: `background:${CAT[u.cat] || 'var(--m)'}` }), el('div', {}, el('strong', { textContent: u.title }), el('span', { className: 'm', textContent: `${nice(u.date)} · ${u.cat}` })))), 'Nothing coming.');
        const wk = L.upcoming(S, new Date(), 7).length, mo = L.upcoming(S, new Date(), 31).length;
        return [urgencyFilter(), el('div', { className: 'cols' }, span('Next 7 days', 7, 0), span('Rest of the month', 31, wk), span('Rest of the year', 365, mo))];
      },
      Alarms: () => [S.phone ? '' : el('p', { className: 'm', textContent: 'Alarms ring on your phone only.' }), el('div', { className: 'actions' }, btn('+ Add alarm', () => editAlarm(), 'pri')),
        card('Your alarms', S.alarms.map(a => el('div', { className: 'row' }, el('div', {}, el('strong', { textContent: `${a.time}  ${a.label}` }),
          el('span', { className: 'm', textContent: `${a.on ? 'On' : 'Off'} · ${a.days.map(d => DAYS[d]).join(', ')}` })),
          btn(a.on ? 'Turn off' : 'Turn on', () => act('alarm', { ...a, on: !a.on })), btn('Edit', () => editAlarm(a)), btn('Delete', () => act('removeAlarm', a.id)))), 'No alarms yet.')],
      History: () => [card('Latest 200', S.log.slice(-200).reverse().map(l => el('div', { className: 'row' }, el('div', {},
        el('strong', { textContent: l.title }), el('span', { className: l.type === 'done' ? 'm' : 'w', textContent: `${l.type.toUpperCase()} · ${nice(l.at)} ${l.at.slice(11)}${l.reason ? ' · ' + l.reason : ''}` })))), 'Nothing yet.')]
    };
  return views;
};
const T = {
  dash: { title: 'Dashboard' },
  areas: { title: 'Planner', parent: 'dash', tiles: ['life', 'body', 'money', 'mind'] },
  life: { title: 'Life', icon: 'Life', parent: 'areas', tiles: ['life.today', 'life.tasks', 'life.timeline', 'life.alarms', 'life.history', 'life.career'],
    line: () => { const l = leftToday(); return `${l.length} left today`; } },
  'life.today': { title: 'Today', icon: 'Today', line: () => `${leftToday().length} left`, page: () => lifeViews().Today() },
  'life.tasks': { title: 'Tasks', icon: 'Tasks', line: () => `${S.tasks.length} set up`, page: () => lifeViews()['All tasks']() },
  'life.timeline': { title: 'Timeline', icon: 'Timeline', line: () => `${L.upcoming(S, new Date(), 7).length} in the next 7 days`, page: () => lifeViews().Timeline() },
  'life.alarms': { title: 'Alarms', icon: 'Alarms', line: () => `${S.alarms.filter(a => a.on).length} on`, page: () => lifeViews().Alarms() },
  'life.history': { title: 'History', icon: 'History', line: () => { const wk = L.day(new Date(Date.now() - 6 * 864e5)); return `${S.log.filter(l => l.type === 'done' && l.at.slice(0, 10) >= wk).length} done this week`; }, page: () => lifeViews().History() },
  'life.career': { title: 'Career', icon: 'Career', tiles: ['career.skills', 'career.wins', 'career.projects', 'career.notes', 'career.goals'], line: () => `${S.career.length} entries` },
  'career.skills': { title: 'Skills', icon: 'Skills', line: () => Career.line('skills'), page: () => Career.page('skills') },
  'career.wins': { title: 'Wins and feedback', icon: 'Wins', line: () => Career.line('wins'), page: () => Career.page('wins') },
  'career.projects': { title: 'Projects', icon: 'Tasks', line: () => Career.line('projects'), page: () => Career.page('projects') },
  'career.notes': { title: 'System notes', icon: 'Meals', line: () => Career.line('notes'), page: () => Career.page('notes') },
  'career.goals': { title: 'Development goals', icon: 'Goal', line: () => Career.line('goals'), page: () => Career.page('goals') },
  body: { title: 'Body', icon: 'Body', parent: 'areas', tiles: ['body.exercise', 'body.nutrition', 'body.booze', 'body.sleep'], line: () => { const k = kcalLeft(); return k == null ? 'Set your goal' : k >= 0 ? `${k} kcal left` : `${-k} kcal over`; } },
  'body.exercise': { title: 'Exercise', icon: 'Exercise', line: () => `${Body.summary().steps.toLocaleString('en-NZ')} steps today`, page: () => Body.page('exercise') },
  'body.nutrition': { title: 'Nutrition', icon: 'Nutrition', tiles: ['body.food', 'body.add', 'body.meals', 'body.water', 'body.goal'], line: () => `${Body.summary().eaten.kcal.toLocaleString('en-NZ')} kcal today` },
  'body.food': { title: 'Food today', icon: 'Food', line: () => { const b = Body.summary(); return b.g ? `${b.eaten.kcal} of ${b.g.kcal} kcal` : `${b.eaten.kcal} kcal`; }, page: () => Body.page('food') },
  'body.add': { title: 'Add food', icon: 'Add', line: () => 'Search or type a barcode', page: () => Body.page('add') },
  'body.meals': { title: 'Meals and recipes', icon: 'Meals', line: () => `${S.meals.length} saved`, page: () => Body.page('meals') },
  'body.water': { title: 'Water', icon: 'Water', line: () => `${Body.summary().water} of 8 glasses`, page: () => Body.page('water') },
  'body.goal': { title: 'Goal and weight', icon: 'Goal', line: () => { const me = S.profile[0]; return me ? `${me.weight} kg, goal ${me.goal} kg` : 'Set your goal'; }, page: () => Body.page('goal') },
  'body.booze': { title: 'Booze', icon: 'Booze', tiles: ['booze.log', 'booze.mine', 'booze.history'], line: () => `${Body.dry(7).filter(x => x.dry).length} of 7 days alcohol-free` },
  'booze.log': { title: 'Log a drink', icon: 'Add', line: () => { const t = Drinks.totals(Drinks.drinksOn(L.day(new Date()))); return `${t.std} standard drinks today`; }, page: () => Drinks.page('log') },
  'booze.mine': { title: 'My drinks', icon: 'Booze', line: () => `${S.mydrinks.length} saved`, page: () => Drinks.page('mine') },
  'booze.history': { title: 'Booze history', icon: 'Graphs', line: () => { const t = Drinks.totals(Drinks.inLast(7)); return `${t.std} std, ${t.kcal} kcal this week`; }, page: () => Drinks.page('history') },
  'body.sleep': { title: 'Sleep', icon: 'Sleep', tiles: ['body.sleeplog', 'body.sleeptrends'], line: () => Sleep.line() },
  'body.sleeplog': { title: 'Log sleep', icon: 'SleepLog', line: () => Sleep.loggedToday() ? 'Last night saved' : 'Log last night', page: () => Sleep.page('log') },
  'body.sleeptrends': { title: 'Sleep trends', icon: 'Graphs', line: () => { const s = Sleep.stats(7); return s ? `${Sleep.hm(s.mins)} average this week` : 'Nothing yet'; }, page: () => Sleep.page('trends') },
  money: { title: 'Money', icon: 'Money', parent: 'areas', tiles: ['money.overview', 'money.accounts', 'money.spending', 'money.budgets', 'money.bills', 'money.savings'], line: () => `${Money.fmt(Money.summary().left)} left after bills` },
  'money.overview': { title: 'Overview', icon: 'Overview', line: () => `${Money.fmt(Money.summary().left)} left after bills`, page: () => Money.page('overview') },
  'money.accounts': { title: 'Accounts', icon: 'Accounts', line: () => `${Money.accounts().length} accounts`, page: () => Money.page('accounts') },
  'money.account': { title: 'Account', page: () => Money.page('account') },
  'money.spending': { title: 'Spending', icon: 'Spending', line: () => `${Money.fmt(Money.summary().out)} out this month`, page: () => Money.page('spending') },
  'money.budgets': { title: 'Budgets', icon: 'Budgets', line: () => { const b = Money.summary().budgets[0]; return b ? `${b.name}: ${Money.fmt(b.spent)} of ${Money.fmt(b.limit)}` : 'None set'; }, page: () => Money.page('budgets') },
  'money.bills': { title: 'Bills and pay days', icon: 'Bills', line: () => `${Money.fmt(Money.summary().toPay)} still to pay`, page: () => Money.page('bills') },
  'money.savings': { title: 'Savings goals', icon: 'Savings', line: () => `${S.goals.length} ${S.goals.length === 1 ? 'goal' : 'goals'}`, page: () => Money.page('savings') },
  mind: { title: 'Mind', icon: 'Mind', parent: 'areas', tiles: ['mind.journal', 'mind.past', 'mind.lookback', 'mind.goals', 'mind.habits'], line: () => !J.isOpen() ? 'Locked' : S.journal.some(e => e.at.startsWith(L.day(new Date()))) ? 'Written today' : 'Write tonight' },
  'mind.journal': { title: 'Journal', icon: 'Journal', line: () => S.journal.some(e => e.at.startsWith(L.day(new Date()))) ? 'Written today' : 'Write tonight', page: () => J.page('write') },
  'mind.lookback': { title: 'Look back', icon: 'Month', line: () => 'This month, on request', page: () => J.page('lookback') },
  'mind.goals': { title: 'Goals', icon: 'Goal', line: () => Goals.goalLine(), page: () => Goals.list() },
  'mind.goal': { title: 'Goal', parent: 'mind.goals', page: () => Goals.detail() },
  'mind.habits': { title: 'Habits', icon: 'Habits', line: () => Goals.habitLine(), page: () => Goals.habitsPage() },
  'mind.past': { title: 'Past entries', icon: 'History', line: () => `${S.journal.length} entries`, page: () => J.page('past') },
  graphs: { title: 'Graphs', icon: 'Graphs', parent: 'dash', tiles: ['graphs.weekly', 'graphs.week', 'graphs.month', 'graphs.charts'] },
  'graphs.weekly': { title: 'Week by week', icon: 'Week', line: () => 'Sleep, mood, drinks and more', page: () => G.page('weekly') },
  'graphs.week': { title: 'Weekly rap sheet', icon: 'Week', line: () => 'Monday to Sunday', page: () => G.page('week') },
  'graphs.month': { title: 'Monthly review', icon: 'Month', line: () => 'The whole month', page: () => G.page('month') },
  'graphs.charts': { title: 'All charts', icon: 'Graphs', line: () => 'Every trend in one place', page: () => G.page('charts') },
  settings: { title: 'Settings', icon: 'Settings', parent: 'dash', page: () => settingsPage() }
};
// Leaves take their parent from the id: 'body.water' sits under 'body.nutrition' when that group lists it.
for (const [id, n] of Object.entries(T)) for (const c of n.tiles || []) T[c].parent = id;
T['mind.goal'].parent = 'mind.goals'; T['money.account'].parent = 'money.accounts';
const AREAS = ['life', 'body', 'money', 'mind'];
const areaOf = id => { for (let x = id; x; x = T[x]?.parent) if (AREAS.includes(x)) return x; return ''; };
const path = id => { const out = []; for (let x = T[id]?.parent; x && x !== 'areas' && x !== 'dash'; x = T[x].parent) out.unshift(x); return out; };

let at = 'dash', dashPage = 0, showLate = false, drawerOpen = false;
const open = new Set();
function go(id) { if (!T[id]) id = 'dash'; if (id === 'dash') logDay = L.day(new Date()); at = id; drawerOpen = false; if (dlg.open) dlg.close(); draw(); main.scrollTop = 0; window.scrollTo(0, 0); }
const shortcuts = () => (S.settings.shortcuts || []).filter(id => T[id]);
function shortcutMenu() {
  const on = shortcuts().includes(at);
  modal(T[at].title, [el('p', { className: 'm', textContent: on ? 'This screen is in your shortcuts.' : 'Add this screen to your shortcuts drawer.' })],
    on ? 'Remove from shortcuts' : 'Add to shortcuts', async () => { await act('settings', { shortcuts: on ? shortcuts().filter(x => x !== at) : [...shortcuts(), at] }); });
}
const graphsBtn = () => el('button', { className: 'wide', type: 'button', onclick: () => go('graphs') }, icon('Graphs', 18), ' Graphs and history');
const openBtn = () => el('button', { className: 'openall', type: 'button', onclick: () => go('areas') }, 'Open Life, Body, Money, Mind');
const quick = () => el('div', { className: 'actions' },
  btn('+ Task', () => editTask(), 'q life'), btn('+ Food', () => Body.focusSearch(), 'q body'), btn('+ Spent', () => Money.entry(null, 'out'), 'q money'), btn('+ Journal', () => go('mind.journal'), 'q mind'));
const taskButtons = t => [btn(t.money ? (t.money.dir === 'in' ? 'Got it' : 'Paid') : 'Done', () => act('done', t.id), 'pri'), btn('Snooze', () => snoozeTask(t))];

function tileView(id) {
  return [el('div', { className: 'tilegrid' }, ...T[id].tiles.map(c => {
    const n = T[c], a = areaOf(c) || areaOf(id);
    let line = ''; try { line = n.line ? n.line() : ''; } catch (e) { line = ''; }
    return el('button', { type: 'button', className: `tilec ${a ? 'c-' + a : ''}`, onclick: () => go(c) }, el('span', { className: 'ic' }, icon2(n.icon)),
      el('span', {}, el('b', { textContent: n.title }), el('small', { textContent: line })));
  }))];
}

// ---- Dashboard ----
function glance() {
  const now = new Date(), key = L.day(now), left = L.today(S, now), late = left.filter(t => t.due.slice(0, 10) < key);
  const done = S.log.filter(l => l.type === 'done' && l.at.startsWith(key)).length, wk = L.day(new Date(Date.now() - 6 * 864e5));
  return { left, late, now: left.filter(t => !late.includes(t)), done, b: Body.summary(), m: Money.summary(), wk };
}
function todayList(x, limit) {
  const list = card('Today', [...x.now.slice(0, limit).map(t => row(t, taskButtons(t))),
    x.late.length ? btn(`${x.late.length} carried over from earlier ${showLate ? '(hide)' : '(show)'}`, () => { showLate = !showLate; draw(); }, 'late') : '',
    ...(showLate ? x.late.map(t => row(t, taskButtons(t))) : [])], 'Nothing left for today. Nice.');
  if (x.now.length > limit) list.append(btn(`See all ${x.now.length} in Life`, () => go('life.today')));
  return list;
}
// Urgency filter for the week ahead, like an Excel filter: tick the levels to show.
const LEVELS = [['high', 'High'], ['mid', 'Medium'], ['low', 'Low']];
const weekFilter = () => S.settings.weekFilter || ['high', 'mid', 'low'];
function urgencyFilter() {
  const on = weekFilter(), set = v => act('settings', { weekFilter: v });
  const all = el('input', { type: 'checkbox', checked: on.length === 3, onchange: e => set(e.target.checked ? ['high', 'mid', 'low'] : []) });
  return el('div', { className: 'filter' }, el('label', { className: 'inl' }, all, ' All'),
    ...LEVELS.map(([k, n]) => el('label', { className: 'inl' }, el('input', { type: 'checkbox', checked: on.includes(k), onchange: e => set(e.target.checked ? [...on, k] : on.filter(x => x !== k)) }), ' ' + n)));
}
function weekCard(x) {
  const end = L.day(new Date(Date.now() + 7 * 864e5)), today = L.day(new Date());
  const miles = J.plain('projects').filter(p => p.status === 'active').flatMap(p => p.milestones.filter(m => !m.done && m.date && m.date >= today && m.date <= end).map(m => ({ date: m.date, title: `${p.name}: ${m.text}`, cat: 'Goal' })));
  const want = weekFilter(), soon = [...L.upcoming(S, new Date(), 7).filter(u => !u.habit && want.includes(u.urgency)), ...(want.includes('high') ? miles : [])].sort((a, b) => a.date.localeCompare(b.date)).slice(0, 40);
  const c = card('Coming up this week', soon.map(u => el('div', { className: 'soon' }, el('span', { className: 'm', textContent: nice(u.date).replace(/ \w+$/, '') }), el('span', { textContent: u.title }), el('i', { style: `background:${u.cat === 'Goal' ? 'var(--goals)' : CAT[u.cat] || 'var(--m)'}` }))), want.length ? 'Nothing at these levels in the next week.' : 'Tick a level to see what is coming.');
  c.querySelector('h2').after(urgencyFilter());
  return c;
}
function goalsCard() {
  if (!J.isOpen()) return card('Habits and goals', [el('p', { className: 'm', textContent: 'Mind is locked.' }), btn('Unlock Mind', () => go('mind'))], '');
  const hs = Goals.habits().filter(t => !t.paused), act2 = J.plain('projects').filter(p => p.status === 'active');
  return card('Habits and goals', [...hs.map(t => { const w = Goals.week(t); return el('button', { type: 'button', className: 'prog c-mind', onclick: () => go('mind.habits') }, el('i'), el('b', { textContent: t.title }), el('span', { className: 'm', textContent: `${w.done} of ${w.target} this week` })); }),
    ...act2.map(p => { const o = p.objectives.find(o => !o.done); return el('button', { type: 'button', className: 'prog', style: '--c:var(--goals)', onclick: () => Goals.open(p.id) }, el('i'), el('b', { textContent: p.name }), el('span', { className: 'm', textContent: o ? `Now: ${o.text}` : 'No open objective' })); })],
    'No habits or active goals yet.');
}
function progressCard(x) {
  const me = S.profile[0], g = me && Body.goals(me), food = S.food.filter(f => f.at.slice(0, 10) >= x.wk), days = new Set(food.map(f => f.at.slice(0, 10))).size;
  const std = Math.round(food.reduce((n, f) => n + (f.std || 0), 0) * 10) / 10, log = S.log.filter(l => l.at.slice(0, 10) >= x.wk);
  const saved = S.goals.reduce((n, gl) => n + gl.saved, 0), target = S.goals.reduce((n, gl) => n + gl.target, 0);
  const steps = S.health.filter(h => h.id >= x.wk).reduce((n, h) => n + h.steps, 0);
  const sl = Sleep.stats(7), dryDays = Body.dry(7).filter(d => d.dry).length;
  const lines = [
    ['body', 'Sleep', sl ? `${Sleep.hm(sl.mins)} a night, quality ${sl.quality} of 5` : 'Nothing logged this week', 'body.sleeptrends'],
    ['body', 'Nutrition', days ? `${Math.round(food.reduce((n, f) => n + (f.kcal || 0), 0) / days)} kcal a day${g ? ` (target ${g.kcal})` : ''}` : 'Nothing logged this week', 'body.food'],
    ['body', 'Booze', `${dryDays} of 7 days alcohol-free, ${std} standard drinks`, 'body.booze'],
    ['body', 'Steps', `${steps.toLocaleString('en-NZ')} this week`, 'body.exercise'],
    ['body', 'Weight', me ? `${Math.round((me.weight - me.goal) * 10) / 10} kg to goal` : 'No goal yet', 'body.goal'],
    ['money', 'Savings', target ? `${Money.fmt(saved)} of ${Money.fmt(target)}` : 'No savings goals yet', 'money.savings'],
    ['life', 'Tasks', `${log.filter(l => l.type === 'done').length} done, ${log.filter(l => l.type === 'missed').length} missed this week`, 'life.history']];
  return card('Progress, last 7 days', lines.map(([a, name, text, to]) => el('button', { type: 'button', className: `prog c-${a}`, onclick: () => go(to) }, el('i'), el('b', { textContent: name }), el('span', { className: 'm', textContent: text }))));
}
function dash() {
  const x = glance(), b = x.b, g = b.g, total = x.done + x.left.length, n = narrow();
  const rings = el('section', { className: 'card rings' },
    el('div', {}, ring(total ? x.done / total : 0, 'var(--life)', `${x.done}/${total}`, 'done'), el('div', { className: 'm small', textContent: 'Tasks' })),
    el('div', {}, ring(g ? b.eaten.kcal / g.kcal : 0, 'var(--body)', b.eaten.kcal.toLocaleString('en-NZ'), g ? `of ${g.kcal.toLocaleString('en-NZ')}` : 'kcal'), el('div', { className: 'm small', textContent: 'Calories' })),
    el('div', {}, ring(b.steps / 8000, 'var(--body)', b.steps >= 1000 ? (b.steps / 1000).toFixed(1) + 'k' : b.steps, 'steps'), el('div', { className: 'm small', textContent: 'Steps' })));
  const money = el('section', { className: 'card c-money between click', onclick: () => go('money.overview') }, el('div', {}, el('div', { className: 'm small', textContent: 'Left after bills this month' }), el('b', { className: 'num accent', textContent: Money.fmt(x.m.left) })),
    x.m.next ? el('div', { className: 'm small pre', style: 'text-align:right', textContent: `Next: ${x.m.next.t.title}\n${nice(x.m.next.date)}` }) : '');
  const head = el('div', { className: 'between top' }, el('div', {}, el('div', { className: 'm', textContent: new Date().toLocaleDateString('en-NZ', { weekday: 'long', day: 'numeric', month: 'long' }) }),
    el('h1', { textContent: x.left.length ? `${x.left.length} ${x.left.length === 1 ? 'thing' : 'things'} left today` : 'All done today' })),
    n ? el('button', { className: 'icon', type: 'button', 'aria-label': 'Shortcuts', onclick: () => { drawerOpen = true; draw(); } }, sv('svg', { width: 20, height: 20, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', 'stroke-width': 2.2, 'aria-hidden': 'true' }, sv('path', { d: 'M4 6h16M4 12h16M4 18h16' }))) : quick());
  if (!n) return [head, el('div', { className: 'grid3' }, el('div', { className: 'stack' }, rings, todayList(x, 12)), el('div', { className: 'stack' }, money, weekCard(x), goalsCard(), progressCard(x))), openBtn(), graphsBtn()];
  const names = ['Today', 'This week', 'Progress'];
  const dots = el('div', { className: 'dotnav' }, ...names.map((nm, i) => el('button', { type: 'button', 'aria-label': nm, className: i === dashPage ? 'on' : '', onclick: () => { dashPage = i; draw(); } })), el('span', { className: 'm small', textContent: names[dashPage] }));
  const pages = [() => [rings, todayList(x, 5), quick()], () => [money, weekCard(x), goalsCard()], () => [progressCard(x), graphsBtn()]];
  return [head, dots, ...pages[dashPage](), openBtn()];
}

// ---- Screens around the content ----
function header() {
  const n = T[at], crumbs = path(at).map(id => T[id].title);
  return el('div', { className: 'hdr' },
    el('button', { type: 'button', className: 'icon back', 'aria-label': 'Back', onclick: () => go(n.parent || 'dash') }, sv('svg', { width: 22, height: 22, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', 'stroke-width': 2.4, 'aria-hidden': 'true' }, sv('path', { d: 'M15 6l-6 6 6 6' }))),
    el('div', { className: 'ttl' }, crumbs.length ? el('div', { className: 'crumb', textContent: crumbs.join(' › ') }) : '', el('h1', { textContent: n.title })),
    el('button', { type: 'button', className: 'icon', 'aria-label': 'Shortcut options', onclick: shortcutMenu }, sv('svg', { width: 20, height: 20, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', 'stroke-width': 2.2, 'aria-hidden': 'true' }, sv('path', { d: shortcuts().includes(at) ? 'M12 3l2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1-4.4-4.3 6.1-.9z' : 'M12 3l2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1-4.4-4.3 6.1-.9z', fill: shortcuts().includes(at) ? 'currentColor' : 'none' }))),
    el('button', { type: 'button', className: 'icon', 'aria-label': 'Dashboard', onclick: () => go('dash') }, sv('svg', { width: 20, height: 20, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', 'stroke-width': 2.2, 'aria-hidden': 'true' }, sv('path', { d: 'M3 11l9-7 9 7M5 10v10h14V10' }))));
}
const swatch = id => { const a = areaOf(id); return el('span', { className: 'sw', style: `background:${a ? `var(--${a})` : 'var(--m)'}` }); };
function navItem(id, depth) {
  const n = T[id], group = !!n.tiles && id !== 'areas', isOpen = open.has(id) || path(at).includes(id) || at === id;
  const b = el('button', { type: 'button', className: 'nav' + (at === id ? ' on' : ''), style: `padding-left:${12 + depth * 16}px`, onclick: () => { if (group && at === id) { open.has(id) ? open.delete(id) : open.add(id); } else open.add(id); go(id); } },
    depth ? '' : swatch(id), el('span', { textContent: n.title }), group ? el('span', { className: 'chev', textContent: isOpen ? '▾' : '▸' }) : '');
  return [b, ...(group && isOpen ? n.tiles.flatMap(c => navItem(c, depth + 1)) : [])];
}
function sidebar() {
  const muted = Date.now() < S.settings.muteUntil, off = S.settings.dayOff === L.day(new Date()), light = S.settings.theme === 'light', sc = shortcuts();
  return [el('div', { className: 'brand', textContent: 'Planner' }),
    el('button', { type: 'button', className: 'nav' + (at === 'dash' ? ' on' : ''), onclick: () => go('dash') }, el('span', { className: 'sw', style: 'background:var(--t)' }), 'Dashboard'),
    sc.length ? el('div', { className: 'navhead', textContent: 'Shortcuts' }) : '', ...sc.map(id => el('button', { type: 'button', className: 'nav' + (at === id ? ' on' : ''), onclick: () => go(id) }, swatch(id), T[id].title)),
    el('div', { className: 'navhead', textContent: 'Everything' }), ...['life', 'body', 'money', 'mind', 'graphs'].flatMap(id => navItem(id, 0)),
    el('div', { style: 'flex:1;min-height:16px' }),
    L.isQuiet(S, new Date()) ? el('p', { className: 'quiet', textContent: `Quiet hours until ${S.settings.quietEnd}. No popups.` }) : '',
    el('button', { type: 'button', className: 'toggle', onclick: () => act('settings', { theme: light ? 'dark' : 'light' }) }, el('span', { textContent: light ? 'Light mode' : 'Dark mode' }), el('span', { className: 'knob' + (light ? ' on' : '') }, el('i'))),
    btn(muted ? 'Unmute' : 'Mute 1 hour', () => act('mute', muted ? 0 : 1), 'nav'), btn(off ? 'Back to work day' : 'Today is a day off', () => act('dayOff', !off), 'nav'),
    S.settings.pin ? btn('Lock', () => act('lock'), 'nav') : '', el('button', { type: 'button', className: 'nav' + (at === 'settings' ? ' on' : ''), onclick: () => go('settings') }, swatch('settings'), 'Settings'),
    S.update ? btn('Restart to update', () => act('installUpdate'), 'pri') : ''];
}
const drawer = document.body.appendChild(el('div', { className: 'drawer' }));
function drawDrawer() {
  drawer.classList.toggle('open', drawerOpen && narrow());
  if (!drawerOpen || !narrow()) { drawer.replaceChildren(); return; }
  const light = S.settings.theme === 'light', sc = shortcuts();
  drawer.replaceChildren(el('div', { className: 'scrim', onclick: () => { drawerOpen = false; draw(); } }), el('aside', {},
    el('div', { className: 'brand', textContent: 'Planner' }),
    el('button', { type: 'button', className: 'nav', onclick: () => go('dash') }, el('span', { className: 'sw', style: 'background:var(--t)' }), 'Dashboard'),
    el('button', { type: 'button', className: 'nav', onclick: () => go('areas') }, el('span', { className: 'sw', style: 'background:var(--m)' }), 'Life, Body, Money, Mind'),
    el('div', { className: 'navhead', textContent: 'Shortcuts' }),
    ...(sc.length ? sc.map(id => el('button', { type: 'button', className: 'nav', onclick: () => go(id) }, swatch(id), T[id].title)) : [el('p', { className: 'm small', style: 'padding:0 12px', textContent: 'Tap the star on any screen to add it here.' })]),
    el('div', { style: 'flex:1' }),
    S.update ? btn('Update available', () => act('installUpdate'), 'pri') : '',
    el('button', { type: 'button', className: 'toggle', onclick: () => act('settings', { theme: light ? 'dark' : 'light' }) }, el('span', { textContent: light ? 'Light mode' : 'Dark mode' }), el('span', { className: 'knob' + (light ? ' on' : '') }, el('i'))),
    S.settings.pin ? btn('Lock', () => act('lock'), 'nav') : '',
    el('button', { type: 'button', className: 'nav', onclick: () => go('settings') }, swatch('settings'), 'Settings')));
}

function settingsPage() {
  const pages = {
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
      syncCard, bankCard, J.keyCard(),
      el('section', { className: 'card' }, el('h2', { textContent: 'Reminders' }),
        ...(S.phone ? [field('Remind me again', rm)] : [field('Quiet from (Mon to Fri)', qs), field('Quiet until', qe), field('Remind me', rm), field('Open on', sc),
        el('p', {}, el('label', { className: 'inl' }, as, ' Start when the computer starts'))]),
        btn('Save settings', async () => { await act('settings', { quietStart: qs.value || '08:00', quietEnd: qe.value || '17:00', remindMins: +rm.value, screen: +sc.value, autoStart: as.checked }); }, 'pri')),
      el('section', { className: 'card' }, el('h2', { textContent: 'PIN' }), field('New PIN (4 digits or more)', pin),
        el('div', { className: 'actions' }, btn('Set PIN', async () => { if (pin.value.length < 4) { note.textContent = 'Too short.'; return; } await act('pin', pin.value); }), btn('Remove PIN', () => act('pin', null))), note))];
  }
  };
  return pages.Settings();
}

function draw() {
  document.body.classList.toggle('light', S.settings.theme === 'light');
  if (S.locked) {
    J.lock(); drawerOpen = false; drawDrawer();
    nav.hidden = true; if (dlg.open) dlg.close(); document.body.dataset.area = '';
    if (main.querySelector('#pin')) return;
    const pin = el('input', { id: 'pin', type: 'password', inputMode: 'numeric' }), note = el('p', { className: 'w' });
    const unlock = async () => { if (!(await act('unlock', pin.value))) { note.textContent = 'Wrong PIN.'; pin.value = ''; } };
    pin.onkeydown = e => { if (e.key === 'Enter') unlock(); };
    main.replaceChildren(el('h1', { textContent: 'Locked' }), el('div', { className: 'actions' }, pin, btn('Unlock', unlock, 'pri')), note); pin.focus(); return;
  }
  if (!T[at]) at = 'dash';
  const n = narrow(), node = T[at];
  document.body.dataset.area = areaOf(at); document.body.dataset.sub = at.startsWith('mind.goal') ? 'goals' : '';
  nav.hidden = n;
  if (!n) nav.replaceChildren(...sidebar());
  // All of Mind sits behind the journal passphrase.
  const locked = areaOf(at) === 'mind' && !J.isOpen();
  const content = at === 'dash' ? dash() : [header(), ...(locked ? [J.gate()] : node.tiles ? tileView(at) : node.page())];
  const y = main.scrollTop; main.replaceChildren(...content); main.scrollTop = y;
  drawDrawer();
}
// Phone: swipe in from the left edge for the shortcuts drawer; swipe the dashboard between its three pages.
let sx = null, sy = 0, edge = false;
main.addEventListener('touchstart', e => { sx = e.touches[0].clientX; sy = e.touches[0].clientY; edge = sx < 28; }, { passive: true });
main.addEventListener('touchend', e => {
  if (sx == null) return; const dx = e.changedTouches[0].clientX - sx, dy = Math.abs(e.changedTouches[0].clientY - sy); sx = null;
  if (dy > Math.abs(dx)) return;
  if (edge && dx > 60) { drawerOpen = true; draw(); return; }
  if (at === 'dash' && narrow() && Math.abs(dx) > 70) { const p = Math.max(0, Math.min(2, dashPage + (dx < 0 ? 1 : -1))); if (p !== dashPage) { dashPage = p; draw(); } }
});
// Shortcuts on the PC: 1 to 6 for the dashboard, areas and graphs; N new task, F food, S spent.
document.addEventListener('keydown', e => {
  if (!S || S.locked || dlg.open || e.ctrlKey || e.altKey || e.metaKey || /INPUT|TEXTAREA|SELECT/.test(document.activeElement?.tagName)) return;
  const id = ['dash', 'life', 'body', 'money', 'mind', 'graphs'][+e.key - 1];
  if (id) go(id); else if (e.key === 'n') editTask(); else if (e.key === 'f') Body.focusSearch(); else if (e.key === 's') Money.entry(null, 'out'); else if (e.key === 'Escape' && at !== 'dash') go(T[at].parent || 'dash'); else return;
  e.preventDefault();
});
window.planBack = () => {
  if (dlg.open) { dlg.close(); return true; }
  if (drawerOpen) { drawerOpen = false; draw(); return true; }
  if (at !== 'dash') { go(T[at].parent || 'dash'); return true; }
  if (dashPage) { dashPage = 0; draw(); return true; }
  return false;
};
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
  const key = JSON.stringify([s.locked, s.sync, s.settings, s.bank]), same = key === seen; seen = key;
  if (at === 'settings' && same) return;
  const entries = s.journal.map(e => e.id + e.mod).join() + !!s.secret + s.locked, unchanged = entries === journalSeen; journalSeen = entries;
  if (at === 'mind.journal' && unchanged && J.isOpen()) return;
  const eaten = JSON.stringify([s.mydrinks, s.food, s.meals, s.exercise, s.profile, s.health, s.watch, s.water, s.sleep, s.locked]), still = eaten === bodySeen; bodySeen = eaten;
  if (areaOf(at) === 'body' && at !== 'body' && still) return;
  if (!was && !s.locked && (dlg.open || (at === 'settings' && ['INPUT', 'SELECT'].includes(document.activeElement?.tagName)))) return; draw(); };
api.onState(receive); api.state().then(receive);
