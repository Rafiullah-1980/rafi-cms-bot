// "CMS Auto": acts on the CMS screen that is open.
//  * Class Planning form in the Planning state: presses "Operational" after one confirmation.
//  * Class Result form: loads assessments, opens the Result Submission wizard, downloads the template,
//    fills it from the saved marks, attaches it and presses Validate.
// It never presses Upload, Submit for Grading or Reset to Draft, and never ticks "Want to submit the Result".
// Needs core.js (window.Core) and matchName from addq.js.
async function cms(marksText){
if(window.__cmsRunning){alert('CMS Auto is still working.');return}
window.__cmsRunning=true;
let planData=null;
const cut=String(marksText||'').split('\u0001PLAN');
marksText=cut[0];
try{planData=JSON.parse(cut[1]||'null')}catch(e){}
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
  else if(planData&&planData.length&&state()!=='Operational'&&all('.o_notebook .nav-link').some(a=>T(a)==='Assessments')
    &&confirm('Add assessments and questions from your Excel to this class?\n\n'+course()+'\n\n'
      +planData.map(a=>a.name+': '+a.questions.length+' question(s), '+a.weightage+' marks').join('\n')
      +'\n\nCancel = only check for Operational.\n\nWAIT: screens change by themselves. Do not tap, scroll, go back, reload or switch apps. Act only when a message asks. Wait for "All assessments were processed".'))await cmsPlanner(planData);
  else{
    const button=all('.o_statusbar_buttons button').filter(visible).find(b=>T(b)==='Operational');
    if(button&&state()==='Planning')await operational(button);
    else if(state()==='Operational')alert('This class is already Operational. For marks, open it in Exams: Class Result and Grading.');
    else alert('Open one of these, then tap CMS Auto:\n\n1. A class in Class Planning that is in the Planning state (to make it Operational).\n2. A class in Exams: Class Result and Grading (to fill and validate marks).');
  }
}catch(e){alert('Stopped. '+e.message)}
finally{window.__cmsRunning=false}
}

// Question filling on the old CMS (from v0.6).
async function cmsPlanner(DATA){

const sleep = ms => new Promise(r => setTimeout(r, ms));
const visible = e => !!(e && e.getClientRects().length);
const norm = s => (s || '').replace(/\s+/g, ' ').trim();
const fail = msg => { alert(msg); throw new Error(msg); };
const dialog = () => Array.from(document.querySelectorAll('.modal.show, .modal.d-block, .modal.in')).filter(visible).pop();
const scopeNow = () => dialog() || Array.from(document.querySelectorAll('.tab-pane.active')).filter(visible).pop()
    || document.querySelector('.o_form_view') || document;
const headers = table => Array.from(table.querySelectorAll('thead th'))
    .map(th => norm((th.getAttribute('data-name') || th.getAttribute('name') || '') + ' ' + th.innerText));
function column(table, include, exclude) {
    const hits = headers(table).map((h, i) => [h, i])
        .filter(([h]) => include.test(h) && !(exclude && exclude.test(h)));
    if (hits.length !== 1) fail('Cannot identify column ' + include + '. Headers: ' + headers(table).join(' | '));
    return hits[0][1];
}
function setValue(el, value) {
    el.focus();
    el.value = value;
    el.dispatchEvent(new Event('input', { bubbles: true }));
    el.dispatchEvent(new Event('change', { bubbles: true }));
}
function byHand(value) {
    return new Promise(done => {
        const btn = document.createElement('button');
        btn.textContent = 'Choose "' + value + '" by hand, then tap HERE';
        btn.style.cssText = 'position:fixed;bottom:10px;left:10px;right:10px;z-index:99999;padding:18px;background:#ffd400;color:#000;font-size:18px';
        ['mousedown', 'mouseup', 'touchstart', 'touchend'].forEach(t => btn.addEventListener(t, e => e.stopPropagation()));
        btn.addEventListener('click', e => { e.stopPropagation(); btn.remove(); done(); });
        document.body.appendChild(btn);
    });
}
async function fill(row, index, value) {
    let cell;
    for (let t = 0; t < 16; t++) {
        if (!row.isConnected) row = document.querySelector('tr.o_selected_row') || row;
        cell = row.cells[index];
        if (cell.querySelector('select, input:not([type="checkbox"]), textarea')) break;
        if (t % 4 === 0) (cell.querySelector('.o_field_widget') || cell).click();
        await sleep(500);
    }
    const sel = cell.querySelector('select');
    if (sel) {
        const opt = Array.from(sel.options).find(o => norm(o.text) === String(value));
        if (!opt) fail('No option "' + value + '" in list');
        setValue(sel, opt.value);
    } else {
        const inp = cell.querySelector('input:not([type="checkbox"]), textarea');
        if (!inp) {
            prompt('No input box. Copy ALL this text and send it:', norm([
                'headers: ' + headers(row.closest('table')).join(' | '),
                'row: ' + row.className + ' attached=' + row.isConnected,
                'dialog=' + !!dialog(),
                'cell ' + (index + 1) + ': ' + cell.outerHTML.slice(0, 500)].join(' ## ')));
            throw new Error('No input box');
        }
        const dropdown = inp.closest('.o_field_many2one, .o_field_many2x_selection, .o-autocomplete, .o_input_dropdown');
        setValue(inp, value);
        if (dropdown) {
            inp.click();
            setValue(inp, value);
            await sleep(900);
            const read = () => Array.from(document.querySelectorAll(
                '.ui-autocomplete .ui-menu-item, .ui-autocomplete li, .o-autocomplete--dropdown-item')).filter(visible)
                .filter((e, i, all) => !all.some(x => x !== e && e.contains(x)))
                .filter(e => norm(e.innerText) && !/^(search more|create|start typing|loading)/i.test(norm(e.innerText)));
            const wait = async () => { for (let t = 0; t < 12 && !read().length; t++) await sleep(500); return read(); };
            const want = String(value).toLowerCase();
            const match = list => list.filter(e => norm(e.innerText).toLowerCase() === want);
            let list = await wait(), hits = match(list);
            if (hits.length !== 1) {
                setValue(inp, '');
                inp.click();
                list = await wait();
                hits = match(list);
            }
            if (hits.length !== 1 && list.length) {
                const n = Number(prompt('Enter the number for "' + value + '":\n'
                    + list.map((e, i) => (i + 1) + '. ' + norm(e.innerText)).join('\n')));
                if (list[n - 1]) hits = [list[n - 1]];
            }
            if (hits.length === 1) hits[0].click();
            else await byHand(value);
        }
    }
    await sleep(300);
}
function addedAlready(text) {
    const link = Array.from(scopeNow().querySelectorAll('a'))
        .find(a => visible(a) && a.innerText.includes('Add a line'));
    if (!link) fail('"Add a line" not visible. Open the list in Edit mode first.');
    return Array.from(link.closest('table').querySelectorAll('tr.o_data_row td'))
        .some(td => norm(td.innerText) === text);
}
async function newRow() {
    const scope = scopeNow();
    const link = Array.from(scope.querySelectorAll('a')).find(a => visible(a) && a.innerText.includes('Add a line'));
    if (!link) fail('"Add a line" not visible. Open the list in Edit mode first.');
    link.click();
    for (let t = 0; t < 16; t++) {
        await sleep(500);
        if (scope.querySelector('tr.o_selected_row')) break;
    }
    const row = scope.querySelector('tr.o_selected_row') || Array.from(scope.querySelectorAll('tr.o_data_row')).pop();
    return { row, table: row.closest('table') };
}

const num = s => Number(String(s).replace(/\D/g, '') || NaN);
const addLink = () => Array.from(document.querySelectorAll('a'))
    .filter(a => visible(a) && !a.closest('.modal') && /add a line|add an item/i.test(a.innerText)).pop();
const exists = n => {
    const link = addLink();
    return !!link && Array.from(link.closest('table').querySelectorAll('tr.o_data_row'))
        .some(r => Array.from(r.cells).some(c => /^(q(uestion)?\s*)?0*\d+$/i.test(norm(c.innerText)) && num(c.innerText) === n
            && c === Array.from(r.cells).find(x => norm(x.innerText))));
};
function field(dlg, re) {
    const label = Array.from(dlg.querySelectorAll('label')).find(l => re.test(norm(l.innerText)));
    if (!label) return null;
    let el = label.htmlFor ? document.getElementById(label.htmlFor) : null;
    if (!el) el = (label.closest('td') || label).nextElementSibling;
    if (!el) return null;
    const pick = 'select, input:not([type="checkbox"]), textarea';
    return el.matches(pick) ? el : el.querySelector(pick);
}
async function choose(el, n) {
    if (!el) return false;
    if (el.tagName === 'SELECT') {
        const hits = Array.from(el.options).filter(o => num(o.text) === n);
        if (hits.length !== 1) return false;
        setValue(el, hits[0].value);
        return true;
    }
    el.click();
    let items = [];
    for (let t = 0; t < 10 && !items.length; t++) {
        await sleep(500);
        items = Array.from(document.querySelectorAll('.ui-autocomplete li, .o-autocomplete--dropdown-item'))
            .filter(e => visible(e) && num(norm(e.innerText).split(/[\s:.]/)[0]) === n);
    }
    if (items.length !== 1) return false;
    (items[0].querySelector('a, .ui-menu-item-wrapper') || items[0]).click();
    return true;
}

const buttons = re => Array.from(document.querySelectorAll('button, a.btn'))
    .filter(b => visible(b) && !b.closest('tr') && re.test(norm(b.innerText))).pop();
const crumbs = () => Array.from(document.querySelectorAll('.breadcrumb li, .breadcrumb-item')).filter(visible);
const lastCrumb = () => norm((crumbs().pop() || {}).innerText);
async function until(test, seconds) {
    for (let t = 0; t < seconds * 2; t++) { if (test()) return true; await sleep(500); }
    return false;
}
async function editMode() {
    for (let t = 0; t < 30 && !addLink(); t++) {
        const b = Array.from(document.querySelectorAll('.o_form_button_edit')).filter(visible).pop() || buttons(/^edit$/i);
        if (b && t % 6 === 0) b.click();
        await sleep(500);
    }
}
async function save() {
    const b = buttons(/^save$/i);
    if (!b) return;
    b.click();
    if (!await until(() => !buttons(/^save$/i), 20)) fail('Save did not finish. Check the page for a message.');
    await sleep(1500);
}
async function openTab() {
    const tab = Array.from(document.querySelectorAll('.nav-link, .nav-tabs a'))
        .find(a => visible(a) && norm(a.innerText) === 'Assessments');
    if (tab) { tab.click(); await sleep(1500); }
}
function planRow(name) {
    return Array.from(document.querySelectorAll('table'))
        .filter(t => visible(t) && headers(t).some(h => /state/i.test(h)))
        .flatMap(t => Array.from(t.querySelectorAll('tbody tr')))
        .find(r => Array.from(r.cells).some(c => norm(c.innerText) === name));
}
// Course Contents decides the CLO, so try topics until the portal shows the right one.
const known = window.__cloMap = window.__cloMap || {};   // topic text -> {clo, term}
const ITEMS = '.ui-autocomplete li, .o-autocomplete--dropdown-item';
const contentBox = dlg => dlg.querySelector('[name="course_content_id"] input, input[name="course_content_id"]');
const cloText = dlg => norm((dlg.querySelector('[name="course_learning_outcome_id"]') || {}).innerText);
const cloNo = text => { const m = text.match(/CLO\s*-?\s*0*(\d+)/i); return m ? Number(m[1]) : 0; };
async function search(el, term) {
    el.blur();
    await sleep(300);
    el.focus();
    el.click();
    el.value = term;
    const jq = window.jQuery || window.$;
    if (jq && jq(el).data('ui-autocomplete')) jq(el).autocomplete('search', term);
    else ['input', 'keydown', 'keyup'].forEach(t => el.dispatchEvent(new Event(t, { bubbles: true })));
    await sleep(1200);
    let items = [];
    for (let t = 0; t < 10 && !items.length; t++) {
        items = Array.from(document.querySelectorAll(ITEMS)).filter(e => visible(e) && norm(e.innerText)
            && !/^(create|search more|start typing|loading|no records)/i.test(norm(e.innerText)));
        if (!items.length) await sleep(400);
    }
    return items;
}
async function pick(dlg, name, term) {
    const el = contentBox(dlg);
    const hit = (await search(el, term)).find(e => norm(e.innerText) === name);
    if (!hit) return false;
    const before = cloText(dlg);
    (hit.querySelector('a, .ui-menu-item-wrapper') || hit).click();
    // wait for the CLO to refresh: up to 4 s for a change, then a short settle
    for (let t = 0; t < 8 && cloText(dlg) === before; t++) await sleep(500);
    await sleep(800);
    known[name] = { clo: cloNo(cloText(dlg)), term };
    return true;
}
async function chooseTopic(dlg, want, n, topic) {
    if (cloNo(cloText(dlg)) === want) return true;
    const el = contentBox(dlg);
    if (!el) return false;
    const good = Object.keys(known).filter(k => known[k].clo === want);
    if (good.length) {
        const name = good[(n - 1) % good.length];
        if (await pick(dlg, name, known[name].term) && cloNo(cloText(dlg)) === want) return true;
    }
    // the dropdown shows only a few topics at a time, so search week by week as well
    const terms = [topic, ''];
    for (let w = 1; w <= 16; w++) {
        const two = String(w).padStart(2, '0');
        terms.push('Week ' + two, 'Week' + two, 'Week ' + w);
    }
    for (const term of terms) {
        const names = (await search(el, term)).map(e => norm(e.innerText));
        for (const name of names) {
            if (name in known) continue;
            if (await pick(dlg, name, term) && cloNo(cloText(dlg)) === want) return true;
        }
    }
    return false;
}
const seenList = () => Object.entries(known).map(([k, v]) => k.slice(0, 25) + ' = CLO' + v.clo).join('\n') || 'none';

function rowOf(n) {
    const link = addLink();
    return link && Array.from(link.closest('table').querySelectorAll('tr.o_data_row')).find(r => {
        const first = Array.from(r.cells).find(x => norm(x.innerText));
        return first && /^(q(uestion)?\s*)?0*\d+$/i.test(norm(first.innerText)) && num(first.innerText) === n;
    });
}
async function questions(item) {
    await editMode();
    if (!addLink()) fail('This assessment cannot be edited ("Add a line" not shown). If it is finalized, send a screenshot.');
    const wrong = [];
    for (const q of item.questions) {
        const n = num(q.question), want = num(q.clo);
        const row = rowOf(n);
        if (row) Array.from(row.cells).find(x => norm(x.innerText)).click();
        else addLink().click();
        await until(() => dialog(), 10);
        await sleep(1500);
        const dlg = dialog();
        if (!dlg) fail('The question popup did not open for ' + q.question + '.');
        const todo = [];
        const current = field(dlg, /marks/i);
        if (row && cloNo(cloText(dlg)) === want && current && Number(current.value) === q.marks) {   // saved and already correct
            const shut = Array.from(dlg.querySelectorAll('button, .close')).find(b => visible(b) && /^(discard|close|cancel|\u00d7)$/i.test(norm(b.innerText)));
            if (shut) shut.click(); else await byHand('close this popup');
            await until(() => !dialog(), 15);
            continue;
        }
        if (!row) {
            if (!await choose(field(dlg, /sequence/i), n)) todo.push('Question Sequence = ' + n);
            await sleep(500);
            const marks = field(dlg, /marks/i);
            if (marks) setValue(marks, q.marks); else todo.push('Question Marks = ' + q.marks);
            const editor = dlg.querySelector('.note-editable');
            if (editor && !norm(editor.innerText)) {
                editor.focus();
                document.execCommand('insertText', false, q.text || 'Question ' + n);
                editor.dispatchEvent(new Event('keyup', { bubbles: true }));
                editor.blur();
            }
        }
        if (row && (!current || Number(current.value) !== q.marks)) {
            if (current) setValue(current, q.marks); else todo.push('Question Marks = ' + q.marks);
        }
        if (!await chooseTopic(dlg, want, n, q.topic)) {
            wrong.push(q.question);
            todo.push('No topic found with ' + q.clo + '. Topics tried:\n' + seenList());
        }
        const nature = dlg.querySelector('select[name="question_nature"]');
        if (nature && (!nature.value || nature.value === 'false')) todo.push('Nature');
        const close = Array.from(dlg.querySelectorAll('button')).find(b => visible(b) && /^save( & close)?$/i.test(norm(b.innerText)));
        const info = item.name + ' ' + q.question + ': marks ' + q.marks + ', ' + q.clo
            + '\nTopic: ' + ((contentBox(dlg) || {}).value || 'not shown');
        if (!todo.length && close && confirm(info + '\n\nDoes this topic match the question? OK saves. Cancel lets you change it.')) close.click();
        else alert(info + (todo.length ? '\nSet by hand: ' + todo.join('; ') : '') + '\nCorrect it, then tap Save & Close.');
        for (let t = 0; t < 20 && dialog(); t++) await sleep(700);
        while (dialog()) await sleep(700);
        await sleep(1500);
        if (!rowOf(n)) fail(item.name + ' ' + q.question + ' is not in the list. Stopped.');
    }
    await save();
    return wrong;
}

await openTab();
if (buttons(/^save$/i)) fail('Reload the page first, then run again.');
if (planRow('Sessional')) fail('Delete the Sessional line and Save first. Quiz and Assignment replace it.');
if (DATA.some(a => !planRow(a.name))) {
    await editMode();
    await openTab();
    for (const item of DATA) {
        if (addedAlready(item.name)) continue;
        const { row, table } = await newRow();
        await fill(row, column(table, /type/i), item.type);
        await fill(row, column(table, /name|title/i, /type/i), item.name);
        if (headers(table).some(h => /sequence/i.test(h))) await fill(row, column(table, /sequence/i), item.seq);
        await fill(row, column(table, /weight/i), item.weightage);
    }
    await save();
}
const unsolved = [];
for (const item of DATA) {
    await openTab();
    const row = planRow(item.name);
    if (!row) fail(item.name + ' line not found.');
    const rowButton = re => Array.from((planRow(item.name) || row).querySelectorAll('button, a.btn'))
        .find(x => visible(x) && re.test(norm(x.innerText)));
    if (!rowButton(/^edit$/i)) {
        const fin = rowButton(/^set finali[sz]e$/i);
        if (!fin) fail(item.name + ': no Set Finalize or Edit button. Send a screenshot.');
        const line = planRow(item.name);
        const weight = parseFloat(line.cells[column(line.closest('table'), /weight/i)].innerText);
        if (weight !== item.weightage) fail(item.name + ': weightage is ' + weight + ', expected ' + item.weightage + '. Not finalized.');
        if (!confirm('Set Finalize "' + item.name + '" (weightage ' + weight + ')?')) fail('Stopped. ' + item.name + ' was not finalized.');
        fin.click();
        await sleep(2500);
        if (dialog()) {
            const all = Array.from(dialog().querySelectorAll('button')).filter(visible);
            const ok = all.find(x => /^(ok|yes|confirm)$/i.test(norm(x.innerText)));
            if (!ok || !all.some(x => /^(cancel|no)$/i.test(norm(x.innerText))))
                fail(item.name + ' not finalized. CMS says: ' + norm(dialog().innerText));
            ok.click();
        }
        if (!await until(() => rowButton(/^edit$/i), 15)) fail(item.name + ': Edit button did not appear.');
    }
    rowButton(/^edit$/i).click();
    if (!await until(() => lastCrumb().includes(item.name), 8)) {
        await byHand('open ' + item.name);
        if (!lastCrumb().includes(item.name)) fail(item.name + ' page is not open. Stopped.');
    }
    await sleep(1500);
    unsolved.push(...(await questions(item)).map(q => item.name + ' ' + q));
    const back = crumbs().slice(-2)[0];
    (back.querySelector('a') || back).click();
    await sleep(3000);
}
await openTab();
alert((unsolved.length ? 'CLO still needs checking: ' + unsolved.join(', ') + '. ' : '') + 'All assessments were processed. Check the marks and weightage, then tap Finalized Planning yourself.');
}
