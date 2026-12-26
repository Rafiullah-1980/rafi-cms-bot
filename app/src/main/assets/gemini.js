// Rough Excel in any layout: Gemini reads the headings only, the app copies the marks itself.
(function (root) {
  'use strict';
  const letter = i => (i >= 26 ? letter(Math.floor(i / 26) - 1) : '') + String.fromCharCode(65 + i % 26);
  const colNo = s => [...String(s || '').toUpperCase()].reduce((a, c) => a * 26 + c.charCodeAt(0) - 64, 0) - 1;
  const slashReg = /^\d{3,}([\/-][A-Za-z0-9]+)+$/;

  // Where the student rows are: below a Registration/Roll heading, or rows with a 123/ABC/F26 number.
  function students(rows) {
    for (let h = 0; h < rows.length; h++) {
      const reg = (rows[h] || []).findIndex(c => /regist|roll|\breg\.?\s*(no\b|#)/i.test(c));
      if (reg < 0) continue;
      for (let r = h + 1; r < rows.length; r++)
        if (/\d{3,}/.test((rows[r] || [])[reg] || ''))
          return { start: r, reg, name: rows[h].findIndex(c => /name/i.test(c)) };
    }
    for (let r = 0; r < rows.length; r++) {
      const reg = (rows[r] || []).findIndex(c => slashReg.test(c));
      if (reg >= 0) return { start: r, reg, name: -1 };
    }
    return null;
  }

  // Only rows above the first student are ever included.
  function headings(book) {
    let out = '';
    for (const [sheet, rows] of Object.entries(book)) {
      const s = students(rows);
      if (!s && rows.length > 60) { out += '## ' + sheet + ': not sent (no student heading found)\n'; continue; }
      out += '## ' + sheet + '\n';
      // without a student heading a sheet may be a list of people: send only planning words and small numbers
      const safe = v => s || /\b(clo|plo|q\s*\d+|questions?|marks|assessment|quiz|assignment|mid|final|terminal|sessional|week|topic|total|weightage)\b|^clo\s*-?\d+$|^\d{1,3}(\.\d+)?$/i.test(v);
      rows.slice(0, s ? s.start : rows.length).forEach((row, r) => {
        const cells = (row || []).map((v, c) => v && !slashReg.test(v) && safe(v) ? letter(c) + (r + 1) + '=' + v : '').filter(Boolean);
        if (cells.length) out += cells.join(' | ') + '\n';
      });
    }
    return out;
  }

  const ask = head => 'These are heading cells (CELL=value) of a teacher\'s course workbook. Return only JSON: '
    + '{"questions":[{"assessment":"Mid Term|Quiz|Terminal Exam|Assignment or as written","question":"Q01","marks":0,'
    + '"clo":"CLO01","text":"","topic":"","sheet":"sheet name of the marks column","column":"letter of the marks column"}]}. '
    + 'One entry per question. Never list totals, subtotals, sessional, overall or CLO summary columns. Do not invent anything: if a CLO, mark or column is not in the cells, use 0 or "".\n\n' + head;

  function marksCsv(book, qs) {
    const sheet = (qs.find(q => q.column && book[String(q.sheet).toLowerCase()]) || {}).sheet;
    const key = String(sheet || '').toLowerCase(), rows = book[key], s = rows && students(rows);
    if (!s) return '';
    const out = [['Registration No', 'Name', ...qs.map(q => q.assessment + ' ' + q.question)]];
    for (const row of rows.slice(s.start)) {
      if (!row || !/\d{3,}/.test(row[s.reg] || '')) continue;
      out.push([row[s.reg], (s.name >= 0 && row[s.name]) || '',
        ...qs.map(q => String(q.sheet).toLowerCase() === key && q.column ? row[colNo(q.column)] || '' : '')]);
    }
    return Plan.csv(out);
  }

  // Totals entered without a question split would otherwise be left out silently.
  function unsplit(book, qs) {
    const out = [];
    for (const sheet of new Set(qs.map(q => String(q.sheet).toLowerCase()))) {
      const rows = book[sheet], s = rows && students(rows);
      if (!s) continue;
      const cols = new Map();
      rows.slice(0, s.start).forEach(r => (r || []).forEach((v, c) => { if (/no split|not split|unsplit/i.test(v || '')) cols.set(c, v); }));
      for (const [c, title] of cols) {
        const who = rows.slice(s.start).filter(r => r && /\d{3,}/.test(r[s.reg] || '') && r[c]).map(r => r[s.reg] + ' (' + r[c] + ')');
        if (who.length) out.push(title + ', not copied, divide by hand: ' + who.join(', '));
      }
    }
    return out;
  }

  // Removes entries that are totals and not questions.
  function questionsOnly(book, qs) {
    const sum = /total|overall|sessional|^\s*(mid|quiz|asg|assignment|final|terminal)(\s*term|\s*exam)?\s*\(\d+\)\s*$/i;
    return qs.filter(q => {
      if (!/\d/.test(q.question) || sum.test(q.question) || /total|overall/i.test(q.text || '')) return false;
      const rows = book[String(q.sheet).toLowerCase()], s = rows && students(rows), c = colNo(q.column);
      return !(s && c >= 0 && rows.slice(0, s.start).some(r => r && sum.test(r[c] || '')));
    });
  }

  const api = { unsplit, questionsOnly, students, headings, ask, marksCsv };
  if (typeof module !== 'undefined') module.exports = api; else root.Gemini = api;
})(this);
