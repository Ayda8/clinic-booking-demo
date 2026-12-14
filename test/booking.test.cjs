const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');
const read = p => fs.readFileSync(path.join(__dirname, '..', p), 'utf8');

class Element {
  constructor() { this.children = []; this.events = {}; this.hidden = false; this.disabled = false; }
  append(...items) { this.children.push(...items); }
  replaceChildren(...items) { this.children = items; }
  addEventListener(type, cb) { this.events[type] = cb; }
  emit(type, target = {}) { return this.events[type]({ target, preventDefault() {} }); }
}

function setup(page, search, {fetch, database=false}={}) {
  const elements=Object.fromEntries([...read(page+'.html').matchAll(/\sid="([^"]+)"/g)].map(([,id])=>[id,new Element()]));
  const moves=[];
  const loc={search,assign:url=>moves.push(url),replace:url=>moves.push(url)};
  const ctx=vm.createContext({
    fetch,location:loc,Date,Intl,URLSearchParams,crypto:require('node:crypto').webcrypto,
    document:{body:{dataset:{bookingMode:database?'db':''}},getElementById:id=>elements[id],
      createElement:()=>new Element(),querySelector:()=>new Element(),querySelectorAll:()=>Array.from({length:4},()=>new Element())},
  });
  vm.runInContext(read('assets/journey.js'),ctx);
  const evaluation=vm.runInContext(read(page==='booking'?'assets/booking.js':'assets/payment.js'),ctx);
  const loaded=page==='booking'?vm.runInContext('bookingPage',ctx):evaluation;
  return {elements,moves,loaded};
}
const field=(label)=>label.children[0];

test('choose a clinician and time, and forward the selection to payment', async ()=>{
  const {elements:el,moves,loaded}=setup('booking','?doctor=results');
  await loaded;
  assert.equal(el.doctor.textContent,'دکتر فرهمند');
  assert.equal(el.days.children.length,4);
  el.days.emit('change',{value:field(el.days.children[0]).value});
  assert(el.reserve.disabled);
  assert.equal(el.times.children.filter(l=>field(l).disabled).length,1);
  const first=field(el.times.children[0]);
  el.times.emit('change',{value:first.value});
  assert.equal(el.reserve.disabled,false);
  el['booking-form'].emit('submit');
  assert.match(moves[0],/^payment.html\?doctor=results/);
  el.days.emit('change',{value:field(el.days.children[1]).value});
  assert(el.reserve.disabled);
});

test('simulated failure does not book; only successful confirmation posts a slot ID',async()=>{
  const requests=[];
  const {elements:el,moves,loaded}=setup('payment','?doctor=followup&date=2026-12-15&time=14%3A00&slot=2',{
    database:true,
    fetch:async(url,request)=>{
      requests.push([url,request]);
      if(url.includes('slots'))return {ok:true,json:async()=>({slots:[{id:2,visit_date:'2026-12-15',visit_time:'14:00',available:true}]})};
      return {ok:true,status:201,json:async()=>({reference:'SARV-0123456789ABCDEF'})};
    },
  });
  await loaded;
  el['pay-fail'].emit('click');
  assert.equal(moves.length,0);
  assert.equal(requests.length,1);
  await el['pay-confirm'].emit('click');
  assert.equal(requests.length,2);
  assert.deepEqual(JSON.parse(requests[1][1].body),{slot_id:2});
  assert.match(moves[0],/^receipt.html\?.*reference=SARV-0123456789ABCDEF/);
});

test('checkout rejects a lost slot without opening a receipt',async()=>{
  const {elements:el,moves,loaded}=setup('payment','?doctor=internal&date=2026-12-15&time=09%3A00&slot=3',{
    database:true,
    fetch:async(url)=>url.includes('slots')
      ? {ok:true,json:async()=>({slots:[{id:3,visit_date:'2026-12-15',visit_time:'09:00',available:true}]})}
      : {ok:false,status:409},
  });
  await loaded;
  await el['pay-confirm'].emit('click');
  assert.equal(moves.length,0);
  assert.match(el['payment-status'].textContent,/دیگر آزاد نیست/);
  assert(el['pay-confirm'].disabled);
});

test('free consultation books directly and opens a receipt in both modes', async ()=>{
  for(const database of [false,true]){
    const requests=[];
    const date='2026-12-15';
    const {elements:el,moves,loaded}=setup('booking','?doctor=consult',{
      database,fetch:async(url,request)=>{
        requests.push([url,request]);
        return {ok:true,json:async()=>url.includes('slots')
          ? {slots:[{id:7,visit_date:date,visit_time:'08:00',available:true}]}
          : {reference:'SARV-0123456789ABCDEF'}};
      },
    });
    await loaded;
    assert.equal(el.reserve.textContent,'ثبت مشاورهٔ رایگان');
    assert(el.days.children.length, JSON.stringify({database,requests,summary:el.summary.textContent}));
    el.days.emit('change',{value:field(el.days.children[0]).value});
    el.times.emit('change',{value:field(el.times.children[0]).value});
    await el['booking-form'].emit('submit');
    const receipt=database?'SARV':'TEST';
    assert.match(moves[0],new RegExp('^receipt[.]html[?]doctor=consult.*reference='+receipt+'-[A-F0-9]{16}'));
    assert.equal(requests.length,database?2:0);
    if(database)assert.deepEqual(JSON.parse(requests[1][1].body),{slot_id:7});
  }
});
