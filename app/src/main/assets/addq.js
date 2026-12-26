// Runs on the faculty portal's question page. P = {assessment: [[marks, clo], ...]}
async function addq(P){
const $=s=>document.querySelector(s),T=e=>(e?e.textContent:'').replace(/\s+/g,' ').trim(),nn=n=>String(n).padStart(2,'0');
const stop=m=>{alert(m);throw new Error(m)};
const until=async(f,m)=>{for(let i=0;i<100;i++){const v=f();if(v)return v;await new Promise(r=>setTimeout(r,200))}stop(m+' '+T($('.req-alert'))+' '+[...document.querySelectorAll('.form-error')].map(T).join(' '))};
const h=$('#portal-main h2'),name=h&&h.firstChild?h.firstChild.textContent.trim():'';
const key=Object.keys(P).find(k=>k.toLowerCase()===name.toLowerCase());
if(!key)stop('Open Add questions of one of these: '+Object.keys(P).join(', ')+'. This page: '+(name||'unknown'));
const plan=P[key];
if(!confirm('Add '+key+' questions to: '+T(h.parentElement.querySelector('p'))+' ?'))return;
const saved=i=>[...document.querySelectorAll('.asp-q')].find(q=>T(q.querySelector('.asp-seq'))==='Q'+nn(i+1));
const todo=[];
plan.forEach((p,i)=>{const q=saved(i);if(!q){todo.push(i);return}
const m=parseFloat(T(q.querySelector('.asp-marks'))),c=(T(q.querySelector('.asp-meta')).match(/CLO0?(\d)/)||[])[1];
if(m!==p[0]||+c!==p[1])stop('Saved Q'+nn(i+1)+' is '+m+' marks, CLO'+c+'. Plan: '+p[0]+' marks, CLO'+p[1]+'. Edit or delete it first.')});
if(!todo.length)return alert('All '+plan.length+' questions are already there. Check them, then press Confirm questions yourself.');
const open=async()=>{if(!$('#asp-seq')){const b=await until(()=>[...document.querySelectorAll('#portal-main button')].find(x=>T(x)==='Add question'),'No Add question button.');b.click()}await until(()=>$('#asp-content'),'The form did not open.')};
await open();
const def=i=>{const o=[...$('#asp-content').options].find(o=>new RegExp('\\(CLO0?'+plan[i][1]+'\\)\\s*$').test(o.text.trim()));if(!o)stop('No week is mapped to CLO'+plan[i][1]+'.');return +o.text.trim().match(/^Week0*(\d+)/)[1]};
const ans=prompt(name+': week (topic) for '+todo.map(i=>'Q'+(i+1)+' CLO'+plan[i][1]+' '+plan[i][0]+'m').join(', ')+'. Change if needed:',todo.map(def).join(','));
if(ans===null)return;
const weeks=ans.split(',').map(Number);if(weeks.length!==todo.length)stop('Give one week number for each question.');
const set=(el,v)=>{el.value=v;el.dispatchEvent(new Event('input',{bubbles:true}));el.dispatchEvent(new Event('change',{bubbles:true}))};
const pick=async(id,f,m)=>{const o=await until(()=>{const e=$(id),a=e?[...e.options].filter(x=>x.value&&f(x)):[];return a.length&&a[a.length-1]},m);set($(id),o.value);return o};
for(let k=0;k<todo.length;k++){const i=todo[k],p=plan[i],q='Q'+nn(i+1),w=new RegExp('^Week'+nn(weeks[k])+'\\b');
await open();
await pick('#asp-seq',o=>o.value===q,q+' is not in the list.');
set($('#asp-marks'),p[0]);
await pick('#asp-type',o=>o.value==='Short Answer','No Short Answer type.');
await pick('#asp-level',o=>o.value==='Easy','No Easy level.');
set($('#asp-text'),'Question '+(i+1));
const c=await pick('#asp-content',o=>w.test(o.text.trim()),'Week '+weeks[k]+' not found.');
if(!new RegExp('\\(CLO0?'+p[1]+'\\)\\s*$').test(c.text))stop(q+' needs CLO'+p[1]+' but week '+weeks[k]+' is mapped to another CLO.');
await new Promise(r=>setTimeout(r,800));
await pick('#asp-ltype',()=>true,'No learning type.');
await pick('#asp-bloom',()=>true,'No Bloom level.');
await pick('#asp-nature',o=>o.value==='OBE','No OBE option.');
await new Promise(r=>setTimeout(r,300));
$('#asp-form button[type="submit"]').click();
await until(()=>saved(i),q+' was not saved.');
await new Promise(r=>setTimeout(r,800));}
alert(name+': '+todo.length+' question(s) added. Check them, then press Confirm questions yourself.');
}
if (typeof module !== 'undefined') module.exports = addq;
