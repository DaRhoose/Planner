// The phone's version of the desktop background process. Data is held natively.
const blank = L.blank();
function load() { const raw = Native.load(); if (!raw) return blank; const d = JSON.parse(raw); return { ...blank, ...d, settings: { ...blank.settings, remindMins: 120, ...d.settings } }; }
let data = load(), locked = !!data.settings.pin, listener = () => {}, syncError = '', syncLast = '', syncing = null;
const actions = makeActions(() => data, () => Native.uuid());
actions.pin = p => { if (!p) data.settings.pin = null; else { const salt = Native.uuid(); data.settings.pin = { salt, hash: Native.hash(p, salt) }; } };
let update = null, checked = 0;
const view = () => ({ food: locked ? [] : data.food, meals: locked ? [] : data.meals, exercise: locked ? [] : data.exercise, profile: locked ? [] : data.profile, health: locked ? [] : data.health, money: locked ? [] : data.money, water: locked ? [] : data.water, budgets: locked ? [] : data.budgets, goals: locked ? [] : data.goals, sleep: locked ? [] : data.sleep, checkin: locked ? [] : data.checkin, projects: locked ? [] : data.projects, career: locked ? [] : data.career, mydrinks: locked ? [] : data.mydrinks, watch: watch(), journal: locked ? [] : data.journal, secret: locked ? null : data.secret, update: update?.version, sync: locked ? null : { email: data.sync?.email, error: syncError, last: syncLast }, phone: true, locked, tasks: locked ? [] : data.tasks, alarms: locked ? [] : data.alarms, log: locked ? [] : data.log, settings: { ...data.settings, pin: !!data.settings.pin }, screens: ['Phone'] });
function commit() { L.rollover(data, new Date()); Native.save(JSON.stringify(data)); Native.schedule(JSON.stringify(L.schedule(data, new Date()))); }
const store = () => Native.save(JSON.stringify(data));
// Older installs of the app have no watch link, so ask before using it.
const watch = () => Native.healthStatus ? Native.healthStatus() : 'update';
function readWatch(days) {
  if (watch() !== 'ok') return false;
  data = load();
  const changed = actions.health(JSON.parse(Native.healthRead(days)));
  if (changed) store();
  return changed;
}
let walked = 0;
function doSync() {
  // Today every couple of minutes; the past week when the app is opened, to fill any gaps.
  if (Date.now() - walked > 110000) { walked = Date.now(); if (readWatch(2)) listener(view()); }
  if (!data.sync) return Promise.resolve();
  return syncing ||= Sync.run(() => (data = load()), store)
    .then(() => { syncError = ''; syncLast = new Date().toLocaleTimeString('en-NZ'); }, e => { syncError = 'Sync problem: ' + e.message; })
    .then(() => { syncing = null; data = load(); commit(); Native.clear(JSON.stringify(L.waiting(data, new Date()).map(t => t.id))); listener(view()); });
}
window.api = {
  state: async () => view(),
  onState: cb => { listener = cb; },
  act: async (name, arg) => {
    if (name === 'unlock') { const p = data.settings.pin; if (p && Native.hash(String(arg), p.salt) === p.hash) locked = false; listener(view()); return !locked; }
    if (name === 'lock') { locked = !!data.settings.pin; listener(view()); return true; }
    if (name === 'connectWatch') { Native.healthConnect(); return true; }
    if (name === 'installUpdate') { if (update) Native.open(update.url); return true; }
    if (locked) return false;
    if (name === 'signIn') return Sync.signIn(arg).then(async x => { data = load(); data.sync = x; store(); await doSync(); return true; }, e => e.message);
    if (name === 'syncNow') return doSync().then(() => true);
    if (!Object.hasOwn(actions, name)) return false;
    data = load();
    const r = actions[name](arg); commit(); listener(view()); setTimeout(doSync, 500); return r !== false;
  }
};
window.appResumed = () => { data = load(); readWatch(7); walked = Date.now(); commit(); listener(view()); doSync(); checkUpdate(); };
async function checkUpdate() {
  if (Date.now() - checked < 60 * 60000) return;
  checked = Date.now();
  try {
    const r = await (await fetch('https://api.github.com/repos/DaRhoose/Planner/releases/latest')).json();
    const need = Number((r.body || '').match(/shell:(\d+)/)?.[1]), apk = r.assets.find(a => a.name === 'Planner.apk');
    if (apk && need > Native.shell()) { update = { version: r.tag_name, url: apk.browser_download_url }; listener(view()); }
  } catch (e) { /* offline: try again later */ }
}
// Only while the app is on screen, not in the background runner.
if (!location.pathname.endsWith('bg.html')) {
  setInterval(doSync, 30000); checkUpdate();
  // Tell the app these screens loaded properly; if this never runs, it goes back to the built-in ones.
  window.addEventListener('load', () => setTimeout(() => { if (document.querySelector('nav button, #pin')) Native.ready(); }, 300));
}
window.appPaused = () => { if (data.settings.pin) { locked = true; listener(view()); } };
commit();
