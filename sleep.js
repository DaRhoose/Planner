// Sleep, logged by hand each morning. One record per morning, keyed by the date you woke up.
const Sleep = (() => {
  const mins = t => { const [h, m] = t.split(':').map(Number); return h * 60 + m; };
  const hm = n => n < 60 ? `${n}m` : `${Math.floor(n / 60)}h${n % 60 ? ' ' + (n % 60) + 'm' : ''}`;
  const clock = n => { n = ((n % 1440) + 1440) % 1440; const h = Math.floor(n / 60), m = n % 60; return `${h % 12 || 12}:${String(m).padStart(2, '0')} ${h < 12 ? 'am' : 'pm'}`; };
  // Bedtimes after midnight count as late, not early: 1am is 25:00 for averaging.
  const bedLate = t => { const n = mins(t); return n < 12 * 60 ? n + 1440 : n; };
  const between = (bed, wake) => { let d = mins(wake) - mins(bed); if (d <= 0) d += 1440; return Math.round(d / 30) * 30; };
  const recent = n => { const from = L.day(new Date(Date.now() - (n - 1) * 864e5)); return S.sleep.filter(x => x.id >= from).sort((a, b) => a.id.localeCompare(b.id)); };
  function stats(n) {
    const list = recent(n); if (!list.length) return null;
    const avg = k => list.reduce((s, x) => s + x[k], 0) / list.length, beds = list.map(x => bedLate(x.bed)), mean = beds.reduce((a, b) => a + b, 0) / beds.length;
    return { n: list.length, mins: Math.round(avg('mins') / 5) * 5, quality: Math.round(avg('quality') * 10) / 10, anx: Math.round(avg('anx') * 10) / 10,
      bed: Math.round(mean), spread: Math.round(Math.sqrt(beds.reduce((s, b) => s + (b - mean) ** 2, 0) / beds.length)) };
  }
  const last = () => S.sleep.find(x => x.id === L.day(new Date())) || [...S.sleep].sort((a, b) => b.id.localeCompare(a.id))[0];

  let draft = null;
  function slider(label, key, lo, hi, loText, hiText) {
    const out = el('b', { className: 'accent', textContent: `${draft[key]} of ${hi}` });
    const r = el('input', { type: 'range', min: lo, max: hi, step: 1, value: draft[key], className: 'range', oninput: () => { draft[key] = +r.value; out.textContent = `${r.value} of ${hi}`; } });
    return el('section', { className: 'card' }, el('div', { className: 'between' }, el('strong', { textContent: label }), out), r,
      el('div', { className: 'between m small' }, el('span', { textContent: loText }), el('span', { textContent: hiText })));
  }
  // One entry per night, keyed by the morning you woke up. A saved night shows read-only until you tap Edit.
  let editing = null;
  function logPage() {
    const day = logDay, had = S.sleep.find(x => x.id === day), prev = last(), pick = dayPicker('Morning of');
    if (had && editing !== day) {
      draft = null;
      return [pick, el('section', { className: 'card' }, el('div', { className: 'between' }, el('h2', { textContent: `Night before ${nice(day)}` }), btn('Edit', () => { editing = day; draw(); }, 'pri')),
        el('p', { className: 'big2', textContent: hm(had.mins) }),
        el('p', { className: 'm', textContent: `${clock(mins(had.bed))} to ${clock(mins(had.wake))} · quality ${had.quality} of 5 · bedtime anxiety ${had.anx} of 10 · woke ${had.woke} ${had.woke === 1 ? 'time' : 'times'}` }))];
    }
    if (!draft || draft.id !== day) draft = had ? { ...had } : { id: day, bed: prev?.bed || '22:30', wake: prev?.wake || '06:30', mins: 0, quality: 3, anx: 3, woke: 0 };
    if (!draft.mins) draft.mins = between(draft.bed, draft.wake);
    const bed = el('input', { type: 'time', value: draft.bed }), wake = el('input', { type: 'time', value: draft.wake }), dur = el('div', { className: 'num', textContent: hm(draft.mins) });
    const times = () => { draft.bed = bed.value || draft.bed; draft.wake = wake.value || draft.wake; draft.mins = between(draft.bed, draft.wake); dur.textContent = hm(draft.mins); };
    bed.onchange = wake.onchange = times;
    const step = d => { draft.mins = Math.max(0, Math.min(16 * 60, draft.mins + d)); dur.textContent = hm(draft.mins); };
    return [pick,
      el('section', { className: 'card' }, el('div', { className: 'pair2' }, field('Went to bed', bed), field('Woke up', wake))),
      el('section', { className: 'card' }, el('div', { className: 'm small', textContent: 'Hours slept, in 30 minute steps' }),
        el('div', { className: 'between' }, btn('- 30m', () => step(-30)), dur, btn('+ 30m', () => step(30)))),
      slider('How well I slept', 'quality', 1, 5, 'Badly', 'Great'),
      slider('Anxiety at bedtime', 'anx', 1, 10, 'Calm', 'Very anxious'),
      slider('Times I woke in the night', 'woke', 0, 6, 'None', 'Six or more'),
      el('div', { className: 'actions' }, btn(had ? 'Save changes' : 'Save this night', async () => { const { mod, ...item } = draft; await act('put', { list: 'sleep', item }); draft = null; editing = null; draw(); }, 'pri big'),
        had ? btn('Cancel', () => { draft = null; editing = null; draw(); }) : '', had ? btn('Delete this night', () => modal('Delete this night?', [], 'Delete', async () => { await act('drop', { list: 'sleep', id: day }); editing = null; })) : '')];
  }
  function trendsPage() {
    const s7 = stats(7), s30 = stats(30);
    const now = new Date(), d14 = Array.from({ length: 14 }, (_, i) => L.day(new Date(now.getFullYear(), now.getMonth(), now.getDate() - 13 + i)));
    const byDay = Object.fromEntries(S.sleep.map(x => [x.id, x]));
    const tile = (label, v, sub) => el('div', { className: 'stat' }, el('span', { className: 'm', textContent: label }), el('b', { textContent: v }), sub ? el('small', { className: 'm', textContent: sub }) : '');
    if (!s7 && !s30) return [el('p', { className: 'm', textContent: 'Log a few mornings and your trends show up here.' }), btn('Log sleep', () => go('body.sleeplog'), 'pri')];
    const s = s7 || s30;
    return [el('div', { className: 'stats' },
        tile('Average sleep, 7 days', s7 ? hm(s7.mins) : 'None yet', s30 ? `${hm(s30.mins)} over 30 days` : ''),
        tile('Average bedtime', clock(s.bed), `Usually within ${hm(s.spread)} of that`),
        tile('Sleep quality', `${s.quality} of 5`, `Bedtime anxiety ${s.anx} of 10`)),
      el('div', { className: 'cols' },
        el('section', { className: 'card' }, el('h2', { textContent: 'Hours slept, last 14 nights' }), el('p', { className: 'm small', textContent: 'Line is 8 hours.' }),
          G.bars(d14.map(d => String(+d.slice(8))), [{ values: d14.map(d => byDay[d] ? byDay[d].mins / 60 : 0), color: 'var(--body)', name: 'hours' }], { target: 8, fmt: v => hm(Math.round(v * 60)), label: 'Hours slept per night' })),
        el('section', { className: 'card' }, el('h2', { textContent: 'Bedtime anxiety, last 14 nights' }),
          G.bars(d14.map(d => String(+d.slice(8))), [{ values: d14.map(d => byDay[d]?.anx || 0), color: 'var(--mind)', name: 'of 10' }], { label: 'Bedtime anxiety per night' }))),
      el('section', { className: 'card' }, el('h2', { textContent: 'Recent nights' }),
        ...[...S.sleep].sort((a, b) => b.id.localeCompare(a.id)).slice(0, 7).map(x => el('div', { className: 'row' }, el('div', {}, el('strong', { textContent: `${nice(x.id)}: ${hm(x.mins)}` }),
          el('span', { className: 'm', textContent: `${clock(mins(x.bed))} to ${clock(mins(x.wake))} · quality ${x.quality} of 5 · bedtime anxiety ${x.anx} of 10 · woke ${x.woke} ${x.woke === 1 ? 'time' : 'times'}` })),
          btn('Remove', () => act('drop', { list: 'sleep', id: x.id })))))];
  }
  const line = () => { const x = last(); return x ? `${x.id === L.day(new Date()) ? 'Last night' : nice(x.id)}: ${hm(x.mins)}` : 'Nothing logged yet'; };
  return { page: sub => sub === 'trends' ? trendsPage() : logPage(), stats, line, hm, loggedToday: () => S.sleep.some(x => x.id === L.day(new Date())) };
})();
