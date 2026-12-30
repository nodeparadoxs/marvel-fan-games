// Full UI smoke test with local D1 and a controlled image response.
// Run npm run build first, then CHROMIUM_EXECUTABLE=/path/to/chromium node scripts/test-frame-browser.cjs.
const {chromium}=require('playwright');
const assert=require('node:assert/strict');
(async()=>{
 const {serve,makeDb}=await import('./local-harness.mjs');const db=makeDb(),server=await serve(8798,db);
 const browser=await chromium.launch({headless:true,executablePath:process.env.CHROMIUM_EXECUTABLE||'/tmp/chromium',args:['--no-sandbox','--disable-dev-shm-usage']});
 const base='http://localhost:8798';
 const image='<svg xmlns="http://www.w3.org/2000/svg" width="640" height="360"><rect width="640" height="360" fill="#23334a"/><path d="M0 320L160 70l120 170 160-90 200 170" fill="#53758c"/></svg>';
 try{
  for(const viewport of [{width:320,height:568},{width:390,height:844},{width:1365,height:900}]){
   const context=await browser.newContext({viewport,isMobile:viewport.width<500,hasTouch:viewport.width<500,deviceScaleFactor:1});
   let fail=false, failApi=false, blank=false, delayed=false;
   await context.route('**/*',async r=>{
    const url=r.request().url();
    if(!url.startsWith(base))return r.abort();
    if(url.includes('/api/unlimited/new?game=frame')&&failApi){failApi=false;return r.fulfill({status:503,contentType:'application/json',body:'{"error":"Simulated offline"}'})}
    if(url.includes('/api/img/')){if(delayed)await new Promise(r=>setTimeout(r,1300));return fail?r.fulfill({status:502,body:'failed'}):r.fulfill({status:200,contentType:'image/svg+xml',body:blank?'<svg xmlns="http://www.w3.org/2000/svg" width="640" height="360"><rect width="640" height="360" fill="black"/></svg>':image});}
    return r.continue();
   });
   const p=await context.newPage();const errors=[];p.on('pageerror',e=>errors.push(e.message));
   await p.goto(base+'/unlimited/frame');
   const progress=p.locator('.frame-pool-progress b'), img=p.locator('.media-frame img');
   await progress.waitFor();
   const total=Number((await progress.textContent()).match(/\/ (\d+)/)[1]);assert.ok(total>=50);
   const pos=async()=>Number((await progress.textContent()).split('/')[0].trim());
   const src=()=>img.getAttribute('src');
   const first=await src();assert.equal(await pos(),1);
   assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),true,'no horizontal overflow');
   const inc=p.getByRole('link',{name:'Incursion',exact:true});assert.ok(await inc.isVisible());
   const layout=await p.locator('.nav-tabs').evaluate(el=>[...el.children].map(x=>({left:x.getBoundingClientRect().left,right:x.getBoundingClientRect().right,scroll:x.scrollWidth,width:x.clientWidth})));
   assert.ok(layout.every(r=>r.left>=0&&r.right<=viewport.width+1&&r.scroll<=r.width+2),'all navigation tabs fit');
   for(let i=2;i<=8;i++){
    await p.getByRole('button',{name:'New Frame',exact:true}).click();
    await p.waitForFunction(n=>Number(document.querySelector('.frame-pool-progress b')?.textContent?.split('/')[0])===n,i);
    assert.notEqual(await src(),first);
   }
   let cursor=8;
   // Find a real four-scene title in the same sealed deck (not a mocked API).
   while(await p.locator('.frame-tab').count()<4){
    await p.getByRole('button',{name:'New Frame',exact:true}).click();
    cursor=cursor===total?1:cursor+1;
    await p.waitForFunction(n=>Number(document.querySelector('.frame-pool-progress b')?.textContent?.split('/')[0])===n,cursor);
   }
   const active=await src();
   const source=db.prepare('SELECT source_url FROM image_proxy_tokens WHERE token=?').get(active.split('/').pop()).source_url;
   const answer=db.prepare('SELECT id FROM content_movies WHERE frame1_url=? OR frame2_url=? UNION SELECT movie_id FROM content_frame_scenes WHERE image_url=?').get(source,source,source).id;
   const wrongs=db.prepare('SELECT title FROM content_movies WHERE active=1 AND id!=? ORDER BY id LIMIT 6').all(answer);
   // Refresh retains the exact deck, title, and clue/guess state.
   await p.reload();await progress.waitFor();
   assert.equal(await pos(),cursor);assert.equal(await src(),active);
   const guess=async title=>{
    const input=p.getByRole('combobox').first();await p.waitForFunction(()=>!document.querySelector('[role=combobox]').disabled);await input.fill(title);await input.press('Enter');
   };
   for(let n=1;n<=6;n++){
    if(n>1)await p.waitForTimeout(950);
    await guess(wrongs[n-1].title);
    await p.waitForFunction(count=>document.querySelectorAll('.guess-pill').length===count,n);
    const unlocked=1+Math.floor(n/2);
    assert.equal(await p.locator('.frame-tab:not([disabled])').count(),unlocked);
    if(n%2===0)assert.equal(await p.locator('.frame-tab.active span').textContent(),'Frame '+unlocked);
   }
   assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),true);
   const guessText=await p.locator('.guess-pill').first().innerText();
   await p.reload();await progress.waitFor();await p.locator('.guess-pill').first().waitFor();
   assert.equal(await p.locator('.guess-pill').count(),6);
   assert.equal(await p.locator('.guess-pill').first().innerText(),guessText);
   assert.equal(await pos(),cursor);assert.equal(await p.locator('.frame-tab:not([disabled])').count(),4);
   const advance=()=>{cursor=cursor===total?1:cursor+1;return cursor};
   p.on('dialog',d=>d.accept());fail=true;
   await p.getByRole('button',{name:'New Frame',exact:true}).click();
   await p.getByRole('button',{name:'Retry image'}).waitFor();assert.equal(await pos(),advance());
   fail=false;await p.getByRole('button',{name:'Retry image'}).click();await img.waitFor();
   await p.waitForFunction(()=>document.querySelector('.media-frame img')?.naturalWidth>0);
   fail=true;await p.getByRole('button',{name:'New Frame',exact:true}).click();await p.getByRole('button',{name:'Skip frame'}).waitFor();assert.equal(await pos(),advance());
   fail=false;await p.getByRole('button',{name:'Skip frame'}).click();await progress.waitFor();assert.equal(await pos(),advance());
   blank=true;await p.getByRole('button',{name:'New Frame',exact:true}).click();
   await p.getByText('This scene is blank or too dark to play.',{exact:true}).waitFor();assert.equal(await pos(),advance());
   assert.ok(await p.getByRole('combobox').first().isDisabled(),'No guessing against a blank scene');
   blank=false;await p.getByRole('button',{name:'Retry image'}).click();await p.getByRole('button',{name:'Brighten scene'}).waitFor();
   await p.getByRole('button',{name:'Brighten scene'}).click();assert.equal(await p.locator('.frame-brightened').count(),1);
   delayed=true;await p.getByRole('button',{name:'Skip unclear scene'}).click();await p.getByText('Loading scene…',{exact:true}).waitFor();assert.equal(await pos(),advance());
   assert.ok(await p.getByRole('combobox').first().isDisabled());delayed=false;
   await p.getByRole('button',{name:'Brighten scene'}).waitFor();
   failApi=true;await p.getByRole('button',{name:'New Frame',exact:true}).click();
   await p.getByText('Simulated offline').waitFor();await p.getByRole('button',{name:'Retry',exact:true}).click();await progress.waitFor();
   assert.equal(await pos(),advance());assert.deepEqual(errors,[]);

   console.log('PASS '+viewport.width+'px: mobile nav fit, shuffle progression, 2/4/6-miss clue unlocks, refresh/guess restoration, blank pixel detection, loading indicator, brightness, image retry & skip, API retry');
   await context.close();
  }
 }finally{await browser.close();server.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
