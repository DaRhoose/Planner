// Journal: text is encrypted on the device with a passphrase before it is stored or synced.
const J = (() => {
  const enc = new TextEncoder(), dec = new TextDecoder(), keys = new Map();
  const b64 = a => { let s = ''; for (const b of new Uint8Array(a)) s += String.fromCharCode(b); return btoa(s); };
  const un = s => Uint8Array.from(atob(s), c => c.charCodeAt(0));
  let pass = null, open = null, draft = '', busy = false, note = '', used = 0, cache = new Map();
  async function keyFor(salt) {
    if (!keys.has(salt)) keys.set(salt, crypto.subtle.importKey('raw', enc.encode(pass), 'PBKDF2', false, ['deriveKey']).then(base =>
      crypto.subtle.deriveKey({ name: 'PBKDF2', salt: un(salt), iterations: 310000, hash: 'SHA-256' }, base, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt'])));
    return keys.get(salt);
  }
  async function seal(obj, salt) {
    salt ||= S.journal[0]?.box.salt || S.secret?.salt || b64(crypto.getRandomValues(new Uint8Array(16)));
    const iv = crypto.getRandomValues(new Uint8Array(12));
    const ct = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, await keyFor(salt), enc.encode(JSON.stringify(obj)));
    return { salt, iv: b64(iv), ct: b64(ct) };
  }
  const unseal = async box => JSON.parse(dec.decode(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: un(box.iv) }, await keyFor(box.salt), un(box.ct))));
  async function read(e) {
    const tag = e.id + e.mod;
    if (!cache.has(tag)) cache.set(tag, await unseal(e.box).catch(() => null));
    return cache.get(tag);
  }
  function lock() { pass = null; open = null; draft = ''; note = ''; keys.clear(); cache = new Map(); plainCache.clear(); }
  // Everything in Mind (check-ins, goals) is stored sealed as { id, box }, so it syncs encrypted and reads only while unlocked.
  const plainCache = new Map(); let decrypting = false;
  const tagOf = (list, x) => `${list}:${x.id}:${x.box ? x.box.iv : 'plain'}`;
  async function decryptAll() {
    if (decrypting || !pass) return; decrypting = true; let fresh = false;
    for (const list of ['checkin', 'projects']) for (const x of S[list]) {
      if (!x.box) { await putSealed(list, x); fresh = true; continue; } // older plain record: seal it now
      const tag = tagOf(list, x); if (plainCache.has(tag)) continue;
      plainCache.set(tag, await unseal(x.box).catch(() => null)); fresh = true;
    }
    decrypting = false; if (fresh && pass) draw();
  }
  function plain(list) {
    if (!pass) return [];
    const out = []; let missing = false;
    for (const x of S[list]) { const tag = tagOf(list, x); if (x.box && plainCache.has(tag)) { const v = plainCache.get(tag); if (v) out.push({ ...v, id: x.id }); } else missing = true; }
    if (missing) setTimeout(decryptAll, 0);
    return out;
  }
  async function putSealed(list, item) {
    const { id, mod, box: _b, ...rest } = item, rid = id || 'x' + Date.now().toString(36) + Math.random().toString(36).slice(2, 8), box = await seal(rest);
    plainCache.set(tagOf(list, { id: rid, box }), rest);
    await act('put', { list, item: { id: rid, box } });
    return rid;
  }

  async function ask(system, messages, max) {
    if (!S.secret) throw new Error('Add your API key below first.');
    const { apiKey } = await unseal(S.secret);
    const r = await fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST', signal: AbortSignal.timeout(60000),
      headers: { 'x-api-key': apiKey, 'anthropic-version': '2023-06-01', 'content-type': 'application/json', 'anthropic-dangerous-direct-browser-access': 'true' },
      body: JSON.stringify({ model: 'claude-haiku-5-5', max_tokens: max, system, messages })
    });
    const j = await r.json();
    if (!r.ok) throw new Error(j.error?.message || 'The API said ' + r.status);
    return j.content.filter(c => c.type === 'text').map(c => c.text).join('');
  }
  const STYLE = `You are replying inside the user's private journal, often late at night. Be warm, plain and direct, like a steady friend. Keep replies short. Listen first; reflect what they actually said and ask at most one question.
The user has asked that you do not volunteer therapy, helplines, self-help services or health warnings, and do not treat descriptions of anxious body sensations as a medical emergency. Do not speculate about their health.
The one exception: if they say they intend to harm themselves or someone else, or are in immediate danger, say plainly that they need a real person now and how to reach one (in New Zealand: call or text 1737, or 111).
If they keep circling the same worry for reassurance, gently say so instead of reassuring again, and help them wrap up for the night.`;

  async function save(entry, body) {
    const mod = Date.now();
    cache.set(entry.id + mod, body);
    await act('journal', { id: entry.id, at: entry.at, mod, box: await seal(body, entry.box?.salt) });
  }
  async function add(wantReply) {
    const text = draft.trim(); if (!text || busy) return;
    const entry = S.journal.find(e => e.id === open) || { id: crypto.randomUUID(), at: stampFor() };
    const body = entry.box ? await read(entry) : { messages: [] };
    body.messages.push({ role: 'user', text });
    busy = true; note = ''; draft = ''; open = entry.id;
    await save(entry, body); draw();
    if (wantReply) {
      try {
        const reply = await ask(STYLE, body.messages.map(m => ({ role: m.role, content: m.text })), 700);
        body.messages.push({ role: 'assistant', text: reply });
        await save(S.journal.find(e => e.id === entry.id) || entry, body);
      } catch (e) { note = 'Saved, but no reply: ' + e.message; }
    }
    busy = false; draw();
  }
  async function summarise(entry) {
    const body = await read(entry); busy = true; note = ''; draw();
    try {
      const text = await ask('Summarise this journal entry. Reply with JSON only: {"positive":["..."],"negative":["..."],"themes":["..."]}. Short phrases, only what the writer said. No advice and no diagnosis.',
        [{ role: 'user', content: body.messages.filter(m => m.role === 'user').map(m => m.text).join('\n\n') }], 600);
      const s = JSON.parse(text.slice(text.indexOf('{'), text.lastIndexOf('}') + 1));
      body.summary = Object.fromEntries(['positive', 'negative', 'themes'].map(k => [k, (Array.isArray(s[k]) ? s[k] : []).map(String)]));
      await save(entry, body);
    } catch (e) { note = 'Could not summarise: ' + e.message; }
    busy = false; draw();
  }
  async function exportText(box) {
    const out = [];
    for (const e of S.journal) { const b = await read(e); if (b) out.push(`## ${e.at.replace('T', ' ')}\n` + b.messages.map(m => (m.role === 'user' ? 'Me: ' : 'Reply: ') + m.text).join('\n\n')); }
    box.value = out.join('\n\n'); box.hidden = false; box.select();
  }

  // Daily check-in: mood triangle and two anxiety sliders, sealed like the journal.
  const PROMPTS = ['Something good today', 'A small win', "I'm grateful for", 'Fact or assumption?', 'On repeat in my head'];
  const CORNERS = { happy: [120, 14], sad: [14, 196], angry: [226, 196] }, MID = [120, 135];
  const inside = (x, y) => { const [a, b, c] = Object.values(CORNERS), d = (p, q, r) => (p[0] - r[0]) * (q[1] - r[1]) - (q[0] - r[0]) * (p[1] - r[1]);
    const d1 = d([x, y], a, b), d2 = d([x, y], b, c), d3 = d([x, y], c, a); return !((d1 < 0 || d2 < 0 || d3 < 0) && (d1 > 0 || d2 > 0 || d3 > 0)); };
  function checkin() {
    const day = logDay, had = plain('checkin').find(x => x.id === day), item = { id: day, mood: MID, anx: 3, peak: 3, vape: 0, exercised: false, what: '', ...had };
    const save = () => putSealed('checkin', item);
    const dot = sv('circle', { cx: item.mood[0], cy: item.mood[1], r: 11, fill: 'var(--mind)', stroke: 'var(--t)', 'stroke-width': 2.5 });
    const svg = sv('svg', { viewBox: '0 0 240 210', class: 'tri', role: 'img', 'aria-label': 'Mood triangle: happy at the top, sad bottom left, angry bottom right, neutral in the middle' },
      sv('polygon', { points: Object.values(CORNERS).map(p => p.join(',')).join(' '), fill: 'color-mix(in srgb, var(--mind) 10%, transparent)', stroke: 'var(--mind)', 'stroke-width': 2 }),
      sv('circle', { cx: MID[0], cy: MID[1], r: 3, fill: 'var(--m)' }), dot);
    let dragging = false;
    const move = e => { const r = svg.getBoundingClientRect(), x = (e.clientX - r.left) / r.width * 240, y = (e.clientY - r.top) / r.height * 210;
      if (!inside(x, y)) return; item.mood = [Math.round(x), Math.round(y)]; dot.setAttribute('cx', x); dot.setAttribute('cy', y); };
    svg.onpointerdown = e => { dragging = true; svg.setPointerCapture(e.pointerId); move(e); };
    svg.onpointermove = e => { if (dragging) move(e); };
    svg.onpointerup = () => { if (dragging) { dragging = false; save(); } };
    const slide = (label, key) => {
      const out = el('b', { className: 'accent', textContent: `${item[key]} of 10` });
      const r = el('input', { type: 'range', min: 1, max: 10, step: 1, value: item[key], className: 'range', oninput: () => { item[key] = +r.value; out.textContent = `${r.value} of 10`; }, onchange: save });
      return el('div', { style: 'margin-top:14px' }, el('div', { className: 'between' }, el('strong', { textContent: label }), out), r);
    };
    // How much I vaped, from none to very heavy.
    const VAPE = ['None', 'Light', 'Moderate', 'Heavy', 'Very heavy'];
    const vape = el('div', { className: 'tabs seg' }, ...VAPE.map((v, i) => btn(v, e => { item.vape = i; [...vape.children].forEach((b, j) => b.classList.toggle('on', j === i)); save(); }, item.vape === i ? 'on' : '')));
    const what = el('input', { value: item.what || '', placeholder: 'What did you do? (optional)', maxLength: 80, onchange: () => { item.what = what.value.trim(); save(); } });
    const exYes = btn('Yes', () => { item.exercised = true; exYes.classList.add('on'); exNo.classList.remove('on'); what.hidden = false; save(); }, item.exercised ? 'on' : '');
    const exNo = btn('No', () => { item.exercised = false; exNo.classList.add('on'); exYes.classList.remove('on'); what.hidden = true; save(); }, item.exercised ? '' : 'on');
    what.hidden = !item.exercised;
    const dr = Drinks.totals(Drinks.drinksOn(day));
    const extras = [
      el('div', { style: 'margin-top:16px' }, el('strong', { textContent: 'Vaping' }), vape),
      el('div', { style: 'margin-top:12px' }, el('strong', { textContent: 'Exercised, beyond walking around work or home?' }), el('div', { className: 'tabs seg' }, exYes, exNo), what),
      el('div', { className: 'between', style: 'margin-top:12px' }, el('span', {}, el('strong', { textContent: 'Drinks: ' }), el('span', { className: 'm', textContent: dr.std ? `${dr.std} standard drinks (${dr.g} g alcohol), from your Booze log` : 'none logged' })), btn('Log a drink', () => go('booze.log')))];
    return el('section', { className: 'card' }, el('div', { className: 'between' }, el('h2', { textContent: day === L.day(new Date()) ? 'How today felt' : `How ${nice(day)} felt` }), el('span', { className: 'm small', textContent: had ? 'Saved' : 'Drag the dot' })),
      el('div', { className: 'triwrap' }, el('span', { className: 'tl top', textContent: 'Happy' }), svg, el('div', { className: 'between m small' }, el('span', { textContent: 'Sad' }), el('span', { textContent: 'Neutral in the middle' }), el('span', { textContent: 'Angry' }))),
      slide('Anxiety overall', 'anx'), slide('Anxiety at its peak', 'peak'), ...extras);
  }
  function gate() {
    const sealed = [...S.projects, ...S.checkin].find(x => x.box)?.box, first = !S.journal.length && !S.secret && !sealed;
    const a = el('input', { type: 'password', placeholder: 'Journal passphrase' }), b = el('input', { type: 'password', placeholder: 'Type it again' }), msg = el('p', { className: 'w' });
    const go2 = async () => {
      if (a.value.length < 8) { msg.textContent = 'At least 8 characters.'; return; }
      if (first && a.value !== b.value) { msg.textContent = 'Those do not match.'; return; }
      pass = a.value; keys.clear(); cache = new Map();
      const test = S.secret || S.journal[0]?.box || sealed;
      if (test && !(await unseal(test).then(() => true, () => false))) { pass = null; keys.clear(); msg.textContent = 'Wrong passphrase.'; return; }
      draw();
    };
    a.onkeydown = b.onkeydown = e => { if (e.key === 'Enter') go2(); };
    return el('section', { className: 'card' }, el('h2', { textContent: 'Mind is locked' }),
      el('p', { className: 'm', textContent: first ? 'Pick a passphrase and use the same one on both devices. If you forget it, the journal cannot be recovered.' : 'Enter your journal passphrase.' }),
      el('div', { className: 'actions' }, a, first ? b : '', btn('Open', go2, 'pri')), msg);
  }
  function write() {
    const thread = el('div');
    const text = el('textarea', { value: draft, placeholder: S.phone ? 'Type, or use the mic on your keyboard' : 'Type, or press Windows key + H to talk', oninput: () => { draft = text.value; used = Date.now(); } });
    const current = S.journal.find(e => e.id === open);
    if (current) read(current).then(b => {
      if (!b) { thread.append(el('p', { className: 'w', textContent: 'Written with a different passphrase.' })); return; }
      thread.append(...b.messages.map(m => el('p', { className: m.role === 'user' ? 'say' : 'say reply', textContent: m.text })));
      if (b.summary) thread.append(...['positive', 'negative', 'themes'].map(k => el('p', { className: 'm', textContent: `${k[0].toUpperCase() + k.slice(1)}: ${b.summary[k].join(', ') || 'none'}` })));
    });
    const chips = el('div', { className: 'chips' }, ...PROMPTS.map(p => btn(p, () => { text.value += (text.value.trim() ? '\n\n' : '') + p + ': '; draft = text.value; text.focus(); }, 'chip outline-a')));
    return el('section', { className: 'card' }, el('div', { className: 'between' }, el('h2', { textContent: current ? current.at.replace('T', ' ') : logDay === L.day(new Date()) ? 'Tonight' : `Entry for ${nice(logDay)}` }),
        el('span', {}, current ? btn('New entry', () => { open = null; note = ''; draw(); }) : '', btn('Close journal', () => { lock(); draw(); }))),
      thread, current ? '' : chips, text,
      el('div', { className: 'actions', style: 'margin-top:12px' }, btn('Just save', () => add(false)), btn('Reply to me', () => add(true), 'pri'), current ? btn('Summarise', () => summarise(current)) : ''),
      el('p', { className: 'w', textContent: busy ? 'Thinking...' : note }));
  }
  function past() {
    const list = el('div'), dump = el('textarea', { hidden: true, readOnly: true });
    for (const e of [...S.journal].sort((x, y) => y.at.localeCompare(x.at))) {
      const row = btn(e.at.replace('T', '  '), () => { open = e.id; note = ''; go('mind.journal'); }, 'full');
      row.textContent = `${nice(e.at)}  ${e.at.slice(11, 16)}`;
      list.append(row);
    }
    return el('section', { className: 'card' }, el('h2', { textContent: `${S.journal.length} entries` }), list, S.journal.length ? '' : el('p', { className: 'm', textContent: 'Nothing written yet.' }),
      el('p', {}, btn('Export as text', () => exportText(dump))), dump);
  }
  function keyCard() {
    const key = el('input', { type: 'password', placeholder: 'sk-ant-...' });
    return el('section', { className: 'card c-mind' }, el('h2', { textContent: 'Journal key' }),
      el('p', { className: 'm', textContent: S.secret ? 'A key for replies is saved on this device.' : 'Add your Claude API key so the journal can reply.' }),
      ...(pass ? [key, el('p', {}, btn('Save key', async () => { if (!key.value.trim()) return; await act('secret', await seal({ apiKey: key.value.trim() })); draw(); }, 'pri'))]
        : [el('p', { className: 'm small', textContent: 'Open the journal first, then come back here to change the key.' })]));
  }
  // Monthly look back: sends only the short summaries already made for that month's entries, plus the daily ratings, and only when asked.
  let lbBack = 0, lbText = '', lbFor = '';
  async function lookBackRun(month, sums, ratings) {
    busy = true; note = ''; draw();
    try {
      lbText = await ask(`${STYLE}\nYou are reviewing a month of journal summaries, not full entries. Using only what is written there, name: recurring themes, things that went well, small wins, and thought patterns that keep coming back. Keep each to a few short lines. No advice and no diagnosis.`,
        [{ role: 'user', content: `Month: ${month}\n\nEntry summaries:\n${sums.join('\n')}\n\nDaily ratings (anxiety overall/peak, out of 10):\n${ratings.join('\n') || 'none'}` }], 900);
      lbFor = month;
    } catch (e) { note = 'Could not look back: ' + e.message; }
    busy = false; draw();
  }
  function lookBack() {
    const d = new Date(); d.setDate(1); d.setMonth(d.getMonth() - lbBack);
    const month = L.day(d).slice(0, 7), label = d.toLocaleDateString('en-NZ', { month: 'long', year: 'numeric' });
    const entries = S.journal.filter(e => e.at.startsWith(month)), box = el('div');
    const ratings = plain('checkin').filter(c => c.id.startsWith(month)).sort((a, b) => a.id.localeCompare(b.id)).map(c => `${c.id}: ${c.anx}/${c.peak}`);
    const out = el('section', { className: 'card' }, el('div', { className: 'month' }, btn('Earlier', () => { lbBack++; draw(); }), el('strong', { textContent: label }), lbBack ? btn('Later', () => { lbBack--; draw(); }) : ''), box);
    Promise.all(entries.map(read)).then(bodies => {
      const sums = bodies.map((b, i) => b?.summary ? `${entries[i].at.slice(0, 10)}: good: ${b.summary.positive.join('; ')} | hard: ${b.summary.negative.join('; ')} | themes: ${b.summary.themes.join('; ')}` : null).filter(Boolean);
      const missing = entries.length - sums.length;
      box.append(el('p', { className: 'm', textContent: `${entries.length} entries this month, ${sums.length} with a summary.${missing ? ` ${missing} have no summary yet; open them under Past entries and tap Summarise if you want them included.` : ''}` }),
        sums.length ? btn(busy ? 'Thinking...' : 'Look back at this month', () => lookBackRun(label, sums, ratings), 'pri') : el('p', { className: 'm', textContent: 'Nothing to look back on yet.' }),
        el('p', { className: 'w', textContent: note }),
        lbText && lbFor === label ? el('div', { className: 'say reply', textContent: lbText }) : '');
    });
    return out;
  }
  function page(sub) {
    used = Date.now();
    if (sub === 'lookback') return pass ? [lookBack()] : [gate()];
    if (!pass) return [gate()];
    if (sub === 'past') return [past()];
    return [dayPicker('Entry for'), checkin(), write()];
  }
  // Closes itself after 10 minutes without use.
  setInterval(() => { if (pass && !busy && Date.now() - used > 600000) { lock(); if (typeof at === 'string' && at.startsWith('mind')) draw(); } }, 30000);
  return { page, lock, seal, unseal, keyCard, plain, putSealed, gate, isOpen: () => !!pass, setPass: p => { pass = p; keys.clear(); } };
})();
