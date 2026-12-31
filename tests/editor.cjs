const assert=require('node:assert/strict');
const fs=require('node:fs');
const {chromium}=require('playwright');
const loadBundledPage=require('./offline.cjs');

(async()=>{
 const browser=await chromium.launch({executablePath:process.env.CHROME_PATH||'C:/Program Files/Google/Chrome/Application/chrome.exe',headless:true});
 try{
  const p=await browser.newPage({viewport:{width:390,height:844},deviceScaleFactor:2,hasTouch:true,isMobile:true,locale:'zh-CN'});
  const errors=[];
  p.setDefaultTimeout(5200);
  p.on('pageerror',e=>errors.push(e.message));
  p.on('console',m=>{if(m.type()==='error')errors.push(m.text())});
  // Old system WebViews still get the Chinese currency catalog.
  await p.addInitScript(()=>{Intl.DisplayNames=undefined});
  const unexpected=await loadBundledPage(p);
  const seed={id:'editor',name:'Club SIM',brandId:'香港:Club SIM',number:'+852 5550 0186',cycle:1,cycleUnit:'month',
    startDate:'2026-01-31',expireDate:'2026-03-05',renewCost:6,renewCurrency:'HKD',reminderDays:15};
  await p.evaluate(card=>localStorage.setItem('manka-v1',JSON.stringify({cards:[card],rates:{PTS:1},prefs:{},revision:1})),seed);
  await p.reload();
  const current=s=>p.locator('.scrim:not([inert]) '+s);
  const tap=(act,val)=>current('[data-act="'+act+'"]'+(val==null?'':'[data-val="'+val+'"]')).first().tap();
  const unit=u=>current('#unit input[value="'+u+'"]');
  const touch=await p.context().newCDPSession(p);
  async function slide(from,to,cancel=false){
    const a=await unit(from).boundingBox(),b=await unit(to).boundingBox();
    if(cancel==='release')await current('#unit').evaluate(el=>{
      el.addEventListener('pointerdown',e=>{el.testPointer=e.pointerId},{once:true});
    });
    const send=(type,ratio)=>touch.send('Input.dispatchTouchEvent',{type,touchPoints:ratio==null?[]:[
      {x:a.x+a.width/2+(b.x-a.x)*ratio,y:a.y+a.height/2,id:1}
    ]});
    await send('touchStart',0);
    for(const x of [.2,.5,.8,1])await send('touchMove',x);
    assert.ok(await current('#unit').evaluate(el=>el.classList.contains('sliding')));
    assert.equal(await current('#unit input:checked').inputValue(),from);
    if(cancel==='release'){
      await current('#unit').evaluate(el=>el.releasePointerCapture(el.testPointer));
      await send('touchMove',.95);
      assert.ok(!await current('#unit').evaluate(el=>el.classList.contains('sliding')));
    }
    await send(cancel?'touchCancel':'touchEnd');
    assert.ok(!await current('#unit').evaluate(el=>el.classList.contains('sliding')));
  }
  const read=()=>p.evaluate(()=>JSON.parse(localStorage.getItem('manka-v1')).cards[0]);
  const back=async()=>{assert.equal(await p.evaluate(()=>window.goBack()),true);await p.waitForTimeout(225)};
  const align=async(selector,offset=8)=>current(selector).evaluate((n,y)=>{
    const s=n.closest('.sheet-content');
    s.scrollTop+=n.getBoundingClientRect().top-s.getBoundingClientRect().top-y;
  },offset);
  const expectUnit=async(u,expiry)=>{
    assert.equal(await current('#unit input:checked').inputValue(),u);
    if(expiry)assert.equal(await current('#expires').inputValue(),expiry);
    assert.equal(await current('#unit').evaluate(e=>Number(e.style.getPropertyValue('--at'))),['day','month','quarter','year'].indexOf(u));
  };
  fs.mkdirSync('build/screens',{recursive:true});
  const shot=async(name)=>{
    await p.waitForTimeout(360);
    await p.screenshot({path:'build/screens/'+name+'.png'});
    assert.ok(await current('.sheet-content').evaluate(e=>e.scrollWidth<=e.clientWidth+1),name+' overflow');
  };
  const targets=async()=>{
    const rects=await current('#unit input').evaluateAll(els=>els.map(e=>{
      const r=e.getBoundingClientRect();
      return [r.x,r.width,r.height];
    }));
    assert.equal(rects.length,4);
    for(let i=0;i<rects.length;i++){
      const [left,w,h]=rects[i];
      assert.ok(w>=44&&h>=44,'small target '+rects[i]);
      if(i)assert.ok(left>=rects[i-1][0]+rects[i-1][1]-.2,'overlap');
    }
  };
  await p.locator('.card').tap();
  await tap('save');
  assert.equal(await current('.sheet-top h2').textContent(),'编辑号码');
  assert.equal(await current('select').count(),0);
  await expectUnit('month','2026-03-05');await targets();
  await unit('month').tap();await expectUnit('month','2026-03-05');
  // Vertical panning across an unselected unit must scroll, not edit.
  await align('.phone-field');
  await p.waitForTimeout(60);
  const startScroll=await current('.sheet-content').evaluate(el=>el.scrollTop);
  const origin=await unit('year').boundingBox();
  for(const dy of [0,12,40,72,102,125]){
    await touch.send('Input.dispatchTouchEvent',{type:dy?'touchMove':'touchStart',
      touchPoints:[{x:origin.x+20,y:origin.y+20-dy,id:2}]});
  }
  await p.waitForTimeout(160);
  await touch.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
  assert.ok(await current('.sheet-content').evaluate(el=>el.scrollTop)>startScroll+24);
  await expectUnit('month','2026-03-05');
  await unit('day').tap();await expectUnit('day','2026-02-01');
  await unit('month').tap();await expectUnit('month','2026-02-28');
  await unit('quarter').tap();await expectUnit('quarter','2026-04-30');
  await unit('year').tap();await expectUnit('year','2027-01-31');
  await unit('year').press('ArrowLeft');await expectUnit('quarter','2026-04-30');
  await slide('quarter','day',true);await expectUnit('quarter','2026-04-30');
  await slide('quarter','day','release');await expectUnit('quarter','2026-04-30');
  await slide('quarter','day');await expectUnit('day','2026-02-01');
  await slide('day','quarter');await expectUnit('quarter','2026-04-30');
  await current('#cycle').fill('2');await expectUnit('quarter','2026-07-31');
  await current('#cycle').blur();
  await align('.phone-field');
  await shot('editor');
  const position=await current('.sheet-content').evaluate(n=>n.scrollTop);
  await tap('currency');
  await current('.currency-option').first().waitFor({state:'visible'});
  const firstRows=await current('.currency-option').count();
  assert.ok(firstRows>=12&&firstRows<=24,'initial currency rows '+firstRows);
  assert.equal(await current('.currency-option').first().getAttribute('data-val'),'HKD');
  assert.equal(await current('.currency-option[aria-pressed="true"]').count(),1);
  assert.match(await current('.currency-option').first().innerText(),/港元/);
  await shot('currency');
  await current('#find').fill('英镑');
  assert.equal(await current('.currency-option').first().getAttribute('data-val'),'GBP');
  await current('#find').fill('ZWG');
  assert.equal(await current('.currency-option').first().getAttribute('data-val'),'ZWG');
  await current('#find').fill('PTS');
  assert.equal(await current('.currency-option').first().getAttribute('data-val'),'PTS');
  await current('#find').fill('');
  for(let i=0;i<15;i++){
    if(await current('.currency-option[data-val="ZWG"]').count())break;
    await current('.sheet-content').evaluate(s=>s.scrollTop=s.scrollHeight);
    await p.waitForTimeout(55);
  }
  const all=await current('.currency-option').evaluateAll(nodes=>nodes.map(e=>e.dataset.val));
  assert.equal(new Set(all).size,all.length);
  assert.ok(all.includes('ZWG')&&all.includes('PTS')&&all.length>=177);
  await current('#find').fill('英镑');
  await tap('option','GBP');
  assert.equal(await current('#code').textContent(),'GBP');
  assert.ok(Math.abs(position-await current('.sheet-content').evaluate(n=>n.scrollTop))<2);
  await expectUnit('quarter','2026-07-31');
  await tap('save');
  const saved=await read();
  assert.equal(saved.cycleUnit,'quarter');assert.equal(saved.cycle,2);
  assert.equal(saved.expireDate,'2026-07-31');assert.equal(saved.renewCurrency,'GBP');
  console.log('OK touch, drag, cancel, arrow keys, custom dates, recalculation, save and currency list '+firstRows+' / '+all.length);

  await p.reload();
  await p.locator('.card').tap();await tap('save');
  await expectUnit('quarter','2026-07-31');
  // A screenshot after settling misses the flash. Seek the opening motion
  // to the frame where both sheets used to be translucent, then go back.
  for(const act of ['currency','preset']){
    const sample=await current('[data-act="'+act+'"]').evaluate(async button=>{
      const editor=button.closest('.editor'),parent=editor.closest('.scrim');
      const scroll=button.closest('.sheet-content');
      await Promise.all([...editor.getAnimations(),...parent.getAnimations()].map(a=>a.finished));
      button.scrollIntoView({block:'center'});
      const position=scroll.scrollTop;
      button.click();
      const layer=document.querySelector('.scrim:not([inert])'),picker=layer.querySelector('.picker-sheet');
      const surfaces=[parent,editor,layer,picker];
      for(const el of surfaces)for(const motion of el.getAnimations()){
        motion.pause();
        motion.currentTime=33;
      }
      const opaque=()=>surfaces.every(el=>{
        const css=getComputedStyle(el);
        return css.visibility==='visible' && css.opacity==='1';
      });
      const entering=opaque() && parent.hasAttribute('inert');
      const x=picker.getBoundingClientRect().left;
      window.goBack();
      const exiting=opaque() && !parent.hasAttribute('inert');
      return {entering,exiting,jump:Math.abs(picker.getBoundingClientRect().left-x),
        scroll:Math.abs(scroll.scrollTop-position)};
    });
    assert.ok(sample.entering && sample.exiting,act+' flash '+JSON.stringify(sample));
    assert.ok(sample.jump<1 && sample.scroll<1,act+' jump '+JSON.stringify(sample));
    await p.locator('.picker-sheet').waitFor({state:'detached'});
  }
  console.log('OK opaque editor and picker, uninterrupted early Back, scroll restored');
  await tap('currency');await tap('option','GBP');await back();
  assert.equal(await current('.sheet-top h2').textContent(),'号码详情');
  await tap('renew');await tap('currency');await current('#find').fill('btc');
  await tap('option','BTC');
  assert.equal(await current('#code').textContent(),'BTC');
  await tap('save');
  assert.equal((await read()).renewalHistory[0].currency,'BTC');
  await p.locator('.bar [data-act="add"]').tap();await expectUnit('month');
  await tap('preset');await current('#find').fill('One NZ');await tap('option','新西兰:One NZ');
  await current('#start').fill('2024-02-29');await expectUnit('year','2028-02-29');
  await unit('month').tap();await expectUnit('month','2024-03-29');
  await tap('preset');await current('#find').fill('giffgaff');await tap('option','英国:giffgaff');
  await expectUnit('day');
  assert.equal(await current('#cycle').inputValue(),'180');
  await current('#free').check();assert.equal(await current('#unit').isVisible(),false);
  await current('#free').uncheck();await expectUnit('day');
  await p.setViewportSize({width:320,height:640});
  await p.emulateMedia({colorScheme:'dark',reducedMotion:'reduce'});
  await align('#plan');await targets();await shot('editor-dark');
  await tap('currency');await shot('currency-dark');await back();
  await p.evaluate(()=>window.deviceChanged(24,16,0,0,false,2,true,true,false));
  await align('#plan');await targets();await shot('editor-large');
  await unit('quarter').tap();await expectUnit('quarter');
  await tap('currency');await shot('currency-large');
  await back();await back();await tap('confirm');
  assert.equal(await p.locator('.scrim').count(),0);
  assert.deepEqual(errors,[]);assert.deepEqual(unexpected,[]);
  console.log('OK reload, cancel, renewal, custom currency, presets, dark mode, 320px width, 200% text, reduced motion');

  // Slow the optional idle work deterministically. Editing must work before,
  // during and after it, and the hidden controls must never contain card data.
  const second={...seed,id:'other',kind:'sim',name:'旅行卡 <B>',brandId:'',number:'+44 7700 900123',
    cycle:3,cycleUnit:'year',expireDate:'2029-01-31',renewCost:0,renewCurrency:'GBP',reminderDays:0,
    account:'测试 & 账号',balance:'5 GBP',tags:['长期','备用'],remark:'A < B\n示例',autoRenew:true,muteReminders:true};
  await p.evaluate(cards=>localStorage.setItem('manka-v1',JSON.stringify({cards,rates:{},prefs:{privacy:true,reduced:true},revision:1})),[seed,second]);
  await p.addInitScript(()=>{
    const queue=[];
    window.requestIdleCallback=fn=>queue.push(fn);
    window.testIdle=()=>{const fn=queue.shift();if(fn)fn({timeRemaining:()=>35});return !!fn};
  });
  const openCard=id=>p.locator('.card[data-val="'+id+'"]').tap();
  const runIdle=async()=>{
    await p.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>r())));
    assert.equal(await p.evaluate(()=>window.testIdle()),true);
  };
  await p.reload();
  await openCard('editor');
  await runIdle();
  const preparing=p.locator('.prepare-editor');
  assert.equal(await preparing.count(),1);
  assert.equal(await preparing.isVisible(),false);
  assert.equal(await preparing.evaluate(host=>host.hasAttribute('inert')&&host.getAttribute('aria-hidden')==='true'
    &&Array.from(host.querySelectorAll('input:not([type=radio]):not([type=checkbox]),textarea')).every(n=>n.value==='')),true);
  await tap('save');
  await runIdle();
  assert.equal(await preparing.count(),0);
  await expectUnit('month',seed.expireDate);
  assert.equal(await current('#number').inputValue(),seed.number);
  assert.equal(await current('#plan').isVisible(),true);
  assert.equal(await current('details').getAttribute('open'),null);
  await back();await back();

  await p.reload();
  await openCard('editor');
  for(let i=0;i<4;i++)await runIdle();
  assert.equal(await preparing.count(),0);
  await back();
  await openCard('other');await tap('save');
  await expectUnit('year',second.expireDate);
  for(const [id,val] of Object.entries({name:second.name,number:second.number,cycle:'3',cost:'0',lead:'0',balance:second.balance,
      tags:'长期，备用',remark:second.remark,account:second.account})){
    assert.equal(await current('#'+id).inputValue(),val);
  }
  assert.equal(await current('#code').textContent(),'GBP');
  assert.equal(await current('#kind [aria-pressed=true]').getAttribute('data-val'),'sim');
  assert.ok(await current('#mute').isChecked()&&await current('#auto').isChecked());
  await tap('save');
  const other=await p.evaluate(()=>JSON.parse(localStorage.getItem('manka-v1')).cards.find(c=>c.id==='other'));
  for(const key of Object.keys(second))assert.deepEqual(other[key],second[key],'preserve '+key);

  await p.reload();
  await openCard('editor');await tap('save');await runIdle();
  await expectUnit('month',seed.expireDate);
  assert.equal(await preparing.count(),0);
  await p.reload();
  await p.evaluate(()=>{window.requestIdleCallback=undefined});
  await openCard('editor');await tap('save');
  await expectUnit('month',seed.expireDate);
  assert.equal(await preparing.count(),0);
  assert.deepEqual(errors,[]);assert.deepEqual(unexpected,[]);
  console.log('OK immediate edit, partial and complete idle preparation, private fields, changing cards, zero values, no idle API');
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
