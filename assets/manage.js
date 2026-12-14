'use strict';

(() => {
  const J=sarvJourney;
  const $=id=>document.getElementById(id);
  const input=$('tracking-code'),message=$('manage-message');
  const result=$('manage-result'),actions=$('manage-actions');
  const change=$('change-form'),cancel=$('cancel-panel'),select=$('new-slot');
  const referencePattern=/^SARV-[A-F0-9]{16}$/;
  let active=null,busy=false;
  const setBusy=value=>{
    busy=value;
    $('lookup-button').disabled=value;
    $('confirm-cancel').disabled=value;
    $('submit-change').disabled=value||!select.value;
  };

  function show(booking){
    active=booking;
    const provider=J.doctors.get(booking.doctor);
    $('manage-provider-label').textContent=provider.free?'ارائه‌دهنده':'پزشک';
    $('manage-doctor').textContent=provider.name;
    $('manage-slot').textContent=J.timeText(booking.visit_date,booking.visit_time);
    $('manage-state').textContent={confirmed:'ثبت‌شده',cancelled:'لغوشده',past:'زمان نوبت گذشته'}[booking.status];
    result.hidden=false;
    actions.hidden=booking.status!=='confirmed';
    change.hidden=true;cancel.hidden=true;
    $('result-title').focus();
  }

  async function lookup(reference){
    if(busy)return;
    result.hidden=true;active=null;
    if(!referencePattern.test(reference)){
      message.textContent='کد کامل را مثل نمونه وارد کنید.';
      return;
    }
    setBusy(true);
    message.textContent='در حال جست‌وجو…';
    try{
      const response=await fetch('./api/bookings/'+encodeURIComponent(reference));
      if(response.status===404){message.textContent='نوبتی با این کد پیدا نشد.';return;}
      if(!response.ok)throw Error('lookup failed');
      show(await response.json());
      message.textContent='نوبت پیدا شد.';
    }catch{message.textContent='جست‌وجو انجام نشد. دوباره امتحان کنید.';}
    finally{setBusy(false);}
  }

  $('lookup-form').addEventListener('submit',e=>{
    e.preventDefault();
    input.value=input.value.trim().toUpperCase();
    lookup(input.value);
  });

  async function showTimes(){
    if(!active||busy)return;
    cancel.hidden=true;change.hidden=false;
    select.replaceChildren(new Option('یک ساعت انتخاب کنید',''));
    setBusy(true);message.textContent='در حال دریافت زمان‌های آزاد…';
    try{
      const response=await fetch('./api/slots?doctor='+encodeURIComponent(active.doctor));
      if(!response.ok)throw Error('slots failed');
      const available=(await response.json()).slots.filter(s=>s.available&&s.id!==active.slot_id);
      for(const s of available)select.add(new Option(J.timeText(s.visit_date,s.visit_time),String(s.id)));
      message.textContent=available.length?'زمان جدید را انتخاب کنید.':'در حال حاضر زمان دیگری برای این نوبت آزاد نیست.';
      select.focus();
    }catch{message.textContent='زمان‌ها دریافت نشدند. دوباره امتحان کنید.';}
    finally{setBusy(false);}
  }

  async function update(kind,payload){
    if(!active||busy)return;
    setBusy(true);
    try{
      const response=await fetch('./api/bookings/'+encodeURIComponent(active.reference)+'/'+kind,{
        method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(payload)
      });
      if(response.status===409||response.status===404){
        const {error}=await response.json();
        if(error==='slot_unavailable'){
          message.textContent='زمان انتخابی دیگر آزاد نیست؛ زمان دیگری انتخاب کنید.';
          select.querySelector('option:checked')?.remove();select.value='';
        }else{
          message.textContent='این نوبت یا زمان دیگر قابل تغییر نیست. دوباره جست‌وجو کنید.';
        }
        return;
      }
      if(!response.ok)throw Error('update failed');
      show(await response.json());
      message.textContent=kind==='cancel'?'نوبت لغو و ساعت قبلی آزاد شد.':'زمان جدید ثبت شد. کد پیگیری عوض نشد.';
    }catch{message.textContent='تغییر تأیید نشد. دوباره امتحان کنید.';}
    finally{setBusy(false);}
  }

  $('open-change').addEventListener('click',showTimes);
  select.addEventListener('change',()=>setBusy(busy));
  change.addEventListener('submit',e=>{e.preventDefault();if(select.value)update('reschedule',{slot_id:Number(select.value)});});
  $('close-change').addEventListener('click',()=>{change.hidden=true;$('open-change').focus();});
  $('open-cancel').addEventListener('click',()=>{if(busy)return;change.hidden=true;cancel.hidden=false;$('close-cancel').focus();});
  $('close-cancel').addEventListener('click',()=>{cancel.hidden=true;$('open-cancel').focus();});
  $('confirm-cancel').addEventListener('click',()=>update('cancel',{}));

  if(!J.db){
    $('lookup-form').hidden=true;
    message.textContent='این صفحه به نسخهٔ دیتابیس نیاز دارد. دمو را با python backend/server.py اجرا کنید.';
    return;
  }
  $('mode-label').textContent='دموی دیتابیس';
  const ref=J.query.get('reference');
  if(referencePattern.test(ref||'')){input.value=ref;lookup(ref);}
})();
