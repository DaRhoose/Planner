const { app, BrowserWindow, Tray, Menu, Notification, ipcMain, screen, powerMonitor, shell, nativeImage, safeStorage } = require('electron');
const Bank = require('./bank');
const fs = require('fs'), path = require('path'), crypto = require('crypto');
const L = require('./logic');
const makeActions = require('./actions');
const Sync = require('./sync');
let syncing = false, syncError = '', syncLast = '', reminded = {};
const APP_ID = 'nz.personal.planner';
let win, tray, data, file, quitting = false, locked = false, wasQuiet, lastDay, lastRemind = Date.now();

function load() {
  file = path.join(app.getPath('userData'), 'data.json');
  const blank = L.blank();
  for (const f of [file, file + '.bak']) {
    try { const d = JSON.parse(fs.readFileSync(f, 'utf8')); return { ...blank, ...d, settings: { ...blank.settings, ...d.settings } }; }
    catch (e) { if (fs.existsSync(f)) fs.copyFileSync(f, f + '.unreadable-' + Date.now()); }
  }
  return blank;
}
function save() {
  fs.writeFileSync(file + '.tmp', JSON.stringify(data));
  if (fs.existsSync(file)) fs.copyFileSync(file, file + '.bak');
  fs.renameSync(file + '.tmp', file);
}
const hash = (pin, salt) => crypto.scryptSync(pin, salt, 32).toString('hex');
const view = () => ({ food: locked ? [] : data.food, meals: locked ? [] : data.meals, exercise: locked ? [] : data.exercise, profile: locked ? [] : data.profile, health: locked ? [] : data.health, money: locked ? [] : data.money, water: locked ? [] : data.water, budgets: locked ? [] : data.budgets, goals: locked ? [] : data.goals, sleep: locked ? [] : data.sleep, checkin: locked ? [] : data.checkin, projects: locked ? [] : data.projects, career: locked ? [] : data.career, mydrinks: locked ? [] : data.mydrinks, updatePrompt: askToUpdate(), bank: locked ? null : bankView(), journal: locked ? [] : data.journal, secret: locked ? null : data.secret, update: updateReady, sync: locked ? null : { email: data.sync?.email, error: syncError, last: syncLast }, locked, alarms: locked ? [] : data.alarms, tasks: locked ? [] : data.tasks, log: locked ? [] : data.log, settings: { ...data.settings, pin: !!data.settings.pin },
  screens: screen.getAllDisplays().map((d, i) => `Screen ${i + 1} (${d.size.width} x ${d.size.height})`) });
const push = () => win && !win.isDestroyed() && win.webContents.send('state', view());
function lock() { if (data.settings.pin) { locked = true; push(); } }

function show(focus) {
  const displays = screen.getAllDisplays(), d = displays[data.settings.screen] || displays[0], a = d.workArea;
  if (!win.isVisible()) { win.unmaximize(); win.setBounds({ x: a.x, y: a.y, width: a.width, height: a.height }); win.maximize(); }
  if (win.isMinimized()) win.restore();
  if (focus) { win.show(); win.focus(); } else win.showInactive();
  win.setAlwaysOnTop(true); win.moveTop(); win.setAlwaysOnTop(false);
  push();
}
function hide() { win.hide(); lock(); }

// Bank feed. Tokens are encrypted with Windows' own protection and never leave this computer.
let bankBusy = false;
const seal = s => safeStorage.isEncryptionAvailable() ? 'enc:' + safeStorage.encryptString(s).toString('base64') : s;
const unseal = s => s?.startsWith('enc:') ? safeStorage.decryptString(Buffer.from(s.slice(4), 'base64')) : s;
const bankKeys = () => ({ app: unseal(data.bank.app), user: unseal(data.bank.user), accounts: data.bank.accounts });
const bankView = () => data.bank?.app ? { on: true, accounts: data.bank.accounts.map(a => ({ id: a.id, name: a.name, bank: a.bank, on: a.on })), last: data.bank.last || '', error: data.bank.error || '', busy: bankBusy } : null;
async function bankSync() {
  if (!data.bank?.app || bankBusy) return;
  bankBusy = true; push();
  try {
    const keys = bankKeys();
    data.bank.accounts = await Bank.accounts(keys);
    // First time: the last 90 days. After that, a few days back so late-posting transactions are caught.
    const from = data.bank.since ? new Date(Date.parse(data.bank.since) - 5 * 864e5) : new Date(Date.now() - 90 * 864e5);
    const txs = await Bank.transactions(keys, from.toISOString());
    const n = Bank.importTx(data, txs, data.bank.accounts);
    data.bank.since = new Date().toISOString(); data.bank.error = '';
    data.bank.last = `${new Date().toLocaleString('en-NZ', { weekday: 'short', hour: 'numeric', minute: '2-digit' })}${n ? `, ${n} new` : ''}`;
    save(); if (n) setTimeout(doSync, 500);
  } catch (e) { data.bank.error = 'Bank feed problem: ' + e.message; save(); }
  bankBusy = false; push();
}

async function doSync() {
  if (!data.sync || syncing) return;
  syncing = true;
  try { await Sync.run(() => data, save); syncError = ''; syncLast = new Date().toLocaleTimeString('en-NZ'); }
  catch (e) { syncError = 'Sync problem: ' + e.message; }
  syncing = false; push();
}
function tick() {
  const now = new Date(), quiet = L.isQuiet(data, now), today = L.day(now);
  if (L.rollover(data, now)) save();
  if (quiet && !wasQuiet) hide();                         // 8 am on a work day: get off the screen
  else if (!quiet && (wasQuiet || today !== lastDay)) { show(false); lastRemind = Date.now(); reminded = {}; } // 5 pm, or a new day
  wasQuiet = quiet; lastDay = today;
  if (askToUpdate() && promptedFor !== updateReady) { promptedFor = updateReady; show(false); }
  const count = L.waiting(data, now).length;
  tray.setToolTip(quiet ? 'Planner' : `Planner: ${count} waiting`);
  const gapFor = t => (t.urgency === 'mid' ? t.everyMins || 30 : data.settings.remindMins) * 60000;
  const ready = L.waiting(data, now).filter(t => Date.now() - (reminded[t.id] || lastRemind) >= gapFor(t));
  if (!quiet && Date.now() > data.settings.muteUntil && ready.length) {
    for (const t of L.waiting(data, now)) reminded[t.id] = Date.now();
    const n = new Notification({ title: 'Planner', body: `${count} ${count === 1 ? 'thing' : 'things'} waiting` });
    n.on('click', () => show(true)); n.show();
    show(false);
  }
  push();
}
function autoStart() {
  if (process.platform !== 'win32' || !app.isPackaged) return;
  app.setLoginItemSettings({ openAtLogin: data.settings.autoStart, path: process.execPath, args: ['--startup'] });
  // Windows only shows notifications for apps with a Start menu shortcut.
  const link = path.join(app.getPath('appData'), 'Microsoft', 'Windows', 'Start Menu', 'Programs', 'Planner.lnk');
  shell.writeShortcutLink(link, fs.existsSync(link) ? 'replace' : 'create', { target: process.execPath, appUserModelId: APP_ID });
}

const actions = makeActions(() => data, () => crypto.randomUUID());
actions.settings = (base => s => { base(s); autoStart(); })(actions.settings);
actions.pin = p => { if (!p) data.settings.pin = null; else { const salt = crypto.randomBytes(16).toString('hex'); data.settings.pin = { salt, hash: hash(p, salt) }; } };

// Updates come from the GitHub releases page. Never restart during quiet hours.
let updateReady = null, updateLater = 0, promptedFor = null;
// Ask to update only when popups are allowed.
const askToUpdate = () => !!updateReady && !L.isQuiet(data, new Date()) && Date.now() > Math.max(data.settings.muteUntil, updateLater);
const started = Date.now();
function install() { quitting = true; require('electron-updater').autoUpdater.quitAndInstall(true, true); }
function watchForUpdates() {
  if (!app.isPackaged) return;
  const { autoUpdater } = require('electron-updater');
  autoUpdater.on('update-downloaded', info => {
    updateReady = info.version; push();
    if (Date.now() - started < 3 * 60000 && !L.isQuiet(data, new Date())) install(); // just booted: go straight in
  });
  autoUpdater.on('error', () => {});
  const check = () => autoUpdater.checkForUpdates().catch(() => {});
  check(); setInterval(check, 15 * 60000);
}

if (!app.requestSingleInstanceLock()) app.quit();
else app.whenReady().then(() => {
  app.setAppUserModelId(APP_ID);
  data = load(); locked = !!data.settings.pin;
  Menu.setApplicationMenu(null);
  win = new BrowserWindow({ show: false, width: 1280, height: 800, title: 'Planner', backgroundColor: '#12151a', icon: path.join(__dirname, 'icon.png'),
    webPreferences: { preload: path.join(__dirname, 'preload.js') } });
  win.loadFile('index.html');
  win.on('close', e => { if (!quitting) { e.preventDefault(); hide(); } });
  tray = new Tray(nativeImage.createFromPath(path.join(__dirname, 'icon.png')).resize({ width: 16, height: 16 }));
  tray.setContextMenu(Menu.buildFromTemplate([
    { label: 'Open', click: () => show(true) },
    { label: 'Mute 1 hour', click: () => { actions.mute(1); save(); push(); } },
    { label: 'Hide', click: hide },
    { label: 'Quit', click: () => { quitting = true; app.quit(); } }]));
  tray.on('click', () => show(true));
  ipcMain.handle('state', () => view());
  ipcMain.handle('act', (_e, name, arg) => {
    if (name === 'unlock') { const p = data.settings.pin; if (p && hash(String(arg), p.salt) === p.hash) locked = false; push(); return !locked; }
    if (name === 'lock') { lock(); return true; }
    if (name === 'installUpdate') { install(); return true; }
    if (name === 'updateLater') { updateLater = Date.now() + 4 * 3600000; push(); return true; }
    if (locked) return false;
    if (name === 'signIn') return Sync.signIn(arg).then(async x => { data.sync = x; save(); await doSync(); return true; }, e => e.message);
    if (name === 'syncNow') return doSync().then(() => true);
    if (name === 'bankConnect') {
      const keys = { app: String(arg.app || '').trim(), user: String(arg.user || '').trim() };
      if (!keys.app.startsWith('app_token_') || !keys.user.startsWith('user_token_')) return 'Those do not look like Akahu tokens. The App ID token starts with app_token_ and the other with user_token_.';
      return Bank.accounts(keys).then(async accounts => { data.bank = { app: seal(keys.app), user: seal(keys.user), accounts }; save(); await bankSync(); return true; }, e => 'Akahu said no: ' + e.message);
    }
    if (name === 'bankSync') return bankSync().then(() => true);
    if (name === 'bankAccount') { const a = data.bank?.accounts.find(x => x.id === arg.id); if (a) { a.on = !!arg.on; save(); push(); } return true; }
    if (name === 'bankDisconnect') { delete data.bank; save(); push(); return true; }
    if (!Object.hasOwn(actions, name)) return false;
    const r = actions[name](arg); L.rollover(data, new Date()); save();
    wasQuiet = L.isQuiet(data, new Date()); push(); setTimeout(doSync, 500); return r !== false;
  });
  app.on('second-instance', () => show(true));
  powerMonitor.on('lock-screen', lock);
  powerMonitor.on('resume', tick);
  autoStart();
  L.rollover(data, new Date()); save();
  wasQuiet = L.isQuiet(data, new Date()); lastDay = L.day(new Date());
  win.once('ready-to-show', () => { if (!wasQuiet || !process.argv.includes('--startup')) show(true); tick(); });
  setInterval(tick, 20000);
  doSync(); setInterval(doSync, 30000);
  setTimeout(bankSync, 20000); setInterval(bankSync, 30 * 60000);
  watchForUpdates();
});
app.on('before-quit', () => { quitting = true; });
