// Repo-native isolated browser regression. Run npm run build first.
const {chromium}=require('playwright');
const assert=require('node:assert/strict');
(async()=>{
 const {serve}=await import('./local-harness.mjs');const server=await serve(8797);
 const browser=await chromium.launch({headless:true,executablePath:process.env.CHROMIUM_EXECUTABLE||'/tmp/chromium',args:['--no-sandbox']});
 const base='http://localhost:8797';
 try{
  const host=await browser.newPage({viewport:{width:1365,height:900}});
  const observer=await browser.newPage({viewport:{width:390,height:844},isMobile:true,hasTouch:true,deviceScaleFactor:1});
  for(const p of [host,observer])await p.route('**/*',r=>r.request().url().startsWith(base)?r.continue():r.abort());
  const start=async()=>{await host.goto(base+'/gauntlet');await host.getByRole('button',{name:/ENTER THE GAUNTLET/}).click();await host.getByRole('button',{name:'Cancel queue'}).waitFor();};
  const positive=async(n=1)=>observer.getByText(n+' challenger'+(n===1?'':'s')+' waiting for you',{exact:true}).waitFor({timeout:5000});
  const clear=async()=>observer.getByText('Live Marvel trivia · 5 players · 10 questions',{exact:true}).waitFor({timeout:3800});
  await start();await observer.goto(base+'/');await positive();
  await host.getByRole('button',{name:'Cancel queue'}).click();await clear();
  console.log('PASS: cancellation clears banner within active poll.');
  await start();await observer.reload();await positive();
  await observer.route('**/api/gauntlet/presence',r=>r.abort());
  await clear();await observer.unroute('**/api/gauntlet/presence');
  await observer.reload();await positive();
  console.log('PASS: failed refresh clears banner; reconnect restores current snapshot.');
  // Simulate phone background/resume. Production event handlers still run.
  await observer.evaluate(()=>{Object.defineProperty(document,'hidden',{value:true,configurable:true});document.dispatchEvent(new Event('visibilitychange'));});await clear();
  await host.getByRole('button',{name:'Cancel queue'}).click();
  await observer.evaluate(()=>{delete document.hidden;document.dispatchEvent(new Event('visibilitychange'));});await clear();
  console.log('PASS: simulated hidden/resumed phone does not retain stale count.');
  await start();await observer.reload();await positive();
  // Four isolated guest entrants fill the host's existing lobby.
  for(let i=0;i<4;i++){const res=await host.request.post(base+'/api/gauntlet/join',{data:{token:(i+1).toString(16).repeat(32)}});assert.equal(res.status(),200)}
  await host.locator('.live-options button').first().waitFor({timeout:7000});
  await clear();
  console.log('PASS: last seat filling clears homepage advertisement.');
  // New independent host page, same two-browser workflow for exact expiry.
  const expHost=await browser.newPage();await expHost.route('**/*',r=>r.request().url().startsWith(base)?r.continue():r.abort());
  await expHost.goto(base+'/gauntlet');await expHost.getByRole('button',{name:/ENTER THE GAUNTLET/}).click();await expHost.getByRole('button',{name:'Cancel queue'}).waitFor();
  await new Promise(r=>setTimeout(r,17000));
  await observer.reload();await positive();
  // Suppress subsequent polling to ensure local TTL, not a fresh zero, clears the invite.
  await observer.route('**/api/gauntlet/presence',async r=>{await new Promise(resolve=>setTimeout(resolve,6000));await r.abort().catch(()=>{})});
  await expHost.locator('.live-options button').first().waitFor({timeout:10000});
  await clear();
  const presence=await (await observer.request.get(base+'/api/gauntlet/presence')).json();assert.equal(presence.waiting,0);
  console.log('PASS: expired lobby clears even with the next presence poll delayed.');
 }finally{await browser.close();server.close()}
})().catch(e=>{console.error(e);process.exitCode=1})
