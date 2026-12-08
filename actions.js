(function (root) {
  const L = typeof module !== 'undefined' ? require('./logic') : root.L;
  function make(get, uuid) {
    return {
      save(task) {
        const data = get(), i = data.tasks.findIndex(t => t.id === task.id);
        task.anchor = new Date(task.due).getDate(); task.mod = Date.now();
        if (task.unit === 'weekdays' && !task.weekdays.includes(new Date(task.due).getDay())) task.due = L.stamp(L.next(task, new Date(task.due)));
        if (i >= 0) data.tasks[i] = task; else data.tasks.push({ ...task, id: uuid() });
      },
      remove: id => { get().tasks = get().tasks.filter(t => t.id !== id); },
      done: id => { const t = get().tasks.find(x => x.id === id); if (t) t.mod = Date.now(); L.complete(get(), id, new Date()); },
      snooze: ({ id, until, reason }) => { const t = get().tasks.find(x => x.id === id); if (t) t.mod = Date.now(); return L.snooze(get(), id, until, reason, new Date()); },
      wake: id => { const t = get().tasks.find(x => x.id === id); if (t) { t.snooze = null; t.mod = Date.now(); } },
      alarm(a) { a.mod = Date.now(); const list = get().alarms, i = list.findIndex(x => x.id === a.id); if (i >= 0) list[i] = a; else list.push({ ...a, id: uuid() }); },
      removeAlarm: id => { get().alarms = get().alarms.filter(a => a.id !== id); },
      put({ list, item }) {
        if (!['food', 'meals', 'exercise', 'profile'].includes(list)) return false;
        const all = get()[list], row = { ...item, id: item.id || uuid(), mod: Date.now() }, i = all.findIndex(x => x.id === row.id);
        if (i >= 0) all[i] = row; else all.push(row);
      },
      drop({ list, id }) { if (['food', 'meals', 'exercise'].includes(list)) get()[list] = get()[list].filter(x => x.id !== id); },
      journal(e) { const list = get().journal, i = list.findIndex(x => x.id === e.id); if (i >= 0) list[i] = e; else list.push(e); },
      secret: box => { get().secret = box; },
      signOut: () => { delete get().sync; },
      mute: hours => { get().settings.muteUntil = hours ? Date.now() + hours * 3600000 : 0; },
      dayOff: on => { get().settings.dayOff = on ? L.day(new Date()) : ''; },
      settings: s => { for (const k of ['quietStart', 'quietEnd', 'remindMins', 'screen', 'autoStart']) if (k in s) get().settings[k] = s[k]; }
    };
  }
  if (typeof module !== 'undefined') module.exports = make; else root.makeActions = make;
})(this);
