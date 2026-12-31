/* Launch the same document as the WebView, offline, with simulated device storage. */
const assert=require('node:assert/strict');
const { chromium }=require('playwright');
const loadBundledPage=require('./offline.cjs');

(async()=>{
  const browser=await chromium.launch({
    executablePath:process.env.CHROME_PATH||'C:/Program Files/Google/Chrome/Application/chrome.exe',
    headless:true,
  });
  try {
    const page=await browser.newPage({viewport:{width:393,height:785},isMobile:true,hasTouch:true,locale:'zh-CN'});
    page.setDefaultTimeout(5000);
    const errors=[],requests=[],blocked=[];
    page.on('pageerror',e=>errors.push(e.message));
    page.on('request',r=>requests.push(r.url()));
    page.on('console',m=>{if(m.type()==='error'&&!m.text().startsWith('Manka startup failed read'))blocked.push(m.text());});
    await page.addInitScript(()=>{
      // Simulate APIs absent from the older Android WebView. Syntax is also checked in launch.test.mjs.
      String.prototype.replaceAll=Array.prototype.flatMap=Object.fromEntries=undefined;
      Blob.prototype.text=Element.prototype.getAnimations=window.ResizeObserver=undefined;
      MediaQueryList.prototype.addEventListener=Intl.DisplayNames=undefined;
      delete HTMLElement.prototype.inert;
      const sample={id:'compat',name:'启动测试卡',cycle:1,cycleUnit:'month',tags:['常用'],
        startDate:'2026-10-31',expireDate:'2026-11-30',renewCost:9,renewCurrency:'CNY'};
      const kind=sessionStorage.getItem('fixture');
      window.Wallet={
        load(){
          if(kind==='unreadable')return '';
          if(kind==='invalid')return '{broken';
          return JSON.stringify({revision:7,cards:kind==='saved'?[sample]:[],prefs:{},rates:{}});
        },
        save(){sessionStorage.setItem('wrote','1');return -3;},
        theme(){},feedback(){},canNotify(){return false;},
      };
      if(kind==='no-canvas'){
        window.TextEncoder=window.TextDecoder=Element.prototype.animate=undefined;
        window.ResizeObserver=class{observe(){}};
        HTMLCanvasElement.prototype.getContext=()=>{throw new Error('Canvas unavailable');};
      }
    });
    const boot=()=>page.locator('html').getAttribute('data-boot');
    const setFixture=kind=>page.evaluate(key=>sessionStorage.setItem('fixture',key),kind);
    const checkHome=async()=>{
      assert.equal(await boot(),'ready');
      assert.equal(await page.locator('h1').innerText(),'我的 eSIM');
      assert.equal(await page.locator('.loading,.fatal').count(),0);
      assert.equal(await page.locator('#tabs .tab').count(),4);
      await page.evaluate(()=>window.deviceChanged(24,48,0,0,false,1,false,false,false));
      const box=await page.locator('#tabs').boundingBox();
      const viewport=await page.evaluate(()=>({height:innerHeight,width:innerWidth,scroll:document.documentElement.scrollWidth,offset:getComputedStyle(document.getElementById('tabs')).bottom}));
      assert.ok(box && box.y+box.height<=785-48,JSON.stringify({box,viewport}));
      assert.equal(await page.evaluate(()=>sessionStorage.getItem('wrote')),null);
    };
    const unexpected=await loadBundledPage(page);
    await checkHome();
    assert.ok(await page.locator('.empty img').evaluate(img=>img.complete && img.naturalWidth>0));
    await page.locator('.tab[data-val="stats"]').click();
    assert.equal(await page.locator('h1').innerText(),'费用统计');
    assert.equal(await page.evaluate(()=>window.goBack()),true);
    await checkHome();

    await setFixture('saved');await page.reload();await checkHome();
    await page.locator('.card strong').waitFor({state:'visible'});
    assert.equal(await page.locator('.card strong').textContent(),'启动测试卡');
    assert.match(await page.locator('.card small').last().textContent(),/2026\.11\.30/);
    await page.locator('[data-act="filters"]').click();
    assert.equal(await page.locator('#app').getAttribute('inert'),'');
    assert.equal(await page.locator('#tag option').last().innerText(),'常用');
    assert.equal(await page.evaluate(()=>window.goBack()),true);
    await page.locator('.tab[data-val="settings"]').click();
    await page.locator('[data-act="import"]').click();
    await page.locator('#file').setInputFiles('tests/panel-fixture.json');
    await page.locator('#password').fill('迁移测试123');
    await page.getByRole('button',{name:'读取并核对'}).click();
    await page.locator('[data-act="confirm"]').waitFor();
    assert.equal(await page.evaluate(()=>sessionStorage.getItem('wrote')),null);
    console.log('OK offline launch, system callbacks, saved card, filters, FileReader and empty illustration');

    for(const kind of ['unreadable','invalid']){
      await setFixture(kind);await page.reload();
      assert.equal(await boot(),'error');
      assert.equal(await page.locator('.loading').count(),0);
      assert.match(await page.locator('.fatal p').innerText(),/本机数据暂时无法读取/);
      assert.equal(await page.evaluate(()=>sessionStorage.getItem('wrote')),null);
      await setFixture('saved');
      await Promise.all([page.waitForEvent('load'),page.locator('.fatal button').click()]);
      await checkHome();
      assert.equal(await page.locator('.card').count(),1);
    }
    await setFixture('no-canvas');await page.reload();await checkHome();
    await page.locator('.tab[data-val="calendar"]').click();
    assert.equal(await page.locator('h1').innerText(),'到期日历');
    assert.deepEqual(unexpected,[]);assert.deepEqual(errors,[]);assert.deepEqual(blocked,[]);
    assert.deepEqual([...new Set(requests)],['https://appassets.androidplatform.net/index.html']);
    console.log('OK read failure, retry with data preserved, optional effects unavailable, no subrequests');
  } finally {await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
