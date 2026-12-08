const a = require('assert'), B = require('../bank'), L = require('../logic');
const d = L.blank(); d.bank = {};
const acc = [{ id: 'acc1', name: 'Everyday', on: true }, { id: 'acc2', name: 'Savings', on: false }];
d.money.push({ id: 'phone|2026-12-08', dir: 'out', amount: 45, cat: 'Bills', note: 'Phone', at: '2026-12-08' });
const tx = (id, amount, extra = {}) => ({ _id: id, _account: 'acc1', date: '2026-12-09T01:00:00Z', amount, description: 'X', type: 'EFTPOS', ...extra });
const n = B.importTx(d, [tx('t1', -45, { description: 'SPARK NZ' }), tx('t2', -12.5, { merchant: { name: "McDonald's" } }), tx('t3', 2090, { description: 'ACME PAYROLL' }),
  tx('t4', -100, { type: 'TRANSFER' }), { ...tx('t5', -9), _account: 'acc2' }, tx('t6', -80, { description: 'COUNTDOWN NAPIER' })], acc);
a.equal(n, 5);
a.ok(!d.money.some(x => x.id === 'phone|2026-12-08'), 'bill swapped for the bank entry');
a.equal(d.money.find(x => x.id === 'ak:t1').note, 'Phone');
a.equal(d.money.find(x => x.id === 'ak:t2').cat, 'Takeaway');
a.equal(d.money.find(x => x.id === 'ak:t3').cat, 'Pay');
a.equal(d.money.find(x => x.id === 'ak:t4').cat, 'Transfer');
a.equal(d.money.find(x => x.id === 'ak:t6').cat, 'Food');
d.money = d.money.filter(x => x.id !== 'ak:t2');
a.equal(B.importTx(d, [tx('t2', -12.5)], acc), 0, 'a deleted entry stays deleted');
console.log('bank ok');
