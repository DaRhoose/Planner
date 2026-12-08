// Runs with no screen: applies a notification button, syncs, then reschedules.
const q = new URLSearchParams(location.search);
const t = data.tasks.find(x => x.id === q.get('done'));
if (t && t.due === q.get('due')) { actions.done(t.id); commit(); }
const a = data.alarms.find(x => x.id === q.get('stop'));
if (a) { a.stopped = q.get('day'); a.mod = Date.now(); commit(); }
doSync().finally(() => Native.finished());
