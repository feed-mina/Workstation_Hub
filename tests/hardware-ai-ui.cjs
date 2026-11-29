const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');

class Element {
 constructor(tag='div'){this.tag=tag;this.children=[];this.dataset={};this.attributes={};this.style={};this.classList=new Set();}
 setAttribute(name,value){this.attributes[name]=value;}
 removeAttribute(name){delete this.attributes[name];}
 toggleAttribute(name,enabled){if(enabled)this.setAttribute(name,'');else this.removeAttribute(name);}
 append(...children){this.children.push(...children);}
 replaceChildren(...children){this.children=children;}
 querySelectorAll(tag){return this.children.flatMap(child=>[...(child.tag===tag?[child]:[]),...child.querySelectorAll(tag)]);}
 get options(){return this.children;}
 get text(){return (this.textContent??'')+this.children.map(child=>child.text).join(' ');}
 focus(){}
 showModal(){this.open=true;}
 close(){this.open=false;}
 addEventListener(){}
}
const elements = new Map();
function get(id) {
 if(!elements.has(id)) elements.set(id,new Element());
 return elements.get(id);
}
const document={createElement:(tag)=>new Element(tag),createElementNS:(_,tag)=>new Element(tag),getElementById:get};
const events=[];
const window={chrome:{webview:{}}};
const env=vm.createContext({window,document,URLSearchParams,location:{search:'?panel=pc'},matchMedia:()=>({matches:true})});
const write=(name)=>fs.readFileSync(path.join(__dirname,'../ui',name),'utf8');
const app=write('app.js');
vm.runInContext(app.slice(0,app.indexOf('boot().catch')),env);
env.sampleData={load:0,dedicated:0,shared:1.5,cpuTemperature:null,gpuTemperature:{celsius:46.2,sensor:'GPU 코어',source:'Windows'},status:'Windows'};
vm.runInContext('paintGpu(sampleData)',env);
assert.equal(get('gpu-load').text,'0%');
assert.match(get('gpu-memory').text,/전용 0.00 GiB · 공유 1.50 GiB/);
assert.equal(get('cpu-temperature').text,'센서 미제공');
assert.equal(get('gpu-temperature').text,'46.2 °C');
assert.equal(get('gpu-temperature').title,'GPU 코어 · Windows');

vm.runInContext(write('developer.js'),env);
const view=window.developerView;
view.setup('dev',(type,details)=>events.push({type,details}));
const deviceCards=get('dev-cards').children.map(card=>card.dataset.card);
for(const id of ['execution','codex-find-chat','codex-file-tree','git-graph','prompt-1','prompt-2','prompt-3'])assert.ok(deviceCards.includes(id),id);
for(const id of ['codex-sidebar','codex-previous','codex-next','codex-model-comparison'])assert.ok(!deviceCards.includes(id),id);
assert.equal(typeof get('dev-shortcuts').onclick,'function');
get('dev-ai').onclick();
assert.equal(events.at(-1).type,'developer-ai');
view.receive({kind:'ai-account-state',providers:[
 {id:'gpt',title:'GPT',status:'Account',connected:false,statusText:'계정 로그인 확인'},
 {id:'claude',title:'Claude Code',status:'SignedOut',connected:false,statusText:'로그인 필요'}
]});
assert.match(get('ai-providers').children[0].text,/기존 계정 연결/);
assert.match(get('ai-providers').children[1].text,/공식 계정 로그인/);
view.receive({kind:'ai-account-state',providers:[{id:'gpt',title:'GPT',status:'Account',linked:true,connected:true}]});
assert.match(get('ai-providers').text,/연결됨.*허브 연동 해제/);

get('model-dialog').showModal();
const recent={id:'new',title:'Newest',context:272000,latest:true,listed:true,work:'복잡한 작업'};
const older={id:'old',title:'Previous',context:500000,latest:false,listed:true,work:'반복 작업'};
const data={kind:'model-comparison',models:[recent,older],preferred:'앱 기본 모델',builtInDate:'2026-11-27'};
view.receive(data);
const selects=()=>get('model-comparison').querySelectorAll('select');
assert.deepEqual(selects().map(select=>select.value),['new','old']);
assert.match(get('model-comparison').text,/272,000 토큰.*500,000 토큰/);
view.receive({...data,models:[{...recent,id:'later',title:'Later'},{...recent,latest:false},older]});
assert.deepEqual(selects().map(select=>select.value),['later','new']);
selects()[1].value='old';selects()[1].onchange();
view.receive({...data,models:[{...recent,id:'later',title:'Later'},{...recent,latest:false},older]});
assert.deepEqual(selects().map(select=>select.value),['later','old']);

const now=Math.floor(Date.now()/1000);
const today=new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Seoul',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
const codex={id:'codex',linked:true,status:'자동 조회',checkedAt:now,reset:0,
 windows:[{minutes:300,remaining:68,resetsAt:now+600},{minutes:10080,remaining:0,resetsAt:now-60}],activity:[{date:today,tokens:500}]};
const claude={id:'claude',linked:true,status:'Claude Code · 이전 수신값',manual:true,reset:1,resetAt:now,
 windows:[{minutes:10080,remaining:40,resetsAt:null}]};
view.receive({kind:'ai-usage-state',busy:false,providers:[codex,claude]});
assert.equal(get('usage-native').hidden,false);
assert.match(get('usage-codex-windows').text,/68% 남음.*새 값 대기/);
assert.match(get('usage-codex-reset').text,/^0회 · 자동 조회$/);
assert.match(get('usage-claude-windows').text,/미제공.*40% 남음.*리셋 시각 미제공/);
assert.equal(get('usage-claude-reset').text,'1회 · 직접 입력');
assert.equal(get('usage-no-daily').hidden,false);
view.receive({kind:'ai-usage-state',busy:true,providers:[{...codex,reset:null,windows:[{minutes:1440,remaining:0,resetsAt:now+300}]},claude]});
assert.match(get('usage-codex-windows').text,/하루 한도.*0% 남음/);
assert.equal(get('usage-codex-reset').text,'확인 불가');
assert.equal(get('usage-no-daily').hidden,true);
assert.equal(get('usage-refresh').disabled,true);
view.receive({kind:'ai-usage-state',busy:false,providers:[codex,{...claude,linked:false,manual:false,windows:[],reset:null,resetAt:null}]});
assert.equal(get('usage-manual').hidden,true);
assert.equal(get('usage-claude-reset').text,'확인 필요');
assert.match(get('usage-claude-windows').text,/연결 필요/);

// The usage buttons open an in-app summary popup instead of a web page.
const popupElements=new Map();
const pick=id=>{if(!popupElements.has(id))popupElements.set(id,new Element());return popupElements.get(id);};
const popupButtons=['codex','claude'].map(id=>Object.assign(new Element('button'),{dataset:{usagePopup:id}}));
const popupEvents=[],popupWindow={addEventListener(){}};
const popupEnv=vm.createContext({window:popupWindow,setInterval:()=>0,clearInterval(){},
 document:{createElement:tag=>new Element(tag),createElementNS:(_,tag)=>new Element(tag),getElementById:pick,addEventListener(){},
  querySelectorAll:selector=>selector==='[data-usage-popup]'?popupButtons:[]}});
vm.runInContext(write('developer.js'),popupEnv);
const widgets=popupWindow.developerView;
widgets.setup('widgets',(type,details)=>popupEvents.push({type,details}));
const summary=()=>pick('usage-dialog-summary');
popupButtons[0].onclick();
assert.equal(pick('usage-dialog').open,true);
assert.equal(pick('usage-dialog-title').text,'Codex 사용량');
assert.equal(pick('usage-analysis').hidden,true,'each fresh popup starts at the overview');
assert.match(summary().text,/아직 받지 못했습니다/);
assert.equal(popupEvents.at(-1).details.id,'usage-refresh','opening without data asks the hub for values');
popupEvents.length=0;
widgets.receive({kind:'ai-usage-state',busy:false,providers:[codex,claude]});
assert.match(summary().text,/^순조롭습니다/);
assert.equal(summary().dataset.tone,'ok');
assert.match(pick('usage-dialog-windows').text,/5시간 한도.*68% 남음.*리셋까지 10분/);
assert.equal(pick('usage-dialog-reset').text,'0회 · 자동 조회');
assert.equal(pick('usage-tab-codex').attributes['aria-pressed'],'true');
assert.equal(pick('usage-dialog-accounts').hidden,true);
assert.equal(popupEvents.length,0,'fresh values are not re-requested');
pick('usage-tab-overview').onkeydown({key:'ArrowRight',preventDefault(){}});
assert.equal(pick('usage-tab-analysis').attributes['aria-selected'],'true');
assert.equal(pick('usage-chart').children.length,7);
assert.match(pick('usage-day-values').text,/기록 없음.*500/);
pick('usage-period-30').onclick();
assert.equal(pick('usage-chart').children.length,30);
pick('usage-dialog-web').onclick();
assert.equal(popupEvents.at(-1).details.id,'usage-codex','the web page stays one click away');
pick('usage-tab-claude').onclick();
assert.equal(pick('usage-dialog-title').text,'Claude 사용량');
assert.equal(pick('usage-dialog').dataset.provider,'claude');
assert.match(pick('usage-dialog-windows').text,/주간 한도.*40% 남음/);
assert.equal(pick('usage-dialog-reset').text,'1회 · 직접 입력');
assert.equal(pick('usage-chart').hidden,true);
assert.match(pick('usage-claude-analysis').text,/주간 한도.*60% 사용/);
const paced=windows=>widgets.receive({kind:'ai-usage-state',busy:false,providers:[codex,{...claude,checkedAt:now,windows}]});
paced([{minutes:300,remaining:30,resetsAt:now+4*3600}]);
assert.match(summary().text,/^평소보다 빠르게.*5시간 한도 30% 남음 · 리셋까지 4시간/);
assert.equal(summary().dataset.tone,'warn');
paced([{minutes:300,remaining:12,resetsAt:now+40*60}]);
assert.match(summary().text,/^아껴 쓰세요\. 5시간 한도 12% 남음 · 리셋까지 40분/);
paced([{minutes:300,remaining:90,resetsAt:now+3600},{minutes:10080,remaining:6,resetsAt:now+2*86400}]);
assert.match(summary().text,/^거의 다 썼습니다\. 주간 한도 6% 남음 · 리셋까지 2일/);
paced([{minutes:300,remaining:0,resetsAt:now+1800}]);
assert.match(summary().text,/^5시간 한도를 모두 사용했습니다 · 리셋까지 30분/);
assert.equal(summary().dataset.tone,'low');
widgets.receive({kind:'ai-usage-state',busy:true,providers:[codex,{...claude,linked:false,windows:[],reset:null}]});
assert.match(summary().text,/연결되어 있지 않습니다/);
assert.match(pick('usage-analysis-state').text,/AI 계정을 연결하면/);
assert.equal(pick('usage-dialog-accounts').hidden,false);
assert.equal(pick('usage-dialog-refresh').disabled,true);
pick('usage-dialog-close').onclick();
assert.equal(pick('usage-dialog').open,false);
popupButtons[0].onclick();
assert.equal(pick('usage-analysis').hidden,true,'reopening resets the selected tab');
console.log('PASS hardware and AI UI: accounts, model comparisons, quota windows, popup tabs and usage history');
