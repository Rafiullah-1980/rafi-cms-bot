// Reads the CMS result template (.xls, BIFF8) and fills marks in place.
// Only the number cells for marks change; every other byte stays as the portal made it.
(function (root) {
  'use strict';

  function fail(msg) { throw new Error(msg); }

  function openWorkbook(bytes) {
    const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    if (bytes.length < 512 || dv.getUint32(0, true) !== 0xE011CFD0)
      fail('This is not an .xls file. Choose the template downloaded from the CMS.');
    const ss = 1 << dv.getUint16(30, true);
    const offset = s => (s + 1) * ss;
    const fatSectors = [];
    for (let i = 0; i < Math.min(dv.getUint32(44, true), 109); i++) fatSectors.push(dv.getUint32(76 + i * 4, true));
    const fat = [];
    for (const s of fatSectors)
      for (let i = 0; i < ss / 4; i++) fat.push(dv.getUint32(offset(s) + i * 4, true));
    const chain = s => {
      const out = [];
      while (s < 0xFFFFFFFA) { if (out.length > fat.length) fail('Damaged file.'); out.push(s); s = fat[s]; }
      return out;
    };
    let entry = null;
    for (const s of chain(dv.getUint32(48, true)))
      for (let i = 0; i < ss / 128; i++) {
        const p = offset(s) + i * 128;
        const len = dv.getUint16(p + 64, true);
        let name = '';
        for (let k = 0; k < len / 2 - 1; k++) name += String.fromCharCode(dv.getUint16(p + k * 2, true));
        if (name === 'Workbook' || name === 'Book') entry = { start: dv.getUint32(p + 116, true), size: dv.getUint32(p + 120, true) };
      }
    if (!entry) fail('No workbook found in the file.');
    if (entry.size < dv.getUint32(56, true)) fail('Unsupported small workbook. Download the template again.');
    const sectors = chain(entry.start);
    const stream = new Uint8Array(sectors.length * ss);
    sectors.forEach((s, n) => stream.set(bytes.subarray(offset(s), offset(s) + ss), n * ss));
    return { stream, sectors, ss, offset };
  }

  function rkValue(raw) {
    let v;
    if (raw & 2) v = raw >> 2;
    else { const d = new DataView(new ArrayBuffer(8)); d.setInt32(4, raw & ~3, true); v = d.getFloat64(0, true); }
    return raw & 1 ? v / 100 : v;
  }

  // Shared strings may continue over several records.
  function readStrings(chunks) {
    let c = 0, p = 8;
    const out = [];
    const next = () => { if (p >= chunks[c].length) { c++; p = 0; } };
    const u8 = () => { next(); return chunks[c][p++]; };
    const u16 = () => u8() | (u8() << 8);
    const u32 = () => (u16() | (u16() << 16)) >>> 0;
    const total = new DataView(chunks[0].buffer, chunks[0].byteOffset).getUint32(4, true);
    for (let n = 0; n < total; n++) {
      const len = u16();
      let flags = u8();
      const rich = flags & 8 ? u16() : 0;
      const ext = flags & 4 ? u32() : 0;
      let s = '';
      for (let k = 0; k < len; k++) {
        if (p >= chunks[c].length) { c++; p = 0; flags = chunks[c][p++]; }
        s += String.fromCharCode(flags & 1 ? u16() : u8());
      }
      for (let k = 0; k < rich * 4 + ext; k++) u8();
      out.push(s);
    }
    return out;
  }

  function readSheet(book) {
    const s = book.stream, dv = new DataView(s.buffer);
    const cells = new Map(), slots = new Map(), labels = [];
    let strings = [], sst = null, bof = 0, i = 0;
    const put = (r, c, v) => cells.set(r + ',' + c, v);
    while (i + 4 <= s.length) {
      const op = dv.getUint16(i, true), n = dv.getUint16(i + 2, true), p = i + 4;
      if (sst && op !== 0x3C) { strings = readStrings(sst); sst = null; }
      if (op === 0x809) bof++;
      if (op === 0xFC) sst = [s.subarray(p, p + n)];
      else if (op === 0x3C && sst) sst.push(s.subarray(p, p + n));
      else if (bof === 2) {               // first worksheet only
        const r = n >= 4 ? dv.getUint16(p, true) : 0, c = n >= 4 ? dv.getUint16(p + 2, true) : 0;
        if (op === 0x27E) { put(r, c, rkValue(dv.getInt32(p + 6, true))); slots.set(r + ',' + c, { at: p + 6, kind: 'rk' }); }
        else if (op === 0x203) { put(r, c, dv.getFloat64(p + 6, true)); slots.set(r + ',' + c, { at: p + 6, kind: 'num' }); }
        else if (op === 0xBD) for (let j = 0; j < (n - 6) / 6; j++) {
          const at = p + 4 + j * 6 + 2;
          put(r, c + j, rkValue(dv.getInt32(at, true))); slots.set(r + ',' + (c + j), { at, kind: 'rk' });
        }
        else if (op === 0xFD) labels.push([r, c, dv.getUint32(p + 6, true)]);
        else if (op === 0x204) {
          const len = dv.getUint16(p + 6, true), wide = s[p + 8] & 1;
          let t = '';
          for (let k = 0; k < len; k++) t += String.fromCharCode(wide ? dv.getUint16(p + 9 + k * 2, true) : s[p + 9 + k]);
          put(r, c, t);
        }
        else if (op === 0x0A) break;
      }
      i = p + n;
    }
    for (const [r, c, k] of labels) put(r, c, strings[k]);
    return { get: (r, c) => cells.has(r + ',' + c) ? cells.get(r + ',' + c) : '', slots };
  }

  const roll = reg => { const m = String(reg).trim().match(/^\d+/); return m ? m[0].padStart(6, '0') : ''; };

  function readTemplate(bytes) {
    const book = openWorkbook(bytes), sheet = readSheet(book);
    const startRow = Number(sheet.get(0, 1)), startCol = Number(sheet.get(1, 1));
    const students = Number(sheet.get(2, 1)), questions = Number(sheet.get(3, 1));
    if (!(startRow && startCol && students && questions)) fail('This is not a CMS result template.');
    const cols = [];
    let name = '';
    for (let c = startCol; c < startCol + questions; c++) {
      name = sheet.get(3, c) || name;
      cols.push({ col: c, assessment: name, question: String(sheet.get(7, c)), max: Number(sheet.get(8, c)), clo: String(sheet.get(9, c)) });
    }
    const list = [];
    for (let r = startRow; r < startRow + students; r++)
      list.push({ row: r, reg: String(sheet.get(r, 2)), name: String(sheet.get(r, 3)), marks: cols.map(q => Number(sheet.get(r, q.col))) });
    return { bytes, book, sheet, cols, students: list, title: String(sheet.get(0, 4)) };
  }

  const heading = q => q.assessment + ' ' + q.question + ' (max ' + q.max + ')';
  const quote = v => /[",\n]/.test(v) ? '"' + String(v).replace(/"/g, '""') + '"' : String(v);

  function marksCsv(t) {
    const rows = [['Registration No', 'Name', ...t.cols.map(heading)]];
    for (const s of t.students) rows.push([s.reg, s.name, ...s.marks]);
    return rows.map(r => r.map(quote).join(',')).join('\r\n') + '\r\n';
  }

  function parseCsv(text) {
    const rows = [];
    let row = [], cell = '', q = false;
    text = text.replace(/^\uFEFF/, '');
    for (let i = 0; i < text.length; i++) {
      const ch = text[i];
      if (q) { if (ch === '"') { if (text[i + 1] === '"') { cell += '"'; i++; } else q = false; } else cell += ch; }
      else if (ch === '"') q = true;
      else if (ch === ',') { row.push(cell); cell = ''; }
      else if (ch === '\n') { row.push(cell); rows.push(row); row = []; cell = ''; }
      else if (ch !== '\r') cell += ch;
    }
    if (cell || row.length) { row.push(cell); rows.push(row); }
    return rows.filter(r => r.some(x => x.trim()));
  }

  // errors stop the file being made; warnings need the teacher to look
  function check(t, csvText) {
    const errors = [], warnings = [];
    const rows = parseCsv(csvText);
    if (!rows.length) return { errors: ['The marks file is empty.'], warnings, marks: [] };
    const key = s => String(s).replace(/\(max.*?\)/i, '').replace(/\s+/g, ' ').trim().toLowerCase().replace(/\bq0+(?=\d)/g, 'q');
    const head = rows[0].map(key);
    const at = t.cols.map(q => {
      const hits = head.map((h, i) => h === key(q.assessment + ' ' + q.question) ? i : -1).filter(i => i >= 0);
      if (hits.length !== 1) errors.push('Column "' + q.assessment + ' ' + q.question + '" is ' + (hits.length ? 'repeated.' : 'missing.'));
      return hits[0];
    });
    if (errors.length) return { errors, warnings, marks: [] };
    const byRoll = new Map();
    for (const r of rows.slice(1)) {
      const k = roll(r[0]);
      if (!k) errors.push('No roll number in row: ' + r.slice(0, 2).join(' '));
      else if (byRoll.has(k)) errors.push(k + ' appears twice.');
      else byRoll.set(k, r);
    }
    const marks = t.students.map(s => {
      const r = byRoll.get(roll(s.reg));
      if (!r) { errors.push(s.reg + ' ' + s.name + ': on the portal but not in your file.'); return null; }
      byRoll.delete(roll(s.reg));
      return t.cols.map((q, j) => {
        const raw = String(r[at[j]] === undefined ? '' : r[at[j]]).trim(), v = Number(raw);
        if (raw === '' || !isFinite(v)) errors.push(s.reg + ' ' + heading(q) + ': mark is blank or not a number.');
        else if (v < 0 || v > q.max) errors.push(s.reg + ' ' + heading(q) + ': ' + raw + ' is out of range.');
        else if (Math.abs(v * 100 - Math.round(v * 100)) > 1e-9) errors.push(s.reg + ' ' + heading(q) + ': use at most 2 decimals.');
        return v;
      });
    });
    for (const [k] of byRoll) warnings.push(k + ' is in your file but not on the portal (cancelled admission?). Left out.');
    for (const name of new Set(t.cols.map(q => q.assessment))) {
      const idx = t.cols.map((q, j) => q.assessment === name ? j : -1).filter(j => j >= 0);
      if (marks.every(m => m && idx.every(j => m[j] === 0)))
        warnings.push(name + ' is zero for everyone. Do not submit it if the exam is not yet held.');
    }
    return { errors, warnings, marks };
  }

  function fill(t, marks) {
    const stream = t.book.stream.slice();
    const dv = new DataView(stream.buffer);
    t.students.forEach((s, i) => t.cols.forEach((q, j) => {
      const slot = t.sheet.slots.get(s.row + ',' + q.col);
      if (!slot) fail('Empty mark cell for ' + s.reg + '. Download the template again.');
      const v = marks[i][j];
      if (slot.kind === 'num') dv.setFloat64(slot.at, v, true);
      else dv.setInt32(slot.at, Number.isInteger(v) ? (v << 2) | 2 : (Math.round(v * 100) << 2) | 3, true);
    }));
    const out = t.bytes.slice();
    const { sectors, ss, offset } = t.book;
    sectors.forEach((s, n) => out.set(stream.subarray(n * ss, (n + 1) * ss), offset(s)));
    return out;
  }

  // Share of students reaching the threshold in each CLO; assessments with all zeros are skipped.
  function attainment(t, marks, threshold) {
    const held = t.cols.map((q, j) => marks.some(m => t.cols.some((x, k) => x.assessment === q.assessment && m[k] > 0)));
    const out = [];
    for (const clo of [...new Set(t.cols.map(q => q.clo))].filter(Boolean).sort()) {
      const idx = t.cols.map((q, j) => q.clo === clo && held[j] ? j : -1).filter(j => j >= 0);
      const max = idx.reduce((a, j) => a + t.cols[j].max, 0);
      if (!max) continue;
      const pct = marks.map(m => 100 * idx.reduce((a, j) => a + m[j], 0) / max);
      out.push({ clo, max, average: pct.reduce((a, b) => a + b, 0) / pct.length,
        reached: pct.filter(p => p >= threshold).length, students: pct.length });
    }
    return out;
  }

  const api = { readTemplate, marksCsv, parseCsv, check, fill, attainment };
  if (typeof module !== 'undefined') module.exports = api; else root.Core = api;
})(this);
