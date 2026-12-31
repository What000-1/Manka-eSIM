/* Offline comparison of nested sheets under the same CPU slowdown.
 * MANKA_TEST_ASSETS can point to a previously extracted APK. No timing
 * assertion: the host GPU, machine load and browser version all matter.
 */
const assert=require('node:assert/strict');
const { chromium }=require('playwright');
const loadBundledPage=require('./offline.cjs');
(async()=>{
  const browser=await chromium.launch({executablePath:process.env.CHROME_PATH||'C:/Program Files/Google/Chrome/Application/chrome.exe',headless:true});
  try{
    const p=await browser.newPage({viewport:{width:407,height:904},isMobile:true,hasTouch:true,deviceScaleFactor:2,locale:'zh-CN'});
    const rate=Number(process.env.MANKA_SLOWDOWN||4);
    const cdp=await p.context().newCDPSession(p);
    await cdp.send('Emulation.setCPUThrottlingRate',{rate});
    const errors=[];
    p.on('pageerror',e=>errors.push(e.message));
    const unexpected=await loadBundledPage(p);
    await p.evaluate(()=>{
      const cards=Array.from({length:20},(_,idx)=>({name:'测试卡 '+idx,id:'test'+idx,number:'+44 7700 900123',
        brandId:'英国:giffgaff',startDate:'2026-02-01',expireDate:'2026-07-31',cycle:180,cycleUnit:'day',
        renewCost:1,renewCurrency:'GBP',tags:['演示']}));
      localStorage.setItem('manka-v1',JSON.stringify({cards,revision:1,prefs:{},rates:{}}));
    });
    await p.reload();
    await p.locator('.card').first().click();
    await p.waitForTimeout(580);
    const times=await p.evaluate(async count=>{
      const active=()=>document.querySelector('#layers .scrim:not([inert])');
      const frame=()=>new Promise(resolve=>requestAnimationFrame(resolve));
      const wait=ms=>new Promise(resolve=>setTimeout(resolve,ms));
      async function open(button,title){
        const trigger=active().querySelector(button);
        trigger.scrollIntoView({block:'center',behavior:'instant'});
        await frame();await frame();
        const t=performance.now();
        trigger.click();
        const handler=performance.now()-t;
        const root=active(), panel=root.querySelector('.sheet');
        if(panel.getAttribute('aria-label')!==title)throw new Error('Missing '+title);
        // Include any forced layout in this task. Measure animation completion
        // separately so that a shorter transition cannot mask a costly render.
        const height=panel.offsetHeight;
        const layout=performance.now()-t;
        const options=root.querySelectorAll('.option').length;
        const motion=panel.getAnimations().find(a=>a instanceof CSSAnimation || a.transitionProperty==='transform');
        const duration=motion?.effect.getTiming().duration||0;
        let done=false;
        const end=motion?motion.finished.then(()=>{done=true;return performance.now()-t}):Promise.resolve(0);
        if(!motion)done=true;
        const stamps=[];
        do {stamps.push(await frame())} while(!done&&performance.now()-t<1800);
        const gap=Math.max(0,...stamps.slice(1).map((s,i)=>s-stamps[i]));
        return {handler,layout,duration,settled:await end,gap,options,height};
      }
      const edit=[],currency=[];
      for(let i=0;i<count;i++){
        edit.push(await open('.sheet-top [data-act="save"]','编辑号码'));
        currency.push(await open('[data-act="currency"]','选择币种'));
        if(!window.goBack())throw Error('Currency did not close');
        await wait(260);
        if(!window.goBack())throw Error('Editor did not close');
        await wait(260);
      }
      return {edit,currency};
    },Number(process.env.MANKA_RUNS||7));
    const summary={};
    for(const [name,items] of Object.entries(times)){
      const metric=k=>Number(items.map(x=>x[k]).sort((a,b)=>a-b)[Math.floor(items.length/2)].toFixed(1));
      summary[name]={samples:items.length,firstLayoutMs:Number(items[0].layout.toFixed(1)),handlerMs:metric('handler'),layoutMs:metric('layout'),animationMs:metric('duration'),
        settledMs:metric('settled'),worstFrameMedianMs:metric('gap'),initialRows:metric('options')};
    }
    console.log(JSON.stringify({version:browser.version(),rate,summary}));
    assert.deepEqual(errors,[]);assert.deepEqual(unexpected,[]);
  } finally {await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1});
