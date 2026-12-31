// Offline, display-only identification. Never rewrite a user's phone number or plan.
import { regions, callingCodes, areaCodes, territories } from '../flags/data.js';
import { PHONE_CARDS } from './phone-cards.js';

export {regions};
export const regionList=Object.keys(regions);
const regionNames=new Map(regionList.map(code=>[regions[code].name,code]));
for(const [name,code] of Object.entries({香港:'HK',澳门:'MO',台湾:'TW',中国:'CN',马其顿:'MK'}))regionNames.set(name,code);
export const presetRegions=new Map(PHONE_CARDS.map(p=>[p.id,regionNames.get(p.region)]));
export function validRegion(value){
  const code=typeof value==='string'?value.trim().toUpperCase():'';
  return /^[A-Z]{2}$/.test(code) && regions[code]?code:'';
}
const shared={};
for(const [dial,entries] of Object.entries(territories)){
  shared[dial]=entries.map(([code,prefix,pattern])=>({
    code, prefix:prefix?new RegExp('^(?:'+prefix+')'):null,
    pattern:pattern?new RegExp('^(?:'+pattern+')$'):null,
  }));
}
function international(number){
  const clean=String(number||'').normalize('NFKC').trim().replace(/^tel:/i,'')
    .replace(/[\s.()\-‐‑–—\u200e\u200f]/g,'').replace(/^00/,'+');
  const match=/^\+(\d{1,18})(?!\d)/.exec(clean);
  return match?match[1]:'';
}
function lookupNumber(number){
  const digits=international(number);
  if(!digits)return null;
  for(let length=1;length<=3 && length<=digits.length;length++){
    const dial=digits.slice(0,length), candidates=callingCodes[dial];
    if(!candidates)continue;
    const national=digits.slice(length);
    let code=candidates[0];
    if(dial==='1'){
      code=areaCodes[national.slice(0,3)]||'';
    }else if(dial==='7'){
      // ITU Operational Bulletin 1341, p. 7. The first digit can also be 0 or 6.
      code=/^[067]/.test(national)?'KZ':/^[3489]/.test(national)?'RU':'';
    }else if(candidates.length>1){
      const matches=shared[dial].filter(t=>t.prefix?.test(national)||t.pattern?.test(national));
      if(matches.length===1)code=matches[0].code;
      else if(dial==='590')code='';
    }
    return {code,dial:dial==='1'&&code?'1 '+national.slice(0,3):dial,candidates};
  }
  return null;
}

export function regionCode(number){return lookupNumber(number)?.code||'';}

const simple=value=>String(value||'').normalize('NFKC').toLowerCase().replace(/[\s_.·/():\-–—]+/g,'');
const brandIndex=new Map();
function addBrand(name,code){
  const key=simple(name);
  if(!key||!code)return;
  if(!brandIndex.has(key))brandIndex.set(key,new Set());
  brandIndex.get(key).add(code);
}
for(const preset of PHONE_CARDS)addBrand(preset.name,presetRegions.get(preset.id));
// Names used by multiple national networks require a region hint or a preset.
const ambiguous=new Set(['vodafone','orange','lebara','o2','telekom','t-mobile','three','stc','mtn','a1','tele2','play','smart','nova','free','spusu','lycamobile','yettel','ctexcel','simyo','u mobile','digicell','dialog','tigo','cuniq','vivo'].map(simple));
const aliases={
  CN:['中国移动','中国联通','中国电信','中国广电','China Mobile','China Unicom','China Telecom','CMCC','CUCC','CTCC'],
  HK:['3HK','CMHK','中国移动香港','香港电讯','香港宽频','香港联通','CSL','SmarTone','数码通','SoSIM','香港移动'],
  MO:['澳门电讯','澳门通訊','澳门通讯','澳門電訊'],TW:['中华电信','中華電信','台湾大哥大','台灣大哥大','远传电信','遠傳電信'],
  US:['US Mobile','Mint Mobile','Verizon','AT&T','Cricket Wireless','Visible Wireless','UltraMobile','Red Pocket','Google Fi Wireless'],
  CA:['Rogers','Bell Mobility','Telus','Fido','Freedom Mobile','Public Mobile'],
  GB:['EE UK','BT Mobile','英国电信','Tesco Mobile UK','Giff Gaff','沃达丰英国'],
  JP:['docomo','ドコモ','NTTドコモ','SoftBank','ソフトバンク','楽天モバイル','乐天移动','日本乐天','povo','IIJmio','ahamo'],
  KR:['SK Telecom','KT Korea','LG Uplus'],SG:['新加坡电信','Star Hub','SIMBA SG'],
  TH:['TrueMove H','TrueMove','泰国 AIS'],MY:['Maxis','Digi Malaysia'],AU:['Telstra','Optus'],
  DE:['Deutsche Telekom','德国电信'],FR:['Free Mobile','Bouygues Telecom','SFR France'],
  NZ:['Spark NZ','Vodafone NZ'],PH:['Globe Telecom','Globe PH','Smart PH'],VN:['Vinaphone'],
  IN:['Reliance Jio','Jio India'],ID:['Telkomsel','Indosat'],CH:['Sunrise CH'],
};
for(const [code,names] of Object.entries(aliases))for(const name of names)addBrand(name,code);
const brandKeys=[...brandIndex.keys()].sort((a,b)=>b.length-a.length);
const explicitRegions=new Map();
for(const code of regionList){
  const {name,en}=regions[code];
  explicitRegions.set(simple(name),code);
  explicitRegions.set(simple(en),code);
  explicitRegions.set(code.toLowerCase(),code);
}
for(const [name,code] of regionNames)explicitRegions.set(name,code);
explicitRegions.set('uk','GB');
explicitRegions.set('usa','US');

function brandByName(value){
  const name=simple(value);
  if(!name)return '';
  for(const key of brandKeys){
    if(!name.includes(key))continue;
    const codes=brandIndex.get(key);
    // Match a complete brand, a region-qualified brand or a short card label.
    const rest=name.replace(key,'');
    const qualifier=explicitRegions.get(rest);
    if(qualifier && (codes.has(qualifier)||ambiguous.has(key)))return qualifier;
    if(codes.size!==1||ambiguous.has(key))continue;
    if(!rest || /^(?:esim|sim|实体卡|主卡|副卡|备用|备用卡|电话卡|保号卡|保号|手机卡|手机|卡|号码|旅行卡|旅游卡|工作|个人|自用|号)?\d{0,3}$/.test(rest))
      return codes.values().next().value;
  }
  return '';
}
export function carrierRegion(card){
  return presetRegions.get(card.brandId) || brandByName(card.brandId) || brandByName(card.name);
}
export function identifyRegion(card){
  const manual=validRegion(card.flagRegion);
  if(manual)return {code:manual,source:'manual'};
  const number=lookupNumber(card.number);
  if(number?.code)return {code:number.code,source:'phone',dial:number.dial};
  const carrier=carrierRegion(card);
  if(carrier && (!number||number.candidates.includes(carrier)))return {code:carrier,source:'carrier'};
  return {code:'',source:'unknown'};
}
export function country(card){return identifyRegion(card).code;}
