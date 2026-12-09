// Money tab. A bill is an ordinary task with an amount, so it reminds, snoozes and syncs like everything else.
const Money = (() => {
  const OUT = ['Rent', 'Bills', 'Food', 'Takeaway', 'Transport', 'Shopping', 'Fun', 'Health', 'Debt', 'Savings', 'Other', 'Transfer'], IN = ['Pay', 'Other', 'Transfer'];
  // Moving money between your own accounts is not spending or income.
  const real = list => list.filter(x => x.cat !== 'Transfer');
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

  function editBudgets() {
    const boxes = OUT.map(c => { const b = S.budgets.find(x => x.id === c); return [c, money(b?.limit)]; });
    modal('Monthly budgets', [el('p', { className: 'm', textContent: 'Leave a box empty for no limit.' }), ...boxes.map(([c, box]) => field(c, box))], 'Save', async () => {
      for (const [c, box] of boxes) {
        const v = Math.round(parseFloat(box.value) * 100) / 100, had = S.budgets.some(x => x.id === c);
        if (v > 0) await act('put', { list: 'budgets', item: { id: c, limit: v } }); else if (had) await act('drop', { list: 'budgets', id: c });
      }
    });
  }
  function editGoal(gl) {
    const name = el('input', { value: gl?.name || '', maxLength: 60, placeholder: 'Flat bond' }), target = money(gl?.target), saved = money(gl?.saved ?? 0), by = el('input', { type: 'date', value: gl?.by || '' });
    modal(gl ? 'Edit goal' : 'New savings goal', [field('Saving for', name), field('Target ($)', target), field('Saved so far ($)', saved), field('By (optional)', by)], 'Save', async () => {
      const t = parseFloat(target.value);
      if (!name.value.trim() || !(t > 0)) return 'Needs a name and a target.';
      await act('put', { list: 'goals', item: { id: gl?.id, name: name.value.trim(), target: t, saved: parseFloat(saved.value) || 0, by: by.value } });
    });
  }
  function addToGoal(gl) {
    const amount = money(), out = select([['add', 'Put money in'], ['take', 'Take money out']], 'add');
    modal(gl.name, [field('', out), field('Amount ($)', amount)], 'Save', async () => {
      const v = parseFloat(amount.value); if (!(v > 0)) return 'Needs an amount.';
      await act('put', { list: 'goals', item: { ...gl, saved: Math.max(0, Math.round((gl.saved + (out.value === 'add' ? v : -v)) * 100) / 100) } });
    });
  }
  // This month's numbers, for the dashboard and the home screen.
  function summary(month = L.day(new Date()).slice(0, 7)) {
    const list = real(S.money.filter(x => x.at.startsWith(month))), inn = total(list.filter(x => x.dir === 'in')), out = total(list.filter(x => x.dir === 'out'));
    const now = new Date(), end = L.day(new Date(now.getFullYear(), now.getMonth() + 1, 0));
    const paying = S.tasks.filter(t => t.money?.dir === 'out'), toPay = total(due(paying, end));
    const budgets = S.budgets.map(b => ({ name: b.id, limit: b.limit, spent: total(list.filter(x => x.dir === 'out' && x.cat === b.id)) })).sort((a, b) => b.spent / b.limit - a.spent / a.limit);
    const next = due(paying, L.day(new Date(Date.now() + 60 * 864e5)))[0];
    return { inn, out, toPay, left: Math.round((inn - out - toPay) * 100) / 100, budgets, next };
  }

  // Bank entries carry their account name; anything typed in by hand is grouped as Manual.
  const accounts = () => [...new Set(S.money.map(x => x.acct || 'Manual'))].sort((a, b) => a === 'Manual' ? 1 : b === 'Manual' ? -1 : a.localeCompare(b));
  let acctOpen = null;
  function accountsPage() {
    const month = L.day(new Date()).slice(0, 7);
    return [el('div', { className: 'tilegrid' }, ...accounts().map(a => { const l = real(S.money.filter(x => (x.acct || 'Manual') === a && x.at.startsWith(month)));
      return el('button', { type: 'button', className: 'tilec c-money', onclick: () => { acctOpen = a; T['money.account'].title = a; go('money.account'); } }, el('span', { className: 'ic' }, icon2('Overview')),
        el('span', {}, el('b', { textContent: a }), el('small', { textContent: `${fmt(total(l.filter(x => x.dir === 'in')))} in, ${fmt(total(l.filter(x => x.dir === 'out')))} out this month` }))); })),
      accounts().length ? '' : el('p', { className: 'm', textContent: 'Nothing recorded yet. Connect the bank feed in Settings, or add entries under Spending.' })];
  }
  function accountPage() {
    if (!acctOpen) return accountsPage();
    T['money.account'].title = acctOpen;
    const now = new Date(), first = new Date(now.getFullYear(), now.getMonth() - back, 1), month = L.day(first).slice(0, 7);
    const list = S.money.filter(x => (x.acct || 'Manual') === acctOpen && x.at.startsWith(month)).sort((a, b) => b.at.localeCompare(a.at)), r = real(list);
    return [el('div', { className: 'month' }, btn('Earlier', () => { back++; draw(); }), el('strong', { textContent: first.toLocaleDateString('en-NZ', { month: 'long', year: 'numeric' }) }), back ? btn('Later', () => { back--; draw(); }) : ''),
      el('div', { className: 'stats' }, stat('In', fmt(total(r.filter(x => x.dir === 'in')))), stat('Out', fmt(total(r.filter(x => x.dir === 'out')))), stat('Transfers', fmt(total(list.filter(x => x.cat === 'Transfer'))))),
      el('section', { className: 'card' }, el('h2', { textContent: 'Entries' }), ...list.map(x => line(`${x.dir === 'in' ? '+' : '-'}${fmt(x.amount)} ${x.note || x.cat}`, `${x.cat} · ${nice(x.at)}`, 'm', btn('Edit', () => entry(x)))),
        list.length ? '' : el('p', { className: 'm', textContent: 'Nothing this month.' }))];
  }
  function page(sub, narrow) {
    if (sub === 'accounts') return accountsPage();
    if (sub === 'account') return accountPage();
    const now = new Date(), first = new Date(now.getFullYear(), now.getMonth() - back, 1), month = L.day(first).slice(0, 7);
    const list = S.money.filter(x => x.at.startsWith(month)).sort((a, b) => b.at.localeCompare(a.at) || b.mod - a.mod);
    const out = real(list.filter(x => x.dir === 'out')), sm = summary(month);
    const bills = S.tasks.filter(t => t.money);
    const byCat = OUT.map(c => [c, total(out.filter(x => x.cat === c))]).filter(c => c[1]).sort((a, b) => b[1] - a[1]);
    const name = first.toLocaleDateString('en-NZ', { month: 'long', year: 'numeric' });
    const month0 = el('div', { className: 'month' }, btn('Earlier', () => { back++; draw(); }), el('strong', { textContent: name }), back ? btn('Later', () => { back--; draw(); }) : '');
    const stats = el('div', { className: 'stats' }, stat('In', fmt(sm.inn)), stat('Out', fmt(sm.out)),
        back ? stat('In minus out', fmt(sm.inn - sm.out)) : stat('Bills still to pay', fmt(sm.toPay)),
        back ? '' : el('div', { className: 'stat hero' }, el('span', { textContent: 'Left after bills' }), el('b', { textContent: fmt(sm.left) })));
    const adds = el('div', { className: 'actions' }, btn('+ Spent', () => entry(null, 'out'), 'pri'), btn('+ Received', () => entry(null, 'in')));
    const C = {
      budgets: el('section', { className: 'card' }, el('h2', { textContent: 'Budgets this month' }),
        ...sm.budgets.map(b => el('div', { className: 'meter' }, el('div', { className: 'between' }, el('strong', { textContent: b.name }),
          el('span', { className: b.spent > b.limit ? 'w' : 'm', textContent: b.spent > b.limit ? `${fmt(b.spent - b.limit)} over ${fmt(b.limit)}` : `${fmt(b.spent)} of ${fmt(b.limit)}` })),
          bar(b.spent / b.limit, b.spent > b.limit ? 'var(--warn)' : 'var(--a)'))),
        sm.budgets.length ? '' : el('p', { className: 'm', textContent: 'Set a monthly limit for takeaway, fun or anything else.' }),
        el('p', {}, btn(sm.budgets.length ? 'Change budgets' : 'Set budgets', editBudgets))),
      goals: el('section', { className: 'card' }, el('h2', { textContent: 'Saving for' }),
        ...S.goals.map(gl => {
          const pct = gl.saved / gl.target, left = gl.target - gl.saved;
          let when = '';
          if (gl.by && left > 0) { const months = Math.max(1, (new Date(gl.by) - now) / (30.44 * 864e5)); when = `${fmt(left / months)} a month to hit it by ${nice(gl.by)}`; }
          return el('div', { className: 'meter' }, el('div', { className: 'between' }, el('strong', { textContent: gl.name }), el('span', { className: 'm', textContent: `${fmt(gl.saved)} of ${fmt(gl.target)}` })),
            bar(pct, 'var(--a)'), el('div', { className: 'm small', textContent: left <= 0 ? 'Done!' : when }),
            el('div', { className: 'actions', style: 'margin:8px 0 0' }, btn('Add or take', () => addToGoal(gl)), btn('Edit', () => editGoal(gl)), btn('Delete', () => modal('Delete ' + gl.name + '?', [], 'Delete', async () => { await act('drop', { list: 'goals', id: gl.id }); }))));
        }),
        S.goals.length ? '' : el('p', { className: 'm', textContent: 'A bond, a holiday, a rainy day fund.' }),
        el('p', {}, btn('+ Savings goal', () => editGoal()))),
      bills: el('section', { className: 'card' }, el('h2', { textContent: 'Bills and pay days' }),
        ...[...bills].sort((a, b) => a.due.localeCompare(b.due)).map(t => {
          const late = t.due.slice(0, 10) < L.day(now);
          return line(`${t.title}: ${fmt(t.money.amount)}`, `${t.money.dir === 'in' ? 'Coming in' : 'To pay'} ${late ? 'since ' : ''}${nice(t.due)} · ${every(t)}`, late ? 'w' : 'm',
            btn(t.money.dir === 'in' ? 'Got it' : 'Paid', () => act('done', t.id), 'pri'), btn('Edit', () => bill(t)), btn('Delete', () => modal('Delete ' + t.title + '?', [], 'Delete', async () => { await act('remove', t.id); })));
        }),
        bills.length ? el('p', { className: 'm', textContent: `Repeating bills average ${fmt(monthly(bills.filter(t => t.money.dir === 'out')))} a month.` }) : el('p', { className: 'm', textContent: 'Add rent, phone, subscriptions and your pay day. They show up on Today when due.' })),
      where: el('section', { className: 'card' }, el('h2', { textContent: 'Where it went' }),
        ...byCat.map(([c, v]) => el('div', { className: 'meter' }, el('div', { className: 'between' }, el('strong', { textContent: c }), el('span', { className: 'm', textContent: `${fmt(v)} · ${Math.round(v / sm.out * 100)}%` })), bar(v / byCat[0][1], 'var(--a)'))),
        byCat.length ? '' : el('p', { className: 'm', textContent: 'Nothing spent yet.' })),
      entries: el('section', { className: 'card' }, el('h2', { textContent: 'Entries' }),
        ...list.map(x => line(`${x.dir === 'in' ? '+' : '-'}${fmt(x.amount)} ${x.note || x.cat}`, `${x.cat} · ${nice(x.at)}${x.acct ? ' · ' + x.acct : ''}`, 'm', btn('Edit', () => entry(x)), btn('Remove', () => act('drop', { list: 'money', id: x.id })))),
        list.length ? '' : el('p', { className: 'm', textContent: 'Nothing recorded this month.' }))
    };
    const P = { overview: [month0, stats, C.where], spending: [adds, month0, C.entries], budgets: [C.budgets], bills: [el('div', { className: 'actions' }, btn('+ Bill or pay day', () => bill(), 'pri')), C.bills], savings: [C.goals] };
    return P[sub] || P.overview;
  }
  return { page, due, monthly, fmt, summary, entry, total, real, accounts };

})();
