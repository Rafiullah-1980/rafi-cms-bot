// Goes through every assessment from the Class Planning page. Its state is kept in sessionStorage,
// so it carries on after a page load. It only presses "Add questions" and Back; never Finalise, Confirm or Submit.
async function auto(P){
const KEY='rafiRun',wait=ms=>new Promise(r=>setTimeout(r,ms));
const T=e=>(e?e.textContent:'').replace(/\s+/g,' ').trim();
const read=()=>{try{const s=JSON.parse(sessionStorage.getItem(KEY)||'null');return s&&Date.now()-s.at<600000?s:null}catch(e){return null}};
const write=s=>{s.at=Date.now();sessionStorage.setItem(KEY,JSON.stringify(s))};
const end=()=>sessionStorage.removeItem(KEY);
const visible=e=>e.getClientRects().length>0;
const title=()=>{const h=document.querySelector('#portal-main h2');return h&&h.firstChild?h.firstChild.textContent.trim():''};
// an assessment is a tappable row: "Quiz · Viva / 10% · 2 questions · 10 marks / Draft"
const STATS=/\d(\.\d+)?\s*%\s*·\s*\d+\s*questions?\b/i;
const openers=()=>{const all=[...document.querySelectorAll('#portal-main *')].filter(e=>visible(e)&&STATS.test(e.textContent));
  return all.filter(e=>!all.some(x=>x!==e&&e.contains(x))).filter(e=>/\bdraft\b/i.test(rowOf(e).innerText||''))};
function rowOf(stats){let row=stats;
  for(let box=stats.parentElement;box&&box.id!=='portal-main';box=box.parentElement){
    if((box.textContent.match(new RegExp(STATS.source,'gi'))||[]).length>1)break;row=box}
  return row}
const onQuestions=p=>!!matchName(title(),Object.keys(p))||!!document.querySelector('#asp-seq, .asp-q');
const waitFor=async(f,seconds)=>{for(let i=0;i<seconds*4;i++){const v=f();if(v&&(!Array.isArray(v)||v.length))return v;await wait(250)}return null};
let s=read();
if(P){
  if(window.__rafiBusy||s){if(confirm('The bot is already working. Stop it?'))end();return}
}else if(!s)return;
if(window.__rafiBusy)return;
const plan=P||s.plan,keys=Object.keys(plan);
// started on one assessment's question page: do only that one
if(P&&onQuestions(plan))return addq(plan);
window.__rafiBusy=true;
try{
  if(!s){
    await waitFor(openers,6);
    const lines=keys.map(k=>k+': '+plan[k].map((q,i)=>'Q'+(i+1)+' '+q.marks+'m CLO'+q.clo).join(', '));
    if(!confirm('Course: '+(title()||'not shown')+'\n\n'+lines.join('\n')+'\n\nAdd these to this course? Existing questions are never changed.'))return;
    s={plan,done:{},course:title(),current:''};write(s);
  }
  const nameOf=e=>{const first=(rowOf(e).innerText||'').split('\n').map(l=>l.trim()).find(Boolean)||'';
    return matchName(first.split('·')[0].trim(),keys)};
  for(let round=0;round<=keys.length+1;round++){
    if(!read())return;
    await waitFor(()=>onQuestions(plan)||openers().length,15);
    if(onQuestions(plan)){
      const name=await waitFor(()=>matchName(title(),keys),10);
      if(!name||(s.current&&name!==s.current))throw new Error('Opened "'+title()+'" but expected "'+s.current+'".');
      await wait(800);
      const r=await addq(plan,true);
      if(r.error)throw new Error(name+': '+r.error+' ('+r.added+' added)');
      s.done[name]=r.added;s.current='';write(s);
      const back=[...document.querySelectorAll('#portal-main button, #portal-main a')].find(x=>visible(x)&&/^[\u2190\u2039<\s]*back(\s+to\s+.*)?$/i.test(T(x)));
      if(back)back.click();else history.back();
      if(!await waitFor(()=>!onQuestions(plan)&&openers().length,20))throw new Error('Could not return to the Assessments list after '+name+'.');
      await wait(800);
      continue;
    }
    const list=await waitFor(openers,10);
    if(!list)throw new Error('No assessment marked Draft found. Open the Assessments list of your course. Buttons on this page: '+[...document.querySelectorAll('#portal-main button')].filter(visible).map(T).filter(Boolean).slice(0,15).join(' | '));
    const next=list.map(b=>[b,nameOf(b)]).find(([b,n])=>n&&!(n in s.done));
    if(!next){
      if(list.some(b=>!nameOf(b))&&!Object.keys(s.done).length)throw new Error('The assessment names on the portal do not match your plan. Send a screenshot of this page. Added so far: '+JSON.stringify(s.done));
      break;
    }
    if(list.filter(b=>nameOf(b)===next[1]).length>1)throw new Error('The portal has more than one "'+next[1]+'" assessment. Number them the same way in your Excel, or open one and tap Add Qs there.');
    s.current=next[1];write(s);
    next[0].click();
    if(!await waitFor(()=>onQuestions(plan),20))throw new Error('The question page of '+s.current+' did not open.');
  }
  const missing=keys.filter(k=>!(k in s.done));
  end();
  alert('Finished.\n'+Object.entries(s.done).map(([k,n])=>k+': '+n+' added').join('\n')
    +(missing.length?'\n\nNot done (not listed as Draft: not finalised yet, or already confirmed): '+missing.join(', '):'')
    +'\n\nCheck each assessment, then press Confirm questions yourself.');
}catch(e){end();alert('Stopped. '+e.message);}
finally{window.__rafiBusy=false;}
}
