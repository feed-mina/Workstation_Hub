// Browser check of the Claude tab and macro keys against the production UI files, with a stand-in native bridge.
// It cannot launch Claude Code; ClaudeLocal and the saved settings are covered by HardwareAiTests.cs.
const path=require('path');
let chromium;
try{({chromium}=require('playwright'));}catch{console.log('SKIP · Playwright is not installed');process.exit(0);}
const file='file://'+path.join(__dirname,'..','ui','desk.html');
const bridge=()=>{window.sent=[];const listeners=[];
 window.chrome={webview:{postMessage:m=>window.sent.push(m),addEventListener:(t,f)=>listeners.push(f)}};
 window.deliver=data=>listeners.forEach(f=>f({data}));};
const claude={model:'앱 기본 모델',effort:'앱 기본값',permission:'파일 고치기 허용',models:['앱 기본 모델','sonnet','opus','haiku','fable'],
 efforts:['앱 기본값','low','medium','high','xhigh','max'],permissions:['파일 고치기 허용','읽기만'],sessions:['',''],last:''};
const state=extra=>({kind:'developer-state',desktop:true,scope:'s1',project:{id:'p',name:'Hub',location:'local',taskKind:'code',folder:'C:\\hub',repository:null},
 projects:[{id:'p',name:'Hub',cloud:false}],branches:[],models:['앱 기본 모델'],efforts:['앱 기본값'],model:'앱 기본 모델',effort:'앱 기본값',
 prompts:['','',''],threads:['',''],requests:{'codex-compose':'오늘 할 일'},catalog:[],links:[],folders:[],layout:'extended',theme:'green',enabled:{},claude,...extra});
const check=(ok,name)=>{if(!ok)throw new Error(name);};
(async()=>{
 const browser=await chromium.launch();
 try{
  const page=await browser.newPage();await page.addInitScript(bridge);
  await page.goto(file+'?panel=dev');await page.waitForFunction(()=>window.developerView&&document.querySelectorAll('#dev-tabs button').length>0);
  await page.evaluate(s=>window.deliver(s),state());
  const tabs=await page.$$eval('#dev-tabs button',list=>list.filter(b=>!b.hidden).map(b=>b.textContent));
  check(tabs[0]==='Codex'&&tabs[1]==='Claude',"Claude tab sits next to Codex");
  await page.click('#dev-tabs button:nth-child(2)');
  const cards=await page.$$eval('#dev-cards button',list=>list.map(b=>b.dataset.card));
  check(cards.length===12&&cards[0]==='claude-compose'&&cards.includes('claude-continue'),'twelve Claude cards');
  check((await page.textContent('[data-card="claude-execution"] small'))==='앱 기본 모델 · 파일 고치기 허용','execution card shows the saved permission');
  await page.click('[data-card="claude-compose"]');
  check((await page.textContent('#dev-dialog-note')).includes('파일 고치기 허용'),'request dialog states the permission');
  check((await page.textContent('#dev-dialog-actions .dev-primary'))==='Claude에서 시작','local project starts in Claude Code');
  await page.click('#dev-dialog-actions .dev-primary');
  let last=await page.evaluate(()=>window.sent.at(-1));
  check(last.type==='developer-run'&&last.id==='codex-compose'&&last.provider==='claude'&&last.value==='오늘 할 일','request is routed to Claude');
  await page.click('[data-card="claude-execution"]');
  await page.selectOption('#dev-dialog-content select >> nth=2','읽기만');await page.click('#dev-dialog-actions .dev-primary');
  last=await page.evaluate(()=>window.sent.at(-1));
  check(last.id==='claude-execution'&&last.permission==='읽기만'&&last.effort==='앱 기본값','execution settings message');
  await page.evaluate(()=>window.deliver({kind:'developer-quick',id:'claude-ask'}));
  check((await page.textContent('#dev-dialog-title'))==='클로드에게 묻기'&&(await page.textContent('#dev-dialog-note')).includes('읽기만'),'macro ask opens a read-only dialog');
  await page.fill('#dev-dialog-content textarea','빌드 방법?');await page.click('#dev-dialog-actions .dev-primary');
  last=await page.evaluate(()=>window.sent.at(-1));
  check(last.id==='claude-ask'&&last.provider==='claude','ask message');
  await page.evaluate(()=>window.deliver({kind:'developer-quick',id:'claude-review'}));
  last=await page.evaluate(()=>window.sent.at(-1));
  check(last.type==='developer-run'&&last.id==='claude-review','macro review runs directly');
  await page.evaluate(()=>window.deliver({kind:'developer-result',scope:'s1',key:'k',title:'Claude 작업 완료',summary:'읽기만',body:'답',rows:[]}));
  check((await page.textContent('#dev-result-body'))==='답','answer is shown in the result panel');
  await page.evaluate(s=>window.deliver(s),state({desktop:false}));
  check(await page.$eval('#dev-tabs button:nth-child(2)',b=>b.hidden)&&(await page.$$eval('#dev-cards button',l=>l[0].dataset.card))==='codex-compose','phone hides the Claude tab');

  const macro=await browser.newPage();await macro.addInitScript(bridge);
  await macro.goto(file+'?panel=macro');await macro.waitForFunction(()=>document.querySelectorAll('#keys .key').length>=17);
  const base={kind:'state',mode:'대기',home:{},smart:{},macro:{},skills:null,active:[],enabled:{home:true}};
  // Project-skill rendering has its own tests; only the key grid matters here.
  await macro.evaluate(()=>{window.projectSkills.render=()=>{};window.projectConnections.render=()=>{};});
  await macro.evaluate(s=>window.deliver(s),base);
  check(await macro.$$eval('#keys .key[data-key^=claude_]',l=>l.length===4&&l.every(b=>b.hidden)),'Claude keys stay hidden without the Windows hub flag');
  await macro.evaluate(s=>window.deliver(s),{...base,claudeButtons:true});
  check(await macro.$$eval('#keys .key[data-key^=claude_]',l=>l.every(b=>!b.hidden)),'Claude keys appear on the Windows hub');
  await macro.click('[data-key=claude_daily]');
  last=await macro.evaluate(()=>window.sent.at(-1));
  check(last.type==='macro'&&last.id==='claude_daily','macro key message');
  console.log('PASS · Claude tab, request routing, execution settings, macro hand-off and phone fallback');
 }finally{await browser.close();}
})().catch(error=>{console.error('FAIL · '+error.message);process.exit(1);});
