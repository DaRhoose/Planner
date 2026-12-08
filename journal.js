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
  function lock() { pass = null; open = null; draft = ''; note = ''; keys.clear(); cache = new Map(); }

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
    const entry = S.journal.find(e => e.id === open) || { id: crypto.randomUUID(), at: L.stamp(new Date()) };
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

  function page() {
    used = Date.now();
    const wrap = el('div', {}, el('h1', { textContent: 'Journal' }));
    if (!pass) {
      const first = !S.journal.length && !S.secret;
      const a = el('input', { type: 'password', placeholder: 'Journal passphrase' }), b = el('input', { type: 'password', placeholder: 'Type it again' }), msg = el('p', { className: 'w' });
      const go = async () => {
        if (a.value.length < 8) { msg.textContent = 'At least 8 characters.'; return; }
        if (first && a.value !== b.value) { msg.textContent = 'Those do not match.'; return; }
        pass = a.value; keys.clear(); cache = new Map();
        const test = S.secret || S.journal[0]?.box;
        if (test && !(await unseal(test).then(() => true, () => false))) { pass = null; keys.clear(); msg.textContent = 'Wrong passphrase.'; return; }
        draw();
      };
      a.onkeydown = b.onkeydown = e => { if (e.key === 'Enter') go(); };
      wrap.append(el('section', { className: 'card', style: 'max-width:480px' },
        el('p', { className: 'm', textContent: first ? 'Pick a passphrase and use the same one on both devices. If you forget it, the journal cannot be recovered.' : 'Enter your journal passphrase.' }),
        a, ' ', first ? b : '', ' ', btn('Open', go, 'pri'), msg));
      return [wrap];
    }
    const list = el('div'), thread = el('div');
    const text = el('textarea', { value: draft, placeholder: S.phone ? 'Type, or use the mic on your keyboard' : 'Type, or press Windows key + H to talk', oninput: () => { draft = text.value; used = Date.now(); } });
    const dump = el('textarea', { hidden: true, readOnly: true });
    const current = S.journal.find(e => e.id === open);
    if (current) read(current).then(b => {
      if (!b) { thread.append(el('p', { className: 'w', textContent: 'Written with a different passphrase.' })); return; }
      thread.append(...b.messages.map(m => el('p', { className: m.role === 'user' ? 'say' : 'say reply', textContent: m.text })));
      if (b.summary) thread.append(...['positive', 'negative', 'themes'].map(k => el('p', { className: 'm', textContent: `${k[0].toUpperCase() + k.slice(1)}: ${b.summary[k].join(', ') || 'none'}` })));
    });
    for (const e of [...S.journal].sort((x, y) => y.at.localeCompare(x.at))) {
      const row = btn(e.at.replace('T', '  '), () => { open = e.id; note = ''; draw(); }, e.id === open ? 'full pri' : 'full');
      list.append(row);
      read(e).then(b => { if (b) row.textContent = `${e.at.replace('T', '  ')}  ${b.messages[0].text.slice(0, 40)}`; });
    }
    const key = el('input', { type: 'password', placeholder: 'sk-ant-...' });
    wrap.append(el('p', {}, btn('New entry', () => { open = null; note = ''; draw(); }), ' ', btn('Close journal', () => { lock(); draw(); })),
      el('div', { className: 'cols' },
        el('section', { className: 'card' }, el('h2', { textContent: current ? current.at.replace('T', ' ') : 'New entry' }), thread, text,
          el('p', {}, btn('Just save', () => add(false)), ' ', btn('Reply to me', () => add(true), 'pri'), ' ', current ? btn('Summarise', () => summarise(current)) : ''),
          el('p', { className: 'w', textContent: busy ? 'Thinking...' : note })),
        el('section', { className: 'card' }, el('h2', { textContent: 'Past entries' }), list,
          el('p', {}, btn('Export as text', () => exportText(dump))), dump,
          el('h2', { textContent: S.secret ? 'API key saved on this device' : 'API key (for replies)' }), key,
          btn('Save key', async () => { if (!key.value.trim()) return; await act('secret', await seal({ apiKey: key.value.trim() })); draw(); }))));
    return [wrap];
  }
  // Closes itself after 10 minutes without use.
  setInterval(() => { if (pass && !busy && Date.now() - used > 600000) { lock(); if (tab === 'Journal') draw(); } }, 30000);
  return { page, lock, seal, unseal, setPass: p => { pass = p; keys.clear(); } };
})();
