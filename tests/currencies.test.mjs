import test from 'node:test';
import assert from 'node:assert/strict';
import {currencies} from '../web/currencies.js';
import {CURRENCY_CODES} from '../web/shared/currencies.js';

test('常用与已选币种置顶，搜索不受首屏范围影响',()=>{
  const find=currencies('HKD',['CNY','HKD','USD','PTS']);
  const codes=find('').map(c=>c.code);
  assert.equal(CURRENCY_CODES.length,176);
  assert.equal(codes[0],'HKD');
  assert.equal(codes.length,new Set(codes).size);
  assert.ok(CURRENCY_CODES.every(code=>codes.includes(code)));
  for(const [q,match] of [['英镑','GBP'],['港币','HKD'],['美金','USD'],['日元','JPY'],['  zwg ','ZWG'],['pts','PTS']]){
    assert.equal(find(q)[0].code,match,q);
  }
  assert.equal(find('搜索不到的超长币种名称').length,0);
});
test('保留没有汇率的自定义币种，不向其他卡片传递自定义项',()=>{
  const a=currencies('MILES',['PTS','PTS']);
  const b=currencies('EUR');
  assert.equal(a('')[0].code,'MILES');
  assert.equal(a('MILES').length,1);
  assert.ok(!b('').some(c=>['MILES','PTS'].includes(c.code)));
  assert.deepEqual(b('credit')[0],{code:'CREDIT',label:'使用自定义币种'});
  assert.deepEqual(b('12345678901'),[]);
  assert.equal(b('英镑')[0].label,'英镑');
  assert.equal(b('')[0].code,'EUR');
});
