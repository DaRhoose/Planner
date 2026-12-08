let S, tab = 'Today', filter = 'All';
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
function row(t, actions) {
  const today = L.day(new Date()), late = t.due.slice(0, 10) < today;
  const sub = t.snooze ? `Snoozed to ${nice(t.snooze.until)}: ${t.snooze.reason}` : `${t.cat}${t.money ? ' ' + Money.fmt(t.money.amount) : ''} · ${every(t)} · ${late ? 'Overdue since ' + nice(t.due) : nice(t.due) + ' ' + t.due.slice(11)}`;
  return el('div', { className: 'row' }, el('div', {}, el('strong', { textContent: t.title }), el('span', { className: late ? 'w' : 'm', textContent: sub })), ...actions);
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
const pages = {
  Journal: () => J.page(),
  Body: () => Body.page(),
  Money: () => Money.page(),
  Alarms() {
    return [el('h1', { textContent: 'Alarms' }), S.phone ? null : el('p', { className: 'm', textContent: 'Alarms ring on your phone only. ' }),
      el('p', {}, btn('+ Add alarm', () => editAlarm(), 'pri')),
      card('Your alarms', S.alarms.map(a => el('div', { className: 'row' }, el('div', {}, el('strong', { textContent: `${a.time}  ${a.label}` }),
        el('span', { className: 'm', textContent: `${a.on ? 'On' : 'Off'} · ${a.days.map(d => DAYS[d]).join(', ')}` })),
        btn(a.on ? 'Turn off' : 'Turn on', () => act('alarm', { ...a, on: !a.on })), btn('Edit', () => editAlarm(a)), btn('Delete', () => act('removeAlarm', a.id)))), 'No alarms yet.')].filter(Boolean);
  },
  Today() {
    const now = new Date(), key = L.day(now), all = L.today(S, now).filter(t => filter === 'All' || t.cat === filter);
    const done = S.log.filter(l => l.type === 'done' && l.at.startsWith(key));
    const late = all.filter(t => t.due.slice(0, 10) < key);
    const item = t => row(t, [btn('Done', () => act('done', t.id), 'pri'), btn('Snooze', () => snoozeTask(t)), btn('Edit', () => editTask(t))]);
    const f = select(['All', ...CATS].map(c => [c, c]), filter); f.onchange = () => { filter = f.value; draw(); };
    const week = L.upcoming(S, now, 7);
    return [el('h1', { textContent: now.toLocaleDateString('en-NZ', { weekday: 'long', day: 'numeric', month: 'long' }) }),
      el('div', { className: 'stats' }, stat('Left today', all.length), stat('Done today', done.length), stat('Overdue', late.length), stat('Next 7 days', week.length)),
      el('p', {}, btn('+ Add task', () => editTask(), 'pri'), ' ', f),
      el('div', { className: 'cols' }, card('To do today', all.map(item), 'Nothing left for today.'),
        card('Done today', done.map(l => el('div', { className: 'row' }, el('div', {}, el('strong', { textContent: l.title }), el('span', { className: 'm', textContent: l.at.slice(11) })))), 'Nothing ticked off yet.'))];
  },
  Timeline() {
    const span = (name, days, skip) => card(name, L.upcoming(S, new Date(), days).slice(skip).slice(0, 80).map(u =>
      el('div', { className: 'row' }, el('div', {}, el('strong', { textContent: u.title }), el('span', { className: 'm', textContent: `${nice(u.date)} · ${u.cat}` })))), 'Nothing coming.');
    const wk = L.upcoming(S, new Date(), 7).length, mo = L.upcoming(S, new Date(), 31).length;
    return [el('h1', { textContent: 'Timeline' }), el('div', { className: 'cols' }, span('Next 7 days', 7, 0), span('Rest of the month', 31, wk), span('Rest of the year', 365, mo))];
  },
  'All tasks'() {
    return [el('h1', { textContent: 'All tasks' }), el('p', {}, btn('+ Add task', () => editTask(), 'pri')),
      card('Everything set up', [...S.tasks].sort((a, b) => a.due.localeCompare(b.due)).map(t => row(t, [
        t.snooze ? btn('Wake', () => act('wake', t.id)) : null, btn('Edit', () => editTask(t)),
        btn('Delete', () => modal('Delete ' + t.title + '?', [], 'Delete', () => act('remove', t.id).then(() => '')))].filter(Boolean))), 'No tasks yet.')];
  },
  History() {
    return [el('h1', { textContent: 'History' }), card('Latest 200', S.log.slice(-200).reverse().map(l => el('div', { className: 'row' }, el('div', {},
      el('strong', { textContent: l.title }), el('span', { className: l.type === 'done' ? 'm' : 'w', textContent: `${l.type.toUpperCase()} · ${nice(l.at)} ${l.at.slice(11)}${l.reason ? ' · ' + l.reason : ''}` })))), 'Nothing yet.')];
  },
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
    const syncCard = el('section', { className: 'card', style: 'max-width:480px;margin-bottom:16px' }, el('h2', { textContent: 'Sync' }), ...(S.sync?.email
      ? [el('p', { textContent: `Signed in as ${S.sync.email}. ${S.sync.last ? 'Last synced ' + S.sync.last : 'Not synced yet.'}` }), msg, btn('Sync now', () => act('syncNow')), ' ', btn('Sign out', () => act('signOut'))]
      : [field('Project URL', url), field('Publishable key', key), field('Email', email), field('Password', pw), msg, btn('Sign in', async () => {
          msg.textContent = 'Signing in...';
          const err = await act('signIn', { url: url.value, key: key.value, email: email.value, password: pw.value });
          if (err !== true) msg.textContent = err || 'Could not sign in.'; else { document.activeElement.blur(); draw(); }
        }, 'pri')]));
    return [el('h1', { textContent: 'Settings' }), syncCard, el('section', { className: 'card', style: 'max-width:480px' },
      ...(S.phone ? [field('Remind me again', rm)] : [field('Quiet from (Mon to Fri)', qs), field('Quiet until', qe), field('Remind me', rm), field('Open on', sc),
      el('p', {}, el('label', { className: 'inl' }, as, ' Start when the computer starts'))]),
      btn('Save settings', async () => { await act('settings', { quietStart: qs.value || '08:00', quietEnd: qe.value || '17:00', remindMins: +rm.value, screen: +sc.value, autoStart: as.checked }); }, 'pri'),
      field('New PIN (4 digits or more)', pin),
      el('p', {}, btn('Set PIN', async () => { if (pin.value.length < 4) { note.textContent = 'Too short.'; return; } await act('pin', pin.value); }), ' ', btn('Remove PIN', () => act('pin', null))), note)];
  }
};
function draw() {
  if (S.locked) {
    J.lock();
    nav.hidden = true; if (dlg.open) dlg.close();
    if (main.querySelector('#pin')) return;
    const pin = el('input', { id: 'pin', type: 'password', inputMode: 'numeric' }), note = el('p', { className: 'w' });
    const go = async () => { if (!(await act('unlock', pin.value))) { note.textContent = 'Wrong PIN.'; pin.value = ''; } };
    pin.onkeydown = e => { if (e.key === 'Enter') go(); };
    main.replaceChildren(el('h1', { textContent: 'Locked' }), pin, ' ', btn('Unlock', go, 'pri'), note); pin.focus(); return;
  }
  nav.hidden = false;
  const muted = Date.now() < S.settings.muteUntil, off = S.settings.dayOff === L.day(new Date());
  nav.replaceChildren(...['Today', 'Body', 'Money', 'Journal', 'Timeline', 'All tasks', 'Alarms', 'History', 'Settings'].map(p => btn(p, () => { tab = p; draw(); main.scrollTop = 0; }, p === tab ? 'on' : '')), el('div', { style: 'flex:1' }),
    !S.phone && L.isQuiet(S, new Date()) ? el('p', { className: 'm', textContent: 'Quiet hours: no popups' }) : '',
    S.phone ? '' : btn(muted ? 'Unmute' : 'Mute 1 hour', () => act('mute', muted ? 0 : 1)),
    S.phone ? '' : btn(off ? 'Back to work day' : 'Today is a day off', () => act('dayOff', !off)),
    S.settings.pin ? btn('Lock', () => act('lock')) : '',
    S.update ? btn(S.phone ? 'Update available' : 'Restart to update', () => act('installUpdate'), 'pri') : '');
  const y = main.scrollTop; main.replaceChildren(...pages[tab]()); main.scrollTop = y;
}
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
  const key = JSON.stringify([s.locked, s.sync, s.settings]), same = key === seen; seen = key;
  if (tab === 'Settings' && same) return;
  // Background syncs must not wipe what is being typed in the journal.
  const entries = s.journal.map(e => e.id + e.mod).join() + !!s.secret + s.locked, unchanged = entries === journalSeen; journalSeen = entries;
  if (tab === 'Journal' && unchanged) return;
  const eaten = JSON.stringify([s.food, s.meals, s.exercise, s.profile, s.health, s.watch, s.locked]), still = eaten === bodySeen; bodySeen = eaten;
  if (tab === 'Body' && still) return; if (!was && !s.locked && (dlg.open || (tab === 'Settings' && ['INPUT', 'SELECT'].includes(document.activeElement?.tagName)))) return; draw(); };
api.onState(receive); api.state().then(receive);
