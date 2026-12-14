'use strict';

(async () => {
  const J=sarvJourney;
  const byId=id=>document.getElementById(id);
  const query=J.query;
  let doctor=J.doctors.get(J.doctor);
  let date=query.get('date'), time=query.get('time');
  const id=query.get('slot'), reference=query.get('reference');
  let receiptStatus='confirmed';
  if (J.db) byId('mode-label').textContent='دموی دیتابیس';
  const valid=()=>doctor&&J.validDate(date)&&/^([01]\d|2[0-3]):[0-5]\d$/.test(time||'');
  if(byId('receipt-mode')){
    const validRef=J.db?/^SARV-[A-F0-9]{16}$/:/^TEST-[A-F0-9]{16}$/;
    function noReceipt(){
      byId('receipt-mode').textContent='رسیدی برای نمایش نیست. یک نوبت جدید انتخاب کنید.';
      document.querySelector('.receipt-mark').hidden=true;
    }
    if(!validRef.test(reference||'')){noReceipt();return;}
    if(J.db){
      try{
        const response=await fetch('./api/bookings/'+encodeURIComponent(reference));
        if(!response.ok){noReceipt();return;}
        const receipt=await response.json();
        doctor=J.doctors.get(receipt.doctor);
        date=receipt.visit_date;time=receipt.visit_time;receiptStatus=receipt.status;
      }catch{noReceipt();return;}
    }
    if(!valid()){noReceipt();return;}
    byId('receipt-mode').textContent=J.db?'نوبت در دیتابیس دمو ثبت شد. پرداختی انجام نشده است.':'شبیه‌سازی کامل شد. این حالت نوبت را ذخیره نمی‌کند و پرداختی انجام نشده است.';
    byId('receipt-doctor').textContent=doctor.name;
    byId('receipt-slot').textContent=J.timeText(date,time);
    byId('receipt-reference').textContent=reference;
    if(J.db){
      byId('manage-link').href=J.link('manage.html',{reference});
      byId('manage-link').hidden=false;
      if(receiptStatus==='cancelled'){
        document.querySelector('.receipt-mark').textContent='×';
        byId('receipt-mode').textContent='این نوبت نمایشی لغو شده است.';
      }else if(receiptStatus==='past'){
        byId('receipt-mode').textContent='زمان این نوبت نمایشی گذشته است.';
      }
    }
    byId('receipt-details').hidden=false;
    return;
  }
  const status=byId('payment-status');
  const confirm=byId('pay-confirm'), fail=byId('pay-fail');
  const toggle=enabled=>{confirm.disabled=!enabled;fail.disabled=!enabled;};
  if(doctor)byId('pay-back').href=J.link('booking.html',{doctor:J.doctor});
  if(!valid()||(J.db?!/^[1-9]\d{0,14}$/.test(id||''):id!==time||!doctor.times.includes(time))){
    status.textContent='نوبت معتبر نیست. از صفحهٔ انتخاب نوبت شروع کنید.';
    return;
  }
  if(J.db){
    try{
      const response=await fetch('./api/slots?doctor='+encodeURIComponent(J.doctor));
      if(!response.ok)throw Error('cannot load slots');
      const slot=(await response.json()).slots.find(s=>s.id===Number(id)&&s.available);
      if(!slot){status.textContent='این ساعت دیگر آزاد نیست؛ زمان دیگری انتخاب کنید.';return;}
      date=slot.visit_date;time=slot.visit_time;
    }catch{status.textContent='زمان‌ها بررسی نشدند. صفحه را دوباره باز کنید.';return;}
  }
  byId('pay-doctor').textContent=doctor.name;
  byId('pay-slot').textContent=J.timeText(date,time);
  status.textContent='جزئیات را بررسی کنید و نتیجهٔ آزمایشی را انتخاب کنید.';
  toggle(true);
  fail.addEventListener('click',()=>{
    status.textContent='پرداخت ناموفق شبیه‌سازی شد؛ نوبت ثبت نشد. می‌توانید دوباره امتحان کنید.';
  });
  confirm.addEventListener('click',async ()=>{
    toggle(false);
    status.textContent='در حال تکمیل رزرو نمایشی…';
    try{
      let ref;
      if(J.db){
        const response=await fetch('./api/bookings',{
          method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({slot_id:Number(id)})
        });
        if(response.status===409||response.status===404){
          status.textContent='این ساعت دیگر آزاد نیست؛ به انتخاب نوبت برگردید.';
          return;
        }
        if(!response.ok)throw Error('booking failed');
        ref=(await response.json()).reference;
      }else{
        const bytes=crypto.getRandomValues(new Uint8Array(8));
        ref='TEST-'+Array.from(bytes,n=>n.toString(16).padStart(2,'0')).join('').toUpperCase();
      }
      location.replace(J.link('receipt.html',{doctor:J.doctor,date,time,reference:ref}));
    }catch{
      status.textContent='ثبت نهایی تأیید نشد. دوباره امتحان کنید.';
      toggle(true);
    }
  });
})();
