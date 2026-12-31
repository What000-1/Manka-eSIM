/* Run against the release HTML with a controllable Android bridge. */
const assert=require('node:assert/strict');
const { chromium }=require('playwright');
const loadBundledPage=require('./offline.cjs');

(async()=>{
  const {CURRENCY_CODES}=await import('../web/shared/currencies.js');
  const rates={...Object.fromEntries(CURRENCY_CODES.map(c=>[c,1])),USD:1,CNY:7.2,JPY:150,EUR:.9,HKD:7.8};
  const browser=await chromium.launch({executablePath:process.env.CHROME_PATH||'C:/Program Files/Google/Chrome/Application/chrome.exe',headless:true});
  try {
    const p=await browser.newPage({viewport:{width:390,height:844},isMobile:true,hasTouch:true,locale:'zh-CN',reducedMotion:'reduce'});
    p.setDefaultTimeout(5000);
    const errors=[];
    p.on('pageerror',e=>errors.push(e.message));
    await p.addInitScript(rates=>{
      const seed={cards:[{id:'test',name:'测试卡',cycle:365,cycleUnit:'day',expireDate:'2027-12-31',renewCurrency:'USD',renewCost:10}],
        revision:1,rates:{HKD:1.2},prefs:{}};
      window.calls=[];
      window.Wallet={
        load:()=>localStorage.getItem('wallet')||JSON.stringify(seed),
        save(value){
          const data=JSON.parse(value);
          data.revision++;
          localStorage.setItem('wallet',JSON.stringify(data));
          return data.revision;
        },
        theme(){},feedback(){},canNotify:()=>false,
        rateCache:()=>localStorage.getItem('cache')||'{}',
        refreshRates:manual=>window.calls.push(manual),
      };
      window.finishRateRequest=price=>{
        const time=Date.now();
        const quote={base:'USD',timestamp:Math.floor(time/1000),rates:{...rates,CNY:price}};
        const data=price?{syncedAt:time,quote}:{...JSON.parse(window.Wallet.rateCache()),failedAt:time};
        localStorage.setItem('cache',JSON.stringify(data));
        window.ratesUpdated(true);
      };
    },rates);
    const unexpected=await loadBundledPage(p);
    const action=(name,value)=>p.locator('[data-act="'+name+'"]'+(value?'[data-val="'+value+'"]':'')).first().click();
    const mode=v=>action('rateFrequency',v);
    const input=code=>p.locator('[data-rate="'+code+'"]');
    const saved=()=>p.evaluate(()=>JSON.parse(Wallet.load()));
    const calls=()=>p.evaluate(()=>window.calls);
    const finish=price=>p.evaluate(n=>window.finishRateRequest(n),price);
    const shot=async name=>{
      await p.screenshot({path:'build/screens/rates-'+name+'.png'});
      const overflowing=await p.locator('.rates-sheet,.rates-sheet .sheet-content,.rate-sync,#rateList,.rate').evaluateAll(
        nodes=>nodes.filter(e=>e.scrollWidth>e.clientWidth+1).map(e=>e.className));
      assert.deepEqual(overflowing,[],name);
    };
    await action('tab','settings');
    await action('rates');
    assert.deepEqual(await calls(),[]);
    assert.equal(await input('USD').inputValue(),'7.15');
    assert.equal(await p.locator('#rateHours').isVisible(),false);
    await shot('manual');
    await mode('hours');
    await p.selectOption('#rateHours','3');
    await action('close');
    await action('confirm');
    assert.deepEqual(await calls(),[]);
    await action('rates');
    await mode('hours');
    await p.selectOption('#rateHours','3');
    await action('save');
    assert.equal((await saved()).prefs.rateInterval,'3h');
    assert.deepEqual(await calls(),[false]);
    await action('rates');
    assert.ok(await p.locator('[data-act="refreshRates"]').isDisabled());
    await input('EUR').fill('8.12345');
    await finish(7.2);
    assert.equal(await input('EUR').inputValue(),'8.12345');
    assert.equal(await input('USD').inputValue(),'7.2');
    assert.equal(await input('HKD').inputValue(),'1.2');
    assert.equal(await input('JPY').inputValue(),'0.048');
    assert.match(await p.locator('#rateStatus').innerText(),/报价时间/);
    await p.fill('#rateSearch','日元');
    assert.equal(await p.locator('#rateList label:visible').count(),1);
    assert.ok(await input('JPY').isVisible());
    await p.fill('#rateSearch','');
    await action('save');
    assert.deepEqual((await saved()).rates,{EUR:8.12345,HKD:1.2});
    await p.reload();
    assert.deepEqual(await calls(),[]);
    assert.match(await p.locator('.big-total').innerText(),/72.00/);
    await action('tab','stats');
    await action('rates');
    assert.equal(await p.inputValue('#rateHours'),'3');
    await shot('hours');
    await action('refreshRates');
    await finish(null);
    assert.match(await p.locator('#rateStatus').innerText(),/已保留原汇率/);
    assert.equal(await input('USD').inputValue(),'7.2');
    await mode('daily');
    assert.match(await p.locator('#ratePlan').innerText(),/每天 09:00/);
    await action('save');
    assert.equal((await saved()).prefs.rateInterval,'daily');
    assert.match(await p.locator('.notice').first().innerText(),/更新失败/);
    await action('rates');
    await mode('monthly');
    await input('HKD').fill('');
    await action('refreshRates');
    await finish(7.3);
    assert.equal(await input('HKD').inputValue(),'');
    assert.equal(await input('EUR').inputValue(),'8.12345');
    assert.match(await p.locator('#ratePlan').innerText(),/每月 1 日 09:00/);
    await action('save');
    assert.equal((await saved()).prefs.rateInterval,'monthly');
    assert.deepEqual((await saved()).rates,{EUR:8.12345});
    assert.match(await p.locator('.stat-lead h2').innerText(),/73.00/);
    assert.match(await p.locator('#view').innerText(),/国际报价时间/);
    await action('rates');
    assert.equal(await input('HKD').inputValue(),String(Number((7.3/7.8).toPrecision(8))));
    assert.equal(await p.locator('#rateHours').isVisible(),false);
    await mode('hours');
    for(const [width,height,font,dark] of [[320,640,1,false],[390,844,1,true],[375,812,2,false],[844,390,1,false],[768,1024,1,true]]){
      await p.setViewportSize({width,height});
      await p.evaluate(([font,dark])=>window.deviceChanged(0,0,0,0,false,font,dark,true,false),[font,dark]);
      await shot(width+'-'+font);
    }
    await mode('manual');
    await action('save');
    assert.equal((await saved()).prefs.rateInterval,'manual');
    await p.evaluate(()=>window.refreshWallet());
    assert.deepEqual(await calls(),[true,true]);
    assert.deepEqual(errors,[]);
    assert.deepEqual(unexpected,[]);
    console.log('OK Android bridge, frequency edits, cancellation, persistence, search, overrides, failures and responsive sheets');

    // Advance the page clock without touching the computer or emulator clock.
    await p.setViewportSize({width:390,height:844});
    const start=Date.parse('2026-12-31T23:50:00+08:00');
    await p.clock.install({time:new Date(start)});
    await p.evaluate(()=>{
      const state=JSON.parse(Wallet.load());
      state.prefs.rateInterval='1h';
      localStorage.setItem('wallet',JSON.stringify(state));
      localStorage.removeItem('cache');
    });
    await p.reload();
    assert.deepEqual(await calls(),[false]);
    await finish(7.5);
    await p.clock.fastForward(59*60000);
    assert.deepEqual(await calls(),[false]);
    await p.clock.fastForward(61000);
    assert.deepEqual(await calls(),[false,false]);
    await finish(null);
    await p.clock.fastForward(59*60000);
    assert.deepEqual(await calls(),[false,false]);
    await p.clock.fastForward(61000);
    assert.deepEqual(await calls(),[false,false,false]);
    await finish(7.6);
    await action('tab','settings');
    await action('rates');
    await mode('monthly');
    await action('save');
    await p.clock.setSystemTime(new Date('2027-01-01T08:59:59+08:00'));
    await p.evaluate(()=>window.refreshWallet());
    assert.deepEqual(await calls(),[false,false,false]);
    await p.clock.fastForward(62000);
    assert.deepEqual(await calls(),[false,false,false,false]);
    await finish(7.7);
    await p.clock.setSystemTime(new Date('2027-01-31T23:59:59+08:00'));
    await p.evaluate(()=>window.refreshWallet());
    assert.equal((await calls()).length,4);
    await p.clock.setSystemTime(new Date('2027-02-01T09:01:00+08:00'));
    await p.evaluate(()=>window.refreshWallet());
    assert.equal((await calls()).length,5);
    await finish(7.8);
    const revision=(await saved()).revision;
    await action('rates');
    await input('EUR').fill('8.054');
    await p.evaluate(()=>{
      const background=JSON.parse(Wallet.rateCache());
      background.quote.rates.CNY=7.9;
      localStorage.setItem('cache',JSON.stringify(background));
      window.refreshWallet();
    });
    assert.equal(await input('USD').inputValue(),'7.9');
    assert.equal(await input('EUR').inputValue(),'8.054');
    assert.equal((await saved()).revision,revision);
    await action('save');
    assert.equal((await saved()).rates.EUR,8.054);
    assert.deepEqual(errors,[]);
    console.log('OK foreground hourly tick, failure backoff, calendar month, resume catch-up, edit and revision isolation');

    // The preview may fetch only its same-origin relay. Never contact the real
    // provider in a UI regression test.
    const {preview}=await import('../scripts/preview.mjs');
    const {server,url}=await preview();
    try {
      const page=await browser.newPage({reducedMotion:'reduce'});
      page.setDefaultTimeout(4000);
      const requests=[];
      await page.route('**/rates.json',route=>{
        requests.push(route.request().url());
        return requests.length===1?route.fulfill({json:{base:'USD',timestamp:Math.floor(Date.now()/1000),rates}}):route.fulfill({status:503,body:''});
      });
      await page.goto(url);
      await page.click('[data-act=tab][data-val=settings]');
      await page.click('[data-act=rates]');
      assert.deepEqual(requests,[]);
      await page.click('[data-act=refreshRates]');
      await page.locator('#rateStatus b').first().waitFor();
      await page.click('[data-act=refreshRates]');
      await page.locator('#rateStatus .rate-warning').waitFor();
      assert.equal(await page.locator('[data-rate=USD]').inputValue(),'7.2');
      assert.deepEqual(requests,[url+'/rates.json',url+'/rates.json']);
      console.log('OK local preview relay and failed download retain the last good snapshot');
      await page.close();
    } finally {server.close();}
  } finally {await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
