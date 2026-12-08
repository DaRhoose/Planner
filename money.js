// Money tab. A bill is an ordinary task with an amount, so it reminds, snoozes and syncs like everything else.
const Money = (() => {
  const OUT = ['Rent', 'Bills', 'Food', 'Takeaway', 'Transport', 'Shopping', 'Fun', 'Health', 'Debt', 'Savings', 'Other'], IN = ['Pay', 'Other'];
  const fmt = n => (n < 0 ? '-' : '') + '$' + Math.abs(n).toLocaleString('en-NZ', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const total = list => Math.round(list.reduce((n, x) => n + x.amount, 0) * 100) / 100;
  const PER_MONTH = { days: 365.25 / 12, weeks: 52 / 12, months: 1, years: 1 / 12 };
  const monthly = bills => Math.round(bills.reduce((n, t) => n + (PER_MONTH[t.unit] ? t.money.amount * PER_MONTH[t.unit] / (t.every || 1) : 0), 0) * 100) / 100;
  // Every time each bill falls due, from now to the given date, overdue ones included.
  function due(bills, end) {
    const out = [];
    for (const t of bills) {
      let d = new Date(t.due);
      for (let i = 0; d && L.day(d) <= end && i < 400; i++, d = L.next(t, d)) out.push({ t, date: L.day(d), amount: t.money.amount });
    }
    return out.sort((a, b) => a.date.localeCompare(b.date));
  }

  let back = 0;
  const money = v => el('input', { type: 'number', min: 0, step: '0.01', inputMode: 'decimal', value: v ?? '' });

  function entry(x, dir) {
    dir = x?.dir || dir;
    const amount = money(x?.amount), cat = select((dir === 'in' ? IN : OUT).map(c => [c, c]), x?.cat || (dir === 'in' ? 'Pay' : 'Food'));
    const note = el('input', { value: x?.note || '', maxLength: 80 }), date = el('input', { type: 'date', value: x?.at || L.day(new Date()) });
    modal(x ? 'Edit entry' : dir === 'in' ? 'Money in' : 'Money out', [field('Amount ($)', amount), field('Type', cat), field('Note (optional)', note), field('Date', date)], 'Save', async () => {
      const v = Math.round(parseFloat(amount.value) * 100) / 100;
      if (!(v > 0) || !date.value) return 'Needs an amount and a date.';
      await act('put', { list: 'money', item: { id: x?.id, dir, amount: v, cat: cat.value, note: note.value.trim(), at: date.value } });
    });
  }
  function bill(t) {
    const m = t?.money, name = el('input', { value: t?.title || '', maxLength: 80, placeholder: 'Phone bill' }), amount = money(m?.amount);
    const dir = select([['out', 'A bill I pay'], ['in', 'Money I receive']], m?.dir || 'out');
    const cat = select([...new Set([...OUT, ...IN])].map(c => [c, c]), m?.cat || 'Bills');
    const often = select([['once', 'Just once'], ['weeks:1', 'Weekly'], ['weeks:2', 'Fortnightly'], ['weeks:4', 'Every 4 weeks'], ['months:1', 'Monthly'], ['months:3', 'Every 3 months'], ['years:1', 'Yearly']],
      !t || t.unit === 'once' ? (t ? 'once' : 'months:1') : `${t.unit}:${t.every}`);
    const date = el('input', { type: 'date', value: t ? t.due.slice(0, 10) : L.day(new Date()) }), time = el('input', { type: 'time', value: t ? t.due.slice(11) : '09:00' });
    modal(t ? 'Edit' : 'Add a bill or pay day', [field('This is', dir), field('Name', name), field('Amount ($)', amount), field('Type', cat), field('How often', often), field('Next date', date), field('Remind me at', time)], 'Save', async () => {
      const v = Math.round(parseFloat(amount.value) * 100) / 100;
      if (!name.value.trim() || !(v > 0) || !date.value || !time.value) return 'Needs a name, amount, date and time.';
      const [unit, n] = often.value === 'once' ? ['once', 1] : often.value.split(':');
      await act('save', { id: t?.id, title: name.value.trim(), cat: 'Money', unit, every: +n, weekdays: [], due: `${date.value}T${time.value}`, carry: true,
        urgency: t?.urgency || 'low', snooze: t?.snooze || null, money: { amount: v, dir: dir.value, cat: cat.value } });
    });
  }
  const line = (title, sub, cls, ...buttons) => el('div', { className: 'row' }, el('div', {}, el('strong', { textContent: title }), el('span', { className: cls, textContent: sub })), ...buttons);

  function page() {
    const now = new Date(), first = new Date(now.getFullYear(), now.getMonth() - back, 1), month = L.day(first).slice(0, 7);
    const list = S.money.filter(x => x.at.startsWith(month)).sort((a, b) => b.at.localeCompare(a.at) || b.mod - a.mod);
    const inn = list.filter(x => x.dir === 'in'), out = list.filter(x => x.dir === 'out');
    const bills = S.tasks.filter(t => t.money), paying = bills.filter(t => t.money.dir === 'out');
    const end = L.day(new Date(now.getFullYear(), now.getMonth() + 1, 0)), toPay = due(paying, end);
    const left = Math.round((total(inn) - total(out)) * 100) / 100;
    const byCat = OUT.map(c => [c, total(out.filter(x => x.cat === c))]).filter(c => c[1]).sort((a, b) => b[1] - a[1]);
    const name = first.toLocaleDateString('en-NZ', { month: 'long', year: 'numeric' });
    return [el('h1', { textContent: 'Money' }),
      el('p', {}, btn('+ Money out', () => entry(null, 'out'), 'pri'), ' ', btn('+ Money in', () => entry(null, 'in')), ' ', btn('+ Bill or pay day', () => bill())),
      el('p', {}, btn('Earlier', () => { back++; draw(); }), ' ', el('strong', { textContent: name }), ' ', back ? btn('Later', () => { back--; draw(); }) : ''),
      el('div', { className: 'stats' }, stat('In', fmt(total(inn))), stat('Out', fmt(total(out))), stat('In minus out', fmt(left)),
        back ? '' : stat('Bills still to pay this month', fmt(total(toPay)))),
      el('div', { className: 'cols' },
        el('section', { className: 'card' }, el('h2', { textContent: 'Bills and pay days' }),
          ...[...bills].sort((a, b) => a.due.localeCompare(b.due)).map(t => {
            const late = t.due.slice(0, 10) < L.day(now);
            return line(`${t.title}: ${fmt(t.money.amount)}`, `${t.money.dir === 'in' ? 'Coming in' : 'To pay'} ${late ? 'since ' : ''}${nice(t.due)} · ${every(t)}`, late ? 'w' : 'm',
              btn(t.money.dir === 'in' ? 'Got it' : 'Paid', () => act('done', t.id), 'pri'), btn('Edit', () => bill(t)), btn('Delete', () => modal('Delete ' + t.title + '?', [], 'Delete', async () => { await act('remove', t.id); })));
          }),
          bills.length ? el('p', { className: 'm', textContent: `Repeating bills average ${fmt(monthly(paying))} a month.` }) : el('p', { className: 'm', textContent: 'Add rent, phone, subscriptions and your pay day. They show up on Today when due.' })),
        el('section', { className: 'card' }, el('h2', { textContent: 'Where it went' }),
          ...byCat.map(([c, v]) => line(c, `${fmt(v)} · ${Math.round(v / total(out) * 100)}%`, 'm')), byCat.length ? '' : el('p', { className: 'm', textContent: 'Nothing spent yet.' })),
        el('section', { className: 'card' }, el('h2', { textContent: 'Entries' }),
          ...list.map(x => line(`${x.dir === 'in' ? '+' : '-'}${fmt(x.amount)} ${x.note || x.cat}`, `${x.cat} · ${nice(x.at)}`, 'm', btn('Edit', () => entry(x)), btn('Remove', () => act('drop', { list: 'money', id: x.id })))),
          list.length ? '' : el('p', { className: 'm', textContent: 'Nothing recorded this month.' })))];
  }
  return { page, due, monthly, fmt };
})();
