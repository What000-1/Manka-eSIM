import {CURRENCY_CODES,CURRENCY_NAMES} from './shared/currencies.js';
import {normalize} from './model.js';

const common=['CNY','USD','HKD','GBP','EUR','JPY','SGD','TWD'];
const aliases={
  CNY:'RMB 人民币元',USD:'美金',HKD:'港币',TWD:'台币',JPY:'日币',SGD:'新币',
  MYR:'马币 令吉',KRW:'韩币 韩元',MOP:'澳门币 葡币',AUD:'澳币 澳元',CAD:'加币 加元',NZD:'纽币',
};
function option(code){
  const label=code==='RMB'?'人民币':CURRENCY_NAMES[code];
  return {code,label:label??'自定义币种',search:normalize(code+' '+(label||'')+' '+(aliases[code]||''))};
}
// Keep the shared, immutable strings once. Never cache user-entered codes
// across wallets, edits or a backup restore.
const catalog=new Map(CURRENCY_CODES.map(code=>[code,option(code)]));

export function currencies(current,extra=[]){
  const codes=new Set([current,...common,...extra,...CURRENCY_CODES].filter(Boolean));
  const items=Array.from(codes,code=>catalog.get(code)||option(code));
  return query=>{
    const input=query.trim().toUpperCase();
    if(!input)return items;
    const q=normalize(input);
    const matches=items.filter(item=>item.search.includes(q));
    if(input.length<=10 && !codes.has(input)){
      // A Chinese name such as 英镑 should show GBP before the custom code.
      const custom={code:input,label:'使用自定义币种'};
      if(/^[A-Z0-9._-]+$/.test(input))matches.unshift(custom);
      else matches.push(custom);
    }
    return matches;
  };
}
