// Two devices against a fake server that, like Postgres, reorders JSON keys.
const L=require('../logic'),S=require('../sync'),mk=require('../actions'),a=require('assert');
const db=new Map();let clock=Date.parse('2026-12-08T00:00:00Z');
global.fetch=async(u,o={})=>{const res=b=>({ok:true,text:async()=>b===undefined?'':JSON.stringify(b)});
 if(u.includes('/auth/'))return res({access_token:'a',refresh_token:'r',expires_in:3600});
 if(o.method==='POST'){for(const r of JSON.parse(o.body))db.set(r.id,{...r,body:Object.fromEntries(Object.entries(r.body).reverse()),updated_at:new Date(clock+=1000).toISOString()});return res();}
 const from=new URL(u).searchParams.get('updated_at').slice(4);return res([...db.values()].filter(r=>r.updated_at>=from));};
(async()=>{
 const dev=async()=>{const d=L.blank();d.sync=await S.signIn({url:'https://x.supabase.co',key:'k',email:'e',password:'p'});let n=0;return{d,act:mk(()=>d,()=>'id'+Math.random()),go:()=>S.run(()=>d,()=>{})}};
 const pc=await dev(),ph=await dev();
 pc.act.save({title:'teeth',unit:'days',every:1,weekdays:[],due:L.stamp(new Date()),carry:true});
 pc.act.save({title:'once',unit:'once',every:1,weekdays:[],due:L.stamp(new Date()),carry:true});
 await pc.go();await ph.go();a.equal(ph.d.tasks.length,2);
 const [t,o]=[ph.d.tasks.find(x=>x.title==='teeth'),ph.d.tasks.find(x=>x.title==='once')];
 ph.act.done(t.id);ph.act.done(o.id);await ph.go();await pc.go();
 a.equal(pc.d.tasks.length,1);a.equal(pc.d.log.length,2);a.equal(pc.d.tasks[0].due,ph.d.tasks[0].due);
 const before=clock;await pc.go();await ph.go();a.equal(clock,before,'nothing should be re-pushed');
 pc.act.remove(pc.d.tasks[0].id);await pc.go();await ph.go();a.equal(ph.d.tasks.length,0);
 ph.act.alarm({label:'wake',time:'07:00',days:[0,1,2,3,4,5,6],on:true,urgency:'mid',everyMins:10});await ph.go();await pc.go();a.equal(pc.d.alarms.length,1);
 const s=L.schedule(pc.d,new Date());a.ok(s.filter(x=>x.kind==='alarm').length>20);a.ok(s.some(x=>x.kind==='sync'));
 ph.act.journal({id:'j1',at:'2026-12-08T01:00',mod:1,box:{salt:'s',iv:'i',ct:'c'}});await ph.go();await pc.go();a.equal(pc.d.journal[0].box.ct,'c');
 ph.act.put({list:'food',item:{id:'f1',name:'x',kcal:1}});await ph.go();await pc.go();a.equal(pc.d.food.length,1);pc.act.drop({list:'food',id:'f1'});await pc.go();await ph.go();a.equal(ph.d.food.length,0);
 // Lunch and exercise on the phone, dinner on the PC: both end up with the lot.
 ph.act.put({list:'food',item:{id:'lunch',at:'2026-12-08T12:00',kcal:600}});ph.act.put({list:'exercise',item:{id:'walk',at:'2026-12-08T17:00',mins:30,kcal:200}});
 pc.act.put({list:'food',item:{id:'dinner',at:'2026-12-08T18:00',kcal:800}});pc.act.put({list:'meals',item:{id:'m1',name:'combo',kcal:900}});pc.act.put({list:'profile',item:{id:'me',weight:90}});
 await ph.go();await pc.go();await ph.go();
 for(const k of ['food','exercise','meals','profile'])a.deepEqual(ph.d[k].map(x=>x.id).sort(),pc.d[k].map(x=>x.id).sort(),k);
 a.equal(ph.d.food.length,2);a.equal(pc.d.exercise[0].kcal,200);a.equal(ph.d.profile[0].weight,90);
 // Watch readings taken on the phone appear on the PC, and an unchanged reading is not sent again.
 const walk={'2026-12-08':{steps:5000,kcal:210,walks:[{name:'Walk',start:1,mins:30,kcal:150}]}};
 a.equal(ph.act.health(walk),true);await ph.go();await pc.go();a.equal(pc.d.health[0].steps,5000);a.equal(ph.act.health(walk),false);
 walk['2026-12-08'].steps=8000;ph.act.health(walk);await ph.go();await pc.go();a.equal(pc.d.health.length,1);a.equal(pc.d.health[0].steps,8000);
 ph.act.put({list:'money',item:{id:'c1',dir:'out',amount:12.5,cat:'Food',at:'2026-12-08'}});await ph.go();await pc.go();a.equal(pc.d.money[0].amount,12.5);
 pc.act.drop({list:'money',id:'c1'});await pc.go();await ph.go();a.equal(ph.d.money.length,0);
 console.log('sync ok');})();
