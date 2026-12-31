import {icon,btn,ib,esc,original,amount,toggle,segment,line} from './ui.js';
import {status,labels,presets,country,daysBetween,formatCycle,monthlyEvents,cycleDays} from './model.js';
import {regions} from './shared/regions.js';
import {flag} from './flag.js';
import {intervalLabel,rateTime} from './exchange.js';
import {balanceStatus,lowBalances,displayCode,backupDue} from './planning.js';
import {KEEP_METHODS} from './shared/validation.js';

const palette = ['#126aff','#11aa9c','#865cec','#ee8b2d','#de587d','#6390af'];
const headings={annual:'预估年度保号费',once:'全部号码各续一次合计',due:'30 天内待付',spent:'累计续期支出'};
const formatDay = iso=>iso.slice(5).replace('-',' 月 ')+' 日';
export function chip(card) {
  const code=country(card);
  if(code)return flag(code);
  let seed=0;
  for(const c of card.name) seed+=c.charCodeAt(0);
  return `<span class="avatar av-${seed%6}">${icon('sim',30)}</span>`;
}
export function badge(c,today) {
  const s=status(c,today);
  const days=c.expireDate?daysBetween(today,c.expireDate):0;
  const text=s==='late'?`已过期 ${-days} 天`:s==='archive'||s==='free'?labels[s]:!days?'今天到期':days===1?'明天到期':`剩 ${days} 天`;
  return `<span class="badge ${s}">${text}</span>`;
}
const phone = (c,hidden)=>c.number?(hidden?'•••• '+(c.number.length>6?c.number.slice(-4):''):esc(c.number)):c.kind==='sim'?'实体 SIM':'eSIM';
export function row(c,ctx) {
  const {today,selected,batch,state:{prefs:{privacy}}}=ctx;
  const checked=selected.has(c.id);
  return btn(batch?'pick':'detail',`
    ${batch?`<i class="cb">${checked?icon('check',15):''}</i>`:''}
    ${chip(c)}
    <span class="row-copy"><strong>${esc(c.name)}</strong><span>${phone(c,privacy)}</span></span>
    <span class="row-end">${badge(c,today)}<small>${c.expireDate?c.expireDate.replace(/-/g,'.'):(c.kind==='sim'?'实体 SIM':'eSIM')}</small></span>`,
    'card surface'+(checked?' selected':''),c.id,batch?`aria-pressed="${checked}"`:'');
}
function header(title,actions='') {
  return `<header class="bar"><h1 tabindex="-1">${title}</h1>${actions}</header>`;
}

// Conversion stays in full precision until the final label. Original fees and
// renewal records are never rewritten when switching the reporting currency.
function prices(ctx) {
  const {state,summary}=ctx, hidden=state.prefs.privacy;
  const code=displayCode(state,summary.rates), rate=summary.rates[code];
  const prefix=code==='CNY'?'¥':esc(code)+' ';
  const digits=['JPY','KRW','VND'].includes(code)?0:['BHD','KWD','OMR','JOD'].includes(code)?3:2;
  const number=cny=>amount(cny/rate,digits);
  const money=cny=>hidden?'••••':cny==null?'待补充':prefix+number(cny);
  function total(metric) {
    if(summary[metric].totalCny==null)return null;
    return summary.entries[metric].reduce((sum,e)=>sum+(e.cny||0),0);
  }
  return {code,prefix,number,money,total};
}
function overview(ctx) {
  const {summary:s,state:{prefs:{privacy}}}=ctx;
  const {money,total,number,prefix}=prices(ctx);
  const annual=total('annual');
  const monthly=annual==null?null:annual/12;
  const size=annual!=null && !privacy ? number(annual).length+prefix.length-1 : 0;
  const missing=s.annual.missing.length, absent=s.annual.unmapped.length;
  return `<section class="hero ${size>6?'long-value':''}">
    <div class="planet" aria-hidden="true"></div>
    <div class="hero-label">预估年度保号费 ${ib('privacy',privacy?'hidden':'eye',privacy?'显示金额和号码':'隐藏金额和号码','', '',19)}</div>
    ${btn('costs',`<span class="big-total ${size>11?'tiny':size>7?'reduced':''}">${privacy?'••••••':annual==null?'待补充':`<small>${prefix}</small>${number(annual)}`}</span>
    <span class="hero-foot">
      <span>月均保号费<b>${money(monthly)}</b></span>
      <span>30 天内待付<b>${money(total('due'))}</b></span>
      <span class="to-stats">${icon('right',17)}</span>
    </span>`,'hero-main','annual','aria-label="查看保号费统计"')}
    </section>
    ${missing||absent?btn('costs',icon('info',16)+[missing?`${missing} 张卡未填费用`:'',absent?`${absent} 种货币缺少汇率`:''].filter(Boolean).join('，')+'，未计入预估'+icon('right',14),'notice','annual'):''}`;
}
export function empty(text,sub,action='',picture=false) {
  return `<section class="empty">${picture?'<img src="wallet.svg" alt="" width="213" height="147">':`<span class="empty-symbol">${icon('sim',34)}</span>`}
    <h3>${text}</h3><p>${sub}</p>${action}</section>`;
}
export function cardsBody(ctx) {
  const {visible,filter,query,tag,kind,state}=ctx;
  if(!state.cards.length && !query && filter==='all'&&!kind&&!tag) {
    return empty('还没有号码','添加 eSIM 或实体 SIM，随时查看保号费用和到期日',btn('add',icon('plus',20)+'添加号码','primary add-first'),true);
  }
  if(!visible.length) return empty('没有匹配的号码','试试其他关键词或筛选条件',btn('reset','查看全部','secondary'));
  return `<div class="cards" id="cards">${visible.map(c=>row(c,ctx)).join('')}</div>`;
}
export function home(ctx) {
  const {state,summary:s,filter,batch,selected,query,search,tag,kind}=ctx;
  const counts={all:s.active.length,soon:0,late:0};
  for(const c of s.active) {const key=status(c,ctx.today);if(key in counts)counts[key]++;}
  const emptyStart=!state.cards.length;
  const alerts=lowBalances(state);
  const tools=batch?btn('batch','完成','text-btn strong'):ib('search','search','搜索号码','glass')+ib('add','plus','添加号码','blue', '',26);
  return header(batch?`已选 ${selected.size} 项`:'我的 eSIM',tools)+
    (!batch&&!search?overview(ctx):'')+
    (!batch&&!search&&alerts.length?btn('balances',icon('bell',16)+alerts.length+' 张卡的余额不够续两次'+icon('right',14),'notice'):'')+
    (!batch&&!search&&backupDue(state)?btn('export',icon('export',16)+state.backup.changes+' 次变更尚未备份，去导出'+icon('right',14),'notice backup-notice'):'')+
    (search?`<div class="search-bar"> <label class="searchbox surface">${icon('search',20)}<input type="search" aria-label="搜索号码" id="query" value="${esc(query)}" placeholder="搜索名称、号码、标签或备注"></label>${btn('search','取消','text-btn')}</div>`:'')+
    `<div class="section-title"><h2>${filter==='archive'?'已归档':'号码列表'} <span class="count" id="count">${ctx.visible.length}</span></h2>
    ${emptyStart?btn('import',icon('import',17)+'导入备份','text-btn'):batch?btn('selectall','全选','text-btn'):btn('batch','选择','text-btn')}
    ${emptyStart?'':ib('filters','filter','排序与筛选',tag||kind||!Object.keys(counts).includes(filter)?'active':'')}</div>`+
    (emptyStart?'':`<div class="filters">${Object.entries(counts).map(([key,n])=>btn('filter',labels[key]+` <b>${n}</b>`,'filter '+key,key,`aria-pressed="${filter===key}"`)).join('')}</div>`)+
    (kind||tag||!(filter in counts)?btn('reset',[!(filter in counts)?labels[filter]:'',esc(tag),kind==='sim'?'实体 SIM':kind?'eSIM':''].filter(Boolean).join(' · ')+icon('close',14),'reset'):'' )+
    `<div id="results" aria-live="polite">${cardsBody(ctx)}</div>`+
    (batch?`<div class="batchbar glass">${btn('remove-batch',icon('trash',19)+'删除','text-btn red')}${btn('renew-batch',icon('renew',18)+'批量续期','primary')}</div>`:'');
}

export function calendar(ctx) {
  const {month,day,today,state:{cards,prefs:{privacy}}}=ctx;
  const [year,m]=month.split('-').map(Number);
  const from = (new Date(Date.UTC(year,m-1,1)).getUTCDay()+6)%7, days=new Date(Date.UTC(year,m,0)).getUTCDate();
  const list=monthlyEvents(cards,month);
  const events=day?list.filter(c=>c.expireDate===day):list;
  const otherDue = !day && month===today.slice(0,7)
    ? cards.filter(c=>!list.includes(c) && ['late','soon'].includes(status(c,today)))
      .sort((a,b)=>a.expireDate.localeCompare(b.expireDate)) : [];
  const dots=new Set(list.map(c=>c.expireDate));
  const buttons=Array.from({length:days},(_,i)=>{
    const date=month+'-'+String(i+1).padStart(2,'0'), due=dots.has(date);
    return btn('day',String(i+1),['day',date===today?'today':'',due?'event':'',date<today?'past':''].join(' '),date,
      `aria-label="${m} 月 ${i+1} 日${due?'，有号码到期':''}" aria-pressed="${date===day}"`);
  });
  return header('到期日历',btn('today','今天','glass text-btn'))+
    `<section class="month surface"><div class="month-head">${ib('month','left','上个月','','-1')}<h2>${year} 年 ${m} 月</h2>${ib('month','right','下个月','','1')}</div>
    <div class="month-grid">${[...'一二三四五六日'].map(n=>`<span>${n}</span>`).join('')}${'<i></i>'.repeat(from)}${buttons.join('')}</div>
    </section><div class="section-title"><h2>${day?formatDay(day):'本月到期'} <span class="count">${events.length}</span></h2>${day?btn('day','查看整月','text-btn',''):''}</div>`+
    (events.length?`<div class="cards">${events.map(c=>row(c,ctx)).join('')}</div>`:
      otherDue.length?'<p class="hint">本月暂无号码到期。</p>':
      empty('没有到期的号码',day?'可以点选其他日期查看。':'这里按每张卡的下次到期日排列。',btn('add',icon('plus',18)+'添加号码','secondary')))+
    (otherDue.length?`<div class="section-title"><h2>跨月到期提醒 <span class="count">${otherDue.length}</span></h2></div>
      <div class="cards">${otherDue.map(c=>row(c,ctx)).join('')}</div>`:'');
}
function ring(bucket,rates,hidden,money) {
  const data=[...bucket.byCurrency.entries()].map(([code,cost])=>({code,cost,cny:rates[code]?cost*rates[code]:null})).sort((a,b)=>b.cny-a.cny);
  const total=data.reduce((sum,d)=>sum+(d.cny||0),0);
  let start=0;
  const stops=data.filter(d=>d.cny).map((d,i)=>{
    const prev=start;
    start+=100*d.cny/total;
    return `${palette[i%6]} ${prev}% ${start}%`;
  });
  const legend=data.map((d,i)=>`<div class="legend-row"><i style="--dot:${palette[i%6]}"></i><div><b>${esc(d.code)}</b><small>${hidden?'••••':Number(d.cost.toFixed(4)).toLocaleString('zh-CN',{maximumFractionDigits:4})}</small></div><strong>${d.cny==null?'缺汇率':money(d.cny)}</strong></div>`).join('');
  return `<div class="breakdown surface"><div class="ring-wrap"><div class="ring" style="${total?`background:conic-gradient(${stops.join(',')})`:''}"></div><div><b>${data.length}</b>种币种</div></div><div class="legend">${legend||'<p class="hint">还没有费用记录</p>'}</div></div>`;
}
export function stats(ctx) {
  const {state:{prefs:{privacy}},summary:s,metric}=ctx;
  const {cache,error,busy}=ctx.exchange;
  const {code,money,total}=prices(ctx);
  const hasQuotes=(cache.rates[code] && !ctx.state.rates[code]) || s.entries[metric].some(e=>cache.rates[e.code] && !ctx.state.rates[e.code]);
  const marketTime=hasQuotes?' 国际报价时间为 '+rateTime(cache.quotedAt)+'（北京时间）。':'';
  const b=s[metric],entries=s.entries[metric];
  const help={
    annual:'按单次费用 × 365 ÷ 周期实际天数估算。仅统计在用且需要保号的号码。',
    once:'每个需要保号的在用号码按当前单次费用计入一次，不受本次到期日期限制。',
    due:'从今天起 30 天内的预计费用，另计每张已过期卡一次。短周期按到期次数计算。',
    spent:'每张卡保留最近 20 条续期记录。含已归档号码的已记支出，自动延期不计费。',
  };
  const list=entries.map(e=>{
    const meta=metric==='spent'?e.date:metric==='due'?e.card.expireDate+' · '+e.times+' 次':formatCycle(e.card)+' / 次';
    return btn('detail',chip(e.card)+`<span class="row-copy"><strong>${esc(e.card.name)}</strong><span>${meta}</span></span><span class="row-end"><b>${money(e.cny)}</b><small>${privacy?'••••':esc(original(e.cost,e.code))}</small></span>`,'record',e.card.id);
  });
  return header('费用统计',btn('rates',icon('money',18)+'汇率','text-btn glass'))+
    segment('metric',[['annual','预估年费'],['once','各续一次'],['due','30 天内'],['spent','实际支出']],metric)+
    `<section class="stat-lead"><div>${headings[metric]}${ib('privacy',privacy?'hidden':'eye','切换金额显示','','',18)}</div><h2>${money(total(metric))}</h2>
    <p>${metric==='annual'?`${s.tracked.length} 个号码需保号 · 月均 ${money(b.totalCny==null?null:total('annual')/12)}`:metric==='spent'?`已记录 ${entries.length} 笔支出`:metric==='once'?`共 ${s.tracked.length} 个号码需保号`:`${entries.length+b.missing.length} 个号码待续期`}</p></section>`+
    `<div class="stat-tools">${btn('display-currency',icon('money',18)+esc(code)+icon('down',15),'text-btn glass','','aria-label="选择统计显示币种"')}${btn('forecast',icon('calendar',18)+'未来 12 个月账单'+icon('right',15),'text-btn glass')}</div>`+
    (code!==ctx.state.prefs.displayCurrency?'<p class="hint">所选币种缺少汇率，暂用人民币显示。</p>':'')+
    ring(b,s.rates,privacy,money)+
    (error&&!busy?btn('rates',icon('info',16)+'汇率更新失败，沿用原汇率'+icon('right',14),'notice'):'')+
    (b.unmapped.length?btn('rates',icon('info',16)+esc(b.unmapped.join('、'))+' 未折算，点按设置汇率'+icon('right',14),'notice'):'')+
    (b.missing.length?`<h3 class="sub">未填费用 · 未计入合计</h3><div class="group surface">${b.missing.map(c=>btn('edit',esc(c.name)+icon('right',16),'setting',c.id)).join('')}</div>`:'')+
    `<div class="section-title"><h2>${metric==='spent'?'支出记录':'费用明细'}</h2></div><p class="hint">${help[metric]} 金额按当前参考汇率折为${code==='CNY'?'人民币':' '+esc(code)}。${marketTime}</p>`+
    (list.length?`<section class="group surface">${list.join('')}</section>`:empty('暂无明细',metric==='spent'?'续期时填写本次费用，即可记录支出。':'添加保号费用后，可在此查看每张卡的明细。',btn('tab','去卡包','secondary','wallet')));
}
export function billOverview(ctx,months) {
  const {money}=prices(ctx);
  const count=months.reduce((n,m)=>n+m.count,0);
  const missing=months.some(m=>m.missing);
  const known=months.some(m=>m.rows.length>m.missing);
  const sum=months.reduce((n,m)=>n+(m.cny||0),0);
  const peak=Math.max(...months.map(m=>m.cny||0));
  return `<div class="bill-lead surface"><small>${ctx.today} 起 · 共 ${count} 次续期</small>
    <h2>${money(missing&&!known?null:sum)}</h2>
    <p>按当前费用与汇率估算，含本月剩余日期及之后 11 个月。已过期的卡按今天续期后继续推算。</p>
    ${missing?'<p class="warn">未填费用或缺少汇率的项目不计入合计。</p>':''}</div>
    <div class="bills">${months.map(m=>{
      const [year,month]=m.key.split('-');
      const width=ctx.state.prefs.privacy||!peak?0:(m.cny||0)*100/peak;
      return `<details class="surface" data-month="${m.key}"><summary>
        <span><strong>${year} 年 ${Number(month)} 月</strong>
          <small>${m.rows.length?m.rows.length+' 张卡 · '+m.count+' 次':'无待续费用'}${m.missing?' · 部分未计入':''}</small>
        </span><b>${money(m.cny)}</b>${icon('down',18)}
        ${ctx.state.prefs.privacy?'':`<i aria-hidden="true"><i style="width:${width}%"></i></i>`}</summary>
        <div class="bill-rows"></div></details>`;
    }).join('')}</div>`;
}
export function monthBills(ctx,month) {
  const {money}=prices(ctx);
  return month.rows.map(({card,date,times,cost,cny,overdue})=>{
    const meta=(overdue?'逾期补续':formatDay(date))+(times>1?' 起 · '+times+' 次':'');
    return btn('detail',chip(card)+`<span class="row-copy"><strong>${esc(card.name)}</strong><span>${meta}</span></span>
      <span class="row-end"><b>${money(cny)}</b><small>${ctx.state.prefs.privacy?'••••':esc(original(cost,card.renewCurrency))}</small></span>`,'record',card.id);
  }).join('')||'<p class="hint">本月没有需要续期的号码。</p>';
}
export function balanceList(ctx) {
  return '<p class="hint">按手填余额和单次费用估算。仅列出不足两次续期、且未静音的在用号码。</p><div class="group surface">'+
    lowBalances(ctx.state).map(card=>{
      const info=balanceStatus(card);
      const label=ctx.state.prefs.privacy?'••••':info.remaining?'仅够 1 次':'还差 '+esc(original(info.shortfall,card.renewCurrency));
      return btn('detail',chip(card)+`<span class="row-copy"><strong>${esc(card.name)}</strong><span>${card.expireDate} 到期</span></span><span class="row-end warn">${label}</span>`+icon('right',16),'record',card.id);
    }).join('')+'</div>';
}
function setting(act,symbol,title,note='') {
  return btn(act,icon(symbol,21)+`<span>${title}</span><small>${note}</small>`+icon('right',16),'setting');
}
export function settings(ctx) {
  const {prefs:p,cards}=ctx.state;
  const rateNote=intervalLabel(p.rateInterval)+(ctx.exchange.busy?' · 更新中':ctx.exchange.error?' · 更新失败':'');
  const can=window.Wallet?.canNotify();
  return header('设置')+`<h3 class="sub">外观与交互</h3><section class="group surface">
    <div class="theme">${segment('theme',[['system','跟随系统'],['light','浅色'],['dark','深色']],p.theme)}</div>
    ${toggle('privacy','隐藏金额和号码',p.privacy,'','eye')}
    ${toggle('reduced','减少动态效果',p.reduced,'','wave')}
    ${toggle('opaque','降低透明度',p.opaque,'','theme')}
    </section><h3 class="sub">保号管理</h3><section class="group surface">
    ${toggle('alerts','本机到期提醒',p.alerts&&can,'每天 10:00 左右检查（北京时间）','bell')}
    ${toggle('balanceAlerts','余额不足提醒',p.balanceAlerts,'不够续两次时在卡包提示，已开启的到期通知也会提醒。','wallet')}
    ${p.alerts && !can?setting('permission','info','开启通知权限'):''}
    ${p.alerts&&can?`<div class="theme">${segment('frequency',[['key','关键日期'],['daily','每天提醒']],p.daily?'daily':'key')}</div>${setting('test','bell','发送测试通知')}`:''}
    ${setting('rates','money','人民币参考汇率',rateNote)}
    ${setting('display-currency','globe','统计显示币种',esc(displayCode(ctx.state,ctx.summary.rates)))}
    ${setting('archive-list','archive','已归档号码',cards.filter(c=>c.archived).length+' 张')}
    </section><p class="hint">${p.daily?'在每张卡的提醒期内每天提醒。':'在提醒期首日和期内剩余 7、3、1 天时提醒。'}到期当天提醒，过期后每 7 天提醒一次。通知时间可能受系统省电影响。</p>
    <h3 class="sub">数据与备份</h3><section class="group surface">
    ${setting('backup-reminder','clock','备份提醒',p.backupAfter?'每 '+p.backupAfter+' 次变更':'已关闭')}
    ${setting('export','export','导出加密备份',cards.length+' 张')}
    ${setting('import','import','导入备份')}
    ${setting('about','info','关于漫卡','1.3.1')}
    </section><p class="hint">${ctx.state.backup.lastExport?'上次导出 '+rateTime(ctx.state.backup.lastExport)+'。':'尚未导出本机备份。'}${ctx.state.backup.changes?'有 '+ctx.state.backup.changes+' 次变更尚未备份。':''}卸载前请先导出备份。应用不会自动充值、发短信或安装 eSIM。</p>`;
}

function checklist(card,hide) {
  const tasks=card.tasks;
  if(!tasks)return '';
  const method=KEEP_METHODS[tasks.type], steps=tasks.steps.length?tasks.steps:[method];
  const completed=tasks.done.length;
  return `<div class="section-title"><h3>保号清单 · ${method}</h3><small id="keepCount" aria-live="polite">${completed} / ${steps.length}</small></div>
    <div class="group surface">${steps.map((step,i)=>`<label class="task-row">
      <input type="checkbox" data-task="${i}" ${tasks.done.includes(i)?'checked':''}>
      <span>${hide?'步骤 '+(i+1):esc(step)}</span></label>`).join('')}
      ${tasks.url?btn('open-site',icon('globe',18)+'<span>打开运营商网址</span>'+icon('right',16),'setting',card.id):''}</div>
    <p class="hint">操作需自行完成，勾选只记录进度。登记续期后重置清单。</p>`;
}
export function detail(c,today,hide) {
  const renewable = !c.archived&&!c.noRenewal, history=c.renewalHistory;
  const preset=presets.get(c.brandId);
  const region=regions[country(c)];
  const number=hide?'••••':esc(c.number);
  const last=history[history.length-1];
  const balance=balanceStatus(c);
  const ready=c.tasks && c.tasks.done.length===Math.max(1,c.tasks.steps.length);
  return `<div class="detail-head">${chip(c)}<h2>${esc(c.name)}</h2>${c.number?btn('copy',number+icon('copy',16),'text-btn',c.id):''}${badge(c,today)}</div>
    ${renewable?checklist(c,hide)+btn('renew',icon('renew',19)+'<span>'+(ready?'完成清单，登记续期':'登记续期')+'</span>','primary wide',c.id):''}
    <h3 class="sub">卡片信息</h3><div class="group surface">
    ${line('卡片类型',c.kind==='sim'?'实体 SIM':'eSIM')}
    ${region?line('国家或地区',esc(region.name)):''}
    ${preset?line('运营商',esc(preset.region+' · '+preset.name)):''}
    ${line('开始日期',c.startDate||'未记录')}
    ${!c.noRenewal?line('到期日期',c.expireDate)+line('保号周期',formatCycle(c))+
    line('单次费用',hide?'••••':esc(original(c.renewCost,c.renewCurrency)))+
    line('到期提醒',c.muteReminders?'已静音':c.reminderDays?'提前 '+c.reminderDays+' 天':'到期当天')+
    line('自动延期',c.autoRenew?'开启 · 只更新日期':'关闭'):''}
    ${c.account?line('账号或载体',hide?'••••':esc(c.account)):''}
    ${c.balance?line('当前余额',hide?'••••':esc(c.balance)):''}
    ${balance?line('预计可续',hide?'••••':balance.remaining?balance.remaining+' 次':'还差 '+esc(original(balance.shortfall,c.renewCurrency))):''}
    ${c.tags.length?line('标签',esc(c.tags.join(' · '))):''}
    ${c.remark?line('备注',esc(c.remark)):''}
    ${c.createdAt?line('添加日期',new Date(Date.parse(c.createdAt)+28800000).toISOString().slice(0,10)):''}</div>
    ${preset?`<p class="hint">预设参考 · ${esc(preset.rule)} 请以运营商实际规则为准。</p>`:''}
    <div class="section-title"><h3>续期记录</h3>${last && renewable && c.expireDate===last.newExpireDate?btn('undo',icon('undo',18)+'撤销上次','text-btn',c.id):''}</div>
    ${history.length?`<div class="group surface">${[...history].reverse().map(r=>`<div class="history"><strong>${{manual:'手动续期',batch:'批量续期',auto:'自动延期'}[r.source]||'导入续期'}</strong> <b>${r.source==='auto'?'未扣费':hide?'••••':esc(original(r.cost,r.currency))}</b><small>${new Date(Date.parse(r.renewedAt)+28800000).toISOString().slice(0,16).replace('T',' ')} · ${r.mode==='fromExpiry'?'从到期日':'从当天'}续 ${formatCycle(r)}</small><span>${r.previousExpireDate} → ${r.newExpireDate}</span></div>`).join('')}</div>`:'<p class="hint">尚无续期记录</p>'}
    <div class="actions bottom">${btn('archive',icon('archive',18)+(c.archived?'恢复号码':'归档'),'secondary',c.id)}${btn('remove',icon('trash',18)+'删除','secondary red',c.id)}</div>`;
}
