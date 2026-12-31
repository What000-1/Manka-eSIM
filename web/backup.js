import { snapshot } from './model.js';

function base64(data) {
  const bytes = new Uint8Array(data);
  let value = '';
  for (let i=0;i<bytes.length;i+=16384) value += String.fromCharCode(...bytes.subarray(i,i+16384));
  return btoa(value);
}
function binary(str) {
  return Uint8Array.from(atob(str), c=>c.charCodeAt(0));
}
async function key(password,salt) {
  const base = await crypto.subtle.importKey('raw',new TextEncoder().encode(password),'PBKDF2',false,['deriveKey']);
  return crypto.subtle.deriveKey({name:'PBKDF2',hash:'SHA-256',salt,iterations:600000},base,
    {name:'AES-GCM',length:256},false,['encrypt','decrypt']);
}
export async function pack(state,password) {
  if (password.length < 8) throw new Error('备份密码至少需要 8 个字符');
  const salt = crypto.getRandomValues(new Uint8Array(16)), iv = crypto.getRandomValues(new Uint8Array(12));
  const payload = new TextEncoder().encode(JSON.stringify({cards:state.cards,rates:state.rates}));
  const blob = await crypto.subtle.encrypt({name:'AES-GCM',iv},await key(password,salt),payload);
  return JSON.stringify({version:'2.0',encrypted:true,salt:base64(salt),iv:base64(iv),data:base64(blob)});
}
export async function unpack(raw,password) {
  if (!password) throw new Error('请输入备份密码');
  let doc;
  try { doc = JSON.parse(raw); } catch { throw new Error('请选择 JSON 格式的加密备份'); }
  if (!doc?.encrypted || typeof doc.data!=='string' || !['1.0','2.0'].includes(doc.version))
    throw new Error('请选择漫卡或 eSIM Panel 的加密备份');
  let payload;
  const legacy = doc.version==='1.0';
  try {
    if (legacy) {
      const {decode} = await import('./vendor/legacy.js');
      payload = {cards:JSON.parse(decode(doc.data,password))};
    } else {
      const salt = binary(doc.salt), iv = binary(doc.iv);
      if (salt.length!==16 || iv.length!==12) throw new Error();
      const bytes = await crypto.subtle.decrypt({name:'AES-GCM',iv},await key(password,salt),binary(doc.data));
      payload = JSON.parse(new TextDecoder().decode(bytes));
    }
  } catch { throw new Error('密码错误或备份已损坏，请核对后重试'); }
  return {...snapshot(payload),legacy};
}
