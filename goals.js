// Mind: goals (projects with objectives, actions, milestones and notes) and habits.
// Nothing here creates tasks by itself; an action becomes a task only when "Schedule" is tapped.
const Goals = (() => {
  const newId = () => 'x' + Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
  // Goals are personal, so none are built in. Paste a list once (one per line: Name | Purpose | Outcome) and they sync to both devices.
  function importList() {
    const box = el('textarea', { placeholder: 'Sleep | Keep a regular bedtime | Rested most mornings' }); box.style.minHeight = '180px';
    modal('Add several goals', [el('p', { className: 'm', textContent: 'One goal per line: Name | Purpose | Long-term outcome. They arrive paused.' }), box], 'Add them', async () => {
      const rows = box.value.split('\n').map(l => l.split('|').map(x => x.trim())).filter(r => r[0]);
      if (!rows.length) return 'Paste at least one line.';
      for (const [name, purpose = '', outcome = ''] of rows) await J.putSealed('projects', { id: newId(), name, purpose, outcome, status: 'paused', start: '', target: '', objectives: [], milestones: [], notes: [] });
    });
  }
  const save = p => J.putSealed('projects', p);
  const progress = p => { const all = p.objectives.length, done = p.objectives.filter(o => o.done).length; return { all, done }; };
  const STATUS = { active: 'Active', paused: 'Paused', done: 'Done' };
  let current = null;
  const project = () => J.plain('projects').find(p => p.id === current);

  function list() {
    const groups = ['active', 'paused', 'done'].map(st => [st, J.plain('projects').filter(p => (p.status || 'paused') === st)]);
    return [el('div', { className: 'actions' }, btn('+ New goal', () => edit(), 'pri'), btn('Paste a list', importList)),
      J.plain('projects').length ? '' : el('p', { className: 'm', textContent: 'No goals yet. Add one, or paste several at once.' }),
      ...groups.filter(([, l]) => l.length).map(([st, l]) => el('section', { className: 'card' }, el('h2', { textContent: `${STATUS[st]} (${l.length})` }),
        ...l.map(p => { const pr = progress(p), next = p.milestones.filter(m => !m.done).sort((a, b) => (a.date || '9').localeCompare(b.date || '9'))[0];
          return el('button', { type: 'button', className: 'goalrow', onclick: () => open(p.id) }, el('span', { className: 'sw', style: 'background:var(--goals)' }),
            el('span', {}, el('b', { textContent: p.name }), el('small', { className: 'm', textContent: [p.purpose, pr.all ? `${pr.done} of ${pr.all} objectives` : '', next ? `Next: ${next.text}${next.date ? ' by ' + nice(next.date) : ''}` : ''].filter(Boolean).join(' · ') })));
        })))];
  }
  function open(id) { current = id; T['mind.goal'].title = project()?.name || 'Goal'; go('mind.goal'); }
  function edit(p) {
    const name = el('input', { value: p?.name || '', maxLength: 60 }), purpose = el('textarea', { value: p?.purpose || '' }), outcome = el('textarea', { value: p?.outcome || '' });
    const status = select(Object.entries(STATUS), p?.status || 'active'), start = el('input', { type: 'date', value: p?.start || '' }), target = el('input', { type: 'date', value: p?.target || '' });
    purpose.style.minHeight = outcome.style.minHeight = '70px';
    modal(p ? 'Edit goal' : 'New goal', [field('Name', name), field('Purpose', purpose), field('Long-term outcome', outcome), field('Status', status), field('Started (optional)', start), field('Target date (optional)', target)], 'Save', async () => {
      if (!name.value.trim()) return 'Needs a name.';
      const item = { ...(p || { id: newId(), objectives: [], milestones: [], notes: [] }), name: name.value.trim(), purpose: purpose.value.trim(), outcome: outcome.value.trim(), status: status.value, start: start.value, target: target.value };
      await save(item); if (!p) { current = item.id; T['mind.goal'].title = item.name; at = 'mind.goal'; }
    });
  }
  const ask = (title, label, fn, withDate) => {
    const text = el('input', { maxLength: 120 }), date = el('input', { type: 'date' });
    modal(title, [field(label, text), withDate ? field('Date (optional)', date) : ''], 'Add', async () => { if (!text.value.trim()) return 'Type something first.'; await fn(text.value.trim(), date.value); });
  };
  function detail() {
    const p = project(); if (!p) return list();
    T['mind.goal'].title = p.name;
    const pr = progress(p), upd = f => { const c = JSON.parse(JSON.stringify(p)); f(c); return save(c); };
    const tick = (on, fn) => el('input', { type: 'checkbox', checked: on, onchange: fn, className: 'tick' });
    const status = el('div', { className: 'tabs' }, ...Object.entries(STATUS).map(([k, v]) => btn(v, () => upd(c => { c.status = k; }), (p.status || 'paused') === k ? 'on' : '')));
    return [status,
      el('section', { className: 'card' }, el('div', { className: 'between' }, el('h2', { textContent: 'Why' }), btn('Edit', () => edit(p))),
        el('p', { textContent: p.purpose || 'No purpose written yet.' }), p.outcome ? el('p', { className: 'm', textContent: 'Long-term: ' + p.outcome }) : '',
        el('p', { className: 'm small', textContent: [p.start && `Started ${nice(p.start)}`, p.target && `Target ${nice(p.target)}`, pr.all && `${pr.done} of ${pr.all} objectives done`].filter(Boolean).join(' · ') }),
        pr.all ? bar(pr.done / pr.all, 'var(--goals)') : ''),
      el('section', { className: 'card' }, el('div', { className: 'between' }, el('h2', { textContent: 'Objectives and actions' }), btn('+ Objective', () => ask('New objective', 'Objective', t => upd(c => c.objectives.push({ id: newId(), text: t, done: false, actions: [] }))))),
        ...p.objectives.map((o, oi) => el('div', { className: 'obj' },
          el('div', { className: 'between' }, el('label', { className: 'inl' + (o.done ? ' struck' : '') }, tick(o.done, () => upd(c => { c.objectives[oi].done = !o.done; })), ' ', el('strong', { textContent: o.text })),
            el('span', {}, btn('+ Action', () => ask('New action', 'Small action', t => upd(c => c.objectives[oi].actions.push({ id: newId(), text: t, done: false })))), btn('Remove', () => upd(c => c.objectives.splice(oi, 1))))),
          ...o.actions.map(a => ({ ...a, done: a.done || (a.taskId && S.log.some(l => l.taskId === a.taskId && l.type === 'done')) })).map((a, ai) => el('div', { className: 'act' }, el('label', { className: 'inl' + (a.done ? ' struck' : '') }, tick(a.done, () => upd(c => { c.objectives[oi].actions[ai].done = !a.done; })), ' ', a.text),
            a.taskId && S.tasks.some(t => t.id === a.taskId) ? el('span', { className: 'm small', textContent: 'Scheduled' }) : btn('Schedule', () => schedule(p, oi, ai))))
        )), p.objectives.length ? '' : el('p', { className: 'm', textContent: 'Break the goal into objectives, then small actions. Nothing is scheduled unless you choose to.' })),
      el('section', { className: 'card' }, el('div', { className: 'between' }, el('h2', { textContent: 'Milestones' }), btn('+ Milestone', () => ask('New milestone', 'Milestone', (t, d) => upd(c => c.milestones.push({ id: newId(), text: t, date: d, done: false })), true))),
        ...p.milestones.map((m, mi) => el('div', { className: 'act' }, el('label', { className: 'inl' + (m.done ? ' struck' : '') }, tick(m.done, () => upd(c => { c.milestones[mi].done = !m.done; })), ` ${m.text}${m.date ? ' · ' + nice(m.date) : ''}`), btn('Remove', () => upd(c => c.milestones.splice(mi, 1))))),
        p.milestones.length ? '' : el('p', { className: 'm', textContent: 'Optional checkpoints with dates.' })),
      el('section', { className: 'card' }, el('div', { className: 'between' }, el('h2', { textContent: 'Notes and reflections' }), btn('+ Note', () => {
          const text = el('textarea'); modal('New note', [text], 'Save', async () => { if (!text.value.trim()) return 'Type something first.'; await upd(c => c.notes.unshift({ at: L.stamp(new Date()), text: text.value.trim() })); }); })),
        ...p.notes.map((n, ni) => el('div', { className: 'row' }, el('div', {}, el('span', { className: 'm small', textContent: nice(n.at) }), el('p', { className: 'say', style: 'margin:4px 0', textContent: n.text })), btn('Remove', () => upd(c => c.notes.splice(ni, 1))))))];
  }
  // Turns one action into an ordinary one-off task for tomorrow, which you can then edit like any task.
  async function schedule(p, oi, ai) {
    const a = p.objectives[oi].actions[ai], id = newId(), d = new Date(); d.setDate(d.getDate() + 1); d.setHours(18, 0, 0, 0);
    await act('save', { id, title: a.text, cat: 'Life', unit: 'once', every: 1, weekdays: [], due: L.stamp(d), carry: true, urgency: 'low', snooze: null, goal: p.id });
    const c = JSON.parse(JSON.stringify(p)); c.objectives[oi].actions[ai].taskId = id; await save(c);
  }

  // ---- Habits: tasks marked as habits, with a weekly target and no streaks ----
  const habits = () => S.tasks.filter(t => t.habit);
  const weekStart = (back = 0) => { const d = new Date(); d.setDate(d.getDate() - ((d.getDay() + 6) % 7) - 7 * back); return L.day(d); };
  const doneIn = (t, from, to) => new Set(S.log.filter(l => l.taskId === t.id && l.type === 'done' && l.at.slice(0, 10) >= from && l.at.slice(0, 10) <= to).map(l => l.at.slice(0, 10))).size;
  const target = t => t.target || (t.unit === 'days' ? Math.round(7 / (t.every || 1)) : t.unit === 'weekdays' ? t.weekdays.length : 1);
  function week(t, back = 0) { const from = weekStart(back), to = L.day(new Date(new Date(from + 'T12:00').getTime() + 6 * 864e5)); return { done: doneIn(t, from, to), target: target(t) }; }
  function habitsPage() {
    const key = L.day(new Date()), list = habits(), live = list.filter(t => !t.paused), paused = list.filter(t => t.paused);
    const due = live.filter(t => L.today(S, new Date()).includes(t));
    const doneToday = live.filter(t => S.log.some(l => l.taskId === t.id && l.type === 'done' && l.at.startsWith(key)));
    const weeks = t => el('div', { className: 'weeks' }, ...[3, 2, 1, 0].map(b => { const w = week(t, b); return el('span', { title: `${b ? b + ' weeks ago' : 'This week'}: ${w.done} of ${w.target}` }, el('i', { style: `height:${Math.min(100, w.done / w.target * 100)}%` }), el('small', { textContent: `${w.done}` })); }));
    return [el('div', { className: 'actions' }, btn('+ New habit', () => editTask(null, { habit: true, cat: 'Life' }), 'pri')),
      card('Today', [...due.map(t => row(t, [btn('Done', () => act('done', t.id), 'pri')])), ...doneToday.map(t => el('div', { className: 'row' }, el('span', { className: 'stripe', style: 'background:var(--mind)' }), el('div', {}, el('strong', { textContent: t.title }), el('span', { className: 'm', textContent: 'Done today' }))))],
        live.length ? 'No habits due today.' : 'No habits yet. Add one, or open any task and tick "This is a habit".'),
      card('This week and the three before', live.map(t => { const w = week(t); return el('div', { className: 'row' }, el('div', {}, el('strong', { textContent: t.title }), el('span', { className: 'm', textContent: `${w.done} of ${w.target} this week · ${every(t)}` })), weeks(t), btn('Pause', () => act('pause', { id: t.id, on: true })), btn('Edit', () => editTask(t))); }), 'Nothing to show yet.'),
      paused.length ? card('Paused', paused.map(t => el('div', { className: 'row' }, el('div', {}, el('strong', { textContent: t.title }), el('span', { className: 'm', textContent: 'Paused. History kept.' })), btn('Resume', () => act('pause', { id: t.id, on: false })))), '') : ''];
  }
  const habitLine = () => { const live = habits().filter(t => !t.paused); if (!live.length) return 'None yet'; const w = live.map(t => week(t)); return `${w.reduce((n, x) => n + Math.min(x.done, x.target), 0)} of ${w.reduce((n, x) => n + x.target, 0)} this week`; };
  return { list, detail, open, habitsPage, habitLine, week, habits, goalLine: () => { const a = J.plain('projects').filter(p => p.status === 'active').length; return J.plain('projects').length ? `${a} active of ${J.plain('projects').length}` : 'None yet'; } };
})();
