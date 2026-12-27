// Runs on the faculty portal's question page and adds every missing question of one assessment.
// P = {assessment: [{marks, clo, topic, text, qtype, level, ltype, bloom}, ...]} in question order.
// It never presses "Confirm questions".
// portal and Excel names may differ slightly: "Mid Term" / "Mid", "Terminal Exam" / "Final"
function matchName(name,keys){
const kind=s=>/\bmid(\b|-?term)/i.test(s)?'mid':/\bquiz/i.test(s)?'quiz':/\b(assignment|asg)/i.test(s)?'assignment':/\b(final|terminal)\b/i.test(s)?'final':'';
const exact=keys.find(k=>k.trim().toLowerCase()===name.toLowerCase());
if(exact||!kind(name))return exact||'';
const digits=x=>(x.match(/\d+/)||[''])[0],same=keys.filter(k=>kind(k)===kind(name)&&digits(k)===digits(name));
return same.length===1?same[0]:'';
}
async function addq(P,quiet){
const $=s=>document.querySelector(s),T=e=>(e?e.textContent:'').replace(/\s+/g,' ').trim(),nn=n=>String(n).padStart(2,'0');
const wait=ms=>new Promise(r=>setTimeout(r,ms));
if(window.__addqRunning){if(!quiet)alert('Still adding questions. Wait for it to finish.');return {added:0,error:'Already running.'}}
window.__addqRunning=true;
let done=0;
try{
const errors=()=>[T($('.req-alert')),...[...document.querySelectorAll('.form-error')].map(T)].filter(Boolean).join(' ');
const stop=m=>{throw new Error(m)};
const until=async(f,m)=>{for(let i=0;i<100;i++){const v=f();if(v)return v;await wait(200)}stop(m+' '+errors())};
const h=$('#portal-main h2'),name=h&&h.firstChild?h.firstChild.textContent.trim():'';
const key=matchName(name,Object.keys(P));
if(!key)stop('Open "Add questions" of one of these: '+Object.keys(P).join(', ')+'. This page: '+(name||'not a question page'));
const plan=P[key];
const saved=i=>[...document.querySelectorAll('.asp-q')].find(q=>T(q.querySelector('.asp-seq'))==='Q'+nn(i+1));
const cloText=q=>{const dt=[...q.querySelectorAll('.asp-meta dt')].find(x=>T(x)==='CLO');return T(dt?dt.nextElementSibling:q.querySelector('.asp-meta'))};
const differs=i=>{const q=saved(i),p=plan[i],m=parseFloat(T(q.querySelector('.asp-marks'))),c=(cloText(q).match(/CLO\s*0*(\d+)/i)||[])[1];
return m!==p.marks||+c!==p.clo?'Saved Q'+nn(i+1)+' is '+m+' marks, CLO'+c+'. Plan: '+p.marks+' marks, CLO'+p.clo+'.':''};
const todo=[];
plan.forEach((p,i)=>{if(!saved(i))return todo.push(i);const d=differs(i);if(d)throw Object.assign(new Error(d+' Edit or delete it first.'),{skip:true})});
if(!todo.length){if(!quiet)alert('All '+plan.length+' questions are already there. Check them, then press Confirm questions yourself.');return {added:0}}
const open=async()=>{if(!$('#asp-seq')){const b=await until(()=>[...document.querySelectorAll('#portal-main button')].find(x=>T(x)==='Add question'),'No "Add question" button.');b.click()}
await until(()=>$('#asp-content')&&$('#asp-content').options.length>1,'The question form did not open.')};
await open();
// the portal's fields ignore a plain el.value=, so use the browser's own setter
const set=(el,v)=>{Object.getOwnPropertyDescriptor(Object.getPrototypeOf(el),'value').set.call(el,v);el.dispatchEvent(new Event('input',{bubbles:true}));el.dispatchEvent(new Event('change',{bubbles:true}))};
const pick=async(id,match,what)=>{let o;for(let n=0;n<50&&!o;n++){const e=$(id);o=e&&[...e.options].find(x=>x.value&&match(x));if(!o)await wait(200)}
if(!o)stop(what+' not found. The portal offers: '+([...($(id)||{options:[]}).options].filter(x=>x.value).map(x=>x.text.trim()).join(' / ')||'nothing'));set($(id),o.value)};
const norm=x=>String(x).trim().toLowerCase().replace(/s$/,'');
const is=v=>o=>norm(o.text)===norm(v)||norm(o.value)===norm(v);
const levelName=v=>/^(hard|difficult)$/i.test(String(v).trim())?'Complex':v;
const bloomIs=v=>o=>parseInt(o.text.trim(),10)===parseInt(v,10)||is(v)(o);
const options=id=>[...($(id)||{options:[]}).options].filter(o=>o.value);
// what the portal allows for one topic: its CLO and Bloom levels
const seen={};
const probe=async(o,p)=>{const k=o.value+'|'+p.ltype;if(seen[k])return seen[k];
set($('#asp-content'),o.value);
for(let n=0;n<50&&!options('#asp-ltype').length;n++)await wait(200);
await wait(600);
const lt=options('#asp-ltype').find(is(p.ltype));if(lt){set($('#asp-ltype'),lt.value);await wait(400)}
const tag=(o.text.match(/CLO\s*0*(\d+)\s*\)?\s*$/i)||T($('#asp-content-help')).match(/CLO\s*:\s*CLO\s*0*(\d+)/i)||[])[1];
return seen[k]={clo:+tag,ltype:!!lt,blooms:options('#asp-bloom')}};
const contentFor=async i=>{const p=plan[i],q='Q'+nn(i+1),t=String(p.topic||'').trim(),w=t.match(/^(?:week)?\s*0*(\d+)$/i);
let list=options('#asp-content');
const tagged=o=>(o.text.match(/\(CLO\s*0*(\d+)\)\s*$/i)||[])[1];
list=list.filter(o=>!tagged(o)||+tagged(o)===p.clo);
const hit=o=>w?new RegExp('^Week\\s*0*'+w[1]+'\\b','i').test(o.text.trim()):!!t&&o.text.toLowerCase().includes(t.toLowerCase());
if(w)list=list.filter(hit);else list.sort((a,b)=>hit(b)-hit(a));
let sawClo=false,most=0;
for(const o of list){const r=await probe(o,p);if(r.clo!==p.clo)continue;sawClo=true;
r.blooms.forEach(b=>most=Math.max(most,parseInt(b.text,10)||0));
if(r.ltype&&r.blooms.some(bloomIs(p.bloom)))return o.text.trim()}
if(!sawClo)stop(q+': '+(w?'week '+w[1]+' is not a CLO'+p.clo+' topic on the portal.':'no topic is mapped to CLO'+p.clo+'.'));
stop(q+': the portal does not allow '+p.ltype+' Bloom level '+p.bloom+' for CLO'+p.clo+(w?' in week '+w[1]:'')+(most?' (highest offered: '+most+')':'')+'. Change it in your Excel.')};
// choose the topic for every question before anything is saved
const content={};for(const i of todo)content[i]=await contentFor(i);
const lines=todo.map(i=>{const p=plan[i];return 'Q'+nn(i+1)+': '+p.marks+' marks, CLO'+p.clo+', '+(content[i].match(/^Week\s*\d+/i)||[content[i].slice(0,20)])[0]+', '+p.qtype+', '+levelName(p.level)+', '+p.ltype+', Bloom '+p.bloom});
if(!quiet&&!confirm('Add "'+key+'" from your plan to '+name+' ('+T(h.parentElement.querySelector('p'))+'):\n\n'+lines.join('\n')+'\n\nAll will be added without further questions.\n\nWAIT: screens change by themselves. Do not tap, scroll, go back, reload or switch apps. Act only when a message asks. Wait for the final message.'))return {added:0};
for(const i of todo){const p=plan[i],q='Q'+nn(i+1);
await open();
await pick('#asp-seq',o=>o.text.trim()===q||o.value===q,q);
set($('#asp-marks'),p.marks);
await pick('#asp-type',is(p.qtype),'Question type "'+p.qtype+'"');
await pick('#asp-level',is(levelName(p.level)),'Difficulty "'+p.level+'"');
set($('#asp-text'),p.text||'Question '+(i+1));
await pick('#asp-content',o=>o.text.trim()===content[i],'Topic for '+q);
await wait(800);
await pick('#asp-ltype',is(p.ltype),'Learning type "'+p.ltype+'"');
await wait(300);
await pick('#asp-bloom',bloomIs(p.bloom),'Bloom level "'+p.bloom+'"');
await pick('#asp-nature',is('OBE'),'Nature "OBE"');
await wait(300);
$('#asp-form button[type="submit"]').click();
await until(()=>saved(i),q+' was not saved.');
const d=differs(i);if(d)stop(d);
done++;
await wait(800);}
if(!quiet)alert(key+': '+done+' question(s) added, '+plan.length+' in total. Check them, then press Confirm questions yourself.');
return {added:done};
}catch(e){if(!quiet)alert('Stopped after adding '+done+' question(s). '+e.message);return {added:done,error:e.message,skip:!!e.skip};}
finally{window.__addqRunning=false;}
}
