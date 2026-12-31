import test from 'node:test';
import assert from 'node:assert/strict';
import { cleanCard,snapshot,summarize,renew,undo,restore,addCalendarCycle } from '../web/model.js';
import { forecast,balanceStatus,lowBalances,backupDue,backupChanges,displayCode } from '../web/planning.js';
import { pack,unpack } from '../web/backup.js';

const today='2024-01-31';
const card=(id,values={})=>cleanCard({id,name:id,expireDate:today,cycle:1,cycleUnit:'month',renewCurrency:'USD',renewCost:0.1,...values});
const rates={CNY:1,RMB:1,USD:7,HKD:0.9,JPY:0.04};
const tasks={type:'sms',steps:['向客服确认费用','检查余额'],url:'https://example.org/portal',done:[0,1]};
const now=new Date('2024-01-31T02:00:00Z');

test('账单从今天开始，按自然月跨年，闰年和月末沿用续期算法',()=>{
  const list=forecast([card('m',{renewCost:2}),card('q',{cycleUnit:'quarter',renewCost:5}),
    card('y',{cycleUnit:'year',renewCost:20}),card('closed',{archived:true}),
    card('free',{noRenewal:true}),card('late',{expireDate:'2022-03-01',renewCost:3})],today,rates);
  assert.equal(list.length,12);
  assert.equal(list[0].key,'2024-01');
  assert.equal(list[0].count,4);
  assert.equal(list[0].cny,(2+5+20+3)*7);
  assert.equal(list[0].rows.find(e=>e.card.id==='late').overdue,true);
  assert.equal(list[1].rows.length,2);
  assert.equal(list[1].rows[0].date,'2024-02-29');
  assert.equal(list[2].rows[0].date,'2024-03-29');
  assert.equal(list[3].rows.find(e=>e.card.id==='q').date,'2024-04-30');
  assert.equal(list[11].key,'2024-12');
  assert.equal(list[11].end,'2025-01-01');
  assert.equal(forecast([], '2026-12-31',rates)[11].key,'2027-11');
});

test('逐日核验跨年短周期计费，避免逐次展开造成的内存膨胀',()=>{
  for(const cycle of [1,2,3,7,11,30,33,120,365,36500]){
    const c=card('a',{expireDate:'2023-12-29',cycle,cycleUnit:'day',renewCost:2});
    const months=forecast([c],'2023-12-22',rates);
    const byMonth={};
    for(let d=c.expireDate;d<'2024-12-01';d=addCalendarCycle(d,cycle,'day')){
      const key=d.slice(0,7);byMonth[key]=(byMonth[key]||0)+1;
    }
    for(const m of months){
      assert.equal(m.count,byMonth[m.key]||0);
      assert.equal(m.cny,m.count*14);
      assert.equal(m.rows.length,m.count?1:0);
    }
  }
  const many=Array.from({length:500},(_,i)=>card('a'+i,{cycleUnit:'day',renewCost:1,expireDate:'2024-01-01'}));
  const full=forecast(many,'2024-01-01',rates);
  assert.equal(full.reduce((s,m)=>s+m.count,0),500*366);
  assert.equal(full.reduce((s,m)=>s+m.rows.length,0),6000);
});

test('账单保留未填、无汇率、零费用，金额不能用零代替未知',()=>{
  const a=card('empty',{renewCost:null}),b=card('unmapped',{renewCurrency:'XYZ'});
  const none=forecast([a,b],today,rates)[0];
  assert.equal(none.cny,null);assert.equal(none.missing,2);
  const mixed=forecast([a,b,card('zero',{renewCost:0,renewCurrency:'PTS'})],today,rates)[0];
  assert.equal(mixed.cny,0);assert.equal(mixed.missing,2);
  assert.equal(forecast([],today,rates)[0].cny,0);
});

test('余额按同币种精确计算，可读旧文本，不推断不同币种或含糊单位',()=>{
  for(const text of ['0.30','USD 0.3','0.3 usd','0.30USD']){
    const info=balanceStatus(card('b',{balance:text}));
    assert.equal(info.remaining,3);
    assert.equal(info.after,'0.2 USD');
    assert.equal(info.low,false);
  }
  for(const balance of ['','¥20','0.5 HKD','USD 2 USD','1e5','余 5','10.12345','-2'])
    assert.equal(balanceStatus(card('b',{balance})),null);
  assert.equal(balanceStatus(card('m',{renewCurrency:'RMB',balance:'0.1 CNY'})).remaining,1);
  assert.equal(balanceStatus(card('m',{balance:'0.03'})).shortfall,0.07);
  assert.equal(balanceStatus(card('m',{balance:'0.3'}),0.1,'EUR'),null);
  const low=card('low',{balance:'0.19'}),empty=card('zero',{balance:'0 USD'});
  const state=snapshot({cards:[low,empty,card('muted',{balance:'0',muteReminders:true}),
    card('archived',{balance:'0',archived:true}),card('enough',{balance:'0.20'}),card('free',{balance:'0',renewCost:0})]});
  assert.deepEqual(lowBalances(state).map(c=>c.id),['low','zero']);
  state.prefs.balanceAlerts=false;
  assert.deepEqual(lowBalances(state),[]);
});

test('本地扣减明确选择，撤销保留事后手动更改；续期重置清单，撤销恢复进度',()=>{
  const c=card('simple',{tasks,balance:'USD 0.30'});
  const r=renew(c,'fromExpiry',{now,deduct:true,cost:0.2});
  assert.equal(r.balance,'0.1 USD');
  assert.deepEqual(r.tasks.done,[]);
  assert.deepEqual(undo(r),c);
  assert.equal(undo({...r,balance:'10 USD'}).balance,'10 USD');
  assert.throws(()=>renew(c,'fromExpiry',{deduct:true,cost:0.4}));
  assert.throws(()=>renew(c,'fromExpiry',{deduct:true,currency:'HKD'}));
  for(const source of ['auto','batch']){
    const next=renew(c,'fromExpiry',{source,deduct:true});
    assert.equal(next.balance,c.balance);
    assert.deepEqual(next.tasks.done,[]);
  }
  assert.equal(renew(c,'fromExpiry').balance,c.balance);
});

test('多次扣减自定义计费单位后仍能估算，撤销逐笔还原',()=>{
  for(const renewCurrency of ['POINTS','积分']){
    const c=card('custom',{balance:'1.25',renewCurrency,renewCost:0.5});
    const first=renew(c,'fromExpiry',{now,deduct:true});
    assert.equal(first.balance,'0.75');
    assert.equal(balanceStatus(first).remaining,1);
    const second=renew(first,'fromExpiry',{now,deduct:true});
    assert.equal(balanceStatus(second).shortfall,0.25);
    assert.deepEqual(undo(undo(second)),c);
  }
});

test('清单、网址和进度校验，敏感内容仅随加密备份迁移',async()=>{
  for(const url of ['http://example.org','https://user:secret@example.org/','file:///tmp','javascript:alert(1)','https://','https://bad host'])
    assert.throws(()=>card('x',{tasks:{...tasks,url}}));
  for(const invalid of [{done:[2]},{type:'notype'},{steps:Array(11).fill('a')},{steps:['']}])
    assert.throws(()=>card('x',{tasks:{...tasks,...invalid}}));
  const state=snapshot({cards:[card('a',{tasks,balance:'2 USD'})],backup:{changes:6,lastExport:1234},prefs:{displayCurrency:'USD',backupAfter:5}});
  const encrypted=await pack(state,'card-backup');
  assert.ok(!encrypted.includes('example.org'));
  const incoming=await unpack(encrypted,'card-backup');
  assert.deepEqual(incoming.cards,state.cards);
  assert.deepEqual(incoming.backup,{changes:0,lastExport:0});
  assert.equal(incoming.prefs.displayCurrency,'CNY');
  assert.equal(restore(state,incoming,true).prefs.backupAfter,5);
  assert.deepEqual(restore(state,incoming,false).backup,state.backup);
});

test('显示币种优先使用有效汇率，缺失时回退人民币，历史仍使用当前汇率',()=>{
  const state=snapshot({cards:[renew(card('u',{renewCost:10}),'fromExpiry',{now})],prefs:{displayCurrency:'usd'}});
  assert.equal(displayCode(state,rates),'USD');
  assert.equal(displayCode(state,{CNY:1}),'CNY');
  assert.equal(summarize(state,today,{USD:7}).spent.totalCny,70);
  assert.equal(summarize(state,today,{USD:8}).spent.totalCny,80);
  assert.equal(state.cards[0].renewalHistory[0].currency,'USD');
});

test('备份提醒按每次保存的变更卡数计算，纯偏好更新和重复保存不触发',()=>{
  const a=snapshot({cards:[card('a'),card('b')]});
  const b=snapshot({cards:[card('a',{balance:'2'}),card('c'),card('d')]});
  assert.equal(backupChanges(a,b),4);
  assert.equal(backupChanges(a,snapshot(a)),0);
  assert.equal(backupChanges(a,snapshot({...a,prefs:{theme:'dark',rateInterval:'1h'}})),0);
  assert.equal(backupChanges(a,snapshot({...a,rates:{USD:7}})),1);
  assert.equal(backupDue(a),false);
  a.backup.changes=3;
  assert.equal(backupDue(a),true);
  a.prefs.backupAfter=0;
  assert.equal(backupDue(a),false);
});
