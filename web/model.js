import { addCalendarCycle, daysBetween, todayString, cycleDays } from './shared/dates.js';
import { validateCard, validateList, MAX_RENEWAL_HISTORY } from './shared/validation.js';
import { summarizeCosts, isCnyCode } from './shared/costs.js';
import { PHONE_CARDS } from './shared/phone-cards.js';
import { country, regions, validRegion } from './shared/regions.js';
import { rateInterval } from './exchange.js';
import { backupLimits, balanceStatus } from './planning.js';

export { PHONE_CARDS, addCalendarCycle, daysBetween, todayString, cycleDays };
export const units = {day:'天', month:'个月', quarter:'个季度', year:'年'};
export const presets = new Map(PHONE_CARDS.map(p => [p.id, p]));
export {country};
export function formatCycle(card) {
  return card.noRenewal ? '无需保号' : card.cycle + ' ' + units[card.cycleUnit];
}
export function newId() {
  return Array.from(crypto.getRandomValues(new Uint8Array(16)), n=>n.toString(16).padStart(2,'0')).join('');
}
function displayFields(raw) {
  const flagRegion=validRegion(raw.flagRegion);
  return {kind:raw.kind==='sim'?'sim':'esim',...(flagRegion?{flagRegion}:{})};
}
export function cleanCard(raw) {
  return {...validateCard(raw, {legacy:true}),...displayFields(raw)};
}
export function cleanRates(input = {}) {
  if (!input || Array.isArray(input) || typeof input !== 'object') throw new Error('汇率格式错误');
  const out = {};
  for (const [key, val] of Object.entries(input)) {
    const code = key.trim().toUpperCase();
    if (isCnyCode(code)) continue;
    if (!code || code.length > 10 || typeof val !== 'number' || !Number.isFinite(val) || val <= 0 || val > 1000000)
      throw new Error('请输入有效币种和大于 0、不超过 1000000 的汇率');
    out[code] = val;
  }
  return out;
}
export function snapshot(data) {
  const cards = validateList(data.cards, {legacy:true}).map((card,i)=>({
    ...card, ...displayFields(data.cards[i]),
  }));
  const prefs = data.prefs || {};
  const {changes,lastExport}=data.backup||{};
  return {
    revision: data.revision ?? 0, cards, rates:cleanRates(data.rates),
    backup:{
      changes:Number.isSafeInteger(changes)&&changes>0?changes:0,
      lastExport:Number.isSafeInteger(lastExport)&&lastExport>0&&lastExport<Date.UTC(10000,0,1)?lastExport:0,
    },
    prefs: {
      theme:['dark','light'].includes(prefs.theme) ? prefs.theme : 'system',
      privacy:prefs.privacy === true, alerts:prefs.alerts === true, daily:prefs.daily === true,
      reduced:prefs.reduced === true, opaque:prefs.opaque === true,
      rateInterval:rateInterval(prefs.rateInterval),
      displayCurrency:typeof prefs.displayCurrency==='string' && prefs.displayCurrency.length<=10
        ? prefs.displayCurrency.trim().toUpperCase()||'CNY' : 'CNY',
      balanceAlerts:prefs.balanceAlerts!==false,
      backupAfter:backupLimits.includes(prefs.backupAfter)?prefs.backupAfter:3,
    }
  };
}
export function restore(current, incoming, overwrite) {
  const combined = new Map(current.cards.map(c=>[c.id,c]));
  for (const c of incoming.cards) combined.set(c.id, c);
  return snapshot({
    ...current,
    cards:overwrite ? incoming.cards : Array.from(combined.values()),
    rates:incoming.legacy ? current.rates : overwrite ? incoming.rates : {...current.rates, ...incoming.rates},
  });
}
export function status(card, today=todayString()) {
  if (card.archived) return 'archive';
  if (card.noRenewal) return 'free';
  const days = daysBetween(today,card.expireDate);
  if (days < 0) return 'late';
  if (days <= card.reminderDays) return 'soon';
  return days <= card.reminderDays * 3 ? 'watch' : 'safe';
}
export const labels = {all:'全部',soon:'即将到期',late:'已过期',watch:'需关注',safe:'有效期充足',free:'无需保号',archive:'已归档'};
export function normalize(str) {
  return String(str||'').toLowerCase().replace(/[\s\-().+·]/g,'');
}
export function filtered(list, {filter='all', tag='', query='',sort='date', desc=false,kind=''}, today) {
  const q = normalize(query);
  const result = list.filter(c=>{
    if (filter === 'all' ? c.archived : status(c,today) !== filter) return false;
    if (tag && !c.tags.includes(tag) || kind && c.kind !== kind) return false;
    if(!q)return true;
    const code=country(c),region=regions[code];
    return [c.name,c.number,c.brandId,c.account,c.remark,code,region?.name,region?.en,...c.tags].some(s=>normalize(s).includes(q));
  });
  return result.sort((a,b)=>{
    if (sort === 'name') return a.name.localeCompare(b.name,'zh-CN') * (desc?-1:1);
    const key = sort === 'date'?'expireDate':'createdAt';
    if (!a[key] || !b[key]) return Number(!a[key]) - Number(!b[key]);
    return (Date.parse(a[key]) - Date.parse(b[key])) * (desc?-1:1);
  });
}
export function renew(card, mode, {source='manual', cost=card.renewCost, currency=card.renewCurrency,now=new Date(),deduct=false}={}) {
  if (card.archived || card.noRenewal) throw new Error('已归档或无需保号的号码不能续期');
  const start = mode === 'fromToday' ? todayString(now) : card.expireDate;
  const next = addCalendarCycle(start, card.cycle, card.cycleUnit);
  const record = {
    renewedAt: now.toISOString(), source, mode, cycle:card.cycle, cycleUnit:card.cycleUnit,
    previousStartDate:card.startDate, previousExpireDate:card.expireDate, newExpireDate:next,
  };
  if (source !== 'auto' && cost != null) Object.assign(record,{cost,currency});
  let balance=card.balance;
  if(deduct && source==='manual'){
    const after=balanceStatus(card,cost,currency)?.after;
    if(!after)throw new Error('余额不足或币种不一致，请核对后再扣减');
    record.previousBalance=balance;
    record.balanceAfter=balance=after;
  }
  if(card.tasks?.done.length)record.previousDone=card.tasks.done;
  return cleanCard({...card, startDate:start, expireDate:next,balance,
    tasks:card.tasks?{...card.tasks,done:[]}:null,
    renewalHistory:[...card.renewalHistory,record].slice(-MAX_RENEWAL_HISTORY)});
}
export function undo(card) {
  const history = card.renewalHistory, last = history[history.length-1];
  if (!last || card.noRenewal || card.expireDate !== last.newExpireDate) throw new Error('到期日已变更，请在编辑中核对日期');
  return cleanCard({...card, expireDate:last.previousExpireDate, renewalHistory:history.slice(0,-1),
    balance:last.previousBalance && card.balance===last.balanceAfter ? last.previousBalance : card.balance,
    tasks:card.tasks && last.previousDone && !card.tasks.done.length ?
      {...card.tasks,done:last.previousDone.filter(i=>i<Math.max(card.tasks.steps.length,1))}:card.tasks,
    startDate:last.previousStartDate === undefined ? card.startDate : last.previousStartDate,
    autoRenew:last.source === 'auto' ? false : card.autoRenew});
}
export function monthlyEvents(cards, month) {
  return cards.filter(c=>!c.archived && !c.noRenewal && c.expireDate.startsWith(month))
    .sort((a,b)=>a.expireDate.localeCompare(b.expireDate));
}
// Includes an overdue card once. Future occurrences are separated by its actual calendar cycle.
export function upcoming(card, today) {
  if (card.archived || card.noRenewal) return 0;
  let next = card.expireDate, count = 0;
  if (next < today) return 1;
  while (daysBetween(today,next) < 30) {
    count++;
    try { next = addCalendarCycle(next, card.cycle,card.cycleUnit); }
    catch { break; }
  }
  return count;
}
export function summarize(state,today=todayString(),marketRates={}) {
  const active = state.cards.filter(c=>!c.archived), tracked = active.filter(c=>!c.noRenewal);
  const {annual,spent,rates} = summarizeCosts(state.cards,{getCycleDays:cycleDays,rates:{...marketRates,...state.rates}});
  const entries = {annual:[], once:[], spent:[], due:[]};
  function entry(card,cost,currency,info={}) {
    const code = currency || '未知币种';
    return {card,cost,code,cny:cost===0 ? 0 : rates[code] ? cost*rates[code] : null,...info};
  }
  for (const c of tracked) {
    if (c.renewCost == null) continue;
    entries.annual.push(entry(c,c.renewCost * 365 / cycleDays(c), c.renewCurrency));
    entries.once.push(entry(c,c.renewCost,c.renewCurrency));
    const times = upcoming(c,today);
    if (times) entries.due.push(entry(c,c.renewCost*times,c.renewCurrency,{times}));
  }
  for (const c of state.cards) for (const r of c.renewalHistory) {
    if (r.source !== 'auto' && r.cost != null) entries.spent.push(entry(c,r.cost,r.currency,{date:todayString(new Date(r.renewedAt))}));
  }
  entries.annual.sort((a,b)=>(b.cny??-1)-(a.cny??-1));
  entries.once.sort((a,b)=>(b.cny??-1)-(a.cny??-1));
  entries.due.sort((a,b)=>a.card.expireDate.localeCompare(b.card.expireDate));
  entries.spent.sort((a,b)=>b.date.localeCompare(a.date));
  function sumEntries(items) {
    const bucket = {byCurrency:new Map(),totalCny:null,unmapped:[]};
    for (const item of items) {
      bucket.byCurrency.set(item.code,(bucket.byCurrency.get(item.code)||0)+item.cost);
      if (item.cny != null) bucket.totalCny = (bucket.totalCny??0) + item.cny;
      else if (!bucket.unmapped.includes(item.code)) bucket.unmapped.push(item.code);
    }
    return bucket;
  }
  const once=sumEntries(entries.once), due=sumEntries(entries.due);
  const missing = tracked.filter(c=>c.renewCost == null);
  for (const [key,bucket] of Object.entries({annual,once,spent,due})) {
    bucket.missing = key==='spent' ? [] : key==='due' ? missing.filter(c=>upcoming(c,today)) : missing;
    if (bucket.totalCny == null && (!bucket.unmapped.length && !bucket.missing.length || entries[key].some(e=>e.cny===0))) bucket.totalCny = 0;
  }
  return {annual, once, spent, due, entries, rates, tracked, active};
}
