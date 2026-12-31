import { CURRENCY_CODES } from './shared/currencies.js';

const HOUR=3600000, BEIJING=8*HOUR;
const storageKey='manka-public-rates-v1';
export function rateInterval(value) {
  return typeof value==='string' && /^(?:manual|daily|monthly|(?:[1-9]|1[0-9]|2[0-3])h)$/.test(value) ? value : 'manual';
}
export function intervalLabel(value) {
  const mode=rateInterval(value);
  if(mode==='manual')return '仅手动';
  if(mode==='daily')return '每天';
  if(mode==='monthly')return '每月';
  return '每 '+parseInt(mode,10)+' 小时';
}
export function rateTime(ms) {
  return new Date(ms+BEIJING).toISOString().slice(0,16).replace('T',' ');
}
// Mirrors Schedule.nextRates on Android. A month starts on the 1st, even
// across February and year boundaries. An offline failure never advances it.
export function nextRates(interval,{syncedAt,failedAt},now=Date.now()) {
  const mode=rateInterval(interval);
  if(mode==='manual')return Infinity;
  if(failedAt>0 && failedAt<=now && failedAt>=syncedAt)return failedAt+HOUR;
  if(!syncedAt || syncedAt>now)return 0;
  if(mode.endsWith('h'))return syncedAt+parseInt(mode,10)*HOUR;
  const next=new Date(syncedAt+BEIJING);
  next.setUTCHours(9,0,0,0);
  if(mode==='monthly')next.setUTCDate(1);
  if(next.getTime()-BEIJING<=syncedAt){
    if(mode==='monthly')next.setUTCMonth(next.getUTCMonth()+1);
    else next.setUTCDate(next.getUTCDate()+1);
  }
  return next.getTime()-BEIJING;
}

// The service publishes units of each currency per USD. Use a single
// snapshot for both legs of each cross rate and retain full precision.
export function cnyRates(quote, syncedAt, previous=0) {
  const {base,timestamp,rates}=quote;
  const time=timestamp*1000;
  if(base!=='USD' || !Number.isSafeInteger(timestamp) || time<syncedAt-7*24*HOUR ||
     time>syncedAt+300000 || time<previous || rates?.USD!==1 || !rates.CNY ||
     !rates.EUR || !rates.JPY || !rates.HKD)throw new Error('报价时间或基准币种无效');
  const codes=Object.keys(rates).filter(code=>/^[A-Z]{3}$/.test(code));
  if(codes.length<100)throw new Error('报价不完整');
  for(const code of codes) {
    const units=rates[code], cross=rates.CNY/units;
    if(!Number.isFinite(units) || !(cross>0 && cross<=1000000))throw new Error('汇率无效');
  }
  const out={};
  for(const code of CURRENCY_CODES) {
    if(code==='CNY' || !rates[code])continue;
    out[code]=rates.CNY/rates[code];
  }
  return out;
}

export function decodeRateCache(raw) {
  const empty={rates:{},syncedAt:0,quotedAt:0,failedAt:0};
  try {
    const {syncedAt,quote,failedAt}=JSON.parse(raw||'{}');
    if(Number.isSafeInteger(failedAt) && failedAt>0)empty.failedAt=failedAt;
    if(!Number.isSafeInteger(syncedAt) || syncedAt<=0 || syncedAt>=Date.UTC(10000,0,1))return empty;
    const rates=cnyRates(quote,syncedAt);
    return {rates,syncedAt,quotedAt:quote.timestamp*1000,failedAt:empty.failedAt};
  } catch { return empty; } // A damaged public cache must never block wallet startup.
}

// Browser development server only. The packaged WebView keeps connect-src 'none'.
async function previewRefresh(previous) {
  let next;
  try {
    const res=await fetch('/rates.json',{cache:'no-store',credentials:'omit',redirect:'error'});
    if(!res.ok)throw new Error();
    const quote=await res.json(), syncedAt=Date.now();
    cnyRates(quote,syncedAt,previous.quotedAt);
    next={quote,syncedAt};
  } catch {
    next={...JSON.parse(localStorage.getItem(storageKey)||'{}'),failedAt:Date.now()};
  }
  localStorage.setItem(storageKey,JSON.stringify(next));
}

export function rateClient(native,changed) {
  let lastRaw, timer;
  function reload() {
    let raw;
    try { raw=native ? native.rateCache?.() : localStorage.getItem(storageKey); }
    catch { return false; }
    if(raw===lastRaw)return false;
    lastRaw=raw;
    client.cache=decodeRateCache(raw);
    return true;
  }
  function done(saved) {
    clearTimeout(timer);
    const updated=reload();
    client.busy=false;
    client.error=!saved || !!client.cache.failedAt || !client.cache.syncedAt;
    changed(updated);
  }
  const client={
    cache:decodeRateCache(),busy:false,error:false,
    check(interval,manual=false) {
      if(client.busy)return;
      const updated=reload();
      if(updated)client.error=!!client.cache.failedAt;
      if(!manual && nextRates(interval,client.cache)>Date.now()){
        if(updated)changed(true);
        return;
      }
      client.busy=true;
      changed(updated);
      timer=setTimeout(()=>done(false),30000);
      if(native){
        try { native.refreshRates(manual); } catch { done(false); }
      }else previewRefresh(client.cache).then(()=>done(true),()=>done(false));
    },
    done,
  };
  reload();
  client.error=!!client.cache.failedAt;
  return client;
}
