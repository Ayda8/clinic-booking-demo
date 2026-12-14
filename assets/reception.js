'use strict';

(() => {
  const J=sarvJourney, $=id=>document.getElementById(id);
  const day=$('schedule-date'), provider=$('schedule-provider'), status=$('schedule-status');
  const message=$('schedule-message'), refresh=$('refresh-schedule');
  const table=$('schedule-table'), tbody=$('schedule-rows');
  const weekday=new Intl.DateTimeFormat('fa-IR-u-ca-persian',{
    timeZone:'Asia/Tehran',weekday:'long',day:'numeric',month:'long'
  });
  const providers=[...J.doctors];
  const label=key=>J.doctors.get(key).free?'مشاورهٔ رایگان · پذیرش':J.doctors.get(key).name;
  let slots=[], ready=false;
  for(const [key] of providers)provider.add(new Option(label(key),key));

  function render(){
    if(!ready)return;
    const daily=slots.filter(row=>row.visit_date===day.value&&(!provider.value||row.provider===provider.value));
    const free=daily.filter(row=>row.available).length;
    $('total-slots').textContent=J.digits(String(daily.length));
    $('free-slots').textContent=J.digits(String(free));
    $('booked-slots').textContent=J.digits(String(daily.length-free));
    const visible=daily.filter(row=>!status.value||(status.value==='free')===row.available);
    tbody.replaceChildren(...visible.map(row=>{
      const tr=document.createElement('tr');
      for(const value of [J.digits(row.visit_time),label(row.provider)])tr.insertCell().textContent=value;
      const badge=document.createElement('span');
      badge.className=row.available?'badge':'badge is-booked';
      badge.textContent=row.available?'آزاد':'رزروشده';
      tr.insertCell().append(badge);
      return tr;
    }));
    table.hidden=!visible.length;
    const mode=J.db?'برنامه از دیتابیس دمو خوانده می‌شود.':'برنامهٔ نمونه است و با رزروهای مرورگر تغییر نمی‌کند.';
    message.textContent=mode+' '+(visible.length
      ? J.digits(String(visible.length))+' زمان مطابق فیلترها.'
      : 'زمانی مطابق این فیلترها نیست.');
  }

  async function load(){
    ready=false;
    day.disabled=true;refresh.disabled=true;
    table.hidden=true;
    for(const id of ['total-slots','booked-slots','free-slots'])$(id).textContent='—';
    message.textContent='در حال بارگیری برنامه…';
    try{
      slots=(await Promise.all(providers.map(async ([key])=>{
        if(!J.db)return J.sampleSlots(key).map(row=>({...row,provider:key}));
        const r=await fetch('./api/slots?doctor='+encodeURIComponent(key),{cache:'no-store'});
        if(!r.ok)throw Error('schedule unavailable');
        return (await r.json()).slots.map(row=>({...row,provider:key}));
      }))).flat().sort((a,b)=>a.visit_time.localeCompare(b.visit_time));
      const dates=[...new Set(slots.map(row=>row.visit_date))].sort();
      const previous=day.value;
      day.replaceChildren(...dates.map(date=>new Option(weekday.format(new Date(date+'T09:00:00Z')),date)));
      if(dates.includes(previous))day.value=previous;
      day.disabled=!dates.length;
      ready=true;render();
    }catch{message.textContent='برنامه بارگیری نشد. دوباره تازه‌سازی کنید.';}
    finally{refresh.disabled=false;}
  }

  for(const input of [day,provider,status])input.addEventListener('change',render);
  refresh.addEventListener('click',load);
  if(J.db){refresh.hidden=false;$('mode-label').textContent='دموی دیتابیس';}
  load();
})();
