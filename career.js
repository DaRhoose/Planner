// Life > Career: one log, five screens. Keep it to your own skills and wins; no client or student details.
const Career = (() => {
  const KINDS = {
    skills: { title: 'Skills', one: 'skill', hint: 'Something you can now do, and where you learned it', fields: ['What', 'Where or how (optional)'] },
    wins: { title: 'Wins and feedback', one: 'win', hint: 'An achievement or a kind word, in your own words', fields: ['What happened', 'Who or where (optional)'] },
    projects: { title: 'Projects', one: 'project', hint: 'A project you finished and what you contributed', fields: ['Project', 'What I did'] },
    notes: { title: 'System notes', one: 'note', hint: 'How a system or process works, for next time', fields: ['System or process', 'Notes'] },
    goals: { title: 'Development goals', one: 'goal', hint: 'A professional goal and its next step', fields: ['Goal', 'Next step'] }
  };
  const items = kind => S.career.filter(x => x.kind === kind).sort((a, b) => (b.date || '').localeCompare(a.date || ''));
  function edit(kind, x) {
    const k = KINDS[kind], a = el('input', { value: x?.title || '', maxLength: 120 }), b = el('textarea', { value: x?.detail || '' }), date = el('input', { type: 'date', value: x?.date || L.day(new Date()) });
    const status = select([['open', 'In progress'], ['done', 'Done']], x?.status || 'open');
    b.style.minHeight = kind === 'notes' ? '160px' : '70px';
    modal(x ? `Edit ${k.one}` : `New ${k.one}`, [el('p', { className: 'm small', textContent: k.hint }), field(k.fields[0], a), field(k.fields[1], b), field('Date', date), kind === 'goals' ? field('Status', status) : ''], 'Save', async () => {
      if (!a.value.trim()) return 'Needs the first box filled in.';
      await act('put', { list: 'career', item: { id: x?.id, kind, title: a.value.trim(), detail: b.value.trim(), date: date.value, ...(kind === 'goals' ? { status: status.value } : {}) } });
    });
  }
  function page(kind) {
    const k = KINDS[kind], list = items(kind);
    return [el('div', { className: 'actions' }, btn(`+ New ${k.one}`, () => edit(kind), 'pri')),
      card(`${list.length} ${list.length === 1 ? k.one : k.title.toLowerCase()}`, list.map(x => el('div', { className: 'row' }, el('div', {}, el('strong', { textContent: x.title + (x.status === 'done' ? ' (done)' : '') }),
        x.detail ? el('span', { className: 'm say', textContent: x.detail }) : '', el('span', { className: 'm small', textContent: x.date ? nice(x.date) : '' })),
        btn('Edit', () => edit(kind, x)), btn('Delete', () => modal('Delete this?', [], 'Delete', async () => { await act('drop', { list: 'career', id: x.id }); })))), k.hint + '.')];
  }
  function line(kind) {
    const list = items(kind), month = L.day(new Date()).slice(0, 7), year = month.slice(0, 4);
    if (kind === 'wins') return `${list.filter(x => (x.date || '').startsWith(month)).length} this month`;
    if (kind === 'goals') return `${list.filter(x => x.status !== 'done').length} in progress`;
    if (kind === 'notes') return `${list.length} notes`;
    return `${list.filter(x => (x.date || '').startsWith(year)).length} this year`;
  }
  return { page, line, KINDS };
})();
