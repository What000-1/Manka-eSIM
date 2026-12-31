import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { Script } from 'node:vm';

const assets=process.env.MANKA_TEST_ASSETS || 'app/src/main/assets';
const page=readFileSync(path.join(assets,'index.html'),'utf8').replace(/\r\n?/g,'\n');
const scripts=[...page.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi)];

test('启动页只有一个本地普通脚本，内容与 CSP 完全匹配',()=>{
  assert.equal(scripts.length,1);
  const [,attributes,script]=scripts[0];
  assert.equal(attributes.trim(),'');
  const hash=createHash('sha256').update(script).digest('base64');
  const policy=page.match(/http-equiv="Content-Security-Policy" content="([^"]+)"/)?.[1];
  assert.ok(policy?.includes("script-src 'sha256-"+hash+"';"));
  assert.ok(policy.includes("connect-src 'none'"));
  assert.ok(!page.includes('如果长时间停留'));
  assert.ok(!/<(?:link|img)\s[^>]*(?:href|src)="(?!data:)/i.test(page));
  assert.ok(!/url\(['"]?(?:\.\/|https?:)/i.test(page));
  assert.doesNotThrow(()=>new Script(script));
});

test('旧 WebView 首屏和原生回调无需动态导入、可选链或空值合并',()=>{
  const native=readFileSync('app/src/main/java/app/manka/esim/MainActivity.java','utf8');
  for(const source of [scripts[0][2],native]) {
    for(const token of ['?.','??','import(','.replaceAll(','.flatMap(','Object.fromEntries(']) {
      assert.equal(source.includes(token),false,'发现不兼容的代码 '+token);
    }
  }
  assert.ok(native.includes("getAttribute('data-boot')"));
  assert.ok(native.includes('postDelayed(startupTimeout'));
});
