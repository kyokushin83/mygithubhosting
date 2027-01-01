(function (root) {
 'use strict';

 const prefix='p1';
 const endMark='z';
 const dayMs=86400000;
 const epoch=Date.UTC(1900,0,1);
 const stores=['','펫스테이션','아벤트'];
 const dateLists=['closedThroughs','prepaidThroughs','historyWeekEnds','paidWeeks'];
 const encoder=new TextEncoder();
 const decoder=new TextDecoder('utf-8',{fatal:true});

 function dateNumber(date){
  if(!date)return 0;
  const value=(Date.parse(date+'T00:00:00Z')-epoch)/dayMs;
  if(!Number.isInteger(value)||value<1||value>65535||dateText(value)!==date)throw Error('Invalid date');
  return value;
 }

 function dateText(value){return new Date(epoch+value*dayMs).toISOString().slice(0,10)}
 function monthNumber(month){return month?dateNumber(month+'-01'):0}
 function monthDays(month){return new Date(Date.UTC(Number(month.slice(0,4)),Number(month.slice(5)),0)).getUTCDate()}

 function encode(params){
  const bytes=[];
  const get=key=>params.get(key)||'';
  function number(value,size){
   if(!Number.isInteger(value)||value<0||value>=256**size)throw Error('Invalid link value');
   for(let i=size-1;i>=0;i--)bytes.push((value>>>(i*8))&255);
  }
  function string(value){
   const encoded=encoder.encode(value);
   number(encoded.length,1);
   bytes.push(...encoded);
  }
  function dates(value){
   const days=value?value.split(','):[];
   number(days.length,1);
   for(const day of days)number(dateNumber(day),2);
  }
  function work(month,encoded){
   const daily=encoded.split('.');
   if(daily.length!==monthDays(month))throw Error('Invalid work month');
   const rows=[];
   for(const [index,value] of daily.entries()){
    const minutes=/^[0-9a-z]{1,3}$/.test(value)?parseInt(value,36):NaN;
    if(!Number.isInteger(minutes)||minutes>1440)throw Error('Invalid work day');
    if(minutes)rows.push(index*2048+minutes);
   }
   number(monthNumber(month),2);
   number(rows.length,1);
   for(const day of rows)number(day,2);
  }

  const mode=get('week')==='hire'?1:get('week')==='anchor'?2:0;
  const display=get('weeklyDisplay')==='off'?4:0;
  const paid=get('paidWeekly')==='yes'?8:get('paidWeekly')==='no'?16:0;
  number(mode|display|paid,1);
  string(get('name'));
  const store=stores.indexOf(get('store'));
  number(Math.max(store,0),1);
  if(store<1)string(get('store'));
  string(get('id'));
  string(get('draft'));
  number(Number(get('rate')),3);
  number(monthNumber(get('entryMonth')),2);
  number(dateNumber(get('hire')),2);
  number(dateNumber(get('paidThrough')),2);
  number(monthNumber(get('carryMonth')),2);
  if(get('carryMonth'))number(Number(get('carryMinutes')),2);
  for(const key of dateLists)dates(get(key));

  const records=get('registeredWork')?get('registeredWork').split(','):[];
  number(records.length,1);
  for(const record of records){
   const [month,encoded]=record.split(':');
   work(month,encoded);
  }
  number(get('approvedMonth')?1:0,1);
  if(get('approvedMonth'))work(get('approvedMonth'),get('approvedMinutes'));
  return prefix+btoa(String.fromCharCode(...bytes)).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'')+endMark;
 }

 function decode(fragment){
  if(!/^p1[A-Za-z0-9_-]{2,4096}z$/.test(fragment))return null;
  try{
   const bytes=Uint8Array.from(atob(fragment.slice(prefix.length,-1).replace(/-/g,'+').replace(/_/g,'/')),s=>s.charCodeAt(0));
   let index=0;
   const params=new URLSearchParams();
   function number(size){
    if(index+size>bytes.length)throw Error('Incomplete link');
    let value=0;
    for(let i=0;i<size;i++)value=value*256+bytes[index++];
    return value;
   }
   function string(){
    const size=number(1);
    if(index+size>bytes.length)throw Error('Incomplete link');
    const text=decoder.decode(bytes.subarray(index,index+size));
    index+=size;
    return text;
   }
   function date(){const value=number(2);return value?dateText(value):''}
   function set(key,value){if(value!=='')params.set(key,value)}
   function work(){
    const month=date().slice(0,7);
    if(!month)throw Error('Missing work month');
    const values=Array(monthDays(month)).fill('0');
    const count=number(1);
    for(let i=0;i<count;i++){
     const packed=number(2),offset=packed>>>11,minutes=packed&2047;
     if(offset>=values.length||minutes<1||minutes>1440||values[offset]!=='0')throw Error('Invalid work day');
     values[offset]=minutes.toString(36);
    }
    return [month,values.join('.')];
   }

   const flags=number(1),mode=flags&3;
   if(mode===3||flags>31||(flags&24)===24)throw Error('Invalid link options');
   set('name',string());
   const store=number(1);
   if(store>=stores.length)throw Error('Invalid store');
   set('store',store?stores[store]:string());
   set('id',string());
   set('draft',string());
   set('rate',number(3));
   set('entryMonth',date().slice(0,7));
   set('hire',date());
   set('paidThrough',date());
   const carry=date().slice(0,7);
   if(carry){set('carryMonth',carry);set('carryMinutes',number(2))}
   if(mode)set('week',mode===1?'hire':'anchor');
   if(flags&4)set('weeklyDisplay','off');
   if(flags&24)set('paidWeekly',flags&8?'yes':'no');
   for(const key of dateLists){
    const count=number(1);
    set(key,Array.from({length:count},date).join(','));
   }
   const count=number(1);
   set('registeredWork',Array.from({length:count},()=>work().join(':')).join(','));
   if(number(1)){
    const [month,minutes]=work();
    set('approvedMonth',month);
    set('approvedMinutes',minutes);
   }
   return index===bytes.length?params:null;
  }catch{return null}
 }

 root.petstationStaffLink={encode,decode};
})(globalThis);
