'use strict';

const bookingPage = (() => {
  const J = sarvJourney;
  const byId = id => document.getElementById(id);
  const doctorId = J.doctor ?? 'internal';
  const doctor = J.doctors.get(doctorId);
  const days = byId('days'), times = byId('times'), form = byId('booking-form');
  const summary = byId('summary'), reserve = byId('reserve'), empty = byId('empty-times');
  const timezone = 'Asia/Tehran';
  const weekday = new Intl.DateTimeFormat('fa-IR-u-ca-persian',{timeZone:timezone, weekday:'long'});
  const monthDay = new Intl.DateTimeFormat('fa-IR-u-ca-persian',{timeZone:timezone, day:'numeric',month:'long'});
  let schedule = new Map(), chosenDay = '', chosen = null;

  function option(name,value,title,extra='',disabled=false){
    const label=document.createElement('label');
    label.className='choice';
    const radio=document.createElement('input');
    Object.assign(radio,{type:'radio',name,value,disabled});
    const span=document.createElement('span');
    const bold=document.createElement('b');
    bold.textContent=title;
    span.append(bold);
    if(extra){
      const detail=document.createElement('small');
      detail.textContent=extra;
      span.append(detail);
    }
    label.append(radio,span);
    return label;
  }

  function sample(){
    const first = new Date(J.dateISO(new Date())+'T09:00:00Z');
    for(let i=1;i<=4;i++){
      const date=J.dateISO(new Date(first.getTime()+i*86400000));
      schedule.set(date,doctor.times.map((time,j)=>({id:time,time,available:j!==i%4})));
    }
  }

  function render(){
    empty.hidden=Boolean(chosenDay);
    reserve.disabled=!chosen;
    summary.textContent=chosen ? J.timeText(chosenDay,chosen.time) :
      chosenDay ? 'حالا ساعت ویزیت را انتخاب کنید.' : 'ابتدا روز مراجعه را انتخاب کنید.';
  }

  days.addEventListener('change',e=>{
    chosenDay=e.target.value;
    chosen=null;
    const available=schedule.get(chosenDay) ?? [];
    times.replaceChildren(...available.map(s=>option('time',String(s.id),J.digits(s.time),s.available?'':'رزرو شده',!s.available)));
    render();
  });
  times.addEventListener('change',e=>{
    chosen=schedule.get(chosenDay)?.find(s=>s.available&&String(s.id)===e.target.value) ?? null;
    render();
  });
  form.addEventListener('submit',e=>{
    e.preventDefault();
    if(chosen)location.assign(J.link('payment.html',{doctor:doctorId,date:chosenDay,time:chosen.time,slot:chosen.id}));
  });

  async function init(){
    if(!doctor){summary.textContent='پزشک معتبر نیست. از صفحهٔ پزشکان دوباره انتخاب کنید.';return;}
    byId('doctor').textContent=doctor.name;
    if(J.db){
      byId('mode-label').textContent='دموی دیتابیس';
      summary.textContent='در حال دریافت زمان‌ها…';
      try{
        const response=await fetch('./api/slots?doctor='+encodeURIComponent(doctorId));
        if(!response.ok)throw Error('schedule unavailable');
        for(const row of (await response.json()).slots){
          if(!schedule.has(row.visit_date))schedule.set(row.visit_date,[]);
          schedule.get(row.visit_date).push({id:row.id,time:row.visit_time,available:row.available});
        }
      }catch{summary.textContent='زمان‌ها بارگیری نشدند. صفحه را دوباره باز کنید.';return;}
    } else sample();
    days.replaceChildren(...Array.from(schedule.keys(),date=>{
      const day=new Date(date+'T09:00:00Z');
      return option('day',date,weekday.format(day),monthDay.format(day));
    }));
    render();
  }
  return init();
})();
