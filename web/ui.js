import { icon } from './icons.js';
import { glassRim } from './liquid.js';
export {icon};
export const $ = (selector, root=document)=>root.querySelector(selector);
export const esc = (str='')=>String(str??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
export const amount = (n,digits=2)=>n==null?'—':n.toLocaleString('zh-CN',{minimumFractionDigits:digits,maximumFractionDigits:digits});
export const money = (v, hidden=false)=>hidden?'••••':v==null?'待补充':'¥'+amount(v);
export const original = (n,code)=>n==null?'未填写':(code||'未知币种')+' '+Number(n.toFixed(4)).toLocaleString('zh-CN',{maximumFractionDigits:4});
export const btn = (a,content,cls='',data='',extra='')=>`<button type="button" class="${cls}" data-act="${a}" data-val="${esc(data)}" ${extra}>${content}</button>`;
export const ib = (a,name,label,cls='',val='',size=22)=>btn(a,icon(name,size),'ib '+cls,val,`aria-label="${esc(label)}"`);
export const line = (text,v)=>`<div class="info-line"><span>${text}</span><b>${v}</b></div>`;
export const toggle = (id,text,on,help='',symbol='')=>`<label class="switch-row">${symbol?icon(symbol):''}<span>${text}${help?`<small>${help}</small>`:''}</span><input id="${id}" type="checkbox" role="switch" ${on?'checked':''}></label>`;
export const segment = (act, options, value)=>`<div class="seg" style="--segments:${options.length};--at:${options.findIndex(o=>o[0]===value)}">${options.map(([key,text])=>btn(act,text,'',key,`aria-pressed="${key===value}"`)).join('')}</div>`;
export const reduced = ()=>document.documentElement.classList.contains('still') || matchMedia('(prefers-reduced-motion:reduce)').matches;
export const haptic = ()=>window.Wallet?.feedback();
let toastTimer;
export function toast(msg) {
  clearTimeout(toastTimer);
  const t=$('#toast');
  t.textContent = msg;
  t.classList.add('show');
  toastTimer=setTimeout(()=>t.classList.remove('show'),2800);
}
export const stack=[];
export const top = ()=>stack[stack.length-1];
export function sheet(title,html,opts={}) {
  const el=document.createElement('div'), previous=document.activeElement;
  el.className='scrim';
  el.innerHTML=`<section role="dialog" aria-modal="true" aria-label="${esc(title)}" class="sheet ${opts.cls||''}">
    <div class="grab"><i></i></div>
    <header class="sheet-top">${ib('close',stack.length?'left':'close',stack.length?'返回':'关闭','glass')}<h2>${esc(title)}</h2>${opts.save?btn('save',opts.save,'text-btn strong'):'<span></span>'}</header>
    ${opts.toolbar||''}
    <div class="sheet-content">${typeof html==='string'?html:''}</div></section>`;
  if(html instanceof Node)$('.sheet-content',el).append(html);
  // Reflect the attribute even on WebViews without the inert DOM property.
  const area=$('.sheet',el), grab=$('.grab',el);
  if (top()) {
    const parent=top().el;
    parent.setAttribute('inert','');
    if(area.classList.contains('picker-sheet') && $('.editor',parent)) {
      // The two sheets share a frame. Keep the inert editor painted behind
      // the picker, including during a back gesture or a quick re-open.
      el.classList.add('editor-picker');
      const frame=document.createElement('div');
      frame.className='picker-frame';
      el.append(frame);
      frame.append(area);
    } else if(area.classList.contains('tall'))parent.classList.add('covered');
  }
  else { $('#app').setAttribute('inert',''); document.body.classList.add('locked'); }
  $('#layers').append(el);
  const item={el,previous,opts};
  stack.push(item);
  el.onclick=e=>{ if(e.target===el) dismiss(); };
  let start=null, dy=0;
  grab.onpointerdown=e=>{
    start=e.clientY;
    area.classList.add('pulling');
    grab.setPointerCapture(e.pointerId);
  };
  grab.onpointermove=e=>{
    if(start==null) return;
    dy=Math.max(0,e.clientY-start);
    if(!reduced()) area.style.transform=`translateY(${dy}px)`;
  };
  grab.onlostpointercapture=()=>{
    area.classList.remove('pulling');
    if(dy>80) dismiss();
    start=null; dy=0;
    area.style.transform='';
  };
  el.addEventListener('submit',e=>{e.preventDefault();if(top()===item) opts.submit?.(el);});
  // Apply initial form values and options before the first focus/layout.
  // A quick tap into a field must keep its focus, even on the opening frame.
  requestAnimationFrame(()=>{
    if(top()===item && !el.contains(document.activeElement))
      $(opts.focus||'button',el)?.focus({preventScroll:true});
  });
  return el;
}
export function close(count=1) {
  let focus;
  while(count-- && stack.length) {
    const {el,previous}=stack.pop();
    focus=previous;
    el.setAttribute('inert','');
    el.classList.add('out');
    el.querySelectorAll('[id]').forEach(n=>n.removeAttribute('id'));
    if(reduced()) el.remove(); else setTimeout(()=>el.remove(),205);
  }
  if (!stack.length) {
    document.body.classList.remove('locked');
    $('#app').removeAttribute('inert');
  } else {
    top().el.classList.remove('covered');
    top().el.removeAttribute('inert');
  }
  if(focus?.isConnected) focus.focus({preventScroll:true});
}
export function dismiss() {
  const item=top();
  if(!item || item.busy) return;
  if(item.opts.dirty?.()) {
    confirmSheet('放弃修改？','尚未保存的内容将丢失。','放弃修改',()=>close(),true);
  } else close();
}
export function confirmSheet(title,msg,ok,run,danger=false) {
  sheet(title,`<p class="explain">${esc(msg)}</p><div class="actions">${btn('close','取消','secondary')}${btn('confirm',esc(ok),danger?'primary danger':'primary')}</div>`,
    {cls:'compact',confirm:()=>{close();run();}});
}
export function formError(root,message,field) {
  const summary=$('.error',root);
  if (!summary) return toast(message);
  summary.textContent=message;
  root.querySelectorAll('[aria-invalid]').forEach(n=>n.removeAttribute('aria-invalid'));
  field?.setAttribute('aria-invalid','true');
  summary.focus({preventScroll:true});
  summary.scrollIntoView({block:'center'});
}
export function animateView(direction=1) {
  if (reduced() || !Element.prototype.animate) return;
  const view=$('#view');
  view.getAnimations?.().forEach(a=>a.cancel());
  view.animate([{transform:`translate3d(${direction*25}px,4px,0) scale(.986)`,opacity:.36},{transform:'none',opacity:1}],
    {duration:320,easing:'cubic-bezier(.16,.86,.29,1)'});
}

// A spring with a velocity-dependent horizontal stretch. Taps and drags share the same lens.
export function mountTabs(tabs,change) {
  const nav=$('#tabs');
  nav.innerHTML='<span class="lens" aria-hidden="true"></span>'+tabs.map(([key,text])=>btn('tab',icon(key,24)+`<span>${text}</span>`,'tab',key)).join('');
  let pos=0, speed=0, destination=0, frame, last, pointer, drag=false;
  const lens=$('.lens');
  // An optional visual enhancement must never hold up the first usable frame.
  requestAnimationFrame(()=>{ try { glassRim(nav); } catch { nav.classList.remove('refracting'); } });
  function paint(){
    const stretch=reduced()?0:Math.min(.18,Math.abs(speed)*.009);
    lens.style.transform=`translate3d(${pos*100}%,0,0) scale(${1+stretch},${1-stretch*.42})`;
  }
  function tick(t){
    const dt=Math.min(32,t-(last||t-16))/1000;
    last=t;
    speed+=(destination-pos)*345*dt;
    speed*=Math.exp(-23*dt);
    pos+=speed*dt;
    if(reduced() || Math.abs(destination-pos)+Math.abs(speed)<.002) {
      pos=destination;speed=0;frame=null;paint();return;
    }
    paint();frame=requestAnimationFrame(tick);
  }
  function select(page){
    destination=tabs.findIndex(t=>t[0]===page);
    nav.querySelectorAll('button').forEach(b=>b.setAttribute('aria-current',b.dataset.val===page?'page':'false'));
    if(reduced()){
      cancelAnimationFrame(frame);frame=null;pos=destination;speed=0;paint();
    }else if(!frame && (destination!==pos || speed)){last=0;frame=requestAnimationFrame(tick);}
  }
  const coordinate=x=>Math.min(3,Math.max(0,(x-nav.getBoundingClientRect().left-6)/(nav.clientWidth-12)*4-.5));
  nav.onpointerdown=e=>{pointer=e.clientX;drag=false;};
  nav.onpointermove=e=>{
    if(pointer==null || !drag && Math.abs(e.clientX-pointer)<7) return;
    if(!drag) { nav.setPointerCapture(e.pointerId);nav.classList.add('dragging'); }
    drag=true;
    cancelAnimationFrame(frame);frame=null;
    pos=coordinate(e.clientX);speed=0;paint();
  };
  nav.onpointerup=e=>{
    if(drag) {
      nav.classList.remove('dragging');
      const k=tabs[Math.round(coordinate(e.clientX))][0];select(k);change(k);
    }
    pointer=null;
  };
  nav.onpointercancel=()=>{pointer=null;nav.classList.remove('dragging');select(tabs[destination][0]);};
  nav.addEventListener('click',e=>{if(drag){e.stopPropagation();drag=false;}},true);
  return select;
}

document.addEventListener('pointerdown',e=>{
  const b=e.target.closest('button,label.switch-row');
  if(!b)return;
  const r=b.getBoundingClientRect();
  b.style.setProperty('--spot',Math.round(e.clientX-r.left)+'px '+Math.round(e.clientY-r.top)+'px');
});
document.addEventListener('keydown',e=>{
  if(e.key==='Escape'){window.goBack?.();return;}
  if(e.key!=='Tab'||!top())return;
  const elements=[...top().el.querySelectorAll('button,input,select,textarea,summary')].filter(n=>n.getClientRects().length&&!n.disabled);
  const a=elements[0],b=elements[elements.length-1];
  if(e.shiftKey && document.activeElement===a){b.focus();e.preventDefault();}
  else if(!e.shiftKey && document.activeElement===b){a.focus();e.preventDefault();}
});
