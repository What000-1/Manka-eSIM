import test from 'node:test';
import assert from 'node:assert/strict';
import { cleanCard, renew, undo, addCalendarCycle, todayString, snapshot, summarize, monthlyEvents, upcoming, filtered, restore, status, country, PHONE_CARDS, presets, cleanRates } from '../web/model.js';
import { pack, unpack } from '../web/backup.js';
const today='2026-01-31', now=new Date('2026-01-31T02:00:00Z');
const card=(id,props={})=>cleanCard({id,name:'测试卡',cycle:1,cycleUnit:'month',startDate:'2025-12-31',expireDate:today,renewCurrency:'USD',renewCost:2.5,...props});
const seed=snapshot({cards:[card('one',{kind:'sim'}),card('two',{tags:['主卡']})],rates:{USD:7}});
test('北京跨日、自然月、季度、闰年与日期校验',()=>{
  assert.equal(todayString(new Date('2026-01-31T16:00:00Z')),'2026-02-01');
  assert.equal(addCalendarCycle(today,1,'month'),'2026-02-28');
  assert.equal(addCalendarCycle('2026-02-28',1,'month'),'2026-03-28');
  assert.equal(addCalendarCycle('2023-11-30',1,'quarter'),'2024-02-29');
  assert.equal(addCalendarCycle('2024-02-29',1,'year'),'2025-02-28');
  assert.throws(()=>card('invalid',{expireDate:'2026-02-29'}));
  assert.throws(()=>card('invalid',{cycle:-1}));
  assert.throws(()=>card('invalid',{renewCost:-0.01}));
});
test('运营商目录、国际号码与首次开卡',()=>{
  assert.equal(PHONE_CARDS.length,98);
  assert.equal(country(card('1',{number:'+ 44 123'})),'GB');
  assert.equal(country(card('2',{number:'00852-0123'})),'HK');
  const p=presets.get('新西兰:One NZ');
  assert.equal(addCalendarCycle(today,p.initialCycle,p.initialUnit),'2030-01-31');
  assert.equal(p.cycle,1);
  for(const p of PHONE_CARDS){
    assert.ok(country(card('t',{brandId:p.id})));
    if(p.cycle)assert.ok(addCalendarCycle(today,p.cycle,p.unit));
  }
});
test('分币种年费、已归档费用、自动延期与缺失值',()=>{
  const cards=[
    card('a',{cycle:365,cycleUnit:'day',renewCost:10}),
    card('b',{cycle:1,cycleUnit:'year',startDate:'2025-01-31',renewCost:100,renewCurrency:'CNY'}),
    card('c',{renewCurrency:'XYZ'}),
    card('d',{renewCost:null}),
    card('e',{noRenewal:true,renewCost:1000}),
    {...renew(card('f'),'fromToday',{now}),archived:true},
    {...renew(card('g'),'fromToday',{source:'auto',now}),archived:true}
  ];
  const s=summarize(snapshot({cards,rates:{USD:7}}),today);
  assert.equal(s.active.length,5);
  assert.equal(s.tracked.length,4);
  assert.equal(s.annual.totalCny,170);
  assert.equal(s.once.totalCny,170);
  assert.deepEqual(s.once.unmapped,['XYZ']);
  assert.equal(s.once.missing.length,1);
  assert.deepEqual(s.annual.unmapped,['XYZ']);
  assert.equal(s.annual.missing.length,1);
  assert.equal(s.spent.totalCny,17.5);
  assert.equal(s.entries.spent.length,1);
  assert.equal(summarize(snapshot({cards:[cards[2]]}),today).annual.totalCny,null);
  assert.equal(summarize(snapshot({cards:[cards[3]]}),today).annual.totalCny,null);
  assert.equal(summarize(snapshot({cards:[card('zero',{renewCost:0})]}),today).annual.totalCny,0);
  assert.equal(summarize(snapshot({cards:[card('u',{renewCurrency:''})]}),today).annual.unmapped[0],'未知币种');
  assert.throws(()=>cleanRates({USD:-2}));
  assert.deepEqual(cleanRates({CNY:99,RMB:99,usd:7}),{USD:7});
});
test('30 天包含今天到第 29 天、短周期多次、过期只计一次',()=>{
  assert.equal(upcoming(card('1'),today),2);
  assert.equal(upcoming(card('2',{cycle:7,cycleUnit:'day'}),today),5);
  assert.equal(upcoming(card('3',{expireDate:'2026-03-02'}),today),0);
  assert.equal(upcoming(card('4',{expireDate:'2026-03-01'}),today),1);
  assert.equal(upcoming(card('5',{expireDate:'2025-09-01'}),today),1);
  assert.equal(summarize(seed,today).due.totalCny,70);
  assert.equal(summarize(seed,today).once.totalCny,35);
});
test('续期起算、撤销、手改冲突和费用覆盖',()=>{
  const c=card('1',{expireDate:'2026-02-28',startDate:today});
  const a=renew(c,'fromExpiry',{cost:30,currency:'HKD',now});
  assert.equal(a.expireDate,'2026-03-28');
  assert.equal(a.renewalHistory[0].cost,30);
  assert.equal(a.renewCurrency,'USD');
  assert.deepEqual(undo(a),c);
  assert.throws(()=>undo({...a,expireDate:'2026-04-05'}));
  const b=renew(c,'fromToday',{cost:null,now});
  assert.equal(b.expireDate,'2026-02-28');
  assert.equal(b.renewalHistory[0].cost,undefined);
  let rolling=c;
  for(let i=0;i<24;i++)rolling=renew(rolling,'fromExpiry',{source:'batch'});
  assert.equal(rolling.renewalHistory.length,20);
  assert.throws(()=>renew(card('x',{noRenewal:true}),'fromToday'));
});
test('筛选、提醒阈值、日历和历史',()=>{
  const c=card('1',{number:'+44 0123 4567',kind:'sim',tags:['主卡']});
  const list=[c,card('2',{noRenewal:true}),card('3',{archived:true}),card('4',{expireDate:'2026-02-01'})];
  assert.deepEqual(filtered(list,{filter:'soon',query:'440123',kind:'sim',tag:'主卡'},today),[c]);
  assert.equal(status({...c,reminderDays:0},today),'soon');
  assert.equal(status(c,'2026-02-01'),'late');
  assert.equal(filtered(list,{filter:'archive'},today)[0].id,'3');
  assert.deepEqual(monthlyEvents(list,'2026-01'),[c]);
});
test('加密备份往返、密码错误、合并、覆盖与原子校验',async()=>{
  const encoded=await pack(seed,'测试密码123456');
  assert.ok(!encoded.includes('测试卡'));
  const data=await unpack(encoded,'测试密码123456');
  assert.deepEqual(data.cards,seed.cards);
  assert.deepEqual(data.rates,seed.rates);
  await assert.rejects(unpack(encoded,'错误密码'));
  const old=snapshot({cards:[card('one',{name:'旧'}),card('extra')]});
  assert.equal(restore(old,data,false).cards.length,3);
  assert.deepEqual(restore(old,data,true).cards,seed.cards);
  assert.throws(()=>snapshot({cards:[card('one'),card('one')]}));
  assert.throws(()=>snapshot({cards:Array.from({length:501},(_,i)=>card('a'+i))}));
  assert.equal(old.cards[0].name,'旧');
});

test('eSIM Panel 1.0 备份兼容与失败回滚',async()=>{
  const {readFile}=await import('node:fs/promises');
  const raw=await readFile(new URL('panel-fixture.json',import.meta.url),'utf8');
  const data=await unpack(raw,'迁移测试123');
  assert.equal(data.legacy,true);
  assert.equal(data.cards[0].name,'测试号码');
  assert.equal(data.cards[0].renewCost,0.2);
  assert.equal(data.cards[0].cycle,180);
  assert.deepEqual(restore(seed,data,true).rates,seed.rates);
  await assert.rejects(unpack(raw,'错误密码'));
});


