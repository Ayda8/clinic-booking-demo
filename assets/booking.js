'use strict';
const byId=id=>document.getElementById(id);
const days=byId('days'),times=byId('times'),form=byId('booking-form'),summary=byId('summary');
const reserve=byId('reserve'),confirmation=byId('confirmation');
const timeZone='Asia/Tehran';
const format=options=>new Intl.DateTimeFormat('fa-IR-u-ca-persian',{timeZone,...options});
const dayLabel=format({day:'numeric',month:'long'}),weekday=format({weekday:'long'});
const labels=format({weekday:'long',day:'numeric',month:'long',year:'numeric'});
const digits=value=>value.replace(/[0-9]/g,n=>'۰۱۲۳۴۵۶۷۸۹'[Number(n)]);
const database=document.body?.dataset.bookingMode==='db';
const sampleTimes=[['09:00','09:20','10:00','10:40'],['15:00','15:20','16:00','16:40'],['09:20','10:00','11:00'],['15:20','16:00','17:00']];
let dates=Array.from({length:4},(_,i)=>new Date(Date.now()+(i+1)*86400000));
let slots=sampleTimes.map(list=>list.map(time=>({id:time,time,available:true})));
let dateIndex=null,selectedTime=null,busy=false;
function selectedSlot(){
 return dateIndex===null?null:slots[dateIndex]?.find(s=>String(s.id)===selectedTime&&s.available);
}
function showDays(){
 days.replaceChildren(...dates.map((d,i)=>option('day',String(i),weekday.format(d),dayLabel.format(d))));
}
async function loadDatabase(){
 const response=await fetch('./api/slots');
 if(!response.ok)throw Error('schedule unavailable');
 const {slots:rows}=await response.json();
 const grouped=new Map();
 for(const row of rows){
   const list=grouped.get(row.visit_date)||[];
   list.push({id:row.id,time:row.visit_time,available:row.available});
   grouped.set(row.visit_date,list);
 }
 dates=[...grouped.keys()].map(date=>new Date(date+'T09:00:00Z'));
 slots=[...grouped.values()];
 showDays();
}
function option(name,value,title,extra='',disabled=false){
 const label=document.createElement('label');
 label.className='choice';
 const radio=document.createElement('input');
 Object.assign(radio,{type:'radio',name,value,disabled});
 const span=document.createElement('span');
 const bold=document.createElement('b');bold.textContent=title;span.append(bold);
 if(extra){const detail=document.createElement('small');detail.textContent=extra;span.append(detail);}
 label.append(radio,span);
 return label;
}
const empty=byId('empty-times');
const steps=[...document.querySelectorAll('.steps li')];
function setStep(step){
 steps.forEach((element,index)=>{
   if(index===step)element.setAttribute('aria-current','step');
   else element.removeAttribute('aria-current');
   element.classList.toggle('done',index<step);
 });
}
function renderSummary(){
 empty.hidden=dateIndex!==null;
 setStep(dateIndex===null?0:selectedTime===null?1:2);
 reserve.disabled=busy||!selectedSlot();
 summary.textContent=dateIndex===null?'اول یک روز رو انتخاب کن.':!selectedSlot()?'حالا ساعت ویزیت رو انتخاب کن.':labels.format(dates[dateIndex])+'، ساعت '+digits(selectedSlot().time);
}
function clearSelection(){
 form.reset();dateIndex=null;selectedTime=null;times.replaceChildren();
 confirmation.hidden=true;form.hidden=false;renderSummary();
}
function loadError(){
 days.replaceChildren();summary.textContent='زمان‌ها بارگیری نشدن. صفحه رو دوباره باز کن.';
}
if(database){
 byId('mode-label').textContent='دموی دیتابیس';
 byId('data-notice').textContent='این نسخه فقط زمان نوبت و کد پیگیری نمایشی رو ذخیره می‌کنه و به مطب واقعی وصل نیست.';
 byId('privacy-answer').textContent='اطلاعات شخصی نمی‌گیریم. فقط زمان نوبت و کد پیگیری نمایشی در دیتابیس محلی ذخیره می‌شن.';
 summary.textContent='در حال دریافت زمان‌ها…';
 loadDatabase().then(renderSummary).catch(loadError);
}else{showDays();}
days.addEventListener('change',e=>{
 dateIndex=Number(e.target.value);selectedTime=null;
 times.replaceChildren(...slots[dateIndex].map(s=>option('time',String(s.id),digits(s.time),s.available?'':'رزرو شده',!s.available)));
 renderSummary();
});
times.addEventListener('change',e=>{selectedTime=e.target.value;renderSummary();});
form.addEventListener('submit',async e=>{
 e.preventDefault();
 const slot=selectedSlot();
 if(busy||!slot)return;
 const chosen=summary.textContent;
 let reference='';
 if(database){
   busy=true;form.querySelectorAll('fieldset').forEach(f=>f.disabled=true);reserve.disabled=true;
   summary.textContent='در حال ثبت نوبت…';
   try{
     const response=await fetch('./api/bookings',{
       method:'POST',headers:{'Content-Type':'application/json'},
       body:JSON.stringify({slot_id:slot.id})
     });
     if(response.status===409||response.status===404){
       clearSelection();await loadDatabase();
       summary.textContent='این ساعت دیگه آزاد نیست. یک زمان دیگه انتخاب کن.';
       return;
     }
     if(!response.ok)throw Error('booking failed');
     reference=(await response.json()).reference;
   }catch{
     summary.textContent='ثبت نوبت تأیید نشد. دوباره امتحان کن.';
     if(dateIndex===null)loadError();
     return;
   }finally{
     busy=false;form.querySelectorAll('fieldset').forEach(f=>f.disabled=false);reserve.disabled=!selectedSlot();
   }
 }
 byId('receipt').textContent=chosen+' · مطب سرو (نمایشی)';
 if(reference){
   const code=document.createElement('bdi');code.dir='ltr';code.textContent=reference;
   byId('receipt').append(' · کد پیگیری: ',code);
 }
 form.hidden=true;confirmation.hidden=false;confirmation.focus();
});
byId('reset').addEventListener('click',async ()=>{
 clearSelection();
 if(database){
   days.replaceChildren();summary.textContent='در حال دریافت زمان‌ها…';
   try{await loadDatabase();renderSummary();}catch{loadError();return;}
 }
 days.querySelector('input')?.focus();
});
