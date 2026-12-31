import { $,btn,esc,icon,animateView,close,confirmSheet,dismiss,haptic,mountTabs,sheet,stack,toast,top } from './ui.js';
import { filtered, snapshot, summarize, todayString, undo } from './model.js';
import { rateClient, nextRates } from './exchange.js';
import { home, calendar, stats, settings, detail, cardsBody, billOverview, monthBills, balanceList } from './views.js';
import { editForm, prepareEditor, renewForm, ratesForm, backupForm, filters, chooseDisplayCurrency, backupReminder } from './forms.js';
import { backupChanges,forecast } from './planning.js';
import panelLicense from './shared/LICENSE.txt';
import legacyLicense from './vendor/LICENSE.txt';
import flagLicenses from './flags/LICENSE.txt';

const tabs=[['wallet','卡包'],['calendar','日历'],['stats','统计'],['settings','设置']];
const defaultFilters={query:'',search:false,filter:'all',tag:'',kind:'',sort:'date',desc:false};
const views={wallet:home,calendar,stats,settings};
const ctx={...defaultFilters,today:todayString(),page:'wallet',selected:new Set(),batch:false,metric:'annual',month:todayString().slice(0,7),day:''};
const root=document.documentElement,view=$('#view');
let selectTab;
const native=window.Wallet,media=matchMedia('(prefers-color-scheme:dark)');
let deviceDark=media.matches, reduce=false, stale=false, pendingNotify=false, lastDark;
const positions={};
const key='manka-v1';

function load() {
  const raw=native?native.load():localStorage.getItem(key) || '{"cards":[]}';
  if(!raw)throw new Error('无法读取本机数据');
  return snapshot(JSON.parse(raw));
}
function commit(changes,msg) {
  try {
    if(stale)throw new Error('后台已更新，请关闭弹窗后重试');
    const next=snapshot({...ctx.state,...changes});
    if(changes.cards || changes.rates)next.backup.changes+=backupChanges(ctx.state,next);
    if(native) {
      const rev=native.save(JSON.stringify(next));
      if(rev===-1){stale=true;throw new Error('数据已更新，请返回后重试');}
      if(rev===-2)throw new Error('数据超过 10 MB，未保存');
      if(rev<=0)throw new Error('保存失败，请检查设备存储空间');
      next.revision=rev;
    } else {
      if(load().revision!==next.revision){stale=true;throw new Error('数据已更新，请刷新后再试');}
      next.revision++;localStorage.setItem(key,JSON.stringify(next));
    }
    ctx.state=next;
    if(msg){toast(msg);haptic();}
    return true;
  } catch(e) {toast(e.message||'保存失败');return false;}
}
function environment() {
  if(!ctx.state)return;
  const p=ctx.state.prefs;
  const dark=p.theme==='system'?deviceDark:p.theme==='dark';
  root.classList.toggle('dark',dark);
  root.classList.toggle('still',reduce||p.reduced);
  root.classList.toggle('opaque',p.opaque);
  if (lastDark!==dark) {
    lastDark=dark;
    native?.theme(dark);
  }
}
function recalc() {
  ctx.today=todayString();
  ctx.summary=summarize(ctx.state,ctx.today,ctx.exchange.cache.rates);
  ctx.visible=filtered(ctx.state.cards,ctx,ctx.today);
  const ids=new Set(ctx.visible.map(c=>c.id));
  for (const id of ctx.selected) if(!ids.has(id)) ctx.selected.delete(id);
}
function draw() {
  environment();recalc();
  $('#app').classList.toggle('batch',ctx.batch);
  view.innerHTML=views[ctx.page](ctx);
  selectTab(ctx.page);
}
function go(page,force=false) {
  if(!ctx.state||stack.length || !views[page])return;
  const was=ctx.page, keys=tabs.map(t=>t[0]);
  if(was===page&&!force){window.scrollTo({top:0,behavior:root.classList.contains('still')?'auto':'smooth'});return;}
  haptic();positions[was]=window.scrollY;
  ctx.batch=false;ctx.selected.clear();
  ctx.page=page;
  draw();
  window.scrollTo(0,force?0:positions[page]||0);
  $('h1',view)?.focus({preventScroll:true});
  animateView(keys.indexOf(page)<keys.indexOf(was)?-1:1);
}
function redrawAfterSave() {
  close(stack.length);ctx.batch=false;ctx.selected.clear();draw();
}
function replace(cards,message) {
  const map=new Map(cards.map(c=>[c.id,c]));
  if(commit({cards:ctx.state.cards.map(c=>map.get(c.id) || c)},message)) redrawAfterSave();
}
function resetFilters(options={}) {
  Object.assign(ctx,defaultFilters,options);ctx.selected.clear();
}
function showDetail(id) {
  const current=()=>ctx.state.cards.find(c=>c.id===id);
  const card=current();
  if(!card)return;
  const panel=sheet('号码详情',detail(card,ctx.today,ctx.state.prefs.privacy),{save:'编辑',submit(){edit(current());}});
  panel.onchange=e=>{
    if(!e.target.matches('[data-task]'))return;
    const inputs=Array.from(panel.querySelectorAll('[data-task]'));
    const done=inputs.filter(i=>i.checked).map(i=>Number(i.dataset.task));
    const cards=ctx.state.cards.map(c=>c.id===id?{...c,tasks:{...c.tasks,done}}:c);
    if(!commit({cards})){e.target.checked=!e.target.checked;return;}
    $('#keepCount',panel).textContent=done.length+' / '+inputs.length;
    $('[data-act="renew"] span',panel).textContent=done.length===inputs.length?'完成清单，登记续期':'登记续期';
    draw();
  };
  prepareEditor(panel);
}
function showForecast() {
  let months;
  function fill(section) {
    const rows=$('.bill-rows',section);
    if(!section.open || rows.childElementCount)return;
    const month=months.find(m=>m.key===section.dataset.month);
    if(month)rows.innerHTML=monthBills(ctx,month);
  }
  function render(){
    const content=$('.sheet-content',panel);
    const expanded=Array.from(content.querySelectorAll('details[open]'),node=>node.dataset.month);
    months=forecast(ctx.state.cards,ctx.today,ctx.summary.rates);
    content.innerHTML=billOverview(ctx,months);
    for(const section of content.querySelectorAll('details')){
      section.ontoggle=()=>fill(section);
      if(expanded.includes(section.dataset.month)){section.open=true;fill(section);}
    }
  }
  const panel=sheet('未来 12 个月账单','',{cls:'tall',onRates(updated){if(updated)render();}});
  render();
}
function edit(card) {
  editForm(ctx,card,edited=>{
    if(card)replace([edited],'修改已保存');
    else if(commit({cards:[edited,...ctx.state.cards]},'号码已添加')){
      resetFilters();redrawAfterSave();
      if(ctx.page!=='wallet')go('wallet',true);else window.scrollTo(0,0);
    }
  });
}
function requestDelete(list) {
  if(!list.length)return toast('请先选择号码');
  confirmSheet('删除'+list.length+' 个号码？','这些号码及其全部续期记录将一并删除，无法撤销。若要保留历史支出，可以归档。','删除',()=>{
    const ids=new Set(list.map(c=>c.id));
    if(commit({cards:ctx.state.cards.filter(c=>!ids.has(c.id))},'已删除 '+list.length+' 个号码'))redrawAfterSave();
  },true);
}
function preference(key,value) {
  if(!commit({prefs:{...ctx.state.prefs,[key]:value}}))return draw();
  if(key==='theme' && document.startViewTransition && !ctx.state.prefs.reduced && !reduce && !matchMedia('(prefers-reduced-motion:reduce)').matches) {
    document.startViewTransition(draw);
  }else draw();
}
function toggleSearch(enable) {
  ctx.search=enable;ctx.query='';
  draw();window.scrollTo(0,0);
  if(enable) $('#query').focus();
}
function refreshResults() {
  recalc();
  if(ctx.batch) $('h1',view).textContent='已选 '+ctx.selected.size+' 项';
  $('#count').textContent=ctx.visible.length;
  $('#results').innerHTML=cardsBody(ctx);
}
function setBatch(on) {ctx.batch=on;ctx.selected.clear();draw();}
function changeMonth(direction) {
  const [y,m]=ctx.month.split('-').map(Number);
  const d=new Date(Date.UTC(y,m-1+direction,1));
  if(d.getUTCFullYear()<1900||d.getUTCFullYear()>9999)return;
  ctx.month=d.toISOString().slice(0,7);ctx.day='';draw();
}
function about() {
  const el=sheet('关于漫卡',`<div class="about"><img src="wallet.svg" width="130" alt=""><h2>漫卡 eSIM</h2><p>1.3.1</p></div>
    <p class="explain">用于管理 eSIM 和实体 SIM 的保号日期、周期、余额及续期支出。数据存储在本机，日期以北京时间为准。</p>
    <p class="hint">电话卡规则来自 eSIM Panel 收录的 BankNav 静态目录。联网汇率由 ExchangeRate.fun 提供。更新时仅下载公开报价，不上传卡包内容。汇率和套餐信息仅供参考，请以实际账单为准。</p>
    <details><summary>开源许可${icon('down',17)}</summary><pre></pre></details>`);
  $('pre',el).textContent='eSIM Panel\n'+panelLicense+'\nCryptoJS\n'+legacyLicense+'\n'+flagLicenses;
}

function handle(a,v) {
  if(top()?.busy)return;
  if(a==='close'){dismiss();return;}
  if(a==='save'){top()?.opts.submit?.();return;}
  if(a==='confirm'){top()?.opts.confirm?.();return;}
  if(top()?.opts.onAction){top().opts.onAction(a,v);return;}
  const c=ctx.state.cards.find(c=>c.id===v);
  const chosen=()=>ctx.visible.filter(c=>ctx.selected.has(c.id));
  switch(a) {
    case 'tab':go(v);break;
    case 'search':toggleSearch(!ctx.search);break;
    case 'privacy':preference('privacy',!ctx.state.prefs.privacy);break;
    case 'costs':ctx.metric=v;go('stats',true);break;
    case 'metric':ctx.metric=v;draw();animateView();break;
    case 'display-currency':chooseDisplayCurrency(ctx,code=>preference('displayCurrency',code));break;
    case 'forecast':showForecast();break;
    case 'balances':sheet('余额不足提醒',balanceList(ctx));break;
    case 'backup-reminder':backupReminder(ctx,n=>preference('backupAfter',n));break;
    case 'filters':filters(ctx,options=>{
      if(options)Object.assign(ctx,options);else resetFilters();
      draw();
    });break;
    case 'filter':ctx.filter=ctx.filter===v?'all':v;draw();break;
    case 'reset':resetFilters();draw();break;
    case 'archive-list':resetFilters({filter:'archive'});go('wallet',true);break;
    case 'batch':setBatch(!ctx.batch);break;
    case 'pick':if(ctx.selected.has(v))ctx.selected.delete(v);else ctx.selected.add(v);draw();break;
    case 'selectall':
      if(ctx.selected.size===ctx.visible.length) ctx.selected.clear();
      else ctx.selected=new Set(ctx.visible.map(c=>c.id));
      draw();break;
    case 'detail':showDetail(v);break;
    case 'open-site':{
      const url=c.tasks.url;
      confirmSheet('在浏览器打开网址？','此地址来自卡片，请确认属于运营商。 '+url,'打开',()=>{
        if(native){
          if(!native.openSite(url))toast('无法打开，请检查浏览器或网址');
        }else window.open(url,'_blank','noopener,noreferrer');
      });
      break;
    }
    case 'copy':
      if(native){native.copy(c.number);toast('号码已复制');}
      else navigator.clipboard.writeText(c.number).then(()=>toast('号码已复制')).catch(()=>toast('未能复制号码'));
      break;
    case 'edit':edit(c);break;
    case 'add':edit();break;
    case 'renew':case 'renew-batch':{
      const batch=a==='renew-batch', list=batch?chosen():[c];
      if(!list.length)return toast('请先选择号码');
      const eligible=list.filter(c=>!c.noRenewal&&!c.archived);
      if(!eligible.length)return toast('已归档或无需保号的号码不能续期');
      const open=()=>renewForm(ctx,eligible,batch,changed=>replace(changed,'已登记 '+changed.length+' 个号码的续期'));
      if(eligible.length<list.length)confirmSheet('仅续期符合条件的号码？','将跳过 '+(list.length-eligible.length)+' 个已归档或无需保号的号码。','继续',open);
      else open();
      break;
    }
    case 'undo':
      confirmSheet('撤销上次续期？','将恢复原日期，并移除这笔支出。'+(c.renewalHistory.slice(-1)[0]?.balanceAfter===c.balance?'同时还原上次扣减的本机余额。':'')+(c.renewalHistory.slice(-1)[0]?.source==='auto'?'同时关闭自动延期，避免下次检查时再次延期。':''),'撤销',()=>replace([undo(c)],'已撤销续期'),true);break;
    case 'archive':replace([{...c,archived:!c.archived}],c.archived?'号码已恢复':'已归档，可在设置中恢复');break;
    case 'remove':requestDelete([c]);break;
    case 'remove-batch':requestDelete(chosen());break;
    case 'month':changeMonth(Number(v));break;
    case 'today':ctx.month=ctx.today.slice(0,7);ctx.day=ctx.today;draw();break;
    case 'day':ctx.day=ctx.day===v?'':v;draw();break;
    case 'theme':preference('theme',v);break;
    case 'frequency':preference('daily',v==='daily');break;
    case 'test':native?.testAlert();break;
    case 'permission':native?.requestAlerts();break;
    case 'rates':ratesForm(ctx,(rates,rateInterval)=>{
      if(commit({rates,prefs:{...ctx.state.prefs,rateInterval}},'汇率设置已保存')){
        redrawAfterSave();
        checkRates();
      }
    });break;
    case 'import':case 'export':
      backupForm(ctx,a==='import',next=>{
        if(commit(next,'已恢复 '+next.cards.length+' 张卡')){
          resetFilters();redrawAfterSave();go('wallet',true);
        }
      },()=>{
        if(!commit({backup:{lastExport:Date.now(),changes:0}}))return false;
        draw();return true;
      });break;
    case 'about':about();break;
  }
}
document.addEventListener('click',e=>{
  const target=e.target.closest('[data-act]');
  if(!target||!ctx.state||target.closest('[inert]'))return;
  const {act,val}=target.dataset;
  try{handle(act,val);}catch(error){toast(error.message||'操作失败');}
});
view.addEventListener('input',e=>{
  if(e.target.id==='query'){ctx.query=e.target.value;refreshResults();}
});
view.addEventListener('change',e=>{
  const {id,checked}=e.target;
  if(id==='alerts' && checked && !native?.canNotify()){
    e.target.checked=false;
    if(!native)return toast('本机通知请在 Android 应用中开启');
    pendingNotify=true;native.requestAlerts();return;
  }
  if(['reduced','privacy','opaque','alerts','balanceAlerts'].includes(id))preference(id,checked);
});
window.permissionChanged=ok=>{
  pendingNotify=false;
  if(ok && !ctx.state.prefs.alerts)preference('alerts',true);
  else if(!ok)toast('通知未开启，请在系统设置中允许通知');
};
window.goBack=()=>{
  if(top())dismiss();
  else if(ctx.batch)setBatch(false);
  else if(ctx.page==='wallet'&&ctx.search)toggleSearch(false);
  else if(ctx.page!=='wallet')go('wallet');
  else if(ctx.filter!=='all'||ctx.tag||ctx.kind){resetFilters();draw();}
  else return false;
  return true;
};
window.deviceChanged=(t,b,l,r,keyboard,font,dark,reduceMotion,calendar)=>{
  for(const [k,n] of Object.entries({t,b,l,r}))root.style.setProperty('--'+k,n+'px');
  root.style.setProperty('--font',font);
  root.classList.toggle('keyboard',keyboard);
  root.classList.toggle('large',font>=1.35);
  reduce=reduceMotion;deviceDark=dark;environment();
  if(calendar && !stack.length){ctx.day='';ctx.month=todayString().slice(0,7);go('calendar',true);}
};
window.refreshWallet=()=>{
  if(!ctx.state)return;
  try {
    const next=load();
    if(stack.length){
      stale=next.revision!==ctx.state.revision;
      ctx.exchange.check(next.prefs.rateInterval);
      return;
    }
    if(next.revision!==ctx.state.revision || ctx.today!==todayString() || ctx.page==='settings'){
      stale=false;ctx.state=next;draw();
    }
    if(pendingNotify && native?.canNotify())window.permissionChanged(true);
    checkRates();
  } catch { toast('无法刷新本机数据'); }
};
new MutationObserver(()=>{if(stale&&!stack.length)window.refreshWallet();}).observe($('#layers'),{childList:true});
window.addEventListener('storage',window.refreshWallet);
function checkRates() {
  if(ctx.state && !document.hidden)ctx.exchange.check(ctx.state.prefs.rateInterval);
}
document.addEventListener('visibilitychange',checkRates);
window.addEventListener('online',checkRates);
if(!native) {
  const updateTheme=e=>{deviceDark=e.matches;environment();};
  if(media.addEventListener)media.addEventListener('change',updateTheme);
  else media.addListener(updateTheme);
}
setInterval(()=>{
  if(document.hidden || !ctx.state)return;
  if(!stack.length && (todayString()!==ctx.today || new Date().getUTCHours()===2 && new Date().getUTCMinutes()===0))window.refreshWallet();
  else if(nextRates(ctx.state.prefs.rateInterval,ctx.exchange.cache)<=Date.now())checkRates();
},60000);
root.dataset.boot='read';
ctx.state=load();
ctx.exchange=rateClient(native,updated=>{
  // Keep search focus and all open forms intact while the totals change.
  if(ctx.page==='settings' || ctx.page==='stats' || (updated && ctx.page==='wallet' && !ctx.search))draw();
  else if(updated)recalc();
  for(const item of stack)item.opts.onRates?.(updated);
});
window.ratesUpdated=ctx.exchange.done;
root.dataset.boot='render';
selectTab=mountTabs(tabs,go);
draw();
root.dataset.boot='ready';
checkRates();
