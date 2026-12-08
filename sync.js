// Two-way sync with the user's own Supabase table. Newest user change wins.
(function (root) {
  const stable = v => v && typeof v === 'object' ? Array.isArray(v) ? '[' + v.map(stable).join(',') + ']' : '{' + Object.keys(v).filter(k => v[k] !== undefined).sort().map(k => JSON.stringify(k) + ':' + stable(v[k])).join(',') + '}' : JSON.stringify(v);
  const LIST = { task: 'tasks', alarm: 'alarms', journal: 'journal' };
  const logId = l => `log:${l.taskId}|${l.type}|${l.type === 'done' ? l.due || l.at : l.at}`;
  const local = d => new Map([
    ...d.tasks.map(t => ['task:' + t.id, { kind: 'task', body: t }]),
    ...d.alarms.map(a => ['alarm:' + a.id, { kind: 'alarm', body: a }]),
    ...d.journal.map(j => ['journal:' + j.id, { kind: 'journal', body: j }]),
    ...d.log.map(l => [logId(l), { kind: 'log', body: l }])]);
  async function call(url, opts) {
    const r = await fetch(url, { ...opts, signal: AbortSignal.timeout(7000) });
    const text = await r.text(), json = text ? JSON.parse(text) : null;
    if (!r.ok) throw new Error(json?.error_description || json?.msg || json?.message || 'Server said ' + r.status);
    return json;
  }
  async function token(s, grant, body) {
    const j = await call(`${s.url}/auth/v1/token?grant_type=${grant}`, { method: 'POST', headers: { apikey: s.key, 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
    return { access: j.access_token, refresh: j.refresh_token, expires: Date.now() + (j.expires_in - 60) * 1000 };
  }
  async function signIn({ url, key, email, password }) {
    const s = { url: new URL(url.trim()).origin, key: key.trim(), email: email.trim(), since: '1970-01-01T00:00:00Z', shadow: {} };
    if (!s.url.startsWith('https://')) throw new Error('The URL must start with https://');
    return { ...s, ...await token(s, 'password', { email: s.email, password }) };
  }
  // Merge pulled rows into data and work out what needs pushing. No waiting inside, so nothing can change underneath it.
  function merge(data, rows) {
    const s = data.sync, mine = local(data), out = [];
    const changed = id => mine.has(id) && stable(mine.get(id).body) !== s.shadow[id];
    const gone = id => !mine.has(id) && id in s.shadow && !id.startsWith('log:');
    const put = (id, kind, body) => {
      if (kind === 'log') { if (!mine.has(id)) data.log.push(body); }
      else { const list = data[LIST[kind]], i = list.findIndex(x => x.id === body.id); if (i >= 0) list[i] = body; else list.push(body); }
      mine.set(id, { kind, body });
    };
    for (const r of rows) {
      if (r.updated_at > s.since) s.since = r.updated_at;
      if (r.deleted) {
        if (r.kind === 'task') data.tasks = data.tasks.filter(t => 'task:' + t.id !== r.id);
        if (r.kind === 'alarm') data.alarms = data.alarms.filter(a => 'alarm:' + a.id !== r.id);
        if (r.kind === 'journal') data.journal = data.journal.filter(j => 'journal:' + j.id !== r.id);
        mine.delete(r.id); delete s.shadow[r.id]; continue;
      }
      if (gone(r.id)) continue;
      if (r.kind !== 'log' && changed(r.id)) {
        const a = mine.get(r.id).body, b = r.body;
        const remoteWins = (b.mod || 0) > (a.mod || 0) || ((b.mod || 0) === (a.mod || 0) && (b.due || '') > (a.due || ''));
        if (!remoteWins) continue;
      }
      put(r.id, r.kind, r.body); s.shadow[r.id] = stable(r.body);
    }
    data.log.sort((a, b) => a.at.localeCompare(b.at));
    for (const [id, v] of mine) if (changed(id)) out.push({ id, kind: v.kind, body: v.body, deleted: false });
    for (const id of Object.keys(s.shadow)) if (gone(id)) out.push({ id, kind: id.split(':')[0], body: {}, deleted: true });
    return out;
  }
  // get() returns the freshest data; save() stores it.
  async function run(get, save) {
    let data = get(); if (!data.sync) return;
    if (Date.now() > data.sync.expires) {
      const t = await token(data.sync, 'refresh_token', { refresh_token: data.sync.refresh });
      data = get(); if (!data.sync) return; Object.assign(data.sync, t); save();
    }
    const { url, key, access, since } = data.sync, headers = { apikey: key, Authorization: 'Bearer ' + access, 'Content-Type': 'application/json' };
    const from = new Date(Math.max(0, Date.parse(since) - 30000)).toISOString(), rows = [];
    for (let offset = 0; ; offset += 1000) {
      const page = await call(`${url}/rest/v1/items?select=id,kind,body,deleted,updated_at&updated_at=gte.${from}&order=updated_at,id&limit=1000&offset=${offset}`, { headers });
      rows.push(...page); if (page.length < 1000) break;
    }
    data = get(); if (!data.sync) return;
    const out = JSON.parse(JSON.stringify(merge(data, rows))); save();
    for (let i = 0; i < out.length; i += 500) {
      const batch = out.slice(i, i + 500);
      await call(`${url}/rest/v1/items?on_conflict=user_id,id`, { method: 'POST', headers: { ...headers, Prefer: 'resolution=merge-duplicates,return=minimal' }, body: JSON.stringify(batch) });
      data = get(); if (!data.sync) return;
      for (const r of batch) if (r.deleted) delete data.sync.shadow[r.id]; else data.sync.shadow[r.id] = stable(r.body);
      save();
    }
  }
  const api = { signIn, run, merge };
  if (typeof module !== 'undefined') module.exports = api; else root.Sync = api;
})(this);
