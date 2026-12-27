// "CMS Auto": acts on the CMS screen that is open.
//  * Class Planning form in the Planning state: presses "Operational" after one confirmation.
//  * Class Result form: loads assessments, opens the Result Submission wizard, downloads the template,
//    fills it from the saved marks, attaches it and presses Validate.
// It never presses Upload, Submit for Grading or Reset to Draft, and never ticks "Want to submit the Result".
// Needs core.js (window.Core) and matchName from addq.js.
async function cms(marksText){
if(window.__cmsRunning){alert('CMS Auto is still working.');return}
window.__cmsRunning=true;
const wait=ms=>new Promise(r=>setTimeout(r,ms));
const T=e=>(e?e.textContent:'').replace(/\s+/g,' ').trim();
const visible=e=>!!e&&e.getClientRects().length>0;
const all=(s,root)=>[...(root||document).querySelectorAll(s)];
const one=(s,root)=>all(s,root).find(visible);
const stop=m=>{throw new Error(m)};
const until=async(f,seconds,m)=>{for(let i=0;i<seconds*4;i++){const v=f();if(v)return v;await wait(250)}if(m)stop(m);return null};
const dialog=()=>all('.modal.show, .modal.in').filter(visible).pop();
const state=()=>T(one('.o_statusbar_status[name=state] button[aria-checked="true"]'));
const course=()=>T(one('.o_form_view [name=class_id]'))||T(one('.breadcrumb-item.active'));
// rows of an Odoo list as {heading: text}
const table=name=>{const box=document.querySelector('[name="'+name+'"] table');if(!box)return [];
  const heads=all('thead th',box).map(T);
  return all('tbody tr.o_data_row',box).map(tr=>Object.fromEntries([...tr.cells].map((td,i)=>[heads[i],T(td)])))};

async function operational(button){
  const tab=all('.o_notebook .nav-link').find(a=>T(a)==='Assessments');
  if(tab){tab.click();await until(()=>table('assessment_planning').length,8)}
  const rows=table('assessment_planning');
  if(!rows.length)stop('I cannot see any assessment in the Assessments tab of this course, so I have not pressed Operational.');
  const open=rows.filter(r=>!/^confirmed$/i.test(r['State']||''));
  if(open.length)stop('Not pressed. These assessments are not Confirmed yet:\n'+open.map(r=>r['Assessment Name']+': '+(r['State']||'no state')).join('\n'));
  if(!confirm('Make this class Operational?\n\n'+course()+'\n\n'+rows.map(r=>r['Assessment Name']+' '+r['Weightage(%)']+'% ('+r['State']+')').join('\n')
    +'\n\nThe bot cannot undo this.'))return;
  button.click();
  const after=await until(()=>dialog()?'dialog':state()==='Operational'?'done':null,30);
  alert(after==='done'?'The class is now Operational.':after==='dialog'?'The CMS is asking something. Read it and answer it yourself.'
    :'The state did not change. Check the screen for a message.');
}

// which marks to upload: only CMS assessments that are not submitted yet and have real marks in your sheet
function choose(rows,csv){
  const head=csv[0],part=h=>{const m=String(h).match(/^(.*?)\s+(Q\s*\d+)\b/i);return m?{name:m[1].trim(),q:m[2]}:null};
  const mine=[...new Set(head.map(part).filter(Boolean).map(p=>p.name))];
  const wanted=[],left=[],used=new Set(),newHead=[...head];
  for(const row of rows){
    const name=row['Class Assessment'],status=row['Result Status']||'';
    const key=matchName(name,mine);
    if(key)used.add(key);
    if(!/^not submitted$/i.test(status)){left.push(name+': CMS says "'+status+'"');continue}
    if(!key){left.push(name+': not in your sheet');continue}
    const at=head.map((h,i)=>part(h)&&part(h).name===key?i:-1).filter(i=>i>=0);
    if(!csv.slice(1).some(r=>at.some(i=>Number(r[i])>0))){left.push(name+': all zero or blank in your sheet (exam not held?)');continue}
    at.forEach(i=>newHead[i]=name+' '+part(head[i]).q);
    wanted.push({name,count:at.length});
  }
  for(const n of mine)if(!used.has(n))left.push('"'+n+'" in your sheet matches no CMS assessment');
  const quote=v=>/[",\n]/.test(v)?'"'+String(v).replace(/"/g,'""')+'"':v;
  return {wanted,left,csv:[newHead,...csv.slice(1)].map(r=>r.map(quote).join(',')).join('\n')};
}

// The template may also hold assessments that were left out: their cells stay exactly as downloaded.
function keepOthers(t,csvText,names){
  const rows=Core.parseCsv(csvText),low=names.map(n=>n.toLowerCase());
  const others=t.cols.map((c,j)=>low.includes(c.assessment.toLowerCase())?-1:j).filter(j=>j>=0);
  if(!others.length)return {text:csvText,kept:[]};
  const roll=r=>(String(r).trim().match(/^\d+/)||[''])[0].replace(/^0+/,'');
  const byRoll=new Map(t.students.map(s=>[roll(s.reg),s]));
  const keep=rows[0].map((h,i)=>i).filter(i=>!others.some(j=>rows[0][i].toLowerCase().startsWith(t.cols[j].assessment.toLowerCase()+' q')));
  const out=rows.map((r,n)=>keep.map(i=>r[i]||'').concat(others.map(j=>{
    if(!n)return t.cols[j].assessment+' '+t.cols[j].question;
    const s=byRoll.get(roll(r[0]));return s?s.marks[j]:0})));
  const quote=v=>/[",\n]/.test(v)?'"'+String(v).replace(/"/g,'""')+'"':v;
  return {text:out.map(r=>r.map(quote).join(',')).join('\n'),kept:[...new Set(others.map(j=>t.cols[j].assessment))]};
}

const tags=m=>all('[name=result_assessments] .badge',m).filter(visible);
const tagName=b=>T(b.querySelector('.o_badge_text')||b).replace(/\s*[×✖x]$/,'').trim();
async function setTags(m,names){
  const same=(a,b)=>a.toLowerCase()===b.toLowerCase();
  for(let n=0;n<10;n++){
    const extra=tags(m()).find(b=>!names.some(x=>same(x,tagName(b))));
    if(!extra)break;
    const x=extra.querySelector('.o_delete, .fa-times, .fa-remove, a');
    if(!x)break;
    x.click();await wait(700);
  }
  for(const name of names){
    if(tags(m()).some(b=>same(tagName(b),name)))continue;
    const input=one('[name=result_assessments] input',m());
    if(!input)break;
    input.focus();input.click();input.value=name;
    input.dispatchEvent(new Event('input',{bubbles:true}));
    input.dispatchEvent(new KeyboardEvent('keydown',{bubbles:true,key:'a'}));
    const item=await until(()=>all('.ui-autocomplete li a').filter(visible).find(a=>same(T(a),name)),8);
    if(!item)break;
    item.click();
    await until(()=>tags(m()).some(b=>same(tagName(b),name)),8);
  }
  const have=tags(m()).map(tagName);
  if(have.length!==names.length||!names.every(n=>have.some(h=>same(h,n))))
    stop('I could not set the assessments. In the wizard, leave exactly these: '+names.join(', ')+'. Then tap CMS Auto again.');
}

async function templateBytes(button){
  const isXls=async blob=>{const b=new Uint8Array(await blob.arrayBuffer());return b.length>512&&b[0]===0xD0&&b[1]===0xCF?b:null};
  const found=[];
  const original=URL.createObjectURL;
  URL.createObjectURL=function(b){if(b instanceof Blob)found.push(b);return original.apply(URL,arguments)};
  // the app calls this when the CMS starts a download
  window.__rafiDownload=async url=>{if(!/^(blob:|https:\/\/cms\.iiu\.edu\.pk\/)/.test(url))return;
    try{found.push(await(await fetch(url,{credentials:'include'})).blob())}catch(e){}};
  try{
    button.click();
    for(let i=0;i<120;i++){
      while(found.length){const b=await isXls(found.shift());if(b)return b}
      await wait(250);
    }
    stop('I could not read the downloaded template. If it is in the phone\'s Downloads: open Bot, B. Result, choose it, tap Save filled template, then use "Upload your file" and Validate in this wizard.');
  }finally{URL.createObjectURL=original;delete window.__rafiDownload}
}

async function result(){
  const now=state();
  if(now&&!/^(draft|result submission in progress)$/i.test(now))stop('This result is "'+now+'". Nothing was changed.');
  const csv=Core.parseCsv(marksText||'');
  if(csv.length<2)stop('No student marks are saved. Open Bot, choose your rough Excel (Send to Gemini), or choose your marks file under B. Result.');
  let rows=table('assessments_results_ids');
  if(!rows.length){
    const load=one('button[name=set_load_assessments]');
    if(!load||!confirm('No assessments are listed for\n'+course()+'\n\nPress "Load Assessments"?'))return;
    load.click();
    await until(()=>table('assessments_results_ids').length,40,'The assessments did not load. Check the message on the CMS.');
    await wait(1000);
    rows=table('assessments_results_ids');
  }
  const pick=choose(rows,csv),names=pick.wanted.map(w=>w.name);
  if(!names.length)stop('Nothing to upload.\n'+pick.left.join('\n'));
  if(!confirm('Course: '+course()+'\n\nFill and validate marks for:\n'+pick.wanted.map(w=>w.name+' ('+w.count+' question(s))').join('\n')
    +(pick.left.length?'\n\nLeft out:\n'+pick.left.join('\n'):'')
    +'\n\nThe bot will not press Upload or Submit.'))return;
  const box=()=>{const d=dialog();return d&&d.querySelector('[name=result_assessments]')?d:null};
  if(!box()){
    const open=all('button').filter(visible).find(b=>T(b)==='Result Submission wizard');
    if(!open)stop('No "Result Submission wizard" button on this screen.');
    open.click();
    await until(box,30,'The wizard did not open.');
    await wait(1200);
  }
  const m=()=>box()||stop('The wizard was closed. Tap CMS Auto again.');
  await setTags(m,names);
  const excel=m().querySelector('[name=result_submission_type] input[id$="_excel"]');
  if(!excel)stop('No "Excel Import" choice in the wizard.');
  if(!excel.checked){excel.click();await wait(1000)}
  const ticks=()=>all('input[type=checkbox]',m()).filter(c=>!c.closest('[name=error_log]'));
  const untick=async()=>{
    if(!ticks().length)stop('I cannot find the "Want to submit the Result" box, so I stopped.');
    for(const c of ticks())if(c.checked){c.click();await wait(700)}
    if(ticks().some(c=>c.checked))stop('Untick "Want to submit the Result" yourself. I stopped.')};
  await untick();
  const download=await until(()=>one('button[name=download_template]',m()),10,'No template download link in the wizard.');
  const bytes=await templateBytes(download);
  const t=Core.readTemplate(bytes),merged=keepOthers(t,pick.csv,names),r=Core.check(t,merged.text);
  if(r.errors.length)stop('Your marks and the template do not agree. Nothing was uploaded.\n\n'+r.errors.slice(0,15).join('\n')
    +(r.errors.length>15?'\n... and '+(r.errors.length-15)+' more':''));
  const zero=[...new Set(t.cols.map(c=>c.assessment))].filter(a=>!merged.kept.includes(a)).filter(a=>r.marks.every(row=>t.cols.every((c,j)=>c.assessment!==a||row[j]===0)));
  if(zero.length)stop('The template would upload zero for every student in: '+zero.join(', ')+'. Nothing was attached.');
  let changed=0;
  t.students.forEach((s,i)=>s.marks.forEach((old,j)=>{if(old>0&&Math.abs(old-r.marks[i][j])>0.001)changed++}));
  const warnings=r.warnings.filter(w=>!merged.kept.some(a=>w.startsWith(a+' is zero')))
    .concat(merged.kept.length?[merged.kept.join(', ')+': also in the template, left exactly as downloaded.']:[])
    .concat(changed?[changed+' mark(s) already on the CMS differ from your sheet and would be replaced.']:[]);
  await until(box,30,'The wizard was closed after the download. Tap CMS Auto again.');
  await untick();
  if(!confirm(t.title+'\n'+t.students.length+' students, no errors.'+(warnings.length?'\n\n'+warnings.join('\n'):'')+'\n\nAttach the filled template and Validate?'))return;
  const input=await until(()=>m().querySelector('[name=result_attachment] input[type=file]')||m().querySelector('input[type=file]'),10,
    'No file box in the wizard. Use Bot, B. Result to save the filled file and upload it yourself.');
  const file=course().replace(/[^A-Za-z0-9]+/g,'_').replace(/^_|_$/g,'')+'_filled.xls';
  const data=new DataTransfer();
  data.items.add(new File([Core.fill(t,r.marks)],file,{type:'application/vnd.ms-excel'}));
  input.files=data.files;
  input.dispatchEvent(new Event('change',{bubbles:true}));
  await until(()=>{const f=m().querySelector('[name=result_attachment]');return f&&(T(f).includes('.xls')||all('input',f).some(x=>x.type==='text'&&/\.xls/i.test(x.value)))},20,
    'The CMS did not take the file.');
  await wait(1500);
  await untick();
  const validate=one('button[name=validate_result_submission]',m());
  if(!validate)stop('The file is attached but there is no Validate button.');
  validate.click();
  const errors=()=>all('[name=error_log] tbody tr',m()).map(T).filter(Boolean);
  const message=()=>all('[name=message]',m()).map(T).filter(Boolean).join(' ');
  await until(()=>message()||errors().length,60,'No answer to Validate yet. Check the wizard.');
  await wait(800);
  if(errors().length)stop('The CMS reports errors:\n'+errors().slice(0,12).join('\n'));
  alert('CMS says: '+message()+'\n\nThe bot stops here. Check a few students, then press Upload yourself. A confirmed result cannot be undone.');
}

try{
  if(one('button[name=set_load_assessments]')||(dialog()&&dialog().querySelector('[name=result_assessments]')))await result();
  else{
    const button=all('.o_statusbar_buttons button').filter(visible).find(b=>T(b)==='Operational');
    if(button&&state()==='Planning')await operational(button);
    else if(state()==='Operational')alert('This class is already Operational. For marks, open it in Exams: Class Result and Grading.');
    else alert('Open one of these, then tap CMS Auto:\n\n1. A class in Class Planning that is in the Planning state (to make it Operational).\n2. A class in Exams: Class Result and Grading (to fill and validate marks).');
  }
}catch(e){alert('Stopped. '+e.message)}
finally{window.__cmsRunning=false}
}
