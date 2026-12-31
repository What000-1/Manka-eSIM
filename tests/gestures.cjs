const {chromium}=require('playwright');
const assert=require('node:assert/strict');
(async()=>{
 const loadBundledPage=require('./offline.cjs');

 let browser;
 try{
 browser=await chromium.launch({executablePath:process.env.CHROME_PATH||'C:/Program Files/Google/Chrome/Application/chrome.exe',headless:true});
 const p=await browser.newPage({viewport:{width:393,height:852},isMobile:true,hasTouch:true});
 p.setDefaultTimeout(4000);
 const err=[];
 p.on('pageerror',e=>err.push(e.message));
 const unexpected=await loadBundledPage(p);
 await p.evaluate(()=>window.deviceChanged(27,18,0,0,false,1,false,false,false));
 const rect=await p.locator('#tabs').boundingBox();
 assert.ok(rect.y+rect.height<852-18);
 const center=rect.y+rect.height/2;
 await p.mouse.move(rect.x+42,center);await p.mouse.down();await p.mouse.move(rect.x+rect.width-40,center,{steps:15});await p.mouse.up();
 await p.waitForTimeout(750);
 assert.equal(await p.locator('h1').innerText(),'设置');
 const lens=await p.locator('.lens').boundingBox();
 assert.ok(lens.x>rect.x+rect.width*.7);
 for (const t of ['wallet','calendar','stats','settings','wallet'])await p.locator('.tab[data-val="'+t+'"]').click();
 await p.waitForTimeout(800);
 assert.equal(await p.locator('h1').innerText(),'我的 eSIM');
 const back=await p.locator('.lens').boundingBox();
 assert.ok(back.x<rect.x+9);
 await p.locator('.bar [data-act="add"]').click();
 await p.waitForTimeout(600);
 const grab=await p.locator('.grab').boundingBox();
 await p.mouse.move(grab.x+120,grab.y+10);await p.mouse.down();await p.mouse.move(grab.x+120,grab.y+165,{steps:16});await p.mouse.up();
 await p.waitForTimeout(320);
 assert.equal(await p.locator('.sheet').count(),0);
 assert.deepEqual(err,[]);assert.deepEqual(unexpected,[]);
 console.log('OK drag across tabs, fast switch and settle, safe area, sheet downward dismissal. No remote requests.');
 }finally{await browser?.close();}
})().catch(e=>{console.error(e);process.exitCode=1});


