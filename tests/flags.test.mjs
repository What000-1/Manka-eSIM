import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {cleanCard,country,filtered,PHONE_CARDS,renew,restore,snapshot,undo} from '../web/model.js';
import {carrierRegion,identifyRegion,regionCode,regionList,regions,presetRegions} from '../web/shared/regions.js';
import {pack,unpack} from '../web/backup.js';

const example=extra=>cleanCard({id:'sample',name:'备用号码',cycle:1,cycleUnit:'month',
  startDate:'2026-01-01',expireDate:'2026-02-01',renewCost:5,renewCurrency:'USD',...extra});

test('所有地区有离线 SVG，98 个预设均按地区名匹配',()=>{
  const css=readFileSync(new URL('../web/flags/flags.css',import.meta.url),'utf8');
  const embedded=new Map([...css.matchAll(/\[data-flag="([A-Z]{2})"\]\{background-image:url\("data:image\/svg\+xml;base64,([^"]+)"\)\}/g)]
    .map(m=>[m[1],Buffer.from(m[2],'base64').toString()]));
  assert.ok(regionList.length>=245);
  assert.deepEqual([...embedded.keys()].sort(),regionList.slice().sort());
  for(const code of regionList){
    assert.ok(embedded.get(code).startsWith('<svg')&&embedded.get(code).endsWith('</svg>'),code);
    assert.match(regions[code].dial,/^\d{1,3}$/);
    assert.ok(regions[code].name&&regions[code].en);
  }
  assert.equal(presetRegions.size,PHONE_CARDS.length);
  for(const p of PHONE_CARDS){
    const code=country({brandId:p.id});
    assert.ok(regions[code].name.includes(p.region),p.id);
    assert.ok(embedded.has(code));
  }
});

test('国际区号、全角号码、北美地区码和共享号段',()=>{
  for(const [number,expected] of [
    ['  + 86 (138) 0000-0000','CN'],['００８５２ ５５５０ ０１２３','HK'],['+853-1234','MO'],
    ['+886','TW'],['tel:+81-90-0000-0000','JP'],['＋４４ ７７００ ９００１２３','GB'],
    ['+61 412 345 678','AU'],['+1 (202) 555-0123','US'],['001-415-555-0134','US'],
    ['+1416','CA'],['+1 604 555 0123','CA'],['+1 242','BS'],['+1 787','PR'],['+1 876','JM'],
    ['+1 809','DO'],['+1 684','AS'],['+1 671','GU'],['+7 770','KZ'],['+76','KZ'],['+70','KZ'],
    ['+7 912','RU'],['+44 1534 555555','JE'],['+39 3123456789','IT'],['+3906698','VA'],
    ['+358412345678','FI'],['+35818','AX'],['+47 40612345','NO'],['+47 79','SJ'],
    ['+999',''],['+1',''],['+1800',''],['+800',''],['13800138000',''],['',''],[null,''],
  ])assert.equal(regionCode(number),expected,String(number));
});

test('手动优先，明确区号优先于运营商，无区号按地区预设或品牌名回退',()=>{
  for (const [name,code] of [
    ['giffgaff','GB'],['Giff Gaff 主卡','GB'],['Tello','US'],['Club SIM','HK'],['中国联通','CN'],
    ['3HK','HK'],['CMHK','HK'],['CTM','MO'],['docomo','JP'],['SoftBank','JP'],['新加坡电信','SG'],
    ['Rakuten Mobile','JP'],['AIS','TH'],['One NZ','NZ'],['Vodafone',''],['O2',''],['Vodafone DE','DE'],
    ['英国 Vodafone','GB'],['自由行',''],['个人',''],['smartphone',''],['T-Mobile','']
  ])assert.equal(carrierRegion({name}),code,name);
  assert.equal(country({brandId:'德国:Vodafone',name:'Tello'}),'DE');
  assert.equal(country({brandId:'加拿大:Fizz',number:'+1'}),'CA');
  assert.equal(country({brandId:'日本:SoftBank',number:'+1'}),'');
  const example={brandId:'英国:giffgaff',name:'Club SIM',number:'00852 5550 0186'};
  assert.equal(identifyRegion(example).source,'phone');
  assert.equal(country(example),'HK');
  assert.equal(country({...example,number:''}),'GB');
  assert.equal(country({...example,flagRegion:'jp'}),'JP');
  assert.equal(country({...example,flagRegion:'__proto__'}),'HK');
  assert.equal(country({...example,flagRegion:'XX'}),'HK');
});

test('指定旗帜保留到续期、撤销、合并和加密备份，旧卡无需迁移',async()=>{
  const legacy=example({number:'+81 90 0000 0000'});
  assert.equal(legacy.flagRegion,undefined);
  assert.equal(country(legacy),'JP');
  const manual=example({...legacy,flagRegion:'ca'});
  assert.equal(undo(renew(manual,'fromExpiry')).flagRegion,'CA');
  const saved=snapshot({cards:[manual]});
  const recovered=await unpack(await pack(saved,'region-qa'),'region-qa');
  const result=restore(snapshot({cards:[legacy]}),recovered,false).cards;
  assert.equal(result[0].flagRegion,'CA');
  assert.equal(result[0].number,legacy.number);
  assert.equal(filtered(result,{filter:'all',query:'加拿大'},'2026-01-10').length,1);
  assert.equal(filtered(result,{filter:'all',query:'Canada'},'2026-01-10').length,1);
  assert.equal(country(cleanCard({...result[0],flagRegion:''})),'JP');
});
