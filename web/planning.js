import { addCalendarCycle, daysBetween } from './shared/dates.js';
import { isCnyCode } from './shared/costs.js';

// Preserve the legacy free-text balance. Only an unambiguous amount in the fee
// currency can be used for a count or an explicitly requested local deduction.
export function balanceStatus(card,cost=card.renewCost,currency=card.renewCurrency) {
  if(!card.balance || card.noRenewal || card.archived || !(cost>0) || !currency)return null;
  const text=card.balance.trim().toUpperCase();
  const match=/^(?:([A-Z]{3})\s*)?(\d{1,10}(?:\.\d{1,4})?)(?:\s*([A-Z]{3}))?$/.exec(text);
  if(!match || match[1] && match[3])return null;
  const code=match[1]||match[3]||card.renewCurrency;
  if(!code || (code!==currency && !(isCnyCode(code)&&isCnyCode(currency))))return null;
  const units=Math.round(Number(match[2])*10000), fee=Math.round(cost*10000);
  if(!fee)return null;
  const remaining=Math.floor(units/fee);
  // Custom units such as POINTS only support a bare, same-currency balance.
  // Keep deductions readable on the following renewal and by Android alerts.
  const suffix=/^[A-Z]{3}$/.test(code)?' '+code:'';
  return {remaining,low:remaining<=1,shortfall:Math.max(0,fee-units)/10000,
    after:remaining>0?String((units-fee)/10000)+suffix:null};
}

export function lowBalances(state) {
  if(!state.prefs.balanceAlerts)return [];
  return state.cards.filter(c=>!c.muteReminders && balanceStatus(c)?.low)
    .sort((a,b)=>a.expireDate.localeCompare(b.expireDate));
}

// Twelve calendar buckets, starting today. Jump directly to the end of each
// month for daily cycles, so a 500-card daily wallet still needs at most 6000 rows.
export function forecast(cards,today,rates) {
  const first=today.slice(0,7)+'-01';
  const months=Array.from({length:12},(_,i)=>({
    key:(i?addCalendarCycle(first,i,'month'):first).slice(0,7),
    end:addCalendarCycle(first,i+1,'month'),rows:[],count:0,cny:0,missing:0,
  }));
  for(const card of cards) {
    if(card.archived || card.noRenewal)continue;
    let next=card.expireDate<today?today:card.expireDate;
    for(const month of months) {
      if(next>=month.end)continue;
      const date=next;
      const times=card.cycleUnit==='day'?Math.ceil(daysBetween(next,month.end)/card.cycle):1;
      const cost=card.renewCost==null?null:times*card.renewCost;
      const rate=rates[card.renewCurrency];
      const cny=cost===0?0:cost!=null && rate?cost*rate:null;
      month.rows.push({card,date,times,cost,cny,overdue:date===today && card.expireDate<today});
      month.count+=times;
      if(cny==null)month.missing++;
      else month.cny+=cny;
      try { next=addCalendarCycle(next,card.cycle*times,card.cycleUnit); }
      catch { break; } // A long cycle may end beyond the last supported year.
    }
  }
  for(const month of months){
    month.rows.sort((a,b)=>a.date.localeCompare(b.date)||a.card.name.localeCompare(b.card.name));
    if(month.missing && month.missing===month.rows.length)month.cny=null;
  }
  return months;
}

export function displayCode(state,rates) {
  const preferred=state.prefs.displayCurrency;
  return rates[preferred]>0 && preferred!=='RMB'?preferred:'CNY';
}

export const backupLimits=[0,1,3,5,10];
export function backupDue(state) {
  return !!state.prefs.backupAfter && state.backup.changes>=state.prefs.backupAfter;
}

// Count each affected card once per save, including batch, merge and removal.
// Local display preferences and public exchange-rate checks are not portable data.
export function backupChanges(before,after) {
  const old=new Map(before.cards.map(c=>[c.id,c]));
  let changed=Number(JSON.stringify(before.rates)!==JSON.stringify(after.rates));
  for(const card of after.cards){
    if(JSON.stringify(old.get(card.id))!==JSON.stringify(card))changed++;
    old.delete(card.id);
  }
  return old.size+changed;
}
