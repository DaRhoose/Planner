const L=require('../logic'),a=require('assert');
const d=L.blank(), now=new Date('2026-12-08T18:00');
const t=(o)=>({cat:'Life',every:1,weekdays:[],carry:true,snooze:null,...o});
d.tasks=[t({id:'teeth',title:'t',unit:'days',due:'2026-12-06T07:00',carry:false}),t({id:'car',title:'c',unit:'weekdays',weekdays:[3],due:'2026-12-02T18:00'}),t({id:'rent',title:'r',unit:'months',due:'2027-01-31T09:00',anchor:31})];
L.rollover(d,now);
a.equal(d.log.filter(x=>x.type==='missed').length,2); a.equal(d.tasks[0].due,'2026-12-08T07:00');
L.complete(d,'car',now); a.equal(d.tasks[1].due,'2026-12-09T18:00');
let n=L.next(d.tasks[2],new Date(d.tasks[2].due)); a.equal(L.day(n),'2027-02-28'); a.equal(L.day(L.next(d.tasks[2],n)),'2027-03-31');
a.equal(L.snooze(d,'teeth','2026-12-12','',now),false); a.ok(L.snooze(d,'teeth','2026-12-12','holiday',now)); a.equal(d.tasks[0].due,'2026-12-12T07:00');
a.equal(L.isQuiet(d,new Date('2026-12-08T09:00')),true); a.equal(L.isQuiet(d,now),false); a.equal(L.isQuiet(d,new Date('2026-12-12T09:00')),false); a.equal(L.isQuiet(d,new Date('2026-12-08T07:30')),false);
{ const d = L.blank(); d.tasks.push({ id: 'r', title: 'Rent', cat: 'Money', unit: 'months', every: 1, due: '2026-12-08T09:00', carry: true, money: { amount: 800, dir: 'out', cat: 'Rent' } });
  const copy = JSON.parse(JSON.stringify(d));
  L.complete(d, 'r', new Date('2026-12-08T10:00')); a.ok(d.money.length === 1 && d.money[0].amount === 800 && d.tasks[0].due.startsWith('2027-01-08'));
  L.complete(copy, 'r', new Date('2026-12-08T11:00')); a.ok(copy.money[0].id === d.money[0].id, 'same payment on both devices'); }
console.log('logic ok');
