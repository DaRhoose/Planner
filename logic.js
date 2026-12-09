// Pure scheduling rules. Shared by the app window and the background process.
(function (root) {
  const pad = n => String(n).padStart(2, '0');
  const day = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  const stamp = d => `${day(d)}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
  function next(task, from) {
    const d = new Date(from), n = Math.max(1, Number(task.every) || 1);
    if (task.unit === 'hours') d.setHours(d.getHours() + n);
    else if (task.unit === 'days') d.setDate(d.getDate() + n);
    else if (task.unit === 'weeks') d.setDate(d.getDate() + 7 * n);
    else if (task.unit === 'weekdays') { do d.setDate(d.getDate() + 1); while (!task.weekdays.includes(d.getDay())); }
    else if (task.unit === 'months' || task.unit === 'years') {
      const dom = task.anchor || d.getDate();
      d.setDate(1); d.setMonth(d.getMonth() + (task.unit === 'years' ? 12 * n : n));
      d.setDate(Math.min(dom, new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate()));
    } else return null;
    return d;
  }
  // Move a repeating task forward until its date passes the test.
  function advance(task, ok) {
    let d = new Date(task.due);
    while (d && !ok(day(d))) d = next(task, d);
    return d;
  }
  function entry(task, type, now, extra) {
    return { taskId: task.id, title: task.title, cat: task.cat, type, at: stamp(now), ...extra };
  }
  // Start of day housekeeping: record misses for things that do not carry over.
  function rollover(data, now) {
    const today = day(now); let changed = false;
    data.tasks = data.tasks.filter(t => {
      if (t.snooze && t.snooze.until <= today) { t.snooze = null; changed = true; }
      if (t.paused || t.snooze || day(new Date(t.due)) >= today) return true;
      if (t.unit === 'hours') { const d = new Date(now); const o = new Date(t.due); d.setHours(o.getHours(), o.getMinutes()); t.due = stamp(d); changed = true; return true; }
      if (t.carry) return true;
      changed = true;
      let d = new Date(t.due), count = 0;
      while (d && day(d) < today && count < 400) { data.log.push(entry(t, 'missed', d)); d = next(t, d); count++; }
      if (!d) return false;
      t.due = stamp(d); return true;
    });
    return changed;
  }
  function complete(data, id, now) {
    const t = data.tasks.find(x => x.id === id); if (!t) return;
    data.log.push(entry(t, 'done', now, { due: t.due }));
    // Ticking off a bill records the money. The id is tied to the due date, so two devices cannot count it twice.
    if (t.money) {
      const mid = `${t.id}|${t.due.slice(0, 10)}`;
      if (!(data.money ||= []).some(x => x.id === mid)) data.money.push({ id: mid, dir: t.money.dir, amount: t.money.amount, cat: t.money.cat, note: t.title, at: day(now), mod: now.getTime() });
    }
    if (t.unit === 'once') { data.tasks = data.tasks.filter(x => x !== t); return; }
    t.snooze = null;
    if (t.unit === 'hours') t.due = stamp(next(t, now));
    else { const today = day(now); let d = next(t, new Date(t.due)); while (day(d) <= today) d = next(t, d); t.due = stamp(d); }
  }
  function snooze(data, id, until, reason, now) {
    const t = data.tasks.find(x => x.id === id); if (!t || !reason.trim() || until <= day(now)) return false;
    data.log.push(entry(t, 'snoozed', now, { reason: reason.trim(), until }));
    t.snooze = { until, reason: reason.trim() };
    if (!t.carry && t.unit !== 'once') t.due = stamp(advance(t, x => x >= until));
    return true;
  }
  const today = (data, now) => data.tasks.filter(t => !t.snooze && !t.paused && day(new Date(t.due)) <= day(now)).sort((a, b) => a.due.localeCompare(b.due));
  const waiting = (data, now) => today(data, now).filter(t => new Date(t.due) <= now);
  function upcoming(data, now, days) {
    const start = day(now), e = new Date(now); e.setDate(e.getDate() + days); const end = day(e), out = [];
    for (const t of data.tasks) {
      if (t.paused) continue;
      let d = new Date(t.due), i = 0;
      while (d && day(d) <= end && i++ < 5000) {
        const k = day(d);
        if (k > start && (!t.snooze || k >= t.snooze.until)) out.push({ date: k, title: t.title, cat: t.cat, habit: !!t.habit, urgency: t.urgency || 'low' });
        if (t.unit === 'hours') break;
        d = next(t, d);
      }
    }
    return out.sort((a, b) => a.date.localeCompare(b.date));
  }
  function isQuiet(data, now) {
    const s = data.settings, wd = now.getDay();
    if (wd === 0 || wd === 6 || s.dayOff === day(now)) return false;
    const m = now.getHours() * 60 + now.getMinutes(), mins = v => Number(v.slice(0, 2)) * 60 + Number(v.slice(3));
    return m >= mins(s.quietStart) && m < mins(s.quietEnd);
  }
  const blank = () => ({ tasks: [], alarms: [], journal: [], food: [], meals: [], exercise: [], profile: [], health: [], money: [], water: [], budgets: [], goals: [], sleep: [], checkin: [], projects: [], career: [], mydrinks: [], log: [], settings: { quietStart: '08:00', quietEnd: '17:00', remindMins: 120, muteUntil: 0, dayOff: '', screen: 0, pin: null, autoStart: true, theme: 'dark', shortcuts: [] } });
  // Everything the phone needs to ring or buzz for in the next week.
  function schedule(data, now) {
    const out = [], end = now.getTime() + 7 * 86400000, gap = data.settings.remindMins * 60000;
    for (const a of data.alarms) {
      if (!a.on) continue;
      for (let i = 0; i <= 7; i++) {
        const d = new Date(now); d.setDate(d.getDate() + i); d.setHours(+a.time.slice(0, 2), +a.time.slice(3), 0, 0);
        if (!a.days.includes(d.getDay())) continue;
        const u = a.urgency || 'high', n = u === 'mid' ? Math.floor(120 / (a.everyMins || 10)) : 0;
        for (let k = 0; k <= n; k++) {
          const at = d.getTime() + k * (a.everyMins || 10) * 60000;
          if (at > now.getTime() && a.stopped !== day(d)) out.push({ key: `a|${a.id}|${day(d)}|${k}`, at, kind: 'alarm', title: a.label, urgency: u, alarmId: a.id, day: day(d) });
        }
      }
    }
    const nags = [];
    for (const t of data.tasks) {
      if (t.paused) continue;
      let d = new Date(t.due);
      if (t.snooze) d = advance(t, k => k >= t.snooze.until) || new Date(t.snooze.until + 'T' + t.due.slice(11));
      if (!d) continue;
      // Nag from the due time until done, between 7 am and 10 pm.
      const step = t.urgency === 'mid' ? (t.everyMins || 30) * 60000 : gap;
      let at = d.getTime(); if (at <= now.getTime()) at += Math.ceil((now.getTime() - at + 1) / step) * step;
      const stop = Math.min(end, t.carry ? now.getTime() + 2 * 86400000 : new Date(day(d) + 'T23:59').getTime());
      for (let first = true; at <= stop; at += step, first = false) {
        const h = new Date(at).getHours();
        if ((first && at === d.getTime()) || (h >= 7 && h < 22)) nags.push({ key: `t|${t.id}|${at}`, at, kind: 'task', title: t.title, taskId: t.id, due: t.due, urgency: t.urgency || 'low' });
      }
    }
    nags.sort((a, b) => a.at - b.at);
    out.sort((a, b) => a.at - b.at);
    if (data.sync) out.push({ key: 'sync', at: now.getTime() + 15 * 60000, kind: 'sync' });
    // Evening catch-ups so the day's steps are all in before midnight.
    const late = [];
    for (let i = 0; i < 7; i++) for (const [h, m] of [[21, 0], [22, 0], [23, 0], [23, 59]]) {
      const d = new Date(now); d.setDate(d.getDate() + i); d.setHours(h, m, 0, 0);
      if (d > now) late.push({ key: `h|${day(d)}|${h}${m}`, at: d.getTime(), kind: 'sync' });
    }
    return [...out.slice(0, 120), ...nags.slice(0, 300), ...late];
  }
  const api = { schedule, day, stamp, next, rollover, complete, snooze, today, waiting, upcoming, isQuiet, blank };
  if (typeof module !== 'undefined') module.exports = api; else root.L = api;
})(this);
