// Goes through every assessment, starting from Class Planning or the Assessments list. Its state is kept in sessionStorage,
// so it carries on after a page load. It finalises only the assessments you approve in the second message.
// It never presses "Finalise all", "Confirm questions" or Submit.
async function auto(P){
const KEY='rafiRun',wait=ms=>new Promise(r=>setTimeout(r,ms));
const T=e=>(e?e.textContent:'').replace(/\s+/g,' ').trim();
const read=()=>{try{const s=JSON.parse(sessionStorage.getItem(KEY)||'null');return s&&Date.now()-s.at<600000?s:null}catch(e){return null}};
const waitFor=async(f,seconds)=>{for(let i=0;i<seconds*4;i++){const v=f();if(v&&(!Array.isArray(v)||v.length))return v;await wait(250)}return null};
const write=s=>{s.at=Date.now();sessionStorage.setItem(KEY,JSON.stringify(s))};
const end=()=>sessionStorage.removeItem(KEY);
const visible=e=>e.getClientRects().length>0;
const title=()=>{const h=document.querySelector('#portal-main h2');return h&&h.firstChild?h.firstChild.textContent.trim():''};
// an assessment is a tappable row: "Quiz · Viva / 10% · 2 questions · 10 marks / Draft"
const STATS=/\d(\.\d+)?\s*%\s*·\s*\d+\s*questions?\b/i;
const openers=()=>{const all=[...document.querySelectorAll('#portal-main *')].filter(e=>visible(e)&&STATS.test(e.textContent));
  return all.filter(e=>!all.some(x=>x!==e&&e.contains(x))).filter(e=>!e.closest('#cp-panel-assessments')).filter(e=>/\bdraft\b/i.test(rowOf(e).innerText||''))};
function rowOf(stats){const tap=stats.closest('#portal-main button, #portal-main a');if(tap)return tap;
  let row=stats;
  for(let box=stats.parentElement;box&&box.id!=='portal-main';box=box.parentElement){
    if((box.textContent.match(new RegExp(STATS.source,'gi'))||[]).length>1)break;row=box}
  return row}
const $=s=>document.querySelector(s);
const buttons=(root,re)=>[...(root||document).querySelectorAll('button, a')].filter(x=>visible(x)&&re.test(T(x)));
const onQuestions=()=>!!$('#asp-seq, .asp-q')||!!buttons($('#portal-main'),/^(add question|confirm questions)$/i).filter(b=>b.tagName==='BUTTON').length;
// which screen is showing
const page=()=>$('#cp-panel-assessments article')||$('#cp-form')||($('#cp-panel-assessments')&&buttons($('#cp-panel-assessments'),/^add assessment$/i)[0])?'planning':onQuestions()?'question':$('#cp-tab-assessments')&&!$('#cp-panel-assessments')?'tab'
  :openers().length||$('#asp-wait-title, button.att-session')?'list':'';
const code=()=>{for(const p of document.querySelectorAll('#portal-main p')){const m=T(p).match(/[A-Z]{2,5}\s*-?\s*\d{3}\s*\|\s*Section\s+\w+/);if(m)return m[0]}return ''};
// Class Planning cards
const cards=keys=>[...document.querySelectorAll('#cp-panel-assessments article')].map(el=>{
  const badges=[...el.querySelectorAll('.badge')].map(T);
  return {el,name:matchName(T(el.querySelector('h3')),keys),weight:badges.find(b=>/%/.test(b))||'',open:badges.includes('Not finalised'),
    link:buttons(el,/^(add questions|questions: finish and confirm)$/i)[0]}});
const waiting=keys=>[...document.querySelectorAll('.asp-wait li')].map(li=>({name:matchName(T(li.querySelector('span')),keys),
  weight:(T(li).match(/\d+(\.\d+)?\s*%/)||[''])[0]}));
// adds the plan's assessments that the course does not have yet
async function createMissing(){
  const have=cards(keys),missing=keys.filter(k=>!have.some(c=>c.name===k));
  if(!missing.length)return true;
  const marks=k=>Math.round(plan[k].reduce((a,q)=>a+q.marks,0)*100)/100;
  const total=have.reduce((a,c)=>a+(parseFloat(c.weight)||0),0)+missing.reduce((a,k)=>a+marks(k),0);
  if(total>100.001)throw new Error('Adding '+missing.join(', ')+' would make the weightage '+total+'%. Check the names and weightages on the portal.');
  if(!confirm('ADD these assessments?\n\n'+missing.map(k=>k+': '+marks(k)+'%').join('\n')+'\n\nWeightage = question marks in your plan.'))return false;
  for(const name of missing){
    if(!$('#cp-form')){const b=await waitFor(()=>buttons($('#cp-panel-assessments'),/^add assessment$/i)[0],10);
      if(!b)throw new Error('No "Add assessment" button. Add '+name+' yourself.');b.click()}
    if(!await waitFor(()=>$('#cp-atype')&&$('#cp-atype').options.length>1,10))throw new Error('The New assessment form did not open.');
    const set=(el,v)=>{el.value=v;el.dispatchEvent(new Event('input',{bubbles:true}));el.dispatchEvent(new Event('change',{bubbles:true}))};
    const opts=[...$('#cp-atype').options].filter(o=>o.value);
    const word=/mid/i.test(name)?/^mid/i:/quiz/i.test(name)?/^quiz/i:/final|terminal/i.test(name)?/^(final|terminal)/i:/assign|asg/i.test(name)?/^assignment/i:null;
    let type=opts.find(o=>T(o).toLowerCase()===name.toLowerCase())||(word&&opts.find(o=>word.test(T(o))));
    if(!type){
      const n=Number(prompt('The portal has no matching type for "'+name+'". Enter a number:\n'+opts.map((o,i)=>(i+1)+'. '+T(o)).join('\n')));
      type=opts[n-1];if(!type)throw new Error('No type chosen for '+name+'.');
    }
    const used=[...document.querySelectorAll('#cp-panel-assessments article .cc-week')].map(e=>Number((T(e).match(/\d+/)||[0])[0]));
    let seq=/mid/i.test(name)?1:/final|terminal/i.test(name)?3:2;
    if(used.includes(seq)){seq=4;while(used.includes(seq))seq++}
    set($('#cp-atype'),type.value);await wait(400);
    set($('#cp-aname'),name);set($('#cp-aseq'),seq);set($('#cp-aweight'),marks(name));
    await wait(500);
    $('#cp-form button[type="submit"]').click();
    if(!await waitFor(()=>!$('#cp-form')&&cards(keys).some(c=>c.name===name),20))
      throw new Error(name+' was not added. '+[...document.querySelectorAll('#cp-form .req-alert, #cp-form .form-error')].map(T).join(' '));
    await wait(800);
  }
  return true;
}
let s=read();
if(P){
  if(window.__rafiBusy||s){if(confirm('The bot is already working. Stop it?'))end();return}
}else if(!s)return;
if(window.__rafiBusy)return;
const plan=P||s.plan,keys=Object.keys(plan);
// started on one assessment's question page: do only that one
if(P&&page()==='question')return addq(plan);
window.__rafiBusy=true;
try{
  const settle=async()=>{const k=await waitFor(page,15);
    if(k!=='tab')return k;
    $('#cp-tab-assessments').click();
    return waitFor(()=>page()==='planning'&&'planning',15)};
  if(!s){
    const kind=await settle();
    if(!kind)throw new Error('Open your course in Class Planning (or its Assessments list), then tap Add Qs.');
    const marks=k=>Math.round(plan[k].reduce((a,q)=>a+q.marks,0)*100)/100;
    const lines=keys.map(k=>k+': '+plan[k].map((q,i)=>'Q'+(i+1)+' '+q.marks+'m CLO'+q.clo).join(', '));
    if(!confirm('Course: '+(title()||'not shown')+'\n'+code()+'\n\n'+lines.join('\n')+'\n\nAdd these to this course? Existing questions are never changed.\n\nWAIT: screens change by themselves. Do not tap, scroll, go back, reload or switch apps. Act only when a message asks. Wait for Finished.'))return;
    if(kind==='planning'&&!await createMissing())return;
    const todo=(kind==='planning'?cards(keys).filter(c=>c.open):waiting(keys)).filter(c=>c.name);
    const ok=todo.length&&confirm('NOT FINALISED on the portal:\n\n'+todo.map(c=>c.name+': '+c.weight+' (your plan: '+marks(c.name)+' marks)').join('\n')
      +'\n\nFinalise them now? After this you cannot change their name, type or weightage.\n\nCancel = do not finalise; add questions only to the finalised ones.');
    s={plan,done:{},skipped:{},finalise:ok?todo.map(c=>c.name):[],course:title(),code:code(),current:''};write(s);
  }
  const nameOf=e=>{const first=(rowOf(e).innerText||'').split('\n').map(l=>l.trim()).find(Boolean)||'';
    return matchName(first.split('·')[0].trim(),keys)};
  const pending=n=>n&&!(n in s.done)&&!(n in s.skipped);
  const sameCourse=()=>{if(s.code&&code()&&code()!==s.code)throw new Error('This page is '+code()+', but the run was started for '+s.code+'.')};
  for(let round=0;round<=keys.length*3+3;round++){
    if(!read())return;
    const kind=await settle();
    if(!kind)throw new Error('Lost the Assessments page. Buttons here: '+buttons($('#portal-main'),/./).map(T).slice(0,12).join(' | '));
    await wait(800);
    sameCourse();
    if(kind==='question'){
      const name=await waitFor(()=>matchName(title(),keys),10);
      if(!name||(s.current&&name!==s.current))throw new Error('Opened "'+title()+'" but expected "'+s.current+'".');
      if(pending(name)){
        const r=await addq(plan,true);
        if(r.error&&!r.skip)throw new Error(name+': '+r.error+' ('+r.added+' added)');
        if(r.error)s.skipped[name]=r.error;else s.done[name]=r.added;
      }
      s.current='';write(s);
      const back=buttons($('#portal-main'),/^[\u2190\u2039<\s]*back(\s+to\s+.*)?$/i)[0];
      if(back)back.click();else history.back();
      if(!await waitFor(()=>page()&&page()!=='question',20))throw new Error('Could not go back after '+name+'.');
      continue;
    }
    if(kind==='planning'){
      const all=cards(keys);
      s.finalise=s.finalise.filter(n=>all.some(c=>c.name===n&&c.open));write(s);
      const name=s.finalise[0];
      if(name){
        const card=()=>cards(keys).find(c=>c.name===name);
        if(all.filter(c=>c.name===name).length>1)throw new Error('The portal has more than one "'+name+'". Finalise it yourself.');
        const first=buttons(card().el,/^finalise$/i)[0];
        if(!first)throw new Error('No Finalise button for '+name+'.');
        first.click();
        const yes=await waitFor(()=>{const ask=card()&&card().el.querySelector('.att-ask');
          return ask&&/^finalise this assessment\?/i.test(T(ask))&&buttons(ask,/^yes$/i)[0]},10);
        if(!yes)throw new Error('The "Finalise this assessment?" question did not appear for '+name+'.');
        yes.click();
        if(!await waitFor(()=>card()&&!card().open,30))throw new Error(name+' was not finalised. Check the message on the portal.');
        continue;
      }
      const next=all.find(c=>pending(c.name)&&c.link);
      if(!next)break;
      s.current=next.name;write(s);
      next.link.click();
      if(!await waitFor(()=>page()==='question'||page()==='list',20))throw new Error('The questions of '+s.current+' did not open.');
      continue;
    }
    const list=openers();
    const next=list.map(b=>[b,nameOf(b)]).find(([b,n])=>pending(n));
    if(!next){
      const link=s.finalise.length&&buttons($('#portal-main'),/^finalise in class planning$/i)[0];
      if(!link)break;
      s.current='';write(s);
      link.click();
      if(!await waitFor(()=>page()==='planning'||page()==='tab',20))throw new Error('Class Planning did not open.');
      continue;
    }
    if(list.filter(b=>nameOf(b)===next[1]).length>1)throw new Error('The portal has more than one "'+next[1]+'" assessment. Open one and tap Add Qs there.');
    s.current=next[1];write(s);
    next[0].click();
    if(!await waitFor(()=>page()==='question',20))throw new Error('The question page of '+s.current+' did not open.');
  }
  const missing=keys.filter(k=>!(k in s.done)&&!(k in s.skipped));
  end();
  alert('Finished.\n'+Object.entries(s.done).map(([k,n])=>k+': '+n+' added').join('\n')
    +Object.entries(s.skipped).map(([k,m])=>'\n'+k+': skipped. '+m).join('')
    +(missing.length?'\n\nNot done (not finalised, already confirmed, or not on the portal): '+missing.join(', '):'')
    +'\n\nCheck each assessment, then press Confirm questions yourself.');
}catch(e){end();alert('Stopped. '+e.message);}
finally{window.__rafiBusy=false;}
}
