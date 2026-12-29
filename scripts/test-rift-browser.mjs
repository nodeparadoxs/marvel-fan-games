// Browser regression against the repo's real Worker + in-memory D1.
// Optional: npm install --no-save playwright; npx playwright install chromium.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { serve } from './local-harness.mjs';
const { chromium }=createRequire(import.meta.url)('playwright');
const browser=await chromium.launch({headless:true,...(process.env.ARCADE_CHROMIUM_EXECUTABLE?{executablePath:process.env.ARCADE_CHROMIUM_EXECUTABLE,args:['--no-sandbox','--disable-dev-shm-usage']}: {})});
const server=await serve(8797),base='http://localhost:8797';
try{
 for(const viewport of [{width:390,height:844},{width:320,height:568},{width:1365,height:900}]){
  const context=await browser.newContext({viewport,hasTouch:viewport.width<500,isMobile:viewport.width<500,deviceScaleFactor:1,serviceWorkers:'block'});
  await context.route('**/*',r=>r.request().url().startsWith(base)?r.continue():r.abort());
  const page=await context.newPage(),errors=[];page.on('pageerror',e=>errors.push(e.message));
  await page.goto(base+'/');await page.getByRole('heading',{name:'RIFT616'}).waitFor();
  const header=await page.locator('.arcade-nav-tabs').boundingBox();assert.ok(header.x>=0&&header.x+header.width<=viewport.width+1);
  assert.ok(await page.getByRole('button',{name:'Start Daily Rift'}).isVisible());
  const canvas=await page.locator('canvas').boundingBox();assert.ok(canvas.width<=viewport.width&&canvas.height>300);
  if(process.env.ARCADE_SCREENSHOTS)await page.screenshot({path:process.env.ARCADE_SCREENSHOTS+'/rift-menu-'+viewport.width+'.png'});
  await page.getByRole('button',{name:'Start Daily Rift'}).click();
  await page.locator('canvas').focus();await page.keyboard.down('ArrowLeft');await page.keyboard.down('ArrowUp');await page.waitForTimeout(850);await page.keyboard.up('ArrowLeft');await page.keyboard.up('ArrowUp');
  await page.waitForFunction(()=>Number(document.querySelector('[data-testid="rift-score"]').textContent.replaceAll(',',''))>=100,{timeout:5000});
  if(viewport.width<500){const b=await page.locator('canvas').boundingBox();await page.mouse.move(b.x+b.width*.5,b.y+b.height*.55);await page.mouse.down();await page.mouse.move(b.x+b.width*.67,b.y+b.height*.7,{steps:6});await page.waitForTimeout(450);await page.mouse.up();}
  await page.getByRole('button',{name:'Phase dash'}).click();await page.waitForFunction(()=>document.querySelector('.rift-dash').disabled);
  if(process.env.ARCADE_SCREENSHOTS)await page.screenshot({path:process.env.ARCADE_SCREENSHOTS+'/rift-play-'+viewport.width+'.png'});
  await page.getByRole('button',{name:'Pause',exact:true}).click();await page.getByRole('heading',{name:'Take a breather.'}).waitFor();
  const time=await page.locator('[data-testid="rift-time"]').innerText();await page.waitForTimeout(600);assert.equal(await page.locator('[data-testid="rift-time"]').innerText(),time);
  await page.locator('.rift-overlay').getByRole('button',{name:'Resume',exact:true}).click();await page.getByRole('button',{name:'Pause',exact:true}).waitFor();
  await page.getByRole('button',{name:'Pause',exact:true}).click();await page.getByRole('button',{name:'Return to menu'}).click();
  await page.getByRole('button',{name:/^Endless/}).click();await page.getByRole('button',{name:'Start Endless'}).waitFor();await page.getByRole('button',{name:'Start Endless'}).click();
  await page.getByRole('button',{name:'Pause',exact:true}).click();await page.getByRole('button',{name:'Return to menu'}).click();
  await page.getByRole('button',{name:'Play Daily Gauntlet'}).click();await page.getByRole('heading',{name:'The Daily Gauntlet'}).waitFor();
  await page.locator('#game-panel').waitFor();assert.ok(page.url().includes('/daily/'));
  await page.getByRole('button',{name:'Arcade',exact:true}).click();await page.getByRole('button',{name:'Start Daily Rift'}).waitFor();
  assert.deepEqual(errors,[]);console.log('PASS',viewport.width,'×',viewport.height,'menu, controls, score, dash, pause/resume/exit, endless and real puzzle route');
  await context.close();
 }
}finally{await browser.close();server.close();}
