'use strict';
const byId=id=>document.getElementById(id);
const days=byId('days'),times=byId('times'),form=byId('booking-form'),summary=byId('summary');
const reserve=byId('reserve'),confirmation=byId('confirmation');
const timeZone='Asia/Tehran';
const format=options=>new Intl.DateTimeFormat('fa-IR-u-ca-persian',{timeZone,...options});
const dayLabel=format({day:'numeric',month:'long'}),weekday=format({weekday:'long'});
const labels=format({weekday:'long',day:'numeric',month:'long',year:'numeric'});
const digits=value=>value.replace(/[0-9]/g,n=>'۰۱۲۳۴۵۶۷۸۹'[Number(n)]);
const slots=[['09:00','09:20','10:00','10:40'],['15:00','15:20','16:00','16:40'],['09:20','10:00','11:00'],['15:20','16:00','17:00']];
const dates=Array.from({length:4},(_,i)=>new Date(Date.now()+(i+1)*86400000));
let dateIndex=null,selectedTime=null;
function option(name,value,title,extra=''){
 const label=document.createElement('label');
 label.className='choice';
 const radio=document.createElement('input');
 Object.assign(radio,{type:'radio',name,value});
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
 reserve.disabled=selectedTime===null;
 summary.textContent=dateIndex===null?'اول یک روز رو انتخاب کن.':selectedTime===null?'حالا ساعت ویزیت رو انتخاب کن.':labels.format(dates[dateIndex])+'، ساعت '+digits(selectedTime);
}
days.replaceChildren(...dates.map((d,i)=>option('day',String(i),weekday.format(d),dayLabel.format(d))));
days.addEventListener('change',e=>{
 dateIndex=Number(e.target.value);selectedTime=null;
 times.replaceChildren(...slots[dateIndex].map(t=>option('time',t,digits(t))));
 renderSummary();
});
times.addEventListener('change',e=>{selectedTime=e.target.value;renderSummary();});
form.addEventListener('submit',e=>{
 e.preventDefault();
 if(dateIndex===null||!slots[dateIndex].includes(selectedTime))return;
 byId('receipt').textContent=summary.textContent+' · مطب سرو (نمایشی)';
 form.hidden=true;confirmation.hidden=false;confirmation.focus();
});
byId('reset').addEventListener('click',()=>{
 form.reset();dateIndex=null;selectedTime=null;times.replaceChildren();
 confirmation.hidden=true;form.hidden=false;renderSummary();
 days.querySelector('input').focus();
});
