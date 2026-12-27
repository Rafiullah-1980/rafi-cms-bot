// Keeps the plan and marks on the phone, and saves them as a real .xlsx (sheets "Plan" and "Marks").
function keep(current) {
  if (window.App && window.App.storePlan) window.App.storePlan(JSON.stringify(current));
  if (window.App && window.App.storeMarks) window.App.storeMarks((converted || '') + (planData ? '\u0001PLAN' + JSON.stringify(planData) : ''));
  try { localStorage.setItem('work', JSON.stringify({ planData, questions, converted })); } catch (e) {}
  $('saveBook').disabled = !planData && !converted;
  $('saved').innerHTML = planData ? list(['Saved plan: ' + planData.map(a => a.name + ' (' + a.questions.length + ' Q)').join(', ')], 'ok')
    : list(['No complete plan saved yet.'], 'warn');
}

function xlsx(sheets) {
  const xml = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]))
    .replace(/[\x00-\x08\x0B\x0C\x0E-\x1F]/g, '');
  const col = i => (i >= 26 ? col(Math.floor(i / 26) - 1) : '') + String.fromCharCode(65 + i % 26);
  const cell = (v, r, c) => typeof v === 'number' ? '<c r="' + col(c) + r + '"><v>' + v + '</v></c>'
    : '<c r="' + col(c) + r + '" t="inlineStr"><is><t>' + xml(v) + '</t></is></c>';
  const main = 'http://schemas.openxmlformats.org/', ns = main + 'spreadsheetml/2006/main';
  const rel = main + 'officeDocument/2006/relationships', ct = 'application/vnd.openxmlformats-officedocument.spreadsheetml.';
  const files = [
    ['[Content_Types].xml', '<Types xmlns="' + main + 'package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="' + ct + 'sheet.main+xml"/>'
      + sheets.map((s, i) => '<Override PartName="/xl/worksheets/sheet' + (i + 1) + '.xml" ContentType="' + ct + 'worksheet+xml"/>').join('') + '</Types>'],
    ['_rels/.rels', '<Relationships xmlns="' + main + 'package/2006/relationships"><Relationship Id="rId1" Type="' + rel + '/officeDocument" Target="xl/workbook.xml"/></Relationships>'],
    ['xl/workbook.xml', '<workbook xmlns="' + ns + '" xmlns:r="' + rel + '"><sheets>' + sheets.map((s, i) => '<sheet name="' + s[0] + '" sheetId="' + (i + 1) + '" r:id="rId' + (i + 1) + '"/>').join('') + '</sheets></workbook>'],
    ['xl/_rels/workbook.xml.rels', '<Relationships xmlns="' + main + 'package/2006/relationships">' + sheets.map((s, i) => '<Relationship Id="rId' + (i + 1) + '" Type="' + rel + '/worksheet" Target="worksheets/sheet' + (i + 1) + '.xml"/>').join('') + '</Relationships>'],
    ...sheets.map((s, i) => ['xl/worksheets/sheet' + (i + 1) + '.xml', '<worksheet xmlns="' + ns + '"><sheetData>'
      + s[1].map((row, r) => '<row r="' + (r + 1) + '">' + row.map((v, c) => cell(v, r + 1, c)).join('') + '</row>').join('') + '</sheetData></worksheet>'])];
  // zip without compression
  const table = Array.from({ length: 256 }, (_, n) => { for (let k = 0; k < 8; k++) n = n & 1 ? 0xEDB88320 ^ (n >>> 1) : n >>> 1; return n >>> 0; });
  const crc = b => { let c = 0xFFFFFFFF; for (const x of b) c = table[(c ^ x) & 255] ^ (c >>> 8); return (c ^ 0xFFFFFFFF) >>> 0; };
  const enc = new TextEncoder(), local = [], central = [];
  const head = (size, fields) => { const b = new Uint8Array(size), d = new DataView(b.buffer); for (const [at, v, n] of fields) n === 4 ? d.setUint32(at, v, true) : d.setUint16(at, v, true); return b; };
  let offset = 0;
  for (const [name, text] of files) {
    const n = enc.encode(name), data = enc.encode(text), sum = crc(data);
    const l = head(30, [[0, 0x04034b50, 4], [4, 20], [12, 0x21], [14, sum, 4], [18, data.length, 4], [22, data.length, 4], [26, n.length]]);
    central.push(head(46, [[0, 0x02014b50, 4], [4, 20], [6, 20], [14, 0x21], [16, sum, 4], [20, data.length, 4], [24, data.length, 4], [28, n.length], [42, offset, 4]]), n);
    local.push(l, n, data);
    offset += 30 + n.length + data.length;
  }
  const size = central.reduce((a, b) => a + b.length, 0);
  const end = head(22, [[0, 0x06054b50, 4], [8, files.length], [10, files.length], [12, size, 4], [16, offset, 4]]);
  const parts = [...local, ...central, end], out = new Uint8Array(offset + size + 22);
  parts.reduce((at, p) => { out.set(p, at); return at + p.length; }, 0);
  return out;
}

$('saveBook').onclick = () => {
  const sheets = [];
  if (planData) sheets.push(['Plan', [['Assessment', 'Question', 'Marks', 'CLO', 'Topic', 'Question text', 'Question type', 'Difficulty', 'Learning type', 'Bloom'],
    ...planData.flatMap(a => a.questions.map(q => [a.name, q.question, q.marks, q.clo, q.topic, q.text,
      q.qtype || $('dType').value, q.level || $('dLevel').value, q.ltype || $('dLtype').value, q.bloom || $('dBloom').value]))]]);
  // marks become numbers; roll numbers and names stay as text
  if (converted) sheets.push(['Marks', Core.parseCsv(converted).map((r, i) => r.map((v, c) => i && c > 1 && v.trim() !== '' && isFinite(v) ? Number(v) : v))]);
  save('rafi_plan_and_marks.xlsx', xlsx(sheets), 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
};
$('forget').onclick = () => {
  planData = null; questions = []; converted = '';
  $('review').innerHTML = ''; $('planInfo').innerHTML = ''; $('useMarks').disabled = true;
  planChanged();
};

// bring back the last work
try {
  const w = JSON.parse(localStorage.getItem('work') || 'null');
  if (w && w.questions && w.questions.length) { questions = w.questions; converted = w.converted || ''; draw(); }
  else if (w) { planData = w.planData; converted = w.converted || ''; }
} catch (e) {}
$('useMarks').disabled = !converted;
planChanged();
