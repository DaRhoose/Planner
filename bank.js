// Bank feed through Akahu. Runs on the PC only; the transactions reach the phone through the normal sync.
const L = require('./logic');
const API = 'https://api.akahu.io/v1';

// Best guess at a category from Akahu's enrichment and the description. Easy to change on the entry afterwards.
const RULES = [
  ['Takeaway', /fast food|takeaway|cafe|restaurant|mcdonald|kfc|burger king|subway|domino|pizza|uber ?eats|menulog|delivereasy|doordash|bakery|coffee/],
  ['Food', /supermarket|grocer|countdown|woolworths|pak ?n ?save|new world|four square|fresh choice|butcher|fruit|vege/],
  ['Rent', /\brent\b|tenancy|property management|housing/],
  ['Bills', /electric|power|contact energy|mercury|genesis|meridian|\bgas\b|utilit|phone|mobile|internet|broadband|spark|one nz|2degrees|skinny|insurance|council|rates/],
  ['Transport', /fuel|petrol|z energy|\bbp\b|mobil|gull|parking|transport|\bbus\b|uber(?! ?eats)|taxi|nzta|waka kotahi|vehicle|mechanic|tyre|wof/],
  ['Health', /pharmac|chemist|doctor|medical|health|dental|dentist|physio|optometr|gym/],
  ['Debt', /loan|afterpay|laybuy|zip pay|repayment|credit card payment|humm/],
  ['Fun', /\bbar\b|pub|liquor|bottle|entertain|cinema|steam|playstation|xbox|nintendo|gaming|netflix|spotify|disney|youtube|event|ticket|tab\b|lotto|sport/],
  ['Shopping', /cloth|apparel|retail|department|electronics|the warehouse|kmart|jb hi|harvey norman|noel leeming|amazon|temu|mighty ape|bunnings|mitre ?10|hardware/],
  ['Savings', /savings|kiwisaver|invest|sharesies|hatch/]
];
function category(tx) {
  const text = [tx.category?.name, tx.category?.groups?.personal_finance?.name, tx.merchant?.name, tx.description].filter(Boolean).join(' ').toLowerCase();
  if (tx.type === 'TRANSFER') return 'Transfer';
  if (tx.amount > 0) return /salary|wage|payroll|\bpay\b/.test(text) ? 'Pay' : 'Other';
  return (RULES.find(([, re]) => re.test(text)) || ['Other'])[0];
}
const tidy = s => String(s || '').replace(/\s+/g, ' ').trim().slice(0, 60);

// Adds new transactions as money entries. A bill ticked off as Paid is swapped for the matching bank entry, so nothing counts twice.
function importTx(data, txs, accounts, now = Date.now()) {
  const names = Object.fromEntries(accounts.map(a => [a.id, a])), seen = new Set(data.bank.seen || []);
  let added = 0;
  for (const tx of txs) {
    const acct = names[tx._account];
    if (!acct?.on || !tx._id || seen.has(tx._id) || !tx.amount) continue;
    seen.add(tx._id);
    const id = 'ak:' + tx._id, dir = tx.amount < 0 ? 'out' : 'in', amount = Math.round(Math.abs(tx.amount) * 100) / 100, at = L.day(new Date(tx.date));
    if (data.money.some(x => x.id === id)) continue;
    const entry = { id, dir, amount, cat: category(tx), note: tidy(tx.merchant?.name || tx.description), at, src: 'bank', acct: acct.name, mod: now };
    const near = d => Math.abs(new Date(d + 'T12:00') - new Date(at + 'T12:00')) <= 5 * 864e5;
    const bill = data.money.find(x => x.id.includes('|') && !x.matched && x.dir === dir && Math.abs(x.amount - amount) < 0.01 && near(x.at));
    if (bill) { data.money = data.money.filter(x => x !== bill); entry.cat = bill.cat; entry.note = bill.note; }
    data.money.push(entry); added++;
  }
  data.bank.seen = [...seen].slice(-5000);
  return added;
}

async function call(bank, url) {
  const r = await fetch(API + url, { headers: { Authorization: 'Bearer ' + bank.user, 'X-Akahu-Id': bank.app }, signal: AbortSignal.timeout(20000) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok || j.success === false) throw new Error(j.message || 'Akahu said ' + r.status);
  return j;
}
async function accounts(bank) {
  const j = await call(bank, '/accounts');
  return j.items.map(a => ({ id: a._id, name: a.name, bank: a.connection?.name || '', on: (bank.accounts || []).find(x => x.id === a._id)?.on ?? true }));
}
async function transactions(bank, start) {
  const out = [], q = `start=${encodeURIComponent(start)}&end=${encodeURIComponent(new Date().toISOString())}`;
  for (let cursor = null, i = 0; i < 50; i++) {
    const j = await call(bank, `/transactions?${q}${cursor ? '&cursor=' + encodeURIComponent(cursor) : ''}`);
    out.push(...j.items);
    cursor = j.cursor?.next; if (!cursor) break;
  }
  return out;
}
module.exports = { category, importTx, accounts, transactions };
