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
    const warnings = Math.abs(total - 100) > 0.001 ? ['Total marks are ' + total + ', not 100. Check that nothing is missing.'] : [];
    return { data: list, errors, warnings };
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
