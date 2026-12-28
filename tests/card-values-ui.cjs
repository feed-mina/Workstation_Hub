// Developer cards show what they currently point at, and skill keys draw an app icon.
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const read=file=>fs.readFileSync(path.join(__dirname,'../ui',file),'utf8');
class Element {
 constructor(tag='div'){this.tag=tag;this.children=[];this.dataset={};this.attributes={};this.value='';this.textContent='';this.classList={toggle(){}};}
 append(...children){this.children.push(...children);}
 replaceChildren(...children){this.children=children;}
 setAttribute(key,value){this.attributes[key]=value;}
 removeAttribute(key){delete this.attributes[key];}
 addEventListener(){}
 querySelectorAll(tag){return this.children.flatMap(c=>[...(c.tag===tag?[c]:[]),...c.querySelectorAll(tag)]);}
 querySelector(tag){return this.querySelectorAll(tag)[0]??null;}
 get options(){return this.children;}
 focus(){}
 showModal(){this.open=true;}
 close(){this.open=false;}
}
function environment(){
 const elements=new Map();
 const get=id=>{if(!elements.has(id))elements.set(id,new Element());return elements.get(id);};
 const document={hidden:false,createElement:tag=>new Element(tag),createElementNS:(_,tag)=>new Element(tag),getElementById:get,querySelectorAll:()=>[],addEventListener(){}};
 const window={chrome:{webview:{}},addEventListener(){}};
 const context=vm.createContext({window,document,console,URL,setInterval:()=>1,clearInterval(){}});
 return {get,window,context};
}

// Made-up values only: no real folder, repository or site.
const folderPath='C:\\work\\demo-app\\';
const state={kind:'developer-state',desktop:true,scope:'s1',
 project:{id:'p',name:'데모 앱',location:'local',folder:folderPath,repository:'example/demo-app'},
 projects:[{id:'p',name:'데모 앱',cloud:false}],account:null,projectBusy:false,projectStatus:'',readOnly:false,shareReady:false,
 branch:'feature/cards',defaultBranch:'main',branches:['main','feature/cards'],branchBusy:false,needBranches:false,activePr:12,
 model:'모델 A',effort:'높음',models:['모델 A'],efforts:['높음'],prompts:['  첫 요청\n둘째 줄 ','',''],threads:['codex://threads/abc',''],
 requests:{},catalog:[],
 links:[{id:'web-nblog',label:'내 사이트 1',value:'https://site.example/blog'},{id:'web-kmovement',label:'내 사이트 2',value:null},
  {id:'web-preview',label:'배포 프리뷰',value:'https://preview.example/'}],
 folders:[{id:'folder-me',label:'내 폴더',value:'D:\\notes\\mine'},{id:'folder-build',label:'빌드 결과',value:null}],
 layout:'original',theme:'green',enabled:{},running:false,verifying:false,focus:true};
{
 const {get,window,context}=environment();
 get('dev-location').append(new Element('option'),new Element('option'),new Element('option'));
 vm.runInContext(read('developer.js'),context);
 const view=window.developerView;
 view.setup('dev',()=>{});
 const open=name=>get('dev-tabs').children.find(tab=>tab.textContent===name).onclick();
 const card=id=>get('dev-cards').children.find(item=>item.dataset.card===id);
 const caption=id=>card(id).querySelector('small');

 open('Codex');
 assert.equal(caption('execution').textContent,'설정','without state a card keeps its action label');
 assert.equal(caption('execution').className,'');
 assert.equal(caption('local-checks').className,'dev-confirm');

 view.receive(state);
 open('Codex');
 assert.equal(caption('execution').textContent,'모델 A · 높음');
 assert.equal(caption('execution').className,'dev-card-value');
 assert.equal(card('execution').title,'실행 설정 · 모델 A · 높음');
 assert.equal(caption('prompt-1').textContent,'첫 요청 둘째 줄','a saved prompt is shown on one line');
 assert.equal(caption('prompt-2').textContent,'미저장');
 assert.equal(caption('saved-chats').textContent,'1개 저장');
 assert.equal(caption('local-checks').textContent,'확인 필요','cards with nothing to show keep the action label');
 assert.equal(caption('local-checks').className,'dev-confirm');

 open('GitHub');
 assert.equal(caption('project').textContent,'데모 앱');
 assert.equal(card('project').title,'저장소 선택 · 데모 앱 · example/demo-app');
 assert.equal(caption('gh-branches').textContent,'feature/cards');
 for(const id of ['gh-pr','gh-files','gh-checks','gh-copy'])assert.equal(caption(id).textContent,'#12',id);
 assert.equal(caption('gh-preview').textContent,'preview.example');
 assert.equal(caption('gh-new-pr').className,'dev-confirm');
 view.receive({...state,branchBusy:true,activePr:null});
 assert.equal(caption('gh-branches').textContent,'조회 중');
 assert.equal(caption('gh-pr').textContent,'PR 조회','no chosen PR falls back to the action label');
 view.receive(state);

 open('도구');
 assert.equal(caption('tool-focus').textContent,'켜짐');
 assert.equal(caption('tool-code').textContent,'demo-app','tool cards show only the folder name');
 assert.equal(card('tool-code').title,'VS Code · '+folderPath,'the full path stays in the tooltip');
 assert.equal(caption('tool-manager').textContent,'열기');

 open('웹앱');
 assert.equal(caption('web-nblog').textContent,'site.example/blog');
 assert.equal(card('web-nblog').title,'내 사이트 1 · https://site.example/blog');
 assert.equal(caption('web-kmovement').textContent,'열기','an address that is not set shows nothing extra');
 assert.equal(caption('web-kmovement').className,'');
 assert.equal(caption('web-github').textContent,'열기','built-in sites are not listed in state and keep the label');

 open('폴더');
 assert.equal(caption('folder-project').textContent,'demo-app');
 assert.equal(caption('folder-me').textContent,'mine');
 assert.equal(card('folder-me').title,'내 폴더 · D:\\notes\\mine');
 assert.equal(caption('folder-build').textContent,'열기');
 assert.equal(caption('folder-settings').textContent,'1개 지정');

 // A phone has no project, folders or links: every card falls back without an error.
 view.receive({...state,desktop:false,project:null,links:[],folders:[],threads:['',''],prompts:['','',''],focus:false,activePr:null,branch:null});
 assert.equal(caption('folder-project').textContent,'열기');
 open('Codex');
 assert.equal(caption('saved-chats').textContent,'미등록');
 open('도구');
 assert.equal(caption('tool-focus').textContent,'꺼짐');
 assert.equal(caption('tool-code').textContent,'열기');
 console.log('PASS developer cards: current model, project, branch, PR, prompts, folders and links with fallbacks');
}
{
 const {get,window,context}=environment();
 vm.runInContext(read('skills.js'),context);
 const button=(id,target)=>({id,label:'버튼 '+id,target,skillId:'s',skillName:'스킬',hasOverride:false});
 window.projectSkills.render({readOnly:false,busy:false,loading:false,selectedProjectId:'p',startApps:'both',runningId:null,
  projects:[{id:'p',name:'데모 앱',location:'local',taskKind:'code'}],buttons:[button('a','gpt'),button('b','claude')],catalog:[],warnings:[]});
 const keys=get('project-skill-keys').children;
 assert.equal(keys.length,2);
 assert.deepEqual(keys.map(key=>key.dataset.aiTarget),['gpt','claude'],'each key carries its app for styling');
 const drawings=keys.map(key=>{
  const icon=key.children[0];
  assert.equal(icon.className,'skill-key-icon');assert.equal(icon.attributes['aria-hidden'],'true');
  assert.equal(icon.textContent,'','the star character is replaced by a drawing');
  const svg=icon.children[0];
  assert.equal(svg.tag,'svg');assert.equal(svg.attributes.viewBox,'0 0 24 24');
  const paths=svg.children.map(path=>path.attributes.d);
  assert.equal(paths.length,2);assert.ok(paths.every(d=>/^M[\d\s.a-zA-Z-]+$/.test(d)),'icons are inline path data, not a loaded image');
  return paths.join('|');
 });
 assert.notEqual(drawings[0],drawings[1],'GPT and Claude keys draw different icons');
 assert.match(keys[1].children[2].textContent,/^Claude · 스킬 실행$/);
 console.log('PASS skill keys: app icon per target and target attribute');
}
