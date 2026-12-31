/* Run against release HTML and an isolated wallet, never a real account. */
const assert=require('node:assert/strict');
const {chromium}=require('playwright');
const loadBundledPage=require('./offline.cjs');

(async()=>{
  const {cleanCard,addCalendarCycle,todayString}=await import('../web/model.js');
  const today=todayString();
  const date=n=>n?addCalendarCycle(today,n):today;
  const seed=[
    ['club','Club SIM','香港:Club SIM','HKD',6,1,'month',0,'10 HKD'],
    ['tello','Tello','美国:Tello','USD',9,30,'day',9,'36 USD'],
    ['giff','giffgaff','英国:giffgaff','GBP',1,180,'day',36,''],
    ['m1','M1','新加坡:M1','SGD',3,90,'day',13,'12 SGD'],
  ].map(([id,name,brandId,renewCurrency,renewCost,cycle,cycleUnit,n,balance])=>
    cleanCard({id,name,brandId,renewCurrency,renewCost,cycle,cycleUnit,balance,expireDate:date(n),startDate:today}));
  const browser=await chromium.launch({executablePath:process.env.CHROME_PATH||'C:/Program Files/Google/Chrome/Application/chrome.exe',headless:true});
  try {
    const p=await browser.newPage({viewport:{width:390,height:844},hasTouch:true,isMobile:true,locale:'zh-CN',reducedMotion:'reduce'});
    p.setDefaultTimeout(5000);
    const errors=[];
    p.on('pageerror',e=>errors.push(e.message));
    const unexpected=await loadBundledPage(p);
    await p.evaluate(cards=>{
      localStorage.setItem('manka-v1',JSON.stringify({revision:1,cards,rates:{USD:7,HKD:0.9,GBP:9,SGD:5},prefs:{}}));
    },seed);
    await p.reload();
    const state=()=>p.evaluate(()=>JSON.parse(localStorage.getItem('manka-v1')));
    const club=async()=>(await state()).cards.find(c=>c.id==='club');
    const panel=s=>p.locator('#layers .scrim:not([inert]) '+s);
    const selector=(a,v)=>'[data-act="'+a+'"]'+(v?'[data-val="'+v+'"]':'');
    const act=(a,v)=>p.locator('#app '+selector(a,v)).first().click();
    const tap=(a,v)=>panel(selector(a,v)).filter({visible:true}).first().click();
    const fill=(id,v)=>panel('#'+id).fill(v);
    async function shot(name) {
      await p.locator('#toast.show').waitFor({state:'hidden'});
      const overflow=await p.locator('html,#view,.scrim:not([inert]) .sheet-content,.stat-tools,.bill-lead,.bills summary,.task-row,.setting').evaluateAll(
        els=>els.filter(e=>e.scrollWidth>e.clientWidth+1).map(e=>e.className));
      assert.deepEqual(overflow,[],name);
      await p.screenshot({path:'build/screens/plan-'+name+'.png'});
    }
    await act('balances');
    assert.equal(await panel('.record').count(),1);
    assert.match(await panel('.record').innerText(),/仅够 1 次/);
    await tap('detail','club');
    await tap('save');
    await fill('balance','5 HKD');
    assert.match(await panel('#balanceNote').innerText(),/还差 HKD 1/);
    await fill('balance','12.5 HKD');
    await tap('keep-method');
    await tap('option','topup');
    await fill('keepSteps','登录运营商账户，核对套餐\n充值并确认到账\n检查新的有效期');
    await fill('keepUrl','http://example.org');
    await tap('save');
    assert.match(await panel('.error').innerText(),/HTTPS/);
    await fill('keepUrl','https://example.org/account');
    await tap('save');
    assert.equal((await club()).tasks.steps.length,3);
    assert.equal((await state()).backup.changes,1);
    await act('detail','club');
    await tap('open-site');
    assert.match(await panel('.explain').innerText(),/https:\/\/example.org/);
    await tap('close');
    await panel('[data-task="0"]').check();
    await panel('[data-task="1"]').check();
    await shot('checklist');
    await p.reload();
    assert.ok(await p.locator('.backup-notice').isVisible());
    await act('detail','club');
    assert.equal(await panel('[data-task]:checked').count(),2);
    await panel('[data-task="2"]').check();
    assert.match(await panel('[data-act="renew"]').innerText(),/完成清单/);
    await tap('renew');
    assert.equal(await panel('#deduct').isChecked(),false);
    await panel('#deduct').check();
    await fill('cost','18');
    assert.ok(await panel('#deduct').isDisabled());
    await fill('cost','6');
    await panel('#deduct').check();
    await tap('save');
    assert.equal((await club()).balance,'6.5 HKD');
    assert.deepEqual((await club()).tasks.done,[]);
    assert.ok(await p.locator('[data-act="balances"]').isVisible());
    await act('detail','club');
    await tap('undo');await tap('confirm');
    assert.equal((await club()).balance,'12.5 HKD');
    assert.deepEqual((await club()).tasks.done,[0,1,2]);
    await act('detail','club');
    await tap('save');
    assert.equal(await panel('#keepType').evaluate(el=>el.value),'topup');
    await fill('balance','0.5 HKD');
    await tap('save');
    assert.deepEqual((await club()).tasks.done,[0,1,2]);
    await p.evaluate(()=>window.scrollTo(0,0));
    await shot('wallet');
    const changes=(await state()).backup.changes;
    await act('tab','settings');
    await p.locator('#balanceAlerts').uncheck();
    await act('tab','wallet');
    assert.equal(await p.locator('[data-act="balances"]').count(),0);
    await act('tab','settings');
    await p.locator('#balanceAlerts').check();
    await act('backup-reminder');
    await panel('#backupAfter').selectOption('0');
    await tap('save');
    await act('tab','wallet');
    assert.equal(await p.locator('.backup-notice').count(),0);
    await act('tab','settings');
    await act('backup-reminder');
    await panel('#backupAfter').selectOption('3');
    await tap('save');
    assert.equal((await state()).backup.changes,changes);
    await act('tab','stats');
    await act('display-currency');await fill('find','美金');await tap('option','USD');
    await act('metric','once');
    assert.match(await p.locator('.stat-lead h2').innerText(),/USD 13\.20/);
    assert.match(await p.locator('.record[data-val="club"]').innerText(),/HKD 6/);
    await shot('usd');
    await act('forecast');
    assert.equal(await panel('.bills details').count(),12);
    const first=panel('.bills summary').first();
    await first.click();
    await panel('.bill-rows .record').first().waitFor();
    assert.match(await panel('.bill-lead').innerText(),/USD/);
    await shot('forecast');
    await tap('detail');await tap('close');
    await tap('close');
    await act('privacy');
    await act('forecast');
    assert.doesNotMatch(await panel('.sheet-content').innerText(),/USD|HKD|¥/);
    await tap('close');
    await act('privacy');
    await p.reload();
    assert.equal((await state()).prefs.displayCurrency,'USD');
    assert.match(await p.locator('.big-total').innerText(),/USD/);
    console.log('OK balances, checklist, export threshold, persistence, local deduction, undo, USD conversion and rolling bills');

    for(const [width,height,font,dark] of [[320,640,1,false],[390,844,1,true],[375,812,2,false],[844,390,1,false],[768,1024,1,true]]){
      await p.setViewportSize({width,height});
      await p.evaluate(([font,dark])=>window.deviceChanged(0,0,0,0,false,font,dark,true,false),[font,dark]);
      await act('tab','stats');
      await shot('stats-'+width);
      await act('forecast');
      await panel('.bills summary').first().click();
      await shot('forecast-'+width);
      await tap('close');
      await act('tab','wallet');
      await act('detail','club');
      await shot('detail-'+width);
      await tap('close');
      await act('tab','settings');
      await shot('settings-'+width);
    }

    await p.addInitScript(()=>{
      const store='manka-v1';
      window.Wallet={
        load:()=>localStorage.getItem(store),
        save(data){
          const value=JSON.parse(data);value.revision++;
          localStorage.setItem(store,JSON.stringify(value));return value.revision;
        },
        theme(){},feedback(){},canNotify:()=>false,
        rateCache:()=>localStorage.getItem('public')||'{}',
        exportFile(data){
          window.backupData=data;
          setTimeout(()=>window.exported(window.saveSucceeded===true),20);
        },
      };
    });
    await p.reload();
    await act('export');
    await fill('password','sample-pass');await fill('again','sample-pass');
    await tap('save');
    await panel('.error:not(:empty)').waitFor();
    assert.equal((await state()).backup.changes,changes);
    await p.evaluate(()=>window.saveSucceeded=true);
    await tap('save');
    await p.locator('#layers .scrim').waitFor({state:'detached'});
    const saved=await state();
    assert.equal(saved.backup.changes,0);
    assert.ok(saved.backup.lastExport>0);
    assert.equal(await p.locator('.backup-notice').count(),0);
    const {unpack}=await import('../web/backup.js');
    const backup=await unpack(await p.evaluate(()=>window.backupData),'sample-pass');
    assert.deepEqual(backup.cards,saved.cards);
    assert.equal(backup.prefs.displayCurrency,'CNY');
    console.log('OK responsive layout, privacy, failed export, successful export and encrypted task restore');

    // A public quote arrives while a month is open. Reprice through the new
    // display currency, keeping the HKD override and the same expanded month.
    await p.evaluate(()=>{
      const wallet=JSON.parse(localStorage.getItem('manka-v1'));
      delete wallet.rates.USD;
      localStorage.setItem('manka-v1',JSON.stringify(wallet));
    });
    await p.reload();
    const beforeQuote=await state();
    await act('tab','stats');
    await act('forecast');
    await panel('.bills summary').first().click();
    const row=panel('.bills details[open] [data-val="club"]').first();
    assert.match(await row.innerText(),/USD 0\.76/);
    const {CURRENCY_CODES}=await import('../web/shared/currencies.js');
    await p.evaluate(codes=>{
      const syncedAt=Date.now();
      const rates={...Object.fromEntries(codes.map(code=>[code,1])),USD:1,CNY:6,HKD:7.8};
      const quote={base:'USD',timestamp:Math.floor(syncedAt/1000),rates};
      localStorage.setItem('public',JSON.stringify({quote,syncedAt}));
      window.ratesUpdated(true);
    },CURRENCY_CODES);
    assert.match(await row.innerText(),/USD 0\.90/);
    assert.match(await row.innerText(),/HKD 6/);
    assert.deepEqual(await state(),beforeQuote);
    assert.deepEqual(errors,[]);
    assert.deepEqual(unexpected,[]);
    console.log('OK live cross-rate updates preserve expanded bills, original currency and backup state');
  } finally {await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
