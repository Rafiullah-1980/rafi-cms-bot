(async function() {
const DATA = __DATA__;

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
})();
