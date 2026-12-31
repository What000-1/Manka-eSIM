/* Run with Playwright on NODE_PATH and CHROME_PATH pointing to a local Chromium. */
const assert=require('node:assert/strict');
const { chromium }=require('playwright');
const fs=require('node:fs');
(async()=>{
 const loadBundledPage=require('./offline.cjs');
 const {todayString,addCalendarCycle,cleanCard,renew}=await import('../web/model.js');

 let browser;
 const dir='build/screens';
 fs.mkdirSync(dir,{recursive:true});
 try {
  browser=await chromium.launch({executablePath:process.env.CHROME_PATH||'C:/Program Files/Google/Chrome/Application/chrome.exe',headless:true});
  const page=await browser.newPage({viewport:{width:390,height:844},isMobile:true,hasTouch:true,locale:'zh-CN',deviceScaleFactor:2});
  const errors=[];
  page.on('pageerror',e=>{console.error(e.stack);errors.push(e.message);});
  page.setDefaultTimeout(4000);
  const el=s=>page.locator(s);
  const dialog=s=>el('#layers .scrim:not([inert]) '+s);
  const action=(a,v)=>el('[data-act="'+a+'"]'+(v==null?'':'[data-val="'+v+'"]')).filter({visible:true}).first().click();
  const tap=(a,v)=>dialog('[data-act="'+a+'"]'+(v==null?'':'[data-val="'+v+'"]')).first().click();
  const fill=(id,value)=>dialog('#'+id).fill(String(value));
  const get=()=>page.evaluate(()=>JSON.parse(localStorage.getItem('manka-v1')));
  const shot=async name=>{
    await page.waitForTimeout(610);
    await page.screenshot({path:dir+'/'+name+'.png'});
    const overflow = await page.evaluate(()=>document.documentElement.scrollWidth - innerWidth);
    assert.ok(overflow<=1,name+' horizontal overflow: '+overflow);
  };
  const unexpected=await loadBundledPage(page);
  await shot('empty');
  await action('add');
  await tap('save');
  assert.match(await dialog('.error').innerText(),/名称/);
  await tap('preset');await fill('find','giffgaff');
  await tap('option','英国:giffgaff');
  assert.equal(await dialog('#cycle').inputValue(),'180');
  await fill('number','+44 7700 900123');
  await fill('cost','0.2');await tap('currency');await fill('find','英镑');await tap('option','GBP');
  await shot('add');
  await tap('save');
  assert.equal((await get()).cards[0].renewCurrency,'GBP');
  await page.reload();
  await action('detail');
  await tap('renew');await tap('base','fromToday');await fill('cost','3.2');await tap('save');
  assert.equal((await get()).cards[0].renewalHistory[0].cost,3.2);
  await action('detail');await tap('undo');await tap('confirm');
  assert.equal((await get()).cards[0].renewalHistory.length,0);
  await action('detail');await tap('save');await fill('name','私人号码');await tap('close');await tap('confirm');await tap('close');
  assert.equal((await get()).cards[0].name,'giffgaff');
  await action('detail');await tap('archive');assert.equal((await get()).cards[0].archived,true);
  await action('tab','settings');await action('archive-list');await action('detail');await tap('archive');
  assert.equal((await get()).cards[0].archived,false);
  console.log('OK create, search preset, currency, renewal, undo, discard and archive');

  const today=todayString();
  const defs=[
    ['英国','giffgaff','+44 7700 900123',3,180,'day',0.2,'GBP'],
    ['香港','Club SIM','+852 5550 0186',11,1,'year',6,'HKD'],
    ['美国','Tello','+1 202 555 0148',23,1,'month',5,'USD'],
    ['日本','Rakuten Mobile','+81 90 0000 0168',27,1,'month',1078,'JPY'],
    ['新西兰','One NZ','+64 21 000 123',187,1,'year',10,'NZD'],
    ['新加坡','M1','+65 8000 0000',86,90,'day',5,'SGD']
  ];
  const cards=defs.map(([region,name,number,d,cycle,cycleUnit,renewCost,renewCurrency],i)=>{
    const expiry=addCalendarCycle(today,d);
    let c=cleanCard({id:'example'+i,name,number,expireDate:expiry,cycle,cycleUnit,renewCost,renewCurrency,
      brandId:region+':'+name,reminderDays:15,startDate:today,kind:i%2?'sim':'esim',tags:[i%2?'旅行':'常用']});
    const hist=renew(c,'fromExpiry').renewalHistory;
    return {...c,renewalHistory:[{...hist[0],newExpireDate:expiry,previousExpireDate:today}]};
  });
  await page.evaluate(cards=>{localStorage.setItem('manka-v1',JSON.stringify({cards,prefs:{},rates:{},revision:1}));},cards);
  await page.reload();
  await shot('wallet');
  await action('tab','calendar');
  if (cards[0].expireDate.slice(0,7)!==today.slice(0,7)) await action('month','1');
  await shot('calendar');await action('today');
  await action('tab','stats');await shot('stats');
  await action('metric','once');await shot('once');
  await action('metric','due');await shot('due');
  await action('metric','spent');await shot('spent');
  await action('tab','settings');await shot('settings');
  await action('rates');await fill('newCode','XYZ');await fill('newRate','2.35');await tap('addRate');await tap('save');
  assert.equal((await get()).rates.XYZ,2.35);
  await action('export');await fill('password','abcdefgh');await fill('again','abcdefgh');
  const downloaded=page.waitForEvent('download');await tap('save');
  const download=await downloaded; const backup=await download.path();
  await action('import');await dialog('#file').setInputFiles(backup);await fill('password','wrong');await tap('save');
  await dialog('.error:not(:empty)').waitFor();
  assert.match(await dialog('.error').innerText(),/密码错误/);
  await fill('password','abcdefgh');await tap('save');await tap('confirm');
  await page.waitForTimeout(2800);
  await action('detail','example0');await shot('detail');await tap('renew');await shot('renew');await tap('close');await tap('close');
  await action('filters');await dialog('#tag').selectOption('常用');await tap('save');
  assert.equal(await el('.card').count(),3);
  await action('batch');await action('selectall');await action('renew-batch');await tap('save');
  assert.deepEqual((await get()).cards.map(c=>c.renewalHistory.length),[2,1,2,1,2,1]);
  await action('reset');await action('search');await page.fill('#query','+1 202');assert.equal(await el('.card').count(),1);
  await action('search');await action('privacy');assert.ok(!(await el('#view').innerText()).includes('7700'));
  await action('privacy');
  console.log('OK tabs, rates, export/import, filtered batch, search and privacy');
  await page.emulateMedia({colorScheme:'dark'});
  await page.waitForTimeout(2600);
  await shot('dark');
  await page.setViewportSize({width:375,height:667});await shot('small');
  await page.setViewportSize({width:320,height:640});await shot('narrow');
  await page.emulateMedia({colorScheme:'light',reducedMotion:'reduce'});
  await page.setViewportSize({width:844,height:390});await shot('landscape');
  await page.setViewportSize({width:768,height:1024});await shot('tablet');
  await page.setViewportSize({width:375,height:812});
  await page.evaluate(()=>window.deviceChanged(30,16,0,0,false,2,false,true,false));
  await shot('large');await action('tab','stats');await shot('large-stats');
  await action('tab','settings');await shot('large-settings');
  await page.evaluate(()=>window.deviceChanged(0,0,0,0,false,1,false,false,false));
  await action('tab','wallet');
  await action('batch');await action('selectall');await action('remove-batch');await tap('confirm');
  assert.equal((await get()).cards.length,0);
  assert.deepEqual(errors,[]);assert.deepEqual(unexpected,[]);
  console.log('OK dark, 320/375, landscape, tablet, 200% text, reduced motion and delete');

  // Exercise the WebView path against a synchronous test double without touching a device.
  await page.addInitScript(()=>{
    const store='native-test';
    window.Wallet={
      load:()=>localStorage.getItem(store)||'{"revision":0,"cards":[],"prefs":{},"rates":{}}',
      save(json){
        const data=JSON.parse(json);
        if (data.revision!==JSON.parse(this.load()).revision) return -1;
        data.revision++; localStorage.setItem(store,JSON.stringify(data));return data.revision;
      },
      theme(dark){window.isDark=dark;},feedback(){},canNotify:()=>!!window.allowed,
      requestAlerts(){window.allowed=true;setTimeout(()=>window.permissionChanged(true),5);},
      testAlert(){window.tested=true;},
      exportFile(data){window.lastBackup=data;setTimeout(()=>window.exported(true),5);},
    };
  });
  await page.reload();
  await page.evaluate(()=>window.deviceChanged(30,16,0,0,false,1,false,false,false));
  await action('add');await tap('preset');await fill('find','One NZ');await tap('option','新西兰:One NZ');
  assert.equal(await dialog('#expires').inputValue(),addCalendarCycle(today,4,'year'));
  await tap('save');await page.reload();
  assert.equal(await el('.card').count(),1);
  assert.equal((await get()).cards.length,0);
  await action('tab','settings');
  await el('#alerts').click();await action('test');
  assert.ok(await page.evaluate(()=>window.tested));
  await action('export');await fill('password','manka-qa');await fill('again','manka-qa');await tap('save');
  await page.waitForFunction(()=>window.lastBackup);
  assert.equal(await page.evaluate(()=>JSON.parse(window.lastBackup).version),'2.0');
  await action('import');await dialog('#file').setInputFiles('tests/panel-fixture.json');await fill('password','迁移测试123');await tap('save');await tap('confirm');
  assert.equal(await el('.card').count(),2);
  await action('detail','old-001');
  assert.ok(await page.evaluate(()=>window.goBack()));
  assert.equal(await page.evaluate(()=>window.goBack()),false);
  assert.deepEqual(errors,[]);assert.deepEqual(unexpected,[]);
  console.log('OK simulated Wallet bridge, system callback handling, One NZ and legacy restore');
 } finally {await browser?.close();}
})().catch(e=>{console.error(e);process.exitCode=1});


