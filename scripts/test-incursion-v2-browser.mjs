import {createRequire} from 'node:module';
import {makeDb,serve} from './local-harness.mjs';
import assert from 'node:assert/strict';
const require=createRequire(import.meta.url);
const {chromium}=require(process.env.PLAYWRIGHT_PATH||'/opt/codex/runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright');
const db=makeDb(),server=await serve(8793,db),base='http://localhost:8793';
const browser=await chromium.launch({executablePath:process.env.CHROMIUM_EXECUTABLE||'/tmp/chromium',args:['--no-sandbox','--disable-dev-shm-usage','--disable-gpu']});
const pages=[],errors=[];
const pause=ms=>new Promise(r=>setTimeout(r,ms));
const state=id=>JSON.parse(db.prepare('SELECT state FROM incursions WHERE id=?').get(id).state);
const set=(id,s)=>db.prepare('UPDATE incursions SET state=?,version=version+1 WHERE id=?').run(JSON.stringify(s),id);
async function page(width,height){const c=await browser.newContext({viewport:{width,height}});const p=await c.newPage();p.on('pageerror',e=>errors.push(e.message));pages.push(p);return p}
async function noOverflow(p){assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth+1),'Horizontal overflow at '+JSON.stringify(p.viewportSize()))}
try{
 const host=await page(1365,900);await host.goto(base+'/incursion');await host.getByText('Pick your universe.').waitFor();await noOverflow(host);
 await host.screenshot({path:'/tmp/inc-v2-landing-desktop.png',fullPage:true});
 const small=await page(390,844);await small.goto(base+'/incursion/v2');await small.getByText('Pick your universe.').waitFor();await noOverflow(small);await small.screenshot({path:'/tmp/inc-v2-landing-mobile.png',fullPage:true});
 await host.getByRole('button',{name:'Create friends lobby'}).click();
 await host.getByText('ASSEMBLE YOUR EARTH.').waitFor();const link=host.url(),id=new URL(link).searchParams.get('room');assert.match(id,/^v2r-/);
 await small.goto(link);await small.getByText('ASSEMBLE YOUR EARTH.').waitFor();await small.getByRole('button',{name:/Earth-1610/}).click();
 await host.getByRole('checkbox',{name:/Open to strangers/}).click();
 await host.getByText('PUBLIC MATCHMAKING',{exact:true}).waitFor();
 const third=await page(1280,800);await third.goto(base+'/incursion/v2');await third.getByRole('button',{name:'Play with strangers'}).click();await third.getByText('ASSEMBLE YOUR EARTH.').waitFor();assert.equal(new URL(third.url()).searchParams.get('room'),id);
 await third.getByRole('button',{name:/Earth-838/}).click();
 const fourth=await page(320,568);await fourth.goto(link);await fourth.getByText('ASSEMBLE YOUR EARTH.').waitFor();await fourth.getByRole('button',{name:/Earth-199999/}).click();await noOverflow(fourth);
 await host.getByRole('button',{name:'Launch incursion'}).waitFor();
 await host.screenshot({path:'/tmp/inc-v2-lobby-desktop.png',fullPage:true});await small.screenshot({path:'/tmp/inc-v2-lobby-mobile.png',fullPage:true});
 await Promise.all([host,small,third,fourth].map(p=>p.getByRole('button',{name:'Ready up'}).click()));
 for(const p of [host,small,third,fourth])await p.getByText('ROUND 01').waitFor({timeout:12000});
 for(const p of [host,small,third,fourth])await noOverflow(p);
 await host.screenshot({path:'/tmp/inc-v2-battle-desktop.png',fullPage:true});await small.screenshot({path:'/tmp/inc-v2-battle-mobile.png',fullPage:true});await fourth.screenshot({path:'/tmp/inc-v2-battle-320.png',fullPage:true});
 let s=state(id);s.teams[1].damage=23;s.teams[2].damage=23;set(id,s);await pause(2500);
 let q=state(id).deck[0];const wrong=(q.key+1)%q.options.length;
 const coordsBefore=await host.locator('.iv-world').nth(1).evaluate(e=>({x:e.getBoundingClientRect().left,y:e.getBoundingClientRect().top}));
 await Promise.all([host,small,third,fourth].map((p,i)=>p.locator('.iv-options button').nth(i===1||i===2?wrong:q.key).click()));
 await host.getByText('Correct answer',{exact:true}).waitFor({timeout:10000});await pause(900);
 const coordsAfter=await host.locator('.iv-world').nth(1).evaluate(e=>({x:e.getBoundingClientRect().left,y:e.getBoundingClientRect().top}));
 assert.ok(Math.hypot(coordsBefore.x-coordsAfter.x,coordsBefore.y-coordsAfter.y)>5,'No visible movement');
 await host.getByText('INCURSION DETECTED').waitFor();await host.screenshot({path:'/tmp/inc-v2-collision-desktop.png',fullPage:true});await small.screenshot({path:'/tmp/inc-v2-collision-mobile.png',fullPage:true});
 await host.locator('.iv-sudden-alert').waitFor({timeout:15000});
 await small.locator('.iv-sudden-alert').waitFor({timeout:7000});
 assert.equal(await host.locator('.iv-options button').count(),0);
 await host.screenshot({path:'/tmp/inc-v2-sudden-announcement-desktop.png',fullPage:true});
 await small.screenshot({path:'/tmp/inc-v2-sudden-announcement-mobile.png',fullPage:true});
 await host.locator('.iv-options button').first().waitFor({timeout:15000});
 await small.getByText('Spectating',{exact:true}).waitFor({timeout:10000});
 await host.screenshot({path:'/tmp/inc-v2-sudden-desktop.png',fullPage:true});
 assert.equal(await small.getByText('Spectating',{exact:true}).count(),1);
 s=state(id);q=s.deck[s.round%s.deck.length];const wrong2=(q.key+1)%q.options.length;await host.locator('.iv-options button').nth(q.key).click();await fourth.locator('.iv-options button').nth(wrong2).click();
 await host.getByText('Earth-616 SURVIVES').waitFor({timeout:15000});
 await pause(1800);await host.screenshot({path:'/tmp/inc-v2-winner-desktop.png',fullPage:true});
 await small.reload();await small.getByText('FINAL TWO / SUDDEN DEATH').waitFor({timeout:15000});
 assert.equal(errors.length,0,JSON.stringify(errors));console.log('4 real browser clients: invite, public matchmaking, all ready, synchronized question, collision animation, sudden death, reconnect, responsive 320/390/desktop; no errors');
 // Practice is intentionally separate and starts with just one real user.
 const practice=await page(390,844);await practice.goto(base+'/incursion/v2');await practice.getByRole('button',{name:/Solo practice/}).click();await practice.getByText('TRAINING SIMULATION').waitFor();await practice.getByRole('button',{name:'Ready up'}).click();await practice.getByRole('button',{name:'Launch practice'}).click();await practice.getByText('TRAINING / SIMULATED').waitFor();await noOverflow(practice);console.log('Solo practice visibly labelled; no public matchmaking.');
 const legacy=await page(390,844);await legacy.goto(base+'/incursion');await legacy.getByRole('link',{name:/Original co-op Incursion/}).click();
 await legacy.waitForFunction(()=>location.pathname==='/incursion/legacy'&&new URLSearchParams(location.search).has('room'));
 const legacyId=new URL(legacy.url()).searchParams.get('room');assert.match(legacyId,/^[0-9a-f-]{36}$/);await legacy.goto(base+'/incursion?room='+legacyId);await legacy.waitForFunction(id=>location.pathname==='/incursion/legacy'&&new URLSearchParams(location.search).get('room')===id,legacyId);
 await legacy.locator('.inc .scope').waitFor();console.log('Original cooperative link and previously issued room URL remain playable');

 for(const [width,height] of [[1365,900],[390,844]]){
  const matchmaking=await page(width,height);
  await matchmaking.goto(base+'/incursion/v2');
  await matchmaking.getByRole('button',{name:'Play with strangers'}).click();
  await matchmaking.getByText('PUBLIC MATCHMAKING',{exact:true}).waitFor();
  const start=Date.now();
  await matchmaking.getByRole('button',{name:'Ready up'}).click();
  await matchmaking.getByText('SCANNING THE MULTIVERSE').waitFor();
  await pause(1000);await noOverflow(matchmaking);
  await matchmaking.screenshot({path:'/tmp/inc-v2-queue-search-'+width+'.png',fullPage:true});
  await matchmaking.getByText('ASSEMBLING THE EARTHS').waitFor({timeout:8000});
  assert.ok(Date.now()-start>=2800,'room filled too soon');
  await matchmaking.screenshot({path:'/tmp/inc-v2-queue-fill-'+width+'.png',fullPage:true});
  await matchmaking.getByText('INCURSION IMMINENT').waitFor({timeout:7000});
  await matchmaking.getByText('ROUND 01').waitFor({timeout:9000});
  const id=new URL(matchmaking.url()).searchParams.get('room'),s=state(id);
  assert.equal(s.phase,'question');assert.equal(s.aiTeams.length,3);assert.equal(s.players.length,1);assert.equal(s.roster.length,4);assert.ok(Date.now()-start<14000);
  await noOverflow(matchmaking);await matchmaking.locator('.iv-options button').first().click();
  await matchmaking.getByText('Correct answer',{exact:true}).waitFor({timeout:15000});
  console.log('Public queue '+width+'px: 3s search, staged fill, automatic launch, four challengers, real timed replies');
 }

}finally{await browser.close();server.close()}
