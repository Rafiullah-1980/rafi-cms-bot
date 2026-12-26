// ==UserScript==
// @name         Rafi CMS Bot: add questions
// @namespace    https://github.com/Rafiullah-1980/rafi-cms-bot
// @version      1.0
// @description  Adds assessment questions on the IIUI faculty portal from your Excel Plan sheet. Never presses Confirm or Submit.
// @author       Dr Rafiullah (drrafiullahtajazai@gmail.com)
// @match        https://faculty.iiu.edu.pk/*
// @updateURL    https://raw.githubusercontent.com/Rafiullah-1980/rafi-cms-bot/main/rafi-addq.user.js
// @downloadURL  https://raw.githubusercontent.com/Rafiullah-1980/rafi-cms-bot/main/rafi-addq.user.js
// @grant        none
// @noframes
// ==/UserScript==
(function () {
'use strict';
const lib = {};
(function () {
// Reads a teacher's .xlsx and turns its Plan sheet into planning data. Nothing is course specific.
(function (root) {
  'use strict';
  const unx = s => s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'")
    .replace(/&#(\d+);/g, (m, n) => String.fromCodePoint(n)).replace(/&amp;/g, '&');
  const texts = x => unx((x.match(/<t(?: [^>]*)?>[^<]*<\/t>/g) || []).map(t => t.replace(/<[^>]+>/g, '')).join(''));
  const attr = (tag, name) => { const m = tag.match(new RegExp(' ' + name + '="([^"]*)"')); return m ? unx(m[1]) : ''; };

  async function unzip(b) {
    const v = new DataView(b.buffer, b.byteOffset, b.byteLength), dec = new TextDecoder(), files = {};
    let e = b.length - 22;
    while (e >= 0 && v.getUint32(e, true) !== 0x06054b50) e--;
    if (e < 0) throw new Error('This is not an .xlsx file.');
    let p = v.getUint32(e + 16, true);
    for (let n = v.getUint16(e + 10, true); n > 0; n--) {
      const method = v.getUint16(p + 10, true), size = v.getUint32(p + 20, true), nl = v.getUint16(p + 28, true);
      const local = v.getUint32(p + 42, true), name = dec.decode(b.subarray(p + 46, p + 46 + nl));
      const start = local + 30 + v.getUint16(local + 26, true) + v.getUint16(local + 28, true);
      let data = b.subarray(start, start + size);
      if (name.endsWith('.xml') || name.endsWith('.rels')) {
        if (method === 8) data = new Uint8Array(await new Response(new Blob([data]).stream()
          .pipeThrough(new DecompressionStream('deflate-raw'))).arrayBuffer());
        files[name] = dec.decode(data);
      }
      p += 46 + nl + v.getUint16(p + 30, true) + v.getUint16(p + 32, true);
    }
    return files;
  }

  async function sheets(bytes) {
    const f = await unzip(bytes), out = {}, rels = {};
    const shared = ((f['xl/sharedStrings.xml'] || '').match(/<si>[\s\S]*?<\/si>/g) || []).map(texts);
    for (const r of f['xl/_rels/workbook.xml.rels'].match(/<Relationship [^>]*>/g))
      rels[attr(r, 'Id')] = attr(r, 'Target').replace(/^\/?(xl\/)?/, 'xl/');
    for (const s of f['xl/workbook.xml'].match(/<sheet [^>]*>/g)) {
      const rows = [];
      for (const m of f[rels[attr(s, 'r:id')]].matchAll(/<c ([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)) {
        const ref = attr(' ' + m[1], 'r').match(/([A-Z]+)(\d+)/), type = attr(' ' + m[1], 't'), body = m[2] || '';
        const col = [...ref[1]].reduce((a, c) => a * 26 + c.charCodeAt(0) - 64, 0) - 1, row = ref[2] - 1;
        const val = (body.match(/<v>([^<]*)<\/v>/) || [])[1];
        (rows[row] = rows[row] || [])[col] = type === 's' ? shared[val] : type === 'inlineStr' ? texts(body) : unx(val || '');
      }
      out[attr(s, 'name').toLowerCase()] = Array.from(rows, r => Array.from(r || [], c => String(c === undefined ? '' : c).trim()));
    }
    return out;
  }

  const typeOf = n => /mid/i.test(n) ? 'Mid' : /quiz/i.test(n) ? 'Quiz' : /final|terminal/i.test(n) ? 'Final'
    : /assign/i.test(n) ? 'Assignment' : 'Other';

  // rows: [{assessment, question, marks, clo, text, topic, type}]
  function build(rows) {
    const errors = [], list = [];
    for (const r of rows) {
      let a = list.find(x => x.name === r.assessment);
      if (!a) list.push(a = { type: r.type || typeOf(r.assessment), name: r.assessment, seq: list.length + 1, weightage: 0, questions: [] });
      const marks = Number(r.marks), q = Number(String(r.question).replace(/\D/g, '')), clo = Number(String(r.clo).replace(/\D/g, ''));
      if (!(marks > 0) || !q || !clo) errors.push(r.assessment + ' ' + r.question + ': check question number, marks and CLO.');
      if (a.questions.some(x => Number(x.question.slice(1)) === q)) errors.push(r.assessment + ' Q' + q + ' is repeated.');
      a.questions.push({ question: 'Q' + String(q).padStart(2, '0'), marks, clo: 'CLO' + String(clo).padStart(2, '0'),
        text: r.text || '', topic: r.topic || '',
        qtype: r.qtype || '', level: r.level || '', ltype: r.ltype || '', bloom: r.bloom || '' });
      a.weightage = Math.round((a.weightage + marks) * 100) / 100;
    }
    const total = list.reduce((s, a) => s + a.weightage, 0);
    if (Math.abs(total - 100) > 0.001) errors.push('Total marks are ' + total + ', not 100.');
    return { data: list, errors };
  }

  function fromSheets(book) {
    const rows = book.plan;
    if (!rows) throw new Error('No sheet named "Plan".');
    const head = rows[0].map(h => h.toLowerCase());
    const at = re => head.findIndex(h => re.test(h));
    const col = { assessment: at(/^assessment/), question: at(/^question$/), marks: at(/^marks/), clo: at(/^clo/),
      text: at(/question text/), topic: at(/^topic/), type: at(/^type/),
      qtype: at(/^question type/), level: at(/^(difficulty|level)/), ltype: at(/^learning/), bloom: at(/^bloom/) };
    if ([col.assessment, col.question, col.marks, col.clo].includes(-1))
      throw new Error('The Plan sheet needs the columns Assessment, Question, Marks, CLO.');
    const out = [];
    for (const r of rows.slice(1)) {
      if (!r[col.assessment] || !r[col.question]) break;   // the table ends at the first gap
      out.push(Object.fromEntries(Object.entries(col).map(([k, i]) => [k, i < 0 ? '' : r[i] || ''])));
    }
    return build(out);
  }

  const csv = rows => rows.map(r => r.map(v => /[",\n]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v).join(',')).join('\n');
  const api = { sheets, fromSheets, build, csv };
  if (typeof module !== 'undefined') module.exports = api; else root.Plan = api;
})(this);
}).call(lib);
// Runs on the faculty portal's question page and adds every missing question of one assessment.
// P = {assessment: [{marks, clo, topic, text, qtype, level, ltype, bloom}, ...]} in question order.
// It never presses "Confirm questions".
async function addq(P){
const $=s=>document.querySelector(s),T=e=>(e?e.textContent:'').replace(/\s+/g,' ').trim(),nn=n=>String(n).padStart(2,'0');
const wait=ms=>new Promise(r=>setTimeout(r,ms));
if(window.__addqRunning)return alert('Still adding questions. Wait for it to finish.');
window.__addqRunning=true;
let done=0;
try{
const errors=()=>[T($('.req-alert')),...[...document.querySelectorAll('.form-error')].map(T)].filter(Boolean).join(' ');
const stop=m=>{throw new Error(m)};
const until=async(f,m)=>{for(let i=0;i<100;i++){const v=f();if(v)return v;await wait(200)}stop(m+' '+errors())};
const h=$('#portal-main h2'),name=h&&h.firstChild?h.firstChild.textContent.trim():'';
const key=Object.keys(P).find(k=>k.trim().toLowerCase()===name.toLowerCase());
if(!key)stop('Open "Add questions" of one of these: '+Object.keys(P).join(', ')+'. This page: '+(name||'not a question page'));
const plan=P[key];
const saved=i=>[...document.querySelectorAll('.asp-q')].find(q=>T(q.querySelector('.asp-seq'))==='Q'+nn(i+1));
const differs=i=>{const q=saved(i),p=plan[i],m=parseFloat(T(q.querySelector('.asp-marks'))),c=(T(q.querySelector('.asp-meta')).match(/CLO\s*0*(\d+)/i)||[])[1];
return m!==p.marks||+c!==p.clo?'Saved Q'+nn(i+1)+' is '+m+' marks, CLO'+c+'. Plan: '+p.marks+' marks, CLO'+p.clo+'.':''};
const todo=[];
plan.forEach((p,i)=>{if(!saved(i))return todo.push(i);const d=differs(i);if(d)stop(d+' Edit or delete it first.')});
if(!todo.length)return alert('All '+plan.length+' questions are already there. Check them, then press Confirm questions yourself.');
const open=async()=>{if(!$('#asp-seq')){const b=await until(()=>[...document.querySelectorAll('#portal-main button')].find(x=>T(x)==='Add question'),'No "Add question" button.');b.click()}
await until(()=>$('#asp-content')&&$('#asp-content').options.length>1,'The question form did not open.')};
await open();
// choose the week for every question before anything is saved
const contentFor=i=>{const p=plan[i],all=[...$('#asp-content').options].filter(o=>o.value),
ok=all.filter(o=>new RegExp('\\(CLO0*'+p.clo+'\\)\\s*$').test(o.text.trim())),t=String(p.topic||'').trim(),w=t.match(/^(?:week)?\s*0*(\d+)$/i);
if(!ok.length)stop('No week is mapped to CLO'+p.clo+' (Q'+nn(i+1)+').');
if(!t)return ok[0].text.trim();
const hit=ok.find(o=>w?new RegExp('^Week\\s*0*'+w[1]+'\\b','i').test(o.text.trim()):o.text.toLowerCase().includes(t.toLowerCase()));
if(!hit)stop('Q'+nn(i+1)+': topic "'+t+'" is not a CLO'+p.clo+' topic on the portal.');
return hit.text.trim()};
const content={};todo.forEach(i=>content[i]=contentFor(i));
const lines=todo.map(i=>{const p=plan[i];return 'Q'+nn(i+1)+': '+p.marks+' marks, CLO'+p.clo+', '+(content[i].match(/^Week\s*\d+/i)||[content[i].slice(0,20)])[0]+', '+p.qtype+', '+p.level+', '+p.ltype+', Bloom '+p.bloom});
if(!confirm('Add to '+key+' ('+T(h.parentElement.querySelector('p'))+'):\n\n'+lines.join('\n')+'\n\nAll will be added without further questions.'))return;
const set=(el,v)=>{el.value=v;el.dispatchEvent(new Event('input',{bubbles:true}));el.dispatchEvent(new Event('change',{bubbles:true}))};
const pick=async(id,match,what)=>{let o;for(let n=0;n<50&&!o;n++){const e=$(id);o=e&&[...e.options].find(x=>x.value&&match(x));if(!o)await wait(200)}
if(!o)stop(what+' not found. The portal offers: '+([...($(id)||{options:[]}).options].filter(x=>x.value).map(x=>x.text.trim()).join(' / ')||'nothing'));set($(id),o.value)};
const is=v=>o=>o.text.trim().toLowerCase()===String(v).toLowerCase()||o.value.toLowerCase()===String(v).toLowerCase();
for(const i of todo){const p=plan[i],q='Q'+nn(i+1);
await open();
await pick('#asp-seq',o=>o.value===q,q);
set($('#asp-marks'),p.marks);
await pick('#asp-type',is(p.qtype),'Question type "'+p.qtype+'"');
await pick('#asp-level',is(p.level),'Difficulty "'+p.level+'"');
set($('#asp-text'),p.text||'Question '+(i+1));
await pick('#asp-content',o=>o.text.trim()===content[i],'Topic for '+q);
await wait(800);
await pick('#asp-ltype',is(p.ltype),'Learning type "'+p.ltype+'"');
await wait(300);
await pick('#asp-bloom',o=>parseInt(o.text.trim(),10)===parseInt(p.bloom,10)||is(p.bloom)(o),'Bloom level "'+p.bloom+'"');
await pick('#asp-nature',is('OBE'),'Nature "OBE"');
await wait(300);
$('#asp-form button[type="submit"]').click();
await until(()=>saved(i),q+' was not saved.');
const d=differs(i);if(d)stop(d);
done++;
await wait(800);}
alert(key+': '+done+' question(s) added, '+plan.length+' in total. Check them, then press Confirm questions yourself.');
}catch(e){alert('Stopped after adding '+done+' question(s). '+e.message);}
finally{window.__addqRunning=false;}
}

const KEY = 'rafiPlan', BLOOM = 'rafiBloom';
const get = k => { try { return localStorage.getItem(k) || ''; } catch (e) { return ''; } };
const put = (k, v) => { try { localStorage.setItem(k, v); } catch (e) {} };
let data = null;
try { data = JSON.parse(get(KEY) || 'null'); } catch (e) {}

const box = document.createElement('div');
box.id = 'rafi-bot';
box.style.cssText = 'position:fixed;right:8px;bottom:8px;z-index:99999;background:#fff;color:#000;border:2px solid #4b4e8f;border-radius:8px;padding:8px;font:14px sans-serif;max-width:80vw';
box.innerHTML = '<button type="button" data-a="toggle">Rafi Bot</button><div hidden>'
  + '<p>Plan Excel: <input type="file" accept=".xlsx"></p>'
  + '<p>Bloom level: <select><option value="">choose</option><option>1</option><option>2</option><option>3</option><option>4</option><option>5</option><option>6</option></select></p>'
  + '<p data-a="info"></p><button type="button" data-a="add">Add questions</button></div>';
document.body.appendChild(box);
const file = box.querySelector('input'), bloom = box.querySelector('select'), info = box.querySelector('[data-a="info"]');
const show = () => info.textContent = data ? 'Loaded: ' + data.map(a => a.name + ' (' + a.questions.length + ' Q)').join(', ') : 'No plan loaded.';
bloom.value = get(BLOOM);
bloom.onchange = () => put(BLOOM, bloom.value);
show();
file.onchange = async () => {
  if (!file.files[0]) return;
  data = null; put(KEY, ''); show();
  try {
    const r = lib.Plan.fromSheets(await lib.Plan.sheets(new Uint8Array(await file.files[0].arrayBuffer())));
    if (r.errors.length) return alert(r.errors.join('\n'));
    data = r.data; put(KEY, JSON.stringify(data)); show();
  } catch (e) { alert(e.message); }
};
function plan() {
  const P = {};
  for (const a of data) {
    const sorted = [...a.questions].sort((x, y) => x.question.localeCompare(y.question));
    P[a.name] = sorted.map((q, i) => {
      if (Number(q.question.slice(1)) !== i + 1) throw new Error(a.name + ': number the questions 1, 2, 3 without gaps.');
      const p = { marks: q.marks, clo: Number(q.clo.replace(/\D/g, '')), topic: q.topic, text: q.text,
        qtype: q.qtype || 'Short Answer', level: q.level || 'Easy', ltype: q.ltype || 'Cognitive', bloom: q.bloom || bloom.value };
      if (!p.bloom) throw new Error('Choose the Bloom level first.');
      return p;
    });
  }
  return P;
}
box.addEventListener('click', e => {
  e.stopPropagation();
  const a = e.target.dataset.a;
  if (a === 'toggle') box.lastChild.hidden = !box.lastChild.hidden;
  if (a === 'add') {
    if (!data) return alert('Choose your Plan Excel first.');
    let P;
    try { P = plan(); } catch (x) { return alert(x.message); }
    addq(P);
  }
});
})();
