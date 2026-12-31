import test from 'node:test';
import assert from 'node:assert/strict';
import { cnyRates, decodeRateCache, nextRates, rateClient, rateInterval, rateTime } from '../web/exchange.js';
import { snapshot, summarize, cleanCard, renew, restore } from '../web/model.js';
import { CURRENCY_CODES } from '../web/shared/currencies.js';
import { pack, unpack } from '../web/backup.js';

const hour=3600000;
const bj=date=>Date.parse(date+'+08:00');
const now=bj('2026-12-31T20:30:00');
const quote={base:'USD',timestamp:now/1000-1800,
  rates:{...Object.fromEntries(CURRENCY_CODES.map(c=>[c,1])),USD:1,CNY:7.2,EUR:0.9,JPY:150,HKD:7.8,VND:25000,BTC:0.00002}};
const saved={quote,syncedAt:now};

test('旧卡包默认手动，频率只接受 1–23 个整小时、每天和每月',()=>{
  assert.equal(snapshot({cards:[]}).prefs.rateInterval,'manual');
  for(const v of [null,undefined,'','0h','01h','1.5h','24h','1day','month',[],{},3]){
    assert.equal(rateInterval(v),'manual');
    assert.equal(nextRates(v,{},now),Infinity);
  }
  for(let i=1;i<24;i++){
    assert.equal(snapshot({cards:[],prefs:{rateInterval:i+'h'}}).prefs.rateInterval,i+'h');
    assert.equal(nextRates(i+'h',saved,now),now+i*hour);
  }
});

test('按北京时间计算每天和每月的下次更新，覆盖闰年、跨年、离线和时间回拨',()=>{
  assert.equal(rateTime(now),'2026-12-31 20:30');
  for(const mode of ['daily','monthly']){
    const first=bj('2027-01-01T09:00');
    assert.equal(nextRates(mode,{},now),0);
    assert.equal(nextRates(mode,saved,now-1),0);
    assert.equal(nextRates(mode,saved,now),first);
    assert.equal(nextRates(mode,{syncedAt:first-1},first),first);
    assert.equal(nextRates(mode,{syncedAt:first},first),first+(mode==='daily'?1:31)*24*hour);
    assert.equal(nextRates(mode,{...saved,failedAt:first},first),first+hour);
    assert.equal(nextRates(mode,{syncedAt:0,failedAt:now},now),now+hour);
  }
  const leap=bj('2024-02-01T09:00');
  assert.equal(nextRates('monthly',{syncedAt:leap},now),bj('2024-03-01T09:00'));
});

test('同一 USD 报价交叉折算，保留小额精度，忽略目录外币种和人民币别名',()=>{
  const data=decodeRateCache(JSON.stringify(saved));
  assert.equal(data.quotedAt,now-1800000);
  assert.equal(data.syncedAt,now);
  assert.equal(data.rates.USD,7.2);
  assert.equal(data.rates.EUR,8);
  assert.equal(data.rates.JPY,0.048);
  assert.equal(data.rates.VND,7.2/25000);
  for(const k of ['RMB','CNY','BTC'])assert.equal(data.rates[k],undefined);
  const failed=decodeRateCache(JSON.stringify({...saved,failedAt:now+hour}));
  assert.deepEqual(failed.rates,data.rates);
  assert.equal(failed.failedAt,now+hour);
  for(const bad of [null,'invalid','{}','{"quote":null,"syncedAt":10}'])
    assert.deepEqual(decodeRateCache(bad).rates,{});
});

test('拒绝缺币、无效数字、未来、过旧和倒退报价',()=>{
  const rates=quote.rates;
  for(const invalid of [null,{}, {...quote,base:'CNY'}, {...quote,timestamp:now/1000+301},
    {...quote,timestamp:now/1000-8*86400}, {...quote,timestamp:String(quote.timestamp)},
    {...quote,rates:{USD:1,CNY:7,EUR:1,JPY:1,HKD:1}},
    ...[0,NaN,-1,Infinity,null,'7'].map(v=>({...quote,rates:{...rates,CNY:v}})),
    ...[0,NaN,-1,Infinity,null,'125'].map(v=>({...quote,rates:{...rates,JPY:v}})),
    {...quote,rates:{...rates,USD:2}}])assert.throws(()=>cnyRates(invalid,now));
  assert.throws(()=>cnyRates(quote,now,now));
});

test('手填优先于联网与内置汇率，年费、单次、待付和历史明细一起更新',async()=>{
  const today='2026-12-31';
  const card=cleanCard({id:'one',name:'USD',expireDate:today,cycle:365,cycleUnit:'day',renewCurrency:'USD',renewCost:10});
  const history=renew(card,'fromToday',{now:new Date(now)}).renewalHistory;
  const state=snapshot({cards:[{...card,renewalHistory:history}],rates:{XYZ:2},prefs:{rateInterval:'monthly'}});
  const market=cnyRates(quote,now);
  for(const [custom,price] of [[{},72],[{USD:7},70]]){
    const report=summarize({...state,rates:custom},today,market);
    for(const metric of ['once','annual','spent','due']){
      assert.equal(report[metric].totalCny,price);
      assert.equal(report.entries[metric][0].cny,price);
    }
    assert.equal(report.rates.CNY,1);
    assert.equal(report.rates.RMB,1);
  }
  assert.equal(summarize(state,today).once.totalCny,71.5);
  const backup=await unpack(await pack(state,'test-manka'),'test-manka');
  assert.deepEqual(backup.rates,{XYZ:2});
  assert.equal(backup.prefs.rateInterval,'manual');
  assert.equal(restore(state,backup,true).prefs.rateInterval,'monthly');
});

test('手动更新、自动跳过、后台读回、重复请求合并和失败后保留缓存',()=>{
  let raw='{}';
  const calls=[];
  const native={rateCache:()=>raw,refreshRates:manual=>calls.push(manual)};
  const client=rateClient(native,()=>{});
  client.check('manual');
  assert.deepEqual(calls,[]);
  client.check('6h');
  client.check('6h');
  assert.equal(client.busy,true);
  assert.deepEqual(calls,[false]);
  const sync=Date.now();
  raw=JSON.stringify({quote:{...quote,timestamp:Math.floor(sync/1000)},syncedAt:sync});
  client.done(true);
  client.check('6h');
  assert.equal(client.busy,false);
  assert.deepEqual(calls,[false]);
  client.check('manual',true);
  assert.deepEqual(calls,[false,true]);
  raw=JSON.stringify({...JSON.parse(raw),failedAt:Date.now()});
  client.done(true);
  assert.equal(client.error,true);
  assert.equal(client.cache.rates.USD,7.2);
  client.check('6h');
  assert.deepEqual(calls,[false,true]);
  raw='{}';
  client.check('manual');
  assert.equal(client.cache.syncedAt,0);
});
