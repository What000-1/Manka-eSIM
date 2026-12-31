import { $,btn,close,confirmSheet,esc,formError,ib,icon,line,original,reduced,segment,sheet,toggle,top,toast } from './ui.js';
import { PHONE_CARDS, addCalendarCycle, cleanCard, cleanRates, formatCycle, labels, newId, normalize, presets, renew, restore, units } from './model.js';
import { currencies } from './currencies.js';
import { DEFAULT_CNY_RATES, isCnyCode } from './shared/costs.js';
import { nextRates, rateTime } from './exchange.js';
import { CURRENCY_NAMES } from './shared/currencies.js';
import { KEEP_METHODS,validateTasks } from './shared/validation.js';
import { balanceStatus,displayCode,backupLimits } from './planning.js';
import { pack, unpack } from './backup.js';
import { identifyRegion, presetRegions, regionCode, regionList, regions } from './shared/regions.js';
import { flag, flagPreview } from './flag.js';

const error='<p class="error" role="alert" tabindex="-1"></p>';
const value=(el,name)=>$('#'+name,el).value.trim();
function field(id,label,v='',type='text',attrs='') {
  return `<label class="field"><span>${label}</span><input type="${type}" id="${id}" value="${esc(v)}" ${attrs}></label>`;
}
function option(k,v,selected) {
  return `<option value="${esc(k)}" ${k===selected?'selected':''}>${esc(v)}</option>`;
}
function choice(id,label,entries,v) {
  return `<label class="field"><span>${label}</span><select id="${id}">${entries.map(([key,name])=>option(key,name,v)).join('')}</select></label>`;
}
const pair = (a,b)=>`<div class="pair">${a}${b}</div>`;
const unitKeys=Object.keys(units);
function cycleFields(){
  const buttons=unitKeys.map(key=>`<label>
    <input type="radio" name="cycleUnit" value="${key}">
    <span>${units[key].replace(/^个/,'')}</span></label>`).join('');
  return `<div class="cycle-row">
    ${field('cycle','保号周期 *','','number','min="1" step="1" max="36500" inputmode="numeric"')}
    <div class="unit-field"><span id="unitLabel">单位</span>
      <div class="units" id="unit" role="radiogroup" aria-labelledby="unitLabel">${buttons}</div>
    </div></div>`;
}
// Leave ordinary taps, focus and arrow keys to the native radio buttons.
// A horizontal drag only previews the unit until the finger is lifted.
function mountUnits(group,changed){
  const inputs=Array.from(group.querySelectorAll('input'));
  const position=at=>group.style.setProperty('--at',at);
  const select=value=>{
    const i=Math.max(0,unitKeys.indexOf(value));
    inputs[i].checked=true;
    position(i);
  };
  group.onchange=e=>{select(e.target.value);changed();};
  let start,track,suppressClick=false;
  group.onpointerdown=e=>{
    if(!e.isPrimary || e.button!==0)return;
    suppressClick=false;
    start={x:e.clientX,y:e.clientY,id:e.pointerId};
  };
  function preview(x){
    const v=(x-track.left)/track.step-.5;
    const pos=Math.max(0,Math.min(inputs.length-1,v));
    position(pos);
    const i=Math.round(pos);
    if(i!==track.index){
      if(track.index!=null)inputs[track.index].parentNode.classList.remove('over');
      inputs[i].parentNode.classList.add('over');
      track.index=i;
    }
  }
  group.onpointermove=e=>{
    if(start?.id!==e.pointerId)return;
    if(!track){
      const dx=Math.abs(e.clientX-start.x),dy=Math.abs(e.clientY-start.y);
      if(dy>dx && dy>6){start=null;return;}
      if(dx<8 || !group.setPointerCapture)return;
      const first=inputs[0].getBoundingClientRect();
      group.setPointerCapture(e.pointerId);
      track={left:first.left,step:first.width};
      group.classList.add('sliding');
    }
    preview(e.clientX);
  };
  function finish(e,commit){
    if(start?.id!==e.pointerId)return;
    start=null;
    if(!track)return;
    if(commit)preview(e.clientX);
    const input=inputs[track.index];
    input.parentNode.classList.remove('over');
    group.classList.remove('sliding');
    track=null;
    suppressClick=commit;
    if(commit && !input.checked)input.click();
    else position(inputs.findIndex(n=>n.checked));
  }
  group.onpointerup=e=>finish(e,true);
  group.onpointercancel=e=>finish(e,false);
  // A touch starts with implicit capture on its radio. That radio's loss
  // bubbles here when the group takes over and is part of a normal drag.
  group.onlostpointercapture=e=>{if(e.target===group)finish(e,false);};
  // A fast sideways fling can consume the next tap in Chromium. Only cancel
  // touch scrolling after horizontal intent is clear; normal page pans pass.
  group.addEventListener('touchmove',e=>{
    if(track && e.cancelable)e.preventDefault();
  },{passive:false});
  group.addEventListener('click',e=>{
    if(suppressClick && e.isTrusted && e.detail){e.preventDefault();suppressClick=false;}
  },true);
  return select;
}
function fee(cost,currency) {
  return pair(field('cost','单次费用',cost,'number','min="0" step="0.0001" max="1000000" inputmode="decimal" placeholder="可不填"'),
    `<div class="field"><span>币种</span>${btn('currency',`<span id="code">${esc(currency)}</span>${icon('down',16)}`,'picker','','aria-label="选择币种"')}</div>`);
}
function price(el) {
  const input=$('#cost',el);
  if (input.validity.badInput || !input.validity.valid) throw new Error('费用应为 0 至 1000000，最多 4 位小数');
  return {cost:input.value===''?null:Number(input.value),currency:$('#code',el).textContent.trim()};
}
function pickerSheet(title,placeholder,rows,onPick,cls=''){
  const hint=document.documentElement.classList.contains('large')?title.replace('选择','搜索'):placeholder;
  const search=`<div class="picker-search"><label class="searchbox">${icon('search',19)}<input type="search" id="find" aria-label="${esc(placeholder)}" placeholder="${esc(hint)}"></label></div>`;
  return sheet(title,`<div class="options">${rows}</div>`,{
    cls:'tall picker-sheet '+cls,toolbar:search,
    onAction(a,v){if(a==='option'){close();onPick(v);}},
  });
}
function selectFrom(title,placeholder,items,onPick) {
  function list(query) {
    const q=normalize(query);
    const dialSearch=/^\+\d/.test(query.trim()), matched=dialSearch?regionCode(query):'';
    const options=items.filter(i=>{
      if(i.flag && dialSearch)return regions[i.flag].dial.startsWith(q)||i.flag===matched;
      return normalize(i.text+' '+i.note+' '+(i.keywords||'')).includes(q);
    });
    return options.map(i=>{
      const art=i.flag?flag(i.flag,true):i.symbol?icon(i.symbol,22):'';
      const content=`<strong>${esc(i.text)}</strong><small>${esc(i.note)}</small>`;
      return btn('option',art+'<span class="option-copy">'+content+'</span>'+(i.selected?icon('check',18):''),
        'option'+(art?' with-flag':''),i.value,i.selected==null?'':`aria-pressed="${i.selected}"`);
    }).join('')||'<p class="hint">没有匹配项，请试试其他关键词。</p>';
  }
  const el=pickerSheet(title,placeholder,list(''),onPick);
  $('#find',el).oninput=e=>{ $('.options',el).innerHTML=list(e.target.value);$('.sheet-content',el).scrollTop=0; };
}
export function chooseDisplayCurrency(ctx,save) {
  const rates=ctx.summary.rates, current=displayCode(ctx.state,rates);
  const options=currencies(current,Object.keys(rates))('')
    .filter(item=>item.code!=='RMB' && rates[item.code]>0)
    .map(({code,label,search})=>({
      value:code,text:code+' · '+label,selected:current===code,keywords:search,
      note:code==='CNY'?'人民币基准':'1 '+code+' ≈ ¥'+Number(rates[code].toPrecision(8)),
    }));
  selectFrom('统计显示币种','搜索可折算的币种',options,code=>{if(code!==ctx.state.prefs.displayCurrency)save(code);});
}
export function backupReminder(ctx,save) {
  const {backup,prefs}=ctx.state;
  const html=`<p class="explain">每新增、修改或删除一张卡计 1 次。批量操作按张数计算，修改手填汇率也计 1 次。</p>
    ${choice('backupAfter','在卡包提醒备份',backupLimits.map(n=>[String(n),n?'每 '+n+' 次变更':'关闭提醒']),String(prefs.backupAfter))}
    <div class="group surface">${line('上次导出',backup.lastExport?rateTime(backup.lastExport):'尚未导出')}${line('未备份变更',backup.changes+' 次')}</div>
    <p class="hint">只在应用内提醒。完成加密导出后重新计数，取消或失败不会清零。</p>`;
  const el=sheet('备份提醒',html,{save:'保存',submit(){const n=Number(value(el,'backupAfter'));close();save(n);}});
}
function regionPicker(selected,auto,onPick){
  const first=[selected,auto.code,'CN','HK','MO','TW','GB','US','CA','JP','KR','SG','AU','NZ','TH','MY','DE','FR'];
  const alphabetical=regionList.slice().sort((a,b)=>regions[a].name.localeCompare(regions[b].name,'zh-CN'));
  const codes=[...new Set([...first,...alphabetical].filter(Boolean))];
  const automatic={value:'',symbol:'globe',text:'自动识别',selected:!selected,
    note:auto.code?'当前为'+regions[auto.code].name+'，随号码或运营商更新':'优先按国际区号，其次按运营商识别'};
  const choices=codes.map(code=>{
    const r=regions[code];
    return {value:code,flag:code,selected:code===selected,text:r.name,note:'+'+r.dial+' · '+code,
      keywords:r.en+(code==='GB'?' UK':code==='US'?' USA':'')};
  });
  selectFrom('选择旗帜','搜索国家、地区或区号',[automatic,...choices],onPick);
}
function currencyPicker(el,extras=[]) {
  const field=$('#code',el), current=field.textContent.trim();
  const search=currencies(current,extras);
  let results=search(''), shown=0;
  // Search the entire catalog but mount only a screenful plus a buffer.
  // Size for either orientation so the list can still scroll after rotation.
  const chunk=Math.max(16,Math.ceil(Math.max(innerWidth,innerHeight,screen.height)/54)+3);
  function rows(){
    const next=results.slice(shown,shown+chunk);
    shown+=next.length;
    return next.map(({code,label})=>{
      const chosen=code===current;
      const content=`<strong>${esc(code)}</strong><span>${esc(label)}</span>`+(chosen?icon('check',19):'');
      return btn('option',content,'option currency-option',code,`aria-pressed="${chosen}"`);
    }).join('');
  }
  const picker=pickerSheet('选择币种','搜索币种或输入自定义代码',rows(),code=>{
    if(code===current)return;
    field.textContent=code;
    el.dispatchEvent(new Event('input'));
  },'currency-sheet');
  const scroll=$('.sheet-content',picker), list=$('.options',picker);
  $('#find',picker).oninput=e=>{
    results=search(e.target.value);
    shown=0;
    scroll.scrollTop=0;
    list.innerHTML=rows()||'<p class="hint">没有匹配项，请试试其他关键词。</p>';
  };
  function more(){
    if(shown<results.length)list.insertAdjacentHTML('beforeend',rows());
  }
  scroll.addEventListener('scroll',()=>{
    if(shown<results.length && scroll.scrollHeight-scroll.scrollTop-scroll.clientHeight<420)more();
  },{passive:true});
  list.addEventListener('focusin',e=>{if(e.target===list.lastElementChild)more();});
}
function group(...children) {
  return `<div class="group surface">${children.join('')}</div>`;
}

const kindSelector=kind=>segment('kind',[['esim','eSIM'],['sim','实体 SIM']],kind);
function blankEditor(){
  const form=document.createElement('form');
  form.noValidate=true;
  form.innerHTML=`${error}
    <div id="kind">${kindSelector('esim')}</div>
    ${btn('preset','<span id="brandIcon"></span><span id="brandText"></span>'+icon('right',16),'brand')}
    <p id="rule" class="hint"></p>
    ${field('name','名称 *','','text','maxlength="100" placeholder="如 giffgaff"')}
    <div class="phone-field">
      ${field('number','手机号码','','tel','maxlength="50" placeholder="选填，如 +44 7700 900123"')}
      ${btn('flag-region','','flag-picker','','id="flagPreview" aria-live="polite"')}
    </div>
    ${toggle('free','无需保号',false)}
    ${field('start','开始日期','','date','min="1900-01-01" max="9999-12-31"')}
    <div id="plan">
      ${cycleFields()}
      ${field('expires','到期日期 *','','date','min="1900-01-01" max="9999-12-31"')}
      <p class="hint" id="calc"></p>
      ${fee('','')}
      ${field('lead','提前提醒天数','','number','min="0" max="3650" inputmode="numeric"')}
      ${toggle('mute','暂停此卡提醒',false)}
      ${toggle('auto','自动延期',false,'到期时只更新日期，不会充值、发短信或记账。')}
      <div class="field"><span>保号操作清单</span>
        ${btn('keep-method','<span>不设置</span>'+icon('down',16),'picker','','id="keepType" aria-label="选择保号操作"')}</div>
      <div id="keepFields" hidden>
        <label class="field"><span>操作步骤 · 每行一步，最多 10 步</span><textarea id="keepSteps" rows="3" maxlength="500" placeholder="如核对套餐有效期&#10;完成充值并确认到账"></textarea></label>
        ${field('keepUrl','运营商网址','','url','maxlength="500" placeholder="选填，https://…" autocapitalize="off"')}
        <p class="hint">保存后可在号码详情勾选操作，续期后重置清单。</p>
      </div>
    </div>
    ${field('balance','当前余额','','text','maxlength="40" placeholder="如 10 或 10 HKD"')}
    <p id="balanceNote" class="hint" aria-live="polite"></p>
    <details open><summary>更多信息${icon('down',18)}</summary>
      ${field('account','账号或载体','','text','maxlength="120" placeholder="如备用手机、卡槽或邮箱"')}
      ${field('tags','标签','','text','maxlength="320" placeholder="用逗号分隔，最多 10 个"')}
      <label class="field"><span>备注</span><textarea id="remark" maxlength="500" rows="3" placeholder="充值方式、保号要求等"></textarea></label>
    </details>
    ${btn('save','保存修改','primary wide bottom')}`;
  return form;
}

// Let WebView initialise its native form controls after the first detail
// animation, only when idle. No wallet data goes into the staged form.
let staged,opened=false;
export function prepareEditor(panel){
  if(opened||staged||!window.requestIdleCallback)return;
  function idle(){
    if(opened||staged||document.hidden||top()?.el!==panel)return;
    const host=document.createElement('div');
    host.className='prepare-editor';
    host.setAttribute('aria-hidden','true');
    host.setAttribute('inert','');
    staged=blankEditor();
    staged.autocomplete='off';
    host.append(staged);
    document.body.append(host);
    // Detach before opening a different sheet, which may have its own fee fields.
    const detach=()=>{host.remove();panel.removeEventListener('click',detach,true);};
    panel.addEventListener('click',detach,true);
    // Break the initial layout into independent idle frames. Moving the
    // form out of its host on a tap always reveals every field immediately.
    let step=0;
    function advance(){
      if(!host.isConnected)return;
      if(opened||step===3||document.hidden||top()?.el!==panel){detach();return;}
      host.dataset.step=++step;
      requestAnimationFrame(()=>window.requestIdleCallback(advance));
    }
    advance();
  }
  if(reduced())window.requestIdleCallback(idle);
  else $('.sheet',panel).addEventListener('animationend',e=>{
    if(e.target===e.currentTarget)window.requestIdleCallback(idle);
  });
}
function editorFields(c,editing){
  opened=true;
  // A fast tap can arrive before or during idle preparation.
  const form=staged||blankEditor();
  staged=null;
  form.remove();
  form.removeAttribute('autocomplete');
  if(c.kind!=='esim')$('#kind',form).innerHTML=kindSelector(c.kind);
  const fields={name:c.name,number:c.number,start:c.startDate,cycle:c.cycle,expires:c.expireDate,
    keepType:c.tasks?.type,keepUrl:c.tasks?.url,keepSteps:c.tasks?.steps.join('\n'),
    cost:c.renewCost,lead:c.reminderDays,account:c.account,balance:c.balance,tags:c.tags.join('，'),remark:c.remark};
  for(const [key,v] of Object.entries(fields))$('#'+key,form).value=v??'';
  $('#keepFields',form).hidden=!c.tasks;
  $('#keepType span',form).textContent=KEEP_METHODS[c.tasks?.type]||'不设置';
  $('#code',form).textContent=c.renewCurrency||'';
  $('#free',form).checked=!!c.noRenewal;
  $('#mute',form).checked=!!c.muteReminders;
  $('#auto',form).checked=!!c.autoRenew;
  $('details',form).open=!!(c.account||c.tags.length||c.remark);
  if(!editing)$('[data-act="save"]',form).textContent='保存号码';
  return form;
}

export function editForm(ctx,card,save) {
  const c=card||{kind:'esim',startDate:ctx.today,cycle:1,cycleUnit:'month',reminderDays:15,tags:[],renewCurrency:'CNY'};
  let kind=c.kind,brandId=c.brandId||'',flagRegion=c.flagRegion||'',dirty=false;
  const preset=presets.get(brandId);
  let initial=!!preset?.initialCycle && !c.renewalHistory?.length && c.startDate &&
    addCalendarCycle(c.startDate,preset.initialCycle,preset.initialUnit)===c.expireDate;
  function currentRegion(manual=flagRegion){
    return identifyRegion({name:value(el,'name'),number:value(el,'number'),brandId,flagRegion:manual});
  }
  function updateFlag(){
    const preview=$('#flagPreview',el), info=currentRegion();
    const use=info.code+'-'+info.source+'-'+(info.dial||'');
    if(preview.dataset.region===use)return;
    preview.dataset.region=use;
    preview.innerHTML=flagPreview(info);
    preview.setAttribute('aria-label','选择旗帜，'+(regions[info.code]?.name||'自动识别'));
  }
  function applyBrand(){
    const p=presets.get(brandId);
    $('.error',el).textContent='';
    $('#name',el).removeAttribute('aria-invalid');
    $('#brandIcon',el).innerHTML=flag(presetRegions.get(brandId),true)||icon('globe',20);
    $('#brandText',el).textContent=p?p.region+' · '+p.name:'从 '+PHONE_CARDS.length+' 个运营商预设中选择';
    $('#rule',el).textContent=p?p.rule+' 请以运营商实际规则为准。':'';
    updateFlag();
  }
  function currentUnit(){
    return $('#unit input:checked',el).value;
  }
  function updateDate() {
    const p=presets.get(brandId);
    try {
      const date=addCalendarCycle(value(el,'start'),initial?p.initialCycle:Number(value(el,'cycle')),initial?p.initialUnit:currentUnit());
      $('#expires',el).value=date;
      $('#calc',el).textContent=initial?'首期 4 年，之后按年续期。':'按周期计算，可根据账单手动修改。';
    } catch {
      $('#expires',el).value='';
      $('#calc',el).textContent='请核对开始日期和保号周期。';
    }
  }
  function setPlan() {
    const free=$('#free',el).checked;
    $('#plan',el).hidden=free;
    if (!free && !value(el,'expires')) updateDate();
    balanceHint();
  }
  function balanceHint(){
    const note=$('#balanceNote',el), balance=value(el,'balance');
    const card={balance,renewCost:Number(value(el,'cost')),renewCurrency:$('#code',el).textContent.trim()};
    const info=balanceStatus(card);
    note.classList.toggle('warn',!!info?.low);
    if($('#free',el).checked || !balance || !card.renewCost)note.textContent='';
    else if(!info)note.textContent='余额将按原文保存。输入数字或同币种金额即可估算续期次数。';
    else note.textContent=info.remaining?'按当前费用还可续 '+info.remaining+' 次。':'余额不足，下次续期还差 '+original(info.shortfall,card.renewCurrency)+'。';
  }
  function onAction(a,v) {
    if (a==='kind') {kind=v;dirty=true;$('#kind',el).innerHTML=kindSelector(kind);}
    if (a==='keep-method'){
      const current=value(el,'keepType');
      const choices=[['','不设置'],...Object.entries(KEEP_METHODS)].map(([key,text])=>({
        value:key,text,note:key?'可填写操作步骤和运营商网址':'不显示保号清单',selected:key===current,
      }));
      selectFrom('选择保号操作','搜索保号方式',choices,key=>{
        if(key===current)return;
        $('#keepType',el).value=key;
        $('#keepType span',el).textContent=KEEP_METHODS[key]||'不设置';
        $('#keepFields',el).hidden=!key;
        dirty=true;
      });
    }
    if (a==='currency') currencyPicker(el,Object.keys(ctx.summary.rates));
    if (a==='flag-region') regionPicker(flagRegion,currentRegion(''),code=>{
      if(code===flagRegion)return;
      flagRegion=code;dirty=true;updateFlag();
    });
    if (a==='preset') {
      selectFrom('选择运营商','搜索品牌、地区或区号',[{text:'自定义',value:'',symbol:'globe',selected:!brandId,note:'手动设置保号规则'},
        ...PHONE_CARDS.map(p=>{
          const code=presetRegions.get(p.id), r=regions[code];
          return {value:p.id,flag:code,selected:p.id===brandId,text:p.region+' · '+p.name,note:p.rule,
            keywords:code+' '+r.en+' +'+r.dial};
        })],id=>{
        const p=presets.get(id);
        if(p && (!value(el,'name') || value(el,'name')===presets.get(brandId)?.name)) $('#name',el).value=p.name;
        brandId=id;dirty=true;initial=!!p?.initialCycle;
        if(p) {
          $('#free',el).checked=!!p.noRenewal;
          $('#cycle',el).value=p.cycle||'';
          setUnit(p.unit||'day');
          updateDate();
        }
        applyBrand();setPlan();
      });
    }
  }
  function submit() {
    try {
      const free=$('#free',el).checked;
      const requireField=(id,msg)=>{if(!value(el,id)) throw Object.assign(new Error(msg),{field:id});};
      requireField('name','请填写号码名称');
      if(!card || c.startDate) requireField('start','请填写开始日期');
      if(!free){
        requireField('cycle','请填写保号周期');
        requireField('expires','请填写到期日期');
        requireField('lead','请填写提前提醒天数，可设为 0');
      }
      const {cost,currency}=free?{cost:null,currency:''}:price(el);
      const type=value(el,'keepType');
      const tasks=free?(c.tasks?{...c.tasks,done:[]}:null):type?validateTasks({
        type,steps:value(el,'keepSteps').split('\n').map(s=>s.trim()).filter(Boolean),url:value(el,'keepUrl'),
      }):null;
      const changed=JSON.stringify(tasks)!==JSON.stringify(c.tasks?{...c.tasks,done:[]}:null);
      if(!changed && tasks)tasks.done=c.tasks.done;
      const history=changed?c.renewalHistory?.map(({previousDone,...entry})=>entry):c.renewalHistory;
      const edited=cleanCard({...c,id:card?.id||newId(),createdAt:card?c.createdAt:new Date().toISOString(),
        tasks,renewalHistory:history,
        brandId,kind,flagRegion,name:value(el,'name'),number:value(el,'number'),noRenewal:free,
        startDate:value(el,'start')||null,expireDate:value(el,'expires'),cycle:Number(value(el,'cycle')),
        cycleUnit:currentUnit(),reminderDays:free?15:Number(value(el,'lead')),muteReminders:!free&&$('#mute',el).checked,
        autoRenew:!free&&$('#auto',el).checked,renewCost:cost,renewCurrency:currency,account:value(el,'account'),
        balance:value(el,'balance'),tags:value(el,'tags').split(/[,，、\n]+/).map(t=>t.trim()).filter(Boolean),remark:value(el,'remark')});
      save(edited);
    } catch(e){ formError(el,e.message,e.field?$('#'+e.field,el):null); }
  }
  const el=sheet(card?'编辑号码':'添加号码',editorFields(c,!!card),{cls:'tall editor',save:'保存',submit,dirty:()=>dirty,onAction});
  const setUnit=mountUnits($('#unit',el),()=>{
    dirty=true;initial=false;
    $('.error',el).textContent='';
    updateDate();
  });
  setUnit(c.cycleUnit||'month');
  applyBrand();setPlan();
  el.oninput=e=>{
    if(e.target.name==='cycleUnit')return;
    dirty=true;
    $('.error',el).textContent='';
    e.target.removeAttribute?.('aria-invalid');
    const id=e.target.id;
    if(id==='balance'||id==='cost'||e.target===el)balanceHint();
    if(id==='name' || id==='number')updateFlag();
    if(id==='free') setPlan();
    if(id==='cycle'||id==='expires') initial=false;
    if(id==='start'||id==='cycle') updateDate();
    if(id==='expires') $('#calc',el).textContent='已手动设置到期日。';
  };
}

export function renewForm(ctx,list,batch,save) {
  const c=list[0];
  let mode='fromExpiry';
  const toggleMode=()=>segment('base',[['fromExpiry','从到期日'],['fromToday','从今天']],mode);
  const html=`${error}<div id="mode">${toggleMode()}</div><div class="group surface preview" id="preview"></div>
    ${batch?'<p class="hint">按每张卡的默认费用记账，未填费用的只更新日期。批量续期不改余额。</p>':fee(c.renewCost,c.renewCurrency).replace('单次费用','本次费用')}
    ${!batch && c.balance?'<div id="deductRow">'+toggle('deduct','从本机记录的余额扣减',false,'仅修改本机余额')+'</div>':''}
    <p class="hint">请在完成实际保号操作后登记，不会向运营商付款。</p>${btn('save','确认续期','primary wide bottom')}`;
  function preview(){
    $('#preview',el).innerHTML=list.map(c=>{
      let date;
      try{date=renew(c,mode).expireDate;}catch{date='日期超出范围';}
      return `<div class="history"><strong>${esc(c.name)}</strong><b>${batch?esc(original(c.renewCost,c.renewCurrency)):formatCycle(c)}</b><span>${c.expireDate} → ${date}</span></div>`;
    }).join('');
  }
  function showDeduction(){
    const row=$('#deductRow',el);
    if(!row)return;
    let info;
    try{const {cost,currency}=price(el);info=balanceStatus(c,cost,currency);}catch{}
    const toggle=$('#deduct',row);
    toggle.disabled=!info?.after;
    if(toggle.disabled)toggle.checked=false;
    $('small',row).textContent=toggle.disabled?'余额不足、币种不同或金额无效，保留原余额。':
      ctx.state.prefs.privacy?'只修改记录，不实际付款。':'扣减后余额为 '+info.after+'。';
  }
  const el=sheet(batch?'批量续期 · '+list.length+' 张':'登记续期',html,{
    onAction(a,v){
      if(a==='base'){mode=v;$('#mode',el).innerHTML=toggleMode();preview();}
      if(a==='currency') currencyPicker(el,Object.keys(ctx.summary.rates));
    },
    submit(){
      try {
        const options=batch?{source:'batch'}:{...price(el),deduct:$('#deduct',el)?.checked};
        const updated=list.map(c=>renew(c,mode,options));
        save(updated);
      }catch(e){formError(el,e.message);}
    }
  });
  el.oninput=showDeduction;
  preview();showDeduction();
}

export function filters(ctx,apply) {
  const tags=[...new Set([].concat(...ctx.state.cards.map(c=>c.tags)))];
  const html=choice('status','到期状态',Object.entries(labels),ctx.filter)+
    choice('type','卡片类型',[['','全部类型'],['esim','eSIM'],['sim','实体 SIM']],ctx.kind)+
    choice('tag','标签',[['','全部标签'],...tags.map(t=>[t,t])],ctx.tag)+
    pair(choice('sort','排序方式',[['date','到期日'],['name','名称'],['created','添加时间']],ctx.sort),
      choice('order','顺序',[['asc','升序'],['desc','降序']],ctx.desc?'desc':'asc'))+
    `<div class="actions bottom">${btn('reset','重置','secondary')}${btn('save','应用','primary')}</div>`;
  const el=sheet('排序与筛选',html,{submit(){
    const filters={tag:value(el,'tag'),kind:value(el,'type'),sort:value(el,'sort'),desc:value(el,'order')==='desc',filter:value(el,'status')};
    close();apply(filters);
  },onAction(a){if(a==='reset'){close();apply(null);}}});
}

export function ratesForm(ctx,save) {
  const exchange=ctx.exchange, saved=ctx.state.prefs.rateInterval;
  const modes=[['manual','手动'],['hours','按小时'],['daily','每天'],['monthly','每月']];
  const hours=Array.from({length:23},(_,i)=>[String(i+1),'每 '+(i+1)+' 小时']);
  let mode=saved.endsWith('h')?'hours':saved, custom={...ctx.state.rates}, dirty=false, refreshing=false;
  const interval=()=>mode==='hours'?value(el,'rateHours')+'h':mode;
  const html=`${error}<section class="surface rate-sync">
    <div class="rate-head"><div><h3>${icon('globe',19)}国际汇率</h3><small>ExchangeRate.fun</small></div>
      ${btn('refreshRates',icon('renew',17)+'<span>立即更新</span>','secondary')}</div>
    <div id="rateStatus" role="status" aria-atomic="true"></div>
    <h3 id="frequencyLabel">自动更新频率</h3>
    <div role="group" aria-labelledby="frequencyLabel">${segment('rateFrequency',modes,mode)}</div>
    ${choice('rateHours','更新间隔',hours,mode==='hours'?saved.slice(0,-1):'6')}
    <p id="ratePlan"></p>
  </section>
    <p class="hint">报价按小时发布，时间均为北京时间。只下载公开汇率，不上传卡包数据。</p>
    <div class="rate-head"><h3>人民币折算</h3>${btn('defaultRates','清除手填','text-btn')}</div>
    <p class="hint rate-help">1 单位外币折合的人民币金额。手填值优先，清空并保存即可恢复国际或内置汇率。</p>
    <div class="rate-add">${field('newCode','新币种','','text','placeholder="代码" maxlength="10"')}${field('newRate','人民币汇率','','number','inputmode="decimal" placeholder="汇率" step="any"')}${btn('addRate','添加','secondary')}</div>
    <label class="searchbox rate-search">${icon('search',19)}<input type="search" id="rateSearch" aria-label="搜索汇率" placeholder="搜索币种名称或代码"></label>
    <div class="group surface" id="rateList"></div><p class="hint" id="noRates" hidden>找不到该币种，可以在上方手动添加。</p>`;
  function showStatus() {
    const {cache,busy,error}=exchange;
    const refresh=$('[data-act="refreshRates"]',el);
    refresh.disabled=busy;
    refresh.setAttribute('aria-busy',String(busy));
    $('span',refresh).textContent=busy?'更新中…':'立即更新';
    $('#rateStatus',el).innerHTML=(error && !busy?'<p class="rate-warning">更新失败，已保留原汇率。请检查网络后重试。</p>':'')+
      (cache.syncedAt ? `<p>报价时间 <b>${rateTime(cache.quotedAt)}</b></p><p>上次同步 <b>${rateTime(cache.syncedAt)}</b></p>` :
        busy?'正在获取国际参考汇率…':'尚未同步，当前使用内置或手填汇率。');
    $('#rateHours',el).parentElement.hidden=mode!=='hours';
    const selected=interval(), due=nextRates(selected,cache);
    const timing=mode==='monthly'?'每月 1 日 09:00':mode==='daily'?'每天 09:00':'';
    let plan=timing;
    if(mode==='manual')plan='仅在点按「立即更新」时联网。';
    else if(!busy){
      const next=due<=Date.now()?'将在联网后更新':(cache.failedAt?'预计重试 ':'下次更新 ')+rateTime(due);
      plan=timing ? timing+' · '+next : next;
    }
    $('#ratePlan',el).textContent=(selected!==saved?'保存后生效。':'')+plan;
  }
  const rows=new Map();
  let find;
  function filterRates() {
    const matches=new Set(find(value(el,'rateSearch')).map(item=>item.code));
    let visible=0;
    for(const [code,row] of rows){
      row.hidden=!matches.has(code);
      if(!row.hidden)visible++;
    }
    $('#noRates',el).hidden=visible!==0;
  }
  function mark(row,code) {
    const manual=code in custom, market=code in exchange.cache.rates;
    const source=$('small',row);
    source.textContent=manual?'手填':market?'国际':DEFAULT_CNY_RATES[code]?'内置':'待补充';
    source.className=manual?'manual':market?'market':'';
    const fallback=market?Number(exchange.cache.rates[code].toPrecision(8)):DEFAULT_CNY_RATES[code];
    $('input',row).placeholder=fallback??'未设置';
    return fallback;
  }
  function updateRow(row,code) {
    const input=$('input',row);
    const fallback=mark(row,code);
    if(!input.hasAttribute('data-edited') && document.activeElement!==input)
      input.value=custom[code] ?? fallback ?? '';
  }
  function draw(reset=false) {
    const market=exchange.cache.rates, list=$('#rateList',el);
    if(reset){rows.clear();list.textContent='';}
    const codes=new Set([...ctx.summary.annual.unmapped,...ctx.summary.spent.unmapped,...Object.keys(custom),
      ...ctx.summary.annual.byCurrency.keys(),...ctx.summary.spent.byCurrency.keys(),
      ...Object.keys(DEFAULT_CNY_RATES),...Object.keys(market),...rows.keys()]);
    const added=document.createDocumentFragment();
    for(const code of codes){
      if(isCnyCode(code) || code==='未知币种')continue;
      let row=rows.get(code);
      if(!row){
        row=document.createElement('label');
        row.className='rate';
        row.innerHTML=`<span><b>${esc(code)}</b><small></small><span>${esc(CURRENCY_NAMES[code]||'自定义币种')}</span></span>
          <input inputmode="decimal" type="number" step="any" min="0" aria-label="${esc(code)} 人民币汇率" data-rate="${esc(code)}" placeholder="未设置">`;
        rows.set(code,row);
        added.appendChild(row);
      }
      // A refresh can finish while the user is entering a number. Never rebuild
      // or replace a focused input, a cleared override or an incomplete decimal.
      updateRow(row,code);
    }
    list.appendChild(added);
    find=currencies('',Array.from(rows.keys()));
    filterRates();
  }
  function add() {
    if([...el.querySelectorAll('[data-rate]')].some(i=>i.validity.badInput))throw new Error('请检查汇率输入');
    const code=value(el,'newCode').toUpperCase();
    if(!code || isCnyCode(code) || code==='未知币种' || !value(el,'newRate')) throw new Error('请填写外币代码与有效汇率');
    const updated=cleanRates({[code]:Number(value(el,'newRate'))});
    delete custom[code];
    custom={...updated,...custom};
    $('#newCode',el).value='';$('#newRate',el).value='';$('#rateSearch',el).value='';dirty=true;draw(true);
    $('.error',el).textContent='';toast('已添加 '+code+'，点保存生效');
  }
  const el=sheet('参考汇率',html,{save:'保存',cls:'tall rates-sheet',dirty:()=>dirty || interval()!==saved,
    onRates(updated){
      showStatus();
      if(updated)draw();
      if(refreshing && !exchange.busy){
        refreshing=false;
        if(!exchange.error)toast('已同步 '+Object.keys(exchange.cache.rates).length+' 种外币汇率');
      }
    },
    onAction(a,v){
      if(a==='rateFrequency'){
        mode=v;
        $('.seg',el).style.setProperty('--at',modes.findIndex(([key])=>key===mode));
        for(const b of el.querySelectorAll('.seg button'))b.setAttribute('aria-pressed',String(b.dataset.val===mode));
        showStatus();
      }
      if(a==='refreshRates'){refreshing=true;exchange.check(saved,true);}
      if(a==='defaultRates') confirmSheet('清除全部手填汇率？','保存后将使用国际报价或内置汇率。没有参考价的币种需重新填写。','清除',()=>{custom={};dirty=true;draw(true);});
      if(a==='addRate') try{add();}catch(e){formError(el,e.message);}
    },
    submit(){
      try {
        if([...el.querySelectorAll('input[type=number]')].some(i=>i.validity.badInput)) throw new Error('请检查汇率输入');
        if(value(el,'newCode')||value(el,'newRate'))add();
        save(cleanRates(custom),interval());
      }catch(e){formError(el,e.message);}
    }});
  el.oninput=e=>{
    const input=e.target,k=input.dataset.rate;
    if(input.id==='rateSearch')return filterRates();
    if(input.id==='rateHours')return showStatus();
    dirty=true;
    if(!k)return;
    input.setAttribute('data-edited','');
    if(!input.value)delete custom[k];else custom[k]=Number(input.value);
    mark(rows.get(k),k);
  };
  $('#rateHours',el).onchange=showStatus;
  el.addEventListener('focusout',e=>{
    const code=e.target.dataset.rate;
    if(code && rows.has(code))updateRow(rows.get(code),code);
  });
  showStatus();draw();
}

function readBackup(file) {
  return new Promise((resolve,reject)=>{
    const reader=new FileReader();
    reader.onload=()=>resolve(reader.result);
    reader.onerror=reader.onabort=()=>reject(new Error('无法读取备份，请重新选择文件'));
    reader.readAsText(file,'UTF-8');
  });
}
export function backupForm(ctx,reading,save,exported) {
  const html=`${error}
    <p class="explain">${reading?'支持漫卡和 eSIM Panel 1.0 加密备份。合并时同 ID 的记录将更新。':'包含所有号码、余额、保号清单、续期历史和手填汇率。请保管好密码，遗失后无法恢复。'}</p>
    ${reading?field('file','备份文件','','file','accept=".json,application/json"'):''}
    ${field('password','备份密码','','password',reading?'autocomplete="off"':'placeholder="至少 8 个字符" autocomplete="new-password"')}
    ${reading?choice('merge','恢复方式',[['merge','合并到卡包'],['replace','完全覆盖当前卡包']],'merge'):field('again','确认密码','','password','autocomplete="new-password"')}
    ${btn('save',reading?'读取并核对':'加密并导出','primary wide bottom')}`;
  const el=sheet(reading?'导入备份':'导出备份',html,{async submit() {
    const item=top();
    if(item.busy)return;
    const submit=$('[data-act="save"]',el),label=submit.textContent;
    submit.disabled=true;submit.textContent='处理中…';item.busy=true;
    try {
      const password=$('#password',el).value;
      if(reading){
        const file=$('#file',el).files[0];
        if(!file || file.size>16*1024*1024) throw new Error('请选择 16 MB 以内的备份文件');
        const incoming=await unpack(await readBackup(file),password);
        const replace=value(el,'merge')==='replace',next=restore(ctx.state,incoming,replace);
        const msg=replace?`当前 ${ctx.state.cards.length} 张卡将被备份中的 ${incoming.cards.length} 张替换，无法撤销。`:
          `备份共 ${incoming.cards.length} 张卡，合并后将有 ${next.cards.length} 张。同 ID 号码与同名自定义汇率将以备份为准。`;
        confirmSheet(replace?'覆盖当前卡包？':'合并备份？',msg,replace?'确认覆盖':'合并',()=>save(next),replace);
      } else {
        if(password!==$('#again',el).value) throw new Error('两次输入的密码不一致');
        const data=await pack(ctx.state,password);
        if(window.Wallet) {
          const ok=await new Promise(resolve=>{window.exported=resolve;window.Wallet.exportFile(data);});
          window.exported=undefined;
          if(!ok)throw new Error('文件未保存，请重新选择位置');
        } else {
          const anchor=document.createElement('a');
          anchor.download='manka-'+ctx.today+'.json';
          anchor.href=URL.createObjectURL(new Blob([data],{type:'application/json'}));anchor.click();
          setTimeout(()=>URL.revokeObjectURL(anchor.href),1000);
        }
        close();toast(exported()?'加密备份已导出':'文件已导出，本机变更计数未重置');
      }
    } catch(e) { formError(el,e.message); }
    finally {item.busy=false;submit.disabled=false;submit.textContent=label;}
  }});
}

