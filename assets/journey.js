'use strict';

const sarvJourney = (() => {
  const doctors = new Map([
    ['consult', {name:'تیم پذیرش مطب', times:['08:00','08:10','08:20','08:30'], free:true}],
    ['internal', {name:'دکتر نیک‌روش', times:['09:00','09:20','10:00','10:40']}],
    ['followup', {name:'دکتر رادمنش', times:['10:40','14:00','14:20','15:00','15:40']}],
    ['results', {name:'دکتر فرهمند', times:['17:20','17:40','18:00','18:40']}]
  ]);
  const query = new URLSearchParams(location.search);
  const doctor = query.get('doctor');
  const persian = new Intl.DateTimeFormat('fa-IR-u-ca-persian',{
    timeZone:'Asia/Tehran', weekday:'long', day:'numeric', month:'long', year:'numeric'
  });
  const calendar = new Intl.DateTimeFormat('en-CA',{
    timeZone:'Asia/Tehran', year:'numeric', month:'2-digit', day:'2-digit'
  });
  const digits = s => s.replace(/[0-9]/g, n => '۰۱۲۳۴۵۶۷۸۹'[Number(n)]);
  function dateISO(date){
    const value = Object.fromEntries(calendar.formatToParts(date).map(p=>[p.type,p.value]));
    return [value.year,value.month,value.day].join('-');
  }
  function validDate(value){
    if (!/^\d{4}-\d{2}-\d{2}$/.test(value || '')) return false;
    const date = new Date(value+'T09:00:00Z');
    return !Number.isNaN(date.valueOf()) && date.toISOString().slice(0,10) === value;
  }
  const timeText = (date,time) => persian.format(new Date(date+'T09:00:00Z'))+'، ساعت '+digits(time);
  const link = (page, params) => page+'?'+new URLSearchParams(params);
  const db = document.body?.dataset.bookingMode === 'db';
  function sampleSlots(key){
    const first = new Date(dateISO(new Date())+'T09:00:00Z');
    return Array.from({length:4},(_,j)=>{
      const i=j+1, visit_date=dateISO(new Date(first.getTime()+i*86400000));
      return doctors.get(key).times.map((time,n)=>({id:time,visit_date,visit_time:time,available:n!==i%4}));
    }).flat();
  }
  async function book(slot) {
    if(db){
      const response=await fetch('./api/bookings',{
        method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({slot_id:Number(slot)})
      });
      if(response.status===409||response.status===404)return null;
      if(!response.ok)throw Error('booking failed');
      return (await response.json()).reference;
    }
    const bytes=crypto.getRandomValues(new Uint8Array(8));
    return 'TEST-'+Array.from(bytes,n=>n.toString(16).padStart(2,'0')).join('').toUpperCase();
  }
  function freeSteps(){
    document.querySelectorAll('.journey-steps li')[2].hidden=true;
    document.getElementById('first-step-label').textContent='خدمت';
    document.getElementById('receipt-step-number').textContent='۳';
  }
  return {doctors,query,doctor,dateISO,validDate,timeText,digits,link,db,book,freeSteps,sampleSlots};
})();
