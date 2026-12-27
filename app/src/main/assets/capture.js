// Returns an outline of the current screen (buttons, fields, headings) for designing the next steps.
// Field values are never read; text inside table rows, roll numbers and e-mails are NOT masked now.
function capture(){
const ACTION=/^(\+ ?)?(add|edit|delete|remove|view|open|show|save|back|next|upload|download|import|export|confirm|finali[sz]e|set|submit|result|assessments?|questions?|choose|browse|cancel|close|ok|yes|no)\b[\w +&\/()-]{0,40}$/i;
const out=['URL: '+location.pathname.replace(/\d+/g,'N')];
const walk=(el,depth,inRow)=>{
  if(out.length>1500)return;
  const tag=el.tagName.toLowerCase();
  if(/^(script|style|svg|path|noscript|br|img)$/.test(tag))return;
  if(tag!=='option'&&tag!=='input'&&!el.getClientRects().length&&getComputedStyle(el).display!=='contents')return;
  let line=tag;
  if(el.id)line+='#'+String(el.id);  // CHANGED
  const cls=typeof el.className==='string'?el.className.trim().split(/\s+/).slice(0,4).join('.'):'';
  if(cls)line+='.'+cls;
  for(const a of ['type','name','role','accept','data-action','aria-checked'])if(el.getAttribute(a))line+=' ['+a+'='+String(el.getAttribute(a))+']'; // CHANGED
  if(el.type==='checkbox'||el.type==='radio')line+=el.checked?' [ticked]':' [not ticked]';
  if(el.disabled)line+=' [disabled]';
  const own=String([...el.childNodes].filter(n=>n.nodeType===3).map(n=>n.textContent).join(' ')).trim(); // CHANGED
  if(own)line+=' "'+(!inRow||ACTION.test(own)?own:'...')+'"';
  out.push('  '.repeat(Math.min(depth,14))+line);
  if(tag==='select'&&inRow)return;
  let rows=0;
  for(const c of el.children){
    if(tag==='tbody'&&++rows>2){out.push('  '.repeat(Math.min(depth+1,14))+'('+(el.children.length-2)+' more rows)');break}
    if(tag==='select'&&++rows>12)break;
    walk(c,depth+1,inRow||tag==='tbody');
  }
};
walk(document.body,0,false);
return out.join('\n');
}
