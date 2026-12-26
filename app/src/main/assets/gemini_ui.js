let book = null, questions = [], converted = '';
const stored = (k, d) => { try { return localStorage.getItem(k) || d; } catch (e) { return d; } };
$('key').value = stored('key', '');
$('model').value = stored('model', 'gemini-3.8-flash');

$('rough').onchange = async e => {
  $('send').disabled = true; $('preview').value = ''; $('review').innerHTML = ''; converted = ''; questions = [];
  const f = e.target.files[0];
  if (!f) return;
  try {
    book = await Plan.sheets(new Uint8Array(await f.arrayBuffer()));
    $('preview').value = Gemini.headings(book);
    $('send').disabled = false;
  } catch (x) { $('review').innerHTML = list([x.message], 'err'); }
};

$('send').onclick = () => {
  const key = $('key').value.trim(), model = $('model').value.trim();
  if (!key) { $('review').innerHTML = list(['Paste your API key first.'], 'err'); return; }
  try { localStorage.setItem('key', key); localStorage.setItem('model', model); } catch (e) {}
  $('send').disabled = true;
  $('review').innerHTML = '<p>Waiting for Gemini...</p>';
  window.App.askGemini(key, model, Gemini.ask($('preview').value));
};

window.geminiReply = (body, status) => {
  $('send').disabled = false;
  try {
    const r = JSON.parse(body);
    if (status !== 200) throw new Error('Gemini ' + status + ': ' + ((r.error || {}).message || 'request failed'));
    const text = r.candidates[0].content.parts.map(p => p.text || '').join('');
    questions = Gemini.questionsOnly(book, JSON.parse(text.replace(/```json|```/g, '')).questions);
    draw();
  } catch (x) { $('review').innerHTML = list([status ? x.message : body], 'err'); }
};

const FIELDS = ['assessment', 'question', 'marks', 'clo', 'column', 'text', 'topic'];
function draw() {
  $('review').innerHTML = '<p>Check every box. Swipe sideways for more.</p><div style="overflow-x:auto"><table><tr>'
    + FIELDS.map(f => '<th>' + f + '</th>').join('') + '</tr>' + questions.map((q, i) => '<tr>' + FIELDS.map(f =>
    '<td><input size="' + (f === 'assessment' || f === 'text' ? 16 : 6) + '" data-i="' + i + '" data-f="' + f + '" value="'
    + esc(q[f] || '') + '"></td>').join('') + '<td><button data-del="' + i + '">Delete</button></td></tr>').join('') + '</table></div><div id="problems"></div>';
  validate();
}
$('review').onclick = e => {
  const i = e.target.dataset.del;
  if (i !== undefined) { questions.splice(i, 1); draw(); }
};
$('review').oninput = e => {
  const d = e.target.dataset;
  if (d.f) { questions[d.i][d.f] = e.target.value; validate(); }
};
function validate() {
  const r = Plan.build(questions);
  $('problems').innerHTML = list(r.errors, 'err') + (r.errors.length ? '' : '<p class="ok">'
    + esc(r.data.map(a => a.name + ' ' + a.weightage).join(', ')) + '. Ready for planning.</p>');
  planData = r.errors.length ? null : r.data;
  $('runPlan').disabled = !planData;
  converted = r.errors.length ? '' : Gemini.marksCsv(book, questions);
  $('useMarks').disabled = !converted;
}
$('useMarks').onclick = () => {
  if (!tpl) { $('report').innerHTML = list(['Choose the portal template first.'], 'err'); }
  else showCheck(converted);
  $('report').scrollIntoView();
};
