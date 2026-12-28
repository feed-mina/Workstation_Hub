'use strict';
(() => {
 const $=id=>document.getElementById(id);
 const node=(tag,text='',className='')=>{const el=document.createElement(tag);el.textContent=text;el.className=className;return el;};
 const button=(label,action,className='')=>{const el=node('button',label,className);el.type='button';el.onclick=action;return el;};
 const card=(id,label,icon,mode='open')=>({id,label,icon,mode});
 const groups={
  'Codex':[
   card('codex-compose','Codex 작업','file','draft'),card('execution','실행 설정','settings','choice'),
   card('saved-chats','저장한 채팅','clock','thread'),card('codex-find-chat','채팅 찾기','search'),
   card('codex-file-tree','파일 트리','folder'),card('git-graph','Git 검토','branch','read'),
   card('local-checks','로컬 검증','shield','confirm'),card('skills-menu','스킬','star','read'),
   card('prompt-1','프롬프트 1','chat','prompt'),card('prompt-2','프롬프트 2','chat','prompt'),
   card('prompt-3','프롬프트 3','chat','prompt'),card('codex-settings','앱 설정','settings')
  ],
  'Claude':[
   card('claude-compose','Claude 작업','file','draft'),card('claude-execution','실행 설정','settings','choice'),
   card('claude-sessions','저장한 대화','clock','session'),card('claude-continue','이어서 하기','terminal'),
   card('claude-app','클로드 앱 열기','chat'),card('git-graph','Git 검토','branch','read'),
   card('local-checks','로컬 검증','shield','confirm'),card('skills-menu','스킬','star','read'),
   card('prompt-1','프롬프트 1','chat','prompt'),card('prompt-2','프롬프트 2','chat','prompt'),
   card('prompt-3','프롬프트 3','chat','prompt'),card('claude-info','사용량 · 안내','link','read')
  ],
  'GitHub':[
   card('project','저장소 선택','list','select'),card('gh-code','코드','code','read'),
   card('gh-branches','브랜치','branch','read'),card('gh-commits','커밋','clock','read'),card('gh-search','코드 검색','search','search'),card('gh-open','웹으로 열기','link'),
   card('gh-my-pr','내 PR','person','read'),card('gh-reviews','리뷰 요청','chat','read'),card('gh-pr','PR 상세','check','pr'),card('gh-new-pr','새 PR','plus','compare'),
   card('gh-compare','브랜치 비교','branch','compare'),card('gh-files','변경 파일','file','pr'),card('gh-checks','PR 체크','check','pr'),card('gh-copy','PR 링크 복사','link','pr'),
   card('gh-my-issues','내 이슈','person','read'),card('gh-issues','열린 이슈','list','read'),card('gh-new-issue','새 이슈','plus','confirm'),card('gh-notifications','알림','alert','read'),
   card('gh-mentions','내 멘션','person','read'),card('gh-projects','프로젝트','folder'),card('gh-readme','README','file','read'),card('gh-codex','Codex 열기','terminal','draft'),
   card('gh-actions','Actions','play','read'),card('gh-running','실행 중','clock','read'),card('gh-failed','실패 내역','alert','read'),card('gh-artifacts','빌드 산출물','download','read'),
   card('gh-preview','프리뷰 열기','link','read'),card('gh-deployments','운영 배포 기록','cloud','read'),card('gh-releases','릴리스','box','read'),card('gh-refresh','새로고침','refresh','read')
  ],
  '도구':[
   card('tool-code','VS Code','code'),card('tool-terminal','터미널','terminal'),card('tool-bash','Git Bash','terminal'),card('tool-manager','작업 관리자','monitor'),
   card('tool-settings','Windows 설정','settings'),card('tool-record','OBS 녹화','play','confirm'),card('tool-screenshot','스크린샷','monitor','confirm'),card('validate-all','전체 검증','shield','confirm'),
   card('tool-lock','PC 잠금','shield','confirm'),card('tool-focus','집중 모드','star'),card('tool-find','파일 검색','search','search'),card('tool-accounts','계정 연결','person')
  ],
  '웹앱':[
   card('web-work-cycle','업무 사이트','grid'),card('web-nblog','내 사이트 1','link'),card('web-kmovement','내 사이트 2','link'),card('web-portfolio','내 사이트 3','link'),
   card('web-github','GitHub','branch'),card('web-drive','Google Drive','folder'),card('web-calendar','Google Calendar','clock'),card('web-ha','Home Assistant','monitor'),
   card('web-chatgpt','ChatGPT','chat'),card('web-claude','Claude','chat'),card('web-youtube','YouTube','play'),card('web-naver','네이버 블로그','file')
  ],
  '폴더':[
   card('folder-project','프로젝트 폴더','folder'),card('folder-documents','문서','file'),card('folder-downloads','다운로드','download'),card('folder-screenshot','스크린샷 폴더','monitor'),
   card('folder-me','내 폴더','folder'),card('folder-skills','스킬 폴더','star'),card('folder-build','빌드 결과','box'),card('folder-settings','폴더 설정','settings','choice')
  ]
 };
 const icons={
  folder:'M3 7h7l2 2h9v11H3z',code:'m8 6-6 6 6 6m8-12 6 6-6 6m-2-15-4 18',
  branch:'M6 5v14m0-6c8 0 12-2 12-8M4 3h4v4H4zM16 3h4v4h-4zM4 17h4v4H4z',box:'M3 6l9-4 9 4v12l-9 4-9-4zM3 6l9 4 9-4m-9 4v12',
  search:'m16 16 5 5M18 10a8 8 0 1 1-16 0 8 8 0 0 1 16 0',play:'M7 4l14 8-14 8z',check:'m3 12 6 6L21 6',
  shield:'M12 2l9 4v6c0 5-5 9-9 10-4-1-9-5-9-10V6zM8 12l3 3 5-5',clock:'M12 6v6l4 2M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20',
  chat:'M3 4h18v13H9l-6 5zM7 8h10M7 12h7',plus:'M12 4v16M4 12h16',arrow:'M4 12h16m-6-6 6 6-6 6',back:'M20 12H4m6-6-6 6 6 6',
  list:'M8 5h13M8 12h13M8 19h13M3 5h1M3 12h1M3 19h1',settings:'M4 6h16M4 12h16M4 18h16M8 3v6m8 0v6m-6 0v6',
  star:'m12 2 3 7 7 3-7 3-3 7-3-7-7-3 7-3z',terminal:'M3 4h18v16H3zM6 8l4 4-4 4m7 0h5',
  file:'M5 2h10l4 4v16H5zM14 2v5h5M8 12h8m-8 4h8',link:'m10 14 4-4m-6 7-1 1a4 4 0 0 1-6-6l5-5a4 4 0 0 1 6 0m0 10a4 4 0 0 0 6 0l5-5a4 4 0 0 0-6-6l-1 1',
  refresh:'M20 10a8 8 0 0 0-14-5L3 8m0-6v6h6M4 14a8 8 0 0 0 14 5l3-3m0 6v-6h-6',grid:'M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h7v7h-7z',
  person:'M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8M4 21v-2a8 8 0 0 1 16 0v2',alert:'M12 3L2 21h20zM12 9v5m0 3h.01',
  download:'M12 3v12m-5-5 5 5 5-5M4 17v4h16v-4',cloud:'M5 18h14a4 4 0 0 0 0-8 7 7 0 0 0-13-2 5 5 0 0 0-1 10',
  monitor:'M3 4h18v13H3zM12 17v4m-5 0h10'
 };
 const modes={open:'열기',select:'선택',choice:'설정',read:'조회',search:'검색',pr:'PR 조회',compare:'브랜치 선택','compare-models':'최신 · 기존 모델',confirm:'확인 필요',draft:'요청 준비',prompt:'요청 저장',thread:'채팅 링크',session:'대화 번호',help:'앱에서 실행'};
 const titles={'Codex':'AI 작업 제어','Claude':'Claude 작업 제어','GitHub':'저장소 및 개발 흐름','도구':'Windows 도구','웹앱':'웹 바로가기','폴더':'이 PC의 폴더'};
 const hints={'Codex':'선택한 프로젝트의 작업을 준비하고 시작합니다.',
   'Claude':'이 PC의 Claude Code로 요청을 보내고, 끝나면 이 창에 답을 표시합니다.',
   'GitHub':'선택한 저장소의 실제 데이터를 조회합니다. PR·이슈는 GitHub에서 작성합니다.',
   '도구':'현재 PC에서 실행합니다. 집중 모드는 허브의 집중 표시를 바꿉니다.',
   '웹앱':'기본 브라우저에서 엽니다. 개인 링크는 바로가기 설정에서 저장하세요.',
   '폴더':'이 PC의 폴더를 탐색기에서 엽니다.'};
 let publish,state,active='Codex',pendingAction=null,dialogScope=null,dialogBack=null,lastTabButton=null;
 let monthCursor,todayKey,clockInterval;
 let usageSetup,usageData=null,usagePopup=null,usageCountdowns=[],usagePopupCountdowns=[],usagePeriod=7;
 const usageNames={codex:'Codex',claude:'Claude'};
 const usageTabs=['overview','analysis'];
 const usageOnAndroid=Boolean(window.chrome?.webview?.__androidShim);
 const usageNumber=new Intl.NumberFormat('ko-KR',{maximumFractionDigits:1});
 const usageTime=new Intl.DateTimeFormat('ko-KR',{timeZone:'Asia/Seoul',month:'numeric',day:'numeric',weekday:'short',hour:'2-digit',minute:'2-digit',hourCycle:'h23'});
 let modelIds=[];

 function glyph(name){
  const ns='http://www.w3.org/2000/svg',svg=document.createElementNS(ns,'svg'),path=document.createElementNS(ns,'path');
  svg.setAttribute('viewBox','0 0 24 24');svg.setAttribute('aria-hidden','true');path.setAttribute('d',icons[name]);svg.append(path);return svg;
 }
 function options(select,rows,value){
  const signature=JSON.stringify(rows);
  if(select.dataset.options!==signature){
   select.replaceChildren(...rows.map(([key,label])=>{const opt=node('option',label);opt.value=key;return opt;}));select.dataset.options=signature;
  }
  select.value=value??'';
 }
 function send(type,id,value,extra={}){
  if(state)publish(type,{scope:state.scope,id,value,...extra});
 }
 function choose(id,value){send('developer-choose',id,value);}
 const claude=()=>active==='Claude';
 function run(id,value,extra){
  pendingAction=document.activeElement;
  send('developer-run',id,value,extra);
 }
 function closeDialog(){
  const modal=$('dev-dialog');
  if(modal.open)modal.close();
 }
 function dialog(title,description,render){
  closeDialog();
  dialogBack=document.activeElement;dialogScope=state.scope;
  const body=$('dev-dialog-content'),actions=$('dev-dialog-actions');
  body.replaceChildren();actions.replaceChildren();
  $('dev-dialog-title').textContent=title;$('dev-dialog-note').textContent=description;
  render(body,(label,action,primary=false)=>{const b=button(label,action,primary?'dev-primary':'');actions.append(b);return b;});
  $('dev-dialog').showModal();
 }
 function field(body,label,input){
  const wrapper=node('label',label,'dev-dialog-field');wrapper.append(input);body.append(wrapper);return input;
 }
 function dialogExecution(item){
  dialog(item.label,'새 Codex 작업에 사용할 모델과 추론 강도를 저장합니다.',(body,action)=>{
   const model=field(body,'모델',node('select')),effort=field(body,'추론 강도',node('select'));
   options(model,state.models.map(value=>[value,value]),state.model);
   options(effort,state.efforts.map(value=>[value,value]),state.effort);
   let runner;
   if(state.desktop!==false){
    runner=field(body,'비공개 Actions 실행 저장소',node('input'));
    runner.maxLength=140;runner.placeholder=state.actionsRunnerDefault??'소유자/workstation-hub-actions';
    runner.value=state.actionsRunner??'';
   }
   action('모델 비교',()=>{closeDialog();modelIds=[];$('model-dialog').showModal();utility('developer-models','show');});
   action('저장',()=>{send('developer-choose','execution',model.value,{effort:effort.value,runner:runner?.value});closeDialog();},true);
  });
 }
 function dialogClaudeExecution(item){
  dialog(item.label,'새 Claude 작업에 사용할 모델, 생각 깊이와 권한을 이 PC에 저장합니다. 매크로 패드의 Claude 버튼은 항상 읽기만으로 실행합니다.',(body,action)=>{
   const model=field(body,'모델',node('select')),effort=field(body,'생각 깊이',node('select')),permission=field(body,'권한',node('select'));
   options(model,state.claude.models.map(value=>[value,value]),state.claude.model);
   options(effort,state.claude.efforts.map(value=>[value,value]),state.claude.effort);
   options(permission,state.claude.permissions.map(value=>[value,value]),state.claude.permission);
   body.append(node('p','파일 고치기 허용은 Claude가 프로젝트 파일을 묻지 않고 고칩니다. 명령 실행처럼 그 밖의 허락이 필요한 동작은 실행하지 않습니다.','dev-muted'));
   action('저장',()=>{send('developer-choose','claude-execution',model.value,{effort:effort.value,permission:permission.value});closeDialog();},true);
  });
 }
 function dialogSession(item){
  const slot=Number(item.id.slice(-1))-1;
  dialog(item.label,'Claude Code의 대화 번호를 이 프로젝트에 저장해 터미널에서 이어 엽니다.',(body,action)=>{
   const input=field(body,'대화 번호',node('input'));input.placeholder='550e8400-e29b-41d4-a716-446655440000';input.maxLength=36;input.value=state.claude.sessions[slot];
   action('번호 저장',()=>{choose(item.id,input.value);closeDialog();});
   if(state.claude.sessions[slot])action('터미널에서 이어 열기',()=>{closeDialog();run(item.id);},true);
  });
 }
 const requestTypes=[
  ['codex-compose','작성창'],['codex-approval','확인 요청'],['codex-bug','버그 수정'],
  ['codex-feature','기능 개발'],['codex-analyze','코드 분석'],['codex-refactor','리팩터링']
 ];
 function showShortcuts(){
  dialog('단축키','Codex 앱이 활성화된 상태에서 사용합니다.',body=>{
   for(const [label,key] of [['이전 채팅','Ctrl + Shift + Tab'],['다음 채팅','Ctrl + Tab'],['채팅 찾기','앱 설정에서 지정'],
     ['명령 메뉴','Ctrl + Shift + P'],['파일 찾기','Ctrl + P'],['파일 트리','Ctrl + Shift + E']]){
    const row=node('div','','dev-setting-row');row.append(node('span',label),node('kbd',key));body.append(row);
   }
  });
 }
 function dialogMenu(title,items){
  dialog(title,'',(body)=>{
   const list=node('div','','dev-menu');
   for(const [label,activateItem] of items)list.append(button(label,()=>{closeDialog();activateItem();}));
   body.append(list);
  });
 }
 function dialogDraft(item){
  const prompt=item.mode==='prompt',number=prompt?Number(item.id.slice(-1))-1:0;
  const cloud=state.project?.location==='cloud';
  const quick=item.id==='claude-ask',ai=quick||claude()?'claude':'gpt';
  const help=(ai==='claude'?[state.project?.name,state.branch,'이 PC',state.claude.model,state.claude.effort,quick?'읽기만':state.claude.permission]:
   [state.project?.name,state.branch,cloud?'GitHub Actions':'이 PC',state.model,state.effort]).filter(Boolean).join(' · ');
  dialog(item.label,help,(body,action)=>{
   let skill,kind=item.id==='claude-compose'?'codex-compose':item.id;
   if(kind==='codex-compose'){
    const list=node('fieldset','','dev-request-types');
    list.append(node('legend','요청 유형'));
    const grid=node('div','','dev-menu');
    for(const [id,label] of requestTypes){
     const choice=node('label',label);
     const input=node('input');input.type='radio';input.name='dev-request-type';input.value=id;input.checked=id===kind;
     input.onchange=()=>{kind=id;text.value=state.requests[id]??'';};
     choice.prepend(input);grid.append(choice);
    }
    list.append(grid);body.append(list);
   }
   if(item.id==='codex-skill-use'){
    skill=field(body,'설치된 스킬',node('select'));
    options(skill,[['','스킬 선택'],...state.catalog.map(s=>[s.id,s.name+' · '+s.source])],'');
   }
   const text=field(body,'요청문',node('textarea'));text.maxLength=4000;text.rows=5;
   text.value=prompt?state.prompts[number]:(item.request??state.requests[kind]??'');
   text.required=true;
   if(prompt)action('이 프로젝트에 저장',()=>{choose(item.id,text.value);closeDialog();});
   const launch=action(ai==='claude'?(state.project?.folder&&!cloud?'Claude에서 시작':'Claude 앱 작성창 열기'):
    state.desktop===false?'요청 복사 · Codex 열기':cloud?'GitHub Actions에서 시작':
    state.project?.folder?'Codex에서 시작':'Codex 작성창 열기',()=>{
    if(!body.closest('dialog').open||!text.reportValidity())return;
    if(skill&&!skill.reportValidity())return;
    const value=text.value,selected=skill?.value;
    closeDialog();run(kind,value,{skill:selected,provider:ai});
   },true);
   if(skill){skill.required=true;launch.disabled=true;skill.onchange=()=>{launch.disabled=!skill.value;};}
  });
 }
 function dialogThread(item){
  const slot=Number(item.id.slice(-1))-1;
  dialog(item.label,'Codex에서 복사한 채팅 링크를 이 프로젝트에 저장해 다시 열 수 있습니다.',(body,action)=>{
   const input=field(body,'채팅 링크 또는 ID',node('input'));input.placeholder='codex://threads/…';input.maxLength=160;input.value=state.threads[slot];
   action('링크 저장',()=>{choose(item.id,input.value);closeDialog();});
   if(state.threads[slot])action('저장한 채팅 열기',()=>{closeDialog();run(item.id);},true);
  });
 }
 function dialogSearch(item){
  const repo=item.id==='gh-search';
  dialog(item.label,repo?'선택한 저장소의 GitHub 코드 검색을 사용합니다. 현재 브랜치의 코드는 코드 카드에서 확인하세요.':
   '현재 프로젝트나 작업 폴더에서 파일 이름으로 찾습니다.',(body,action)=>{
   const input=field(body,repo?'코드 검색어':'파일 이름 일부',node('input'));input.maxLength=80;input.minLength=2;input.required=true;
   const submit=()=>{if(input.reportValidity()){const value=input.value.trim();closeDialog();run(item.id,value);}};
   action('검색',submit,true);input.onkeydown=e=>{if(e.key==='Enter'&&!e.isComposing){e.preventDefault();submit();}};
  });
 }
 function dialogPr(item){
  dialog(item.label,'현재 저장소의 PR 번호를 입력하세요. 조회 결과에서 PR을 선택할 수도 있습니다.',(body,action)=>{
   const input=field(body,'PR 번호',node('input'));input.inputMode='numeric';input.pattern='[0-9]{1,10}';input.required=true;input.maxLength=10;
   input.value=state.activePr??'';
   const submit=()=>{if(input.reportValidity()){const value=input.value;closeDialog();run(item.id,value);}};
   action(item.id==='gh-copy'?'링크 복사':'조회',submit,true);input.onkeydown=e=>{if(e.key==='Enter'&&!e.isComposing){e.preventDefault();submit();}};
  });
 }
 function dialogCompare(item){
  const branches=state.branches.filter(name=>name!==state.branch);
  dialog(item.label,state.branch?'작업 브랜치 · '+state.branch:'브랜치 목록을 먼저 조회하세요.',(body,action)=>{
   if(!branches.length){body.append(node('p','비교할 다른 브랜치가 없습니다.','dev-muted'));return;}
   const select=field(body,'기준 브랜치',node('select'));
   options(select,branches.map(name=>[name,name]),branches.includes(state.defaultBranch)?state.defaultBranch:branches[0]);
   action(item.id==='gh-new-pr'?'작성 화면 열기':'비교 조회',()=>{const value=select.value;closeDialog();run(item.id,value);},true);
  });
 }
 function dialogSettings(section){
  dialog(section==='folders'?'폴더 설정':'바로가기 설정','이 PC에 저장합니다.',body=>{
   if(section!=='folders'){
    const links=node('div','','dev-settings-list');
    for(const item of state.links){
     const row=node('div','','dev-setting-row'),input=field(row,item.label,node('input'));
     input.value=item.value??'';input.maxLength=1500;input.placeholder='https://';
     row.append(button('주소 저장',()=>{choose(item.id,input.value);closeDialog();}));links.append(row);
    }
    body.append(links);
   }
   const folders=node('div','','dev-settings-list');
   for(const item of state.folders){
    const row=node('div','','dev-setting-row'),value=node('div');
    value.append(node('b',item.label),node('small',item.value||'이 PC에서 선택'));
    row.append(value,button('폴더 선택',()=>{choose(item.id,'');closeDialog();}));folders.append(row);
   }
   body.append(folders);
  });
 }
 function activate(item){
  if(!state||state.running)return;
  // The host owns platform support. Route unsupported cards before desktop-only dialogs can block them.
  if(state.supportedCards&&!state.supportedCards.includes(item.id)){run(item.id);return;}
  if(item.id==='execution'){dialogExecution(item);return;}
  if(item.id==='claude-execution'){dialogClaudeExecution(item);return;}
  if(item.id==='claude-sessions'){
   dialogMenu(item.label,[['마지막 대화 이어 열기',()=>run('claude-last')],
    ...state.claude.sessions.map((_,index)=>['대화 '+(index+1),()=>dialogSession(card('claude-recent-'+(index+1),'대화 '+(index+1),'clock','thread'))])]);return;
  }
  if(item.id==='claude-info'){
   dialogMenu(item.label,[['사용량 화면',()=>run('claude-usage')],['로그인 안내',()=>run('claude-guide')],['AI 계정 확인',()=>$('dev-ai').click()]]);return;
  }
  if(item.id==='saved-chats'){
   dialogMenu(item.label,state.threads.map((_,index)=>['채팅 '+(index+1),()=>dialogThread(card('codex-recent-'+(index+1),'채팅 '+(index+1),'clock','thread'))]));return;
  }
  if(item.id==='local-checks'){
   dialogMenu(item.label,[['전체 검증',()=>run('validate-all')],['테스트',()=>run('validate-test')],['타입 검사',()=>run('validate-types')],['빌드',()=>run('validate-build')]]);return;
  }
  if(item.id==='skills-menu'){
   dialogMenu(item.label,[['스킬 목록',()=>run('codex-skills')],['스킬 사용',()=>dialogDraft(card('codex-skill-use','스킬 사용','star','draft'))],
    ['스킬 만들기',()=>dialogDraft(card('codex-skill-create','스킬 만들기','plus','draft'))]]);return;
  }
  if(item.id==='codex-model-comparison'){
   modelIds=[];
   $('model-dialog').showModal();utility('developer-models','show');return;
  }
  if(item.id==='project'){$('dev-project').focus();return;}
  if(item.id==='folder-settings'){dialogSettings('folders');return;}
  if(item.mode==='draft'||item.mode==='prompt'){dialogDraft(item);return;}
  if(item.mode==='thread'){dialogThread(item);return;}
  if(item.mode==='search'){dialogSearch(item);return;}
  if(item.mode==='compare'){dialogCompare(item);return;}
  if(item.mode==='pr'){dialogPr(item);return;}
  run(item.id);
 }
 function setupTabs(){
  const keys=Object.keys(groups);
  for(const name of keys){
   const tab=button(name,()=>changeTab(name));tab.id='dev-tab-'+keys.indexOf(name);
   tab.setAttribute('role','tab');tab.setAttribute('aria-controls','dev-action-panel');
   tab.onkeydown=e=>{
    if(e.key!=='ArrowLeft'&&e.key!=='ArrowRight'&&e.key!=='Home'&&e.key!=='End')return;
    e.preventDefault();const i=keys.indexOf(name);
    const next=e.key==='Home'?'Codex':e.key==='End'?keys.at(-1):keys[(i+(e.key==='ArrowRight'?1:keys.length-1))%keys.length];
    changeTab(next);lastTabButton.focus();
   };
   $('dev-tabs').append(tab);
  }
 }
 function changeTab(name){
  active=name;$('dev-search').value='';$('dev-result').hidden=true;
  $('dev-shortcuts').hidden=active!=='Codex';
  for(const tab of $('dev-tabs').children){const selected=tab.textContent===name;tab.setAttribute('aria-selected',String(selected));tab.tabIndex=selected?0:-1;if(selected)lastTabButton=tab;}
  $('dev-action-panel').setAttribute('aria-labelledby',lastTabButton.id);
  $('dev-tab-title').textContent=titles[active];$('dev-tab-hint').textContent=hints[active];renderCards();
 }
 function renderCards(){
  const query=$('dev-search').value.trim().toLowerCase();
  const list=groups[active].filter(item=>item.label.toLowerCase().includes(query)||(item.id==='codex-compose'||item.id==='claude-compose')&&requestTypes.some(([,label])=>label.includes(query)));
  const cards=$('dev-cards');
  cards.replaceChildren();
  for(const item of list){
   const b=button('',()=>activate(item),'dev-card');b.dataset.card=item.id;
   const caption=node('small',modes[item.mode],item.mode==='confirm'||item.id==='gh-new-pr'?'dev-confirm':'');
   b.append(glyph(item.icon),node('b',item.label),caption);
   cards.append(b);
  }
  if(!list.length)cards.append(node('p','검색 결과 없음','dev-muted'));
  updateCards();
 }
 // What a card currently points at, read from the state this screen already holds.
 // text goes under the card name; detail (for example a full folder path) goes in the tooltip.
 function cardValue(id){
  if(!state)return null;
  const summary=(text,detail=text)=>text?{text:String(text).replace(/\s+/g,' ').trim(),detail:String(detail)}:null;
  const folder=value=>value?summary(value.replace(/[\\/]+$/,'').split(/[\\/]/).at(-1)||value,value):null;
  if(id==='execution')return summary([state.model,state.effort].filter(Boolean).join(' · '));
  if(id==='claude-execution')return state.claude?summary([state.claude.model,state.claude.permission].filter(Boolean).join(' · ')):null;
  if(id==='project')return summary(state.project?.name,[state.project?.name,state.project?.repository||state.project?.folder].filter(Boolean).join(' · '));
  if(id==='gh-branches')return state.branchBusy?summary('조회 중'):summary(state.branch);
  if(['gh-pr','gh-files','gh-checks','gh-copy'].includes(id))return state.activePr?summary('#'+state.activePr):null;
  if(id.startsWith('prompt-')){
   const text=state.prompts?.[Number(id.slice(-1))-1]?.trim();
   return summary(text||'미저장');
  }
  if(id==='saved-chats'){
   const saved=(state.threads||[]).filter(Boolean).length;
   return summary(saved?saved+'개 저장':'미등록');
  }
  if(id==='tool-focus')return summary(state.focus?'켜짐':'꺼짐');
  if(id==='folder-project'||['tool-code','tool-terminal','tool-bash'].includes(id))return folder(state.project?.folder);
  if(id==='folder-settings'){
   const saved=(state.folders||[]).filter(item=>item.value);
   return saved.length?summary(saved.length+'개 지정',saved.map(item=>item.label+' · '+item.value).join('\n')):null;
  }
  if(id.startsWith('folder-'))return folder(state.folders?.find(item=>item.id===id)?.value);
  const linkId=id==='gh-preview'?'web-preview':id;
  if(linkId.startsWith('web-')){
   const address=state.links?.find(item=>item.id===linkId)?.value;
   if(!address)return null;
   try{const url=new URL(address);return summary(url.host+(url.pathname==='/'?'':url.pathname),address);}
   catch{return summary(address);}
  }
  return null;
 }
 function updateCards(){
  for(const item of $('dev-cards').querySelectorAll('button')){
   item.disabled=!state||state.running;
   const definition=groups[active].find(card=>card.id===item.dataset.card),caption=item.querySelectorAll('small')[0];
   if(definition&&caption){
    const value=cardValue(definition.id);
    caption.textContent=value?.text??modes[definition.mode];
    caption.className=value?'dev-card-value':definition.mode==='confirm'||definition.id==='gh-new-pr'?'dev-confirm':'';
    item.title=definition.label+' · '+(value?.detail??modes[definition.mode]);
   }
   if(item.dataset.card==='tool-focus')item.setAttribute('aria-pressed',String(state?.focus===true));
  }
 }
 function renderState(data){
  if(state&&data.scope!==state.scope){
   $('dev-result').hidden=true;
   if($('dev-dialog').open&&dialogScope!==data.scope)closeDialog();
  }
  state=data;const p=data.project;
  // The Claude tab needs the Windows hub's local Claude Code runner.
  const claudeTab=[...$('dev-tabs').children].find(tab=>tab.textContent==='Claude');
  if(claudeTab){claudeTab.hidden=data.desktop===false||!data.claude;if(claudeTab.hidden&&claude())changeTab('Codex');}
  options($('dev-project'),[['','프로젝트 선택'],...data.projects.map(item=>[item.id,(item.cloud?'☁ ':'')+item.name])],p?.id);
  const branchLabel=data.branchBusy?'조회 중':p?.repository?'기본 브랜치':'GitHub 프로젝트 필요';
  options($('dev-branch'),[...(!data.branches.includes(data.branch)?[['',branchLabel]]:[]),...data.branches.map(name=>[name,name])],data.branches.includes(data.branch)?data.branch:'');
  $('dev-location').value=p?.location??'';$('dev-location').options[2].disabled=!p?.repository;
  $('dev-location').options[1].disabled=!p?.folder;$('dev-share').checked=p?.shared===true;
  const projectBusy=data.running||data.projectBusy||data.readOnly;
  $('dev-project').disabled=projectBusy;$('dev-location').disabled=!p||projectBusy;$('dev-share').disabled=!p?.repository||projectBusy;
  $('dev-project-settings').disabled=!p||data.running;
  $('dev-branch').disabled=data.running||!data.branches.length||data.branchBusy;
  $('dev-settings').disabled=data.running||data.readOnly;
  $('dev-share').title=p?.conflict?'프로젝트 설정에서 공유 충돌을 해결하세요.':data.shareReady?'내 PC끼리 공통 프로젝트 설정을 공유합니다.':'GitHub 연결 화면에서 공유 저장소를 연결하세요.';
  $('dev-context-line').textContent=[p?.repository??(p?.name??'프로젝트 미선택'),
   data.account?data.account+' · GitHub 연결':'GitHub 연결 전',
   p?.shared?(p.conflict?'공유 충돌':p.pending?'공유 대기':'설정 공유'):'이 PC만',data.model+' / '+data.effort,
   p?.location==='cloud'?(data.actionsRunner||data.actionsRunnerDefault):null].filter(Boolean).join('  ·  ');
  const status=data.notice||data.branchError||(data.projectBusy?data.projectStatus:null)||(p?.conflict?'공유 충돌은 프로젝트 설정에서 해결하세요.':data.projectStatus);
  $('dev-context-status').hidden=!status;$('dev-context-status').textContent=status??'';
  $('dev-working').hidden=!data.running;$('dev-cancel-run').hidden=!data.verifying;updateCards();
  if(data.needBranches)send('developer-auto-branches');
 }
 function orderCommits(commits){
  const descendants=new Map(commits.map(row=>[row.commit,0]));
  for(const row of commits)for(const parent of row.parents)if(descendants.has(parent))descendants.set(parent,descendants.get(parent)+1);
  const pending=commits.slice(),ordered=[];
  while(pending.length){
   const index=pending.findIndex(row=>descendants.get(row.commit)===0);
   if(index<0)return commits;
   const [row]=pending.splice(index,1);
   ordered.push(row);
   for(const parent of row.parents)if(descendants.has(parent))descendants.set(parent,descendants.get(parent)-1);
  }
  return ordered;
 }
 function renderGitGraph(container,data){
  const commits=orderCommits(data.rows.filter(row=>row.commit));
  if(!commits.length){container.append(node('p','표시할 커밋이 없습니다.','dev-muted'));return;}
  const height=38,width=82,svg=graphic('svg',{width,height:height*commits.length,'aria-hidden':'true'});
  const lanes=[commits[0].commit],known=new Set(commits.map(row=>row.commit)),palette=['#a4e289','#70c6de','#efc56f','#d9a4e5'];
  const graph=node('div','','dev-git-graph'),scroll=node('div','','dev-git-scroll'),detail=node('div','','dev-result-row');
  scroll.tabIndex=0;scroll.setAttribute('aria-label','커밋과 병합 관계');
  const positions=[],edges=[],controls=[];
  for(const [index,row] of commits.entries()){
   if(!lanes.includes(row.commit))lanes.push(row.commit);
   const lane=lanes.indexOf(row.commit),before=lanes.slice(),parents=row.parents.filter(parent=>known.has(parent));
   if(parents[0]&&!lanes.includes(parents[0]))lanes[lane]=parents[0];else lanes.splice(lane,1);
   for(const parent of parents.slice(1))if(!lanes.includes(parent))lanes.push(parent);
   for(const [from,id] of before.entries()){
    if(id===row.commit){
     if(index>0)edges.push([from,from,index,-.5,0]);
     for(const parent of parents)edges.push([from,lanes.indexOf(parent),index,0,.5]);
    }else edges.push([from,lanes.indexOf(id),index,-.5,.5]);
   }
   positions.push([lane,index,row.parents.length>1]);
   const control=button('',()=>select(row,control),'dev-git-commit');
   control.style.paddingLeft=(width+3)+'px';control.title=row.title;
   control.append(node('b',row.title),node('code',row.commit.slice(0,8)));
   controls.push(control);graph.append(control);
  }
  const maxLane=Math.max(...positions.map(p=>p[0]),...edges.flatMap(edge=>edge.slice(0,2)));
  const x=lane=>11+lane*Math.min(14,58/Math.max(1,maxLane));
  const y=(index,offset)=>height*(index+.5+offset);
  for(const [from,to,index,start,end] of edges){
   const middle=y(index,(start+end)/2);
   svg.append(graphic('path',{d:'M'+x(from)+','+y(index,start)+' C'+x(from)+','+middle+' '+x(to)+','+middle+' '+x(to)+','+y(index,end),
    stroke:palette[(end===0?from:to)%palette.length],'stroke-width':2,fill:'none'}));
  }
  for(const [lane,index,merge] of positions)svg.append(graphic('circle',{cx:x(lane),cy:y(index,0),r:merge?4.5:3.5,fill:palette[lane%palette.length]}));
  function select(row,control){
   for(const candidate of controls)candidate.setAttribute('aria-pressed',String(candidate===control));
   detail.replaceChildren();
   const label=node('div');label.append(node('b',row.title),node('small',row.commit.slice(0,8)+' · '+row.detail+(row.parents.length>1?' · 병합 커밋':'')));
   const actions=node('div','','dev-result-actions');
   if(row.open)actions.append(button('GitHub ↗',()=>send('developer-result-open',null,null,{key:data.key,index:String(row.index)})));
   actions.append(button(claude()?'Claude에 검토 요청':'Codex에 검토 요청',()=>dialogDraft({...card('codex-git','Git 검토 요청','branch','draft'),
    request:'현재 프로젝트의 '+row.commit+' 커밋 변경을 검토하고 위험과 빠진 검증을 알려주세요.'})));
   detail.append(label,actions);
  }
  graph.prepend(svg);scroll.append(graph);container.append(scroll,detail);
  select(commits[0],controls[0]);
 }
 function graphic(tag,attributes){
  const el=document.createElementNS('http://www.w3.org/2000/svg',tag);
  for(const [key,value] of Object.entries(attributes))el.setAttribute(key,String(value));
  return el;
 }
 function renderResult(data){
  if(!state||data.scope!==state.scope)return;
  $('dev-result-title').textContent=data.title;$('dev-result-summary').textContent=data.summary;
  const rows=$('dev-result-rows');rows.replaceChildren();
  if(data.graph)renderGitGraph(rows,data);
  else for(const row of data.rows){
   const el=node('div','','dev-result-row'),text=node('div');
   text.append(node('b',row.title),node('small',row.detail));el.append(text);
   const actions=node('div','','dev-result-actions');
   if(row.pr)actions.append(button('PR 보기',()=>run('gh-pr',row.pr)));
   if(row.branch)actions.append(button('선택',()=>choose('branch',row.branch)));
   if(row.open)actions.append(button('열기 ↗',()=>send('developer-result-open',null,null,{key:data.key,index:String(row.index)})));
   el.append(actions);rows.append(el);
  }
  if(!data.rows.length&&!data.body&&active==='GitHub'&&pendingAction?.dataset?.card&&pendingAction.dataset.card!=='gh-refresh'&&data.summary.includes('GitHub 읽기 전용'))
   rows.append(node('p','표시할 항목이 없습니다.','dev-muted'));
  $('dev-result-body').textContent=data.body??'';$('dev-result-body').hidden=!data.body;
  $('dev-result').hidden=false;$('dev-result-title').focus();
 }
 function quick(id){
  if(!state?.claude||state.desktop===false)return;
  changeTab('Claude');
  if(id==='claude-ask')dialogDraft(card('claude-ask','클로드에게 묻기','chat','draft'));
  else run(id);
 }
 function setupConsole(){
  setupTabs();changeTab('Codex');$('dev-search').oninput=renderCards;
  $('dev-shortcuts').onclick=showShortcuts;
  $('dev-project').onchange=e=>choose('project',e.target.value);$('dev-branch').onchange=e=>choose('branch',e.target.value);
  $('dev-location').onchange=e=>choose('location',e.target.value);$('dev-share').onchange=e=>choose('share',e.target.checked?'on':'off');
  $('dev-add').onclick=()=>run('open-projects');
  $('dev-project-settings').onclick=()=>run('open-project-settings');
  $('dev-settings').onclick=()=>dialogSettings('all');
  $('dev-dialog-close').onclick=closeDialog;
  $('dev-dialog').addEventListener('close',()=>{if(!$('dev-dialog').open){dialogBack?.focus();dialogScope=null;}});
  $('dev-result-close').onclick=()=>{$('dev-result').hidden=true;(pendingAction?.isConnected?pendingAction:lastTabButton)?.focus();};
  $('dev-cancel-run').onclick=()=>send('developer-cancel');
  $('dev-ai').onclick=()=>{$('ai-dialog').showModal();utility('developer-ai','refresh');};
  $('ai-close').onclick=()=>$('ai-dialog').close();
  $('ai-refresh').onclick=()=>utility('developer-ai','refresh');
  $('model-close').onclick=()=>$('model-dialog').close();
  for(const id of ['guide','release','refresh'])$('model-'+id).onclick=()=>utility('developer-models',id);
 }
 function utility(type,id,provider){publish(type,{id,provider});}
 function renderAccounts(data){
  const root=$('ai-providers');root.replaceChildren();
  for(const provider of data.providers){
   const section=node('section','','ai-provider');
   const head=node('div','','row');
   const status=provider.connected?'연결됨':provider.login?'로그인 진행 중':provider.busy?'확인 중':provider.statusText;
   head.append(node('h3',provider.title),node('span',status,'ai-status'));
   section.append(head);
   if(provider.message)section.append(node('p',provider.message,'dev-muted'));
   const buttons=node('div','','widget-buttons');
   if(!provider.connected){
    const label=provider.status==='Account'?'기존 계정 연결':provider.status==='MissingCli'?'데스크톱에서 로그인':'공식 계정 로그인';
    const link=button(label,()=>utility('developer-ai','link',provider.id),'dev-primary');
    link.disabled=provider.busy||provider.login||data.readOnly;buttons.append(link);
   }
   if(provider.status==='MissingCli')buttons.append(button('공식 CLI 설치 안내',()=>utility('developer-ai','setup',provider.id)));
   else buttons.append(button('데스크톱 열기',()=>utility('developer-ai','desktop',provider.id)));
   if(provider.linked){
    const unlink=button('허브 연동 해제',()=>utility('developer-ai','unlink',provider.id));
    unlink.disabled=provider.busy||provider.login||data.readOnly;buttons.append(unlink);
   }
   buttons.append(button('공식 로그인 안내',()=>utility('developer-ai','guide',provider.id)));
   section.append(buttons);root.append(section);
  }
  $('ai-refresh').disabled=data.providers.some(provider=>provider.busy);
 }
 function modelCard(model,available,index,change){
  const section=node('section','','model-option');
  const select=node('select');
  field(section,index===0?'첫 번째 모델':'두 번째 모델',select);
  options(select,available.map(item=>[item.id,item.title]),model.id);
  select.onchange=()=>change(select.value);
  const generation=model.latest?'최신 세대':model.listed?'기존 세대':'이전 자료';
  section.append(node('span',generation,'model-generation'));
  const list=node('dl');
  for(const [label,value] of [
   ['주로 맞는 작업',model.work],['속도·비용과 용도',model.tradeoff],
   ['기본 콘텍스트',model.context?Number(model.context).toLocaleString('ko-KR')+' 토큰':'공식 비교 자료에 수치 없음']
  ]){
   const row=node('div');row.append(node('dt',label),node('dd',value));list.append(row);
  }
  section.append(list);return section;
 }
 function renderModels(data){
  if(!$('model-dialog').open||!data.models.length)return;
  const status=data.busy?'공식 모델 자료 확인 중':data.error??(data.checkedAt?'공식 문서 확인 '+data.checkedAt:'기본 비교 자료 '+data.builtInDate);
  $('model-updated').textContent=status;
  $('model-refresh').disabled=data.busy;
  const latest=data.models.find(item=>item.latest)??data.models[0];
  const preferred=data.models.find(item=>item.title===data.preferred&&item.id!==latest.id);
  const previous=preferred??data.models.find(item=>!item.latest)??data.models[1]??latest;
  const byId=id=>data.models.find(item=>item.id===id);
  const compared=[byId(modelIds[0])??latest,byId(modelIds[1])??previous];
  const layout=$('model-comparison');
  layout.replaceChildren(...compared.map((model,index)=>modelCard(model,data.models,index,value=>{
   modelIds[index]=value;renderModels(data);
   layout.querySelectorAll('select')[index].focus();
  })));
 }
 function widget(id,value){publish('developer-widget',{id,value});}
 function usageWindowLabel(minutes){
  if(minutes===300)return '5시간 한도';
  if(minutes===1440)return '하루 한도';
  if(minutes===10080)return '주간 한도';
  return (minutes%60===0?minutes/60+'시간':minutes+'분')+' 한도';
 }
 function usageDuration(minutes){
  const days=Math.floor(minutes/1440),hours=Math.floor(minutes%1440/60),rest=minutes%60;
  return [days?days+'일':'',hours?hours+'시간':'',rest?rest+'분':''].filter(Boolean).join(' ');
 }
 function usagePercent(remaining){
  return (remaining>0&&remaining<0.1?'<0.1':String(Math.round(remaining*10)/10))+'%';
 }
 function usageState(provider){
  return provider.status+(provider.checkedAt?' · '+usageTime.format(provider.checkedAt*1000)+' 확인':'');
 }
 function usageResetText(provider){
  return provider.reset==null?(provider.id==='codex'?'확인 불가':'확인 필요'):
   provider.reset+'회 · '+(provider.id==='codex'?'자동 조회':'직접 입력');
 }
 function usageWindows(provider,container,countdowns){
  const id=provider.id,windows=new Map((provider.windows??[]).map(value=>[value.minutes,value]));
  const lengths=new Set([300,10080,...windows.keys()]);
  container.replaceChildren();
  for(const minutes of [...lengths].sort((a,b)=>a-b)){
   const value=windows.get(minutes),label=usageWindowLabel(minutes);
   const row=node('div','','usage-window'),head=node('div','','row'),amount=node('strong');
   head.append(node('span',label),amount);row.append(head);container.append(row);
   if(!value){amount.textContent=provider.linked?'미제공':'연결 필요';continue;}
   const remaining=value.remaining;
   amount.textContent=usagePercent(remaining)+' 남음';
   amount.toggleAttribute('data-low',remaining<=10);
   const meter=node('progress'),note=node('small',value.resetsAt==null?'리셋 시각 미제공':'');
   meter.max=100;meter.value=remaining;meter.setAttribute('aria-label',usageNames[id]+' '+label+' 잔량');
   row.append(meter,note);countdowns.push({value,amount,meter,note});
  }
  return windows.has(1440);
 }
 // One plain sentence for the popup: the tightest live window decides the tone.
 function usageSummary(provider){
  if(!provider)return [usageOnAndroid?'연결된 PC 계정의 사용량은 Windows용 Hub에서 확인할 수 있습니다.':
   '사용량 정보를 아직 받지 못했습니다. 새로고침을 누르거나 잠시 후 다시 열어 주세요.','wait'];
  const name=usageNames[provider.id];
  if(!provider.linked)return [name+' 계정이 허브에 연결되어 있지 않습니다. AI 계정을 연결하면 남은 한도가 표시됩니다.','wait'];
  const now=Date.now()/1000,live=(provider.windows??[]).filter(value=>value.resetsAt==null||value.resetsAt>now);
  if(!live.length)return [provider.status+' · 아직 표시할 한도 값이 없습니다.','wait'];
  const until=value=>value.resetsAt==null?'':' · 리셋까지 '+usageDuration(Math.max(1,Math.ceil((value.resetsAt-now)/60)));
  const tight=live.reduce((low,value)=>value.remaining<low.remaining?value:low);
  const label=usageWindowLabel(tight.minutes);
  if(tight.remaining<=0)return [label+'를 모두 사용했습니다'+until(tight)+'.','low'];
  if(tight.remaining<=10)return ['거의 다 썼습니다. '+label+' '+usagePercent(tight.remaining)+' 남음'+until(tight)+'.','low'];
  const fast=live.find(value=>{
   if(value.resetsAt==null)return false;
   const elapsed=Math.min(1,Math.max(0,1-(value.resetsAt-now)/(value.minutes*60)));
   return 100-value.remaining>elapsed*100+15;
  });
  if(fast)return ['평소보다 빠르게 쓰고 있습니다. '+usageWindowLabel(fast.minutes)+' '+usagePercent(fast.remaining)+' 남음'+until(fast)+'.','warn'];
  if(tight.remaining<=25)return ['아껴 쓰세요. '+label+' '+usagePercent(tight.remaining)+' 남음'+until(tight)+'.','warn'];
  return ['순조롭습니다. 리셋될 때까지 여유 있게 사용하실 수 있을 것으로 보입니다.','ok'];
 }
 function usageProvider(id){return usageData?.providers?.find(provider=>provider.id===id);}
 function renderUsagePopup(){
  const modal=$('usage-dialog');
  if(!usagePopup||!modal.open)return;
  const id=usagePopup,provider=usageProvider(id),[summary,tone]=usageSummary(provider);
  modal.dataset.provider=id;
  $('usage-dialog-title').textContent=usageNames[id]+' 사용량';
  for(const tab of Object.keys(usageNames))$('usage-tab-'+tab).setAttribute('aria-pressed',String(tab===id));
  $('usage-dialog-summary').textContent=summary;$('usage-dialog-summary').dataset.tone=tone;
  usagePopupCountdowns=[];
  if(provider)usageWindows(provider,$('usage-dialog-windows'),usagePopupCountdowns);
  else $('usage-dialog-windows').replaceChildren();
  $('usage-dialog-reset').textContent=provider?usageResetText(provider):'확인 필요';
  $('usage-dialog-state').textContent=provider?usageState(provider):'';
  $('usage-dialog-accounts').hidden=provider?provider.linked:true;
  $('usage-dialog-refresh').hidden=usageOnAndroid;
  $('usage-dialog-refresh').disabled=!!usageData?.busy;
  $('usage-dialog-refresh').textContent=usageData?.busy?'확인 중':'새로고침';
  updateUsageCountdowns();
  if(!$('usage-analysis').hidden)renderUsageAnalysis();
 }
 function openUsagePopup(id){
  usagePopup=id;
  const modal=$('usage-dialog');
  if(!modal.open){
   usagePeriod=7;$('usage-days').open=false;selectUsageTab('overview');
   modal.showModal();$('usage-tab-overview').focus();
  }
  renderUsagePopup();
  // Ask the hub for fresh values when nothing is cached or the last check is over five minutes old.
  const provider=usageProvider(id);
  if(!usageOnAndroid && !usageData?.busy && (!provider || (provider.linked && (!provider.checkedAt || Date.now()/1000-provider.checkedAt>300))))widget('usage-refresh');
 }
 function renderUsageAnalysis(){
  const provider=usageProvider(usagePopup);
  const codex=usagePopup==='codex',activity=provider?.activity;
  const status=$('usage-analysis-state'),chart=$('usage-chart'),labels=$('usage-chart-range'),details=$('usage-days'),claude=$('usage-claude-analysis');
  $('usage-periods').hidden=!codex||!activity?.length;
  $('usage-period-7').setAttribute('aria-pressed',String(usagePeriod===7));
  $('usage-period-30').setAttribute('aria-pressed',String(usagePeriod===30));
  chart.hidden=labels.hidden=details.hidden=true;claude.replaceChildren();
  if(!provider){status.textContent=usageOnAndroid?'연결된 PC 계정의 분석은 Windows용 Hub에서 확인할 수 있습니다.':'사용량 정보를 기다리는 중입니다.';return;}
  if(!provider.linked){status.textContent='AI 계정을 연결하면 사용량을 확인할 수 있습니다.';return;}
  if(!codex){
   const windows=provider.windows.filter(value=>value.resetsAt==null||value.resetsAt*1000>Date.now());
   status.textContent=windows.length?'Claude Code에서 마지막으로 받은 기간별 사용률입니다.':provider.status;
   for(const value of windows){
    const label=usageWindowLabel(value.minutes),used=100-value.remaining;
    const row=node('div','','usage-window'),head=node('div','','row'),meter=node('progress');
    head.append(node('span',label),node('strong',usagePercent(used)+' 사용'));
    meter.max=100;meter.value=used;meter.setAttribute('aria-label',label+' 사용률');
    row.append(head,meter);claude.append(row);
   }
   return;
  }
  if(activity==null){status.textContent=usageData.busy?'일별 기록 조회 중':'Codex에서 일별 토큰 기록을 가져오지 못했습니다.';return;}
  const byDay=new Map(activity.map(item=>[item.date,item.tokens]));
  const today=new Date(koreanDate.format(new Date())+'T00:00:00Z');
  const range=Array.from({length:usagePeriod},(_,index)=>{
   const date=new Date(today);date.setUTCDate(date.getUTCDate()+index-usagePeriod+1);
   const key=date.toISOString().slice(0,10);
   return {date:key,tokens:byDay.get(key)};
  });
  const recorded=range.filter(item=>item.tokens!==undefined);
  if(!recorded.length){status.textContent='최근 '+usagePeriod+'일에 제공된 토큰 기록이 없습니다.';return;}
  const total=recorded.reduce((sum,item)=>sum+item.tokens,0);
  const maximum=Math.max(1,...recorded.map(item=>item.tokens));
  status.textContent='최근 '+usagePeriod+'일 · 기록된 토큰 '+usageNumber.format(total)+'개';
  const values=range.map(({date,tokens})=>{
   const [year,month,day]=date.split('-').map(Number);
   const label=month+'월 '+day+'일';
   const amount=tokens===undefined?'기록 없음':usageNumber.format(tokens);
   const bar=node('div','','usage-chart-column'),fill=node('i');
   bar.title=label+' · '+amount;
   if(tokens===undefined)bar.classList.add('usage-chart-missing');
   fill.style.height=(tokens>0?Math.max(3,tokens/maximum*100):0)+'%';bar.append(fill);
   const row=node('tr');row.append(node('td',year+'년 '+label),node('td',amount));
   return {bar,row,label};
  });
  chart.replaceChildren(...values.map(item=>item.bar));
  labels.replaceChildren(node('span',values[0].label),node('span',values[values.length-1].label));
  $('usage-day-values').replaceChildren(...values.map(item=>item.row));
  chart.hidden=labels.hidden=details.hidden=false;
 }
 function selectUsageTab(tab){
  for(const name of usageTabs){
   const button=$('usage-tab-'+name),selected=tab===name;
   button.setAttribute('aria-selected',String(selected));button.tabIndex=selected?0:-1;
   $('usage-'+name).hidden=!selected;
  }
  if(tab==='analysis')renderUsageAnalysis();
 }
 function updateUsageCountdowns(){
  const now=Date.now();
  for(const entry of [...usageCountdowns,...usagePopupCountdowns]){
   const {value,amount,meter,note}=entry;
   if(value.resetsAt!=null&&value.resetsAt*1000<=now){
    amount.textContent='새 값 대기';amount.removeAttribute('data-low');meter.hidden=true;
    note.textContent='리셋 시각 지남 · '+usageTime.format(value.resetsAt*1000);
   }else if(value.resetsAt!=null){
    const minutes=Math.ceil((value.resetsAt*1000-now)/60000);
    note.textContent='리셋까지 '+usageDuration(minutes)+' · '+usageTime.format(value.resetsAt*1000);
   }
  }
 }
 function renderUsage(data){
  usageData=data;
  $('usage-native').hidden=false;
  $('usage-refresh').hidden=false;$('usage-refresh').disabled=data.busy;
  $('usage-status').textContent=data.busy?'사용량 확인 중':'';
  usageCountdowns=[];
  let hasDaily=false;
  for(const provider of data.providers){
   const id=provider.id;
   $('usage-'+id+'-state').textContent=usageState(provider);
   if(usageWindows(provider,$('usage-'+id+'-windows'),usageCountdowns))hasDaily=true;
   $('usage-'+id+'-reset').textContent=usageResetText(provider);
   if(id==='claude'){
    $('usage-manual').hidden=!provider.manual;$('usage-setup').hidden=!provider.linked;
    $('usage-claude-reset-at').hidden=!provider.resetAt;
    if(provider.resetAt)$('usage-claude-reset-at').textContent=usageTime.format(provider.resetAt*1000)+' 기록 · 한국 시각';
    if(!provider.manual){$('usage-manual').open=false;$('usage-reset-input').value='';}
    if(!provider.linked){usageSetup=null;$('usage-setup-details').hidden=true;}
   }
  }
  $('usage-no-daily').hidden=hasDaily;
  updateUsageCountdowns();
  renderUsagePopup();
 }
 function renderUsageSetup(){
  if(!usageSetup)return;
  const shell=$('usage-shell').value;
  $('usage-setup-config').value=JSON.stringify(JSON.parse(usageSetup[shell]),null,2);
  $('usage-setup-command').value=usageSetup[shell+'Command']+' --quiet';
  $('usage-setup-details').hidden=false;
 }
 const calendarSources={google:'Google',work:'Work-cycle'};
 const calendarFilters={google:true,work:true};
 const koreanDate=new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Seoul',year:'numeric',month:'2-digit',day:'2-digit'});
 const calendarDay=(year,month,day)=>new Date(Date.UTC(year,month,day)).toISOString().slice(0,10);
 const activeMonth=()=>monthCursor.toISOString().slice(0,7);
 let calendarState=null,selectedDate,widgetPolling=false,weatherStarted=false;
 function calendarRows(){
  const byDay=new Map();
  for(const row of calendarState?.payload?.events??[]){
   const sources=row.sources.filter(source=>calendarFilters[source]);
   if(!sources.length)continue;
   if(!byDay.has(row.date))byDay.set(row.date,[]);
   byDay.get(row.date).push({...row,sources});
  }
  return byDay;
 }
 function agenda(rows){
  const [,month,day]=selectedDate.split('-').map(Number);
  $('calendar-agenda-title').textContent=month+'월 '+day+'일 일정';
  const notices=[];
  if(calendarState?.status)notices.push(calendarState.status);
  const data=calendarState?.payload;
  if(data){
   if(calendarFilters.work && data.workStatus!=='ok')notices.push('Work-cycle 일정을 불러오지 못했습니다.');
   if(calendarFilters.google && data.googleStatus==='not_connected')notices.push('Work-cycle 개인 스케줄에서 Google Calendar를 연결하세요.');
   if(calendarFilters.google && data.googleStatus==='reconnect_required')notices.push('Work-cycle에서 Google Calendar를 다시 연결하세요.');
   if(calendarFilters.google && !['ok','not_connected','reconnect_required'].includes(data.googleStatus))notices.push('Google Calendar 일정을 불러오지 못했습니다.');
   if(!calendarFilters.google && !calendarFilters.work)notices.push('표시할 출처를 선택하세요.');
   else if(!rows.length && !notices.length)notices.push('예정된 일정 없음');
   }else if(calendarState?.supported && !calendarState.connected && !calendarState.status)notices.push('Work-cycle에서 코드를 발급한 뒤 여기에 붙여넣으세요.');
  $('calendar-status').textContent=notices.join(' · ');
  $('calendar-status').hidden=!notices.length;
  const list=$('calendar-agenda');
  list.replaceChildren(...rows.map(row=>{
   const item=node('li');
   item.append(node('time',row.time),node('span',row.title),node('small',row.sources.map(source=>calendarSources[source]).join(' · ')));
   return item;
  }));
  if(rows.length>3)list.tabIndex=0;else list.removeAttribute('tabindex');
 }
 function calendar(focusDate){
  const year=monthCursor.getUTCFullYear(),month=monthCursor.getUTCMonth(),days=$('calendar-days'),today=koreanDate.format(new Date());
  const offset=monthCursor.getUTCDay(),total=new Date(Date.UTC(year,month+1,0)).getUTCDate(),rows=calendarRows();
  $('calendar-month').textContent=year+'년 '+(month+1)+'월';days.replaceChildren();
  $('calendar-prev').disabled=year<=1900 && month===0;
  $('calendar-next').disabled=year>=9998 && month===11;
  for(let i=0;i<offset;i++){const blank=node('span','','calendar-empty');blank.setAttribute('aria-hidden','true');days.append(blank);}
  for(let i=1;i<=total;i++){
   const date=calendarDay(year,month,i),events=rows.get(date)??[];
   const el=button(String(i),()=>{
    selectedDate=date;
    calendar(date);
   });
   el.dataset.date=date;
   el.setAttribute('aria-label',(month+1)+'월 '+i+'일'+(events.length?', 일정 '+events.length+'개':''));
   el.setAttribute('aria-pressed',String(date===selectedDate));
   if(date===today)el.setAttribute('aria-current','date');
   const dots=node('span','','calendar-dots');
   dots.setAttribute('aria-hidden','true');
   for(const source of new Set(events.flatMap(row=>row.sources)))dots.append(node('i','','calendar-dot '+source));
   el.append(dots);
   days.append(el);
  }
  const focus=focusDate && days.querySelector('[data-date="'+focusDate+'"]');
  if(focus)focus.focus();
  agenda(rows.get(selectedDate)??[]);
 }
 function loadCalendar(){
  if(!widgetPolling)return;
  const month=activeMonth();
  const payload=calendarState.payload?.month===month?calendarState.payload:null;
  calendarState={...calendarState,payload,status:calendarState.supported && calendarState.connected?'일정을 불러오는 중입니다.':calendarState.status};
  calendar(document.activeElement?.dataset.date);
  widget('calendar-month',month);
 }
 function openMonth(date){
  selectedDate=date;
  monthCursor=new Date(date.slice(0,7)+'-01T00:00:00Z');
  calendar();
  loadCalendar();
 }
 function renderCalendarState(data){
  if(data.month && data.month!==activeMonth()){
   if(widgetPolling)return;
   data={...data,payload:null,busy:false,status:null};
  }
  calendarState=data;
  $('calendar-preview').hidden=false;
  $('calendar-work-site').hidden=false;
  $('calendar-work-site').textContent=data.supported?'Work-cycle 열기':'업무 사이트 열기';
  $('calendar-connect-actions').hidden=!data.supported;
  $('calendar-connect').disabled=data.busy;
  $('calendar-disconnect').hidden=!data.connected;
  $('calendar-reload').hidden=!data.connected;
  $('calendar-reload').disabled=data.busy;
  $('calendar-filter-google').hidden=!data.connected;
  $('calendar-filter-work').hidden=!data.connected;
  calendar(document.activeElement?.dataset.date);
  if(!widgetPolling){widgetPolling=true;loadCalendar();}
 }
 function clock(){
  const now=new Date(),key=koreanDate.format(now);
  $('widget-clock').textContent=now.toLocaleTimeString('ko-KR',{hour12:false});
  if(todayKey!==key){todayKey=key;$('widget-date').textContent=now.toLocaleDateString('ko-KR',{weekday:'long',month:'long',day:'numeric'});calendar();}
  updateUsageCountdowns();
 }
 function setupWidgets(){
  selectedDate=koreanDate.format(new Date());monthCursor=new Date(selectedDate.slice(0,7)+'-01T00:00:00Z');
  $('calendar-prev').onclick=()=>openMonth(calendarDay(monthCursor.getUTCFullYear(),monthCursor.getUTCMonth()-1,1));
  $('calendar-next').onclick=()=>openMonth(calendarDay(monthCursor.getUTCFullYear(),monthCursor.getUTCMonth()+1,1));
  $('calendar-today').onclick=()=>openMonth(koreanDate.format(new Date()));
  $('calendar-reload').onclick=loadCalendar;
  for(const [control,action] of [
   ['calendar-open','web-calendar'],['calendar-work-site','calendar-work-site'],['calendar-code-page','calendar-code-page'],
   ['calendar-connect','calendar-connect'],['calendar-disconnect','calendar-disconnect']
  ])$(control).onclick=()=>widget(action);
  for(const source of Object.keys(calendarSources)){
   const filter=$('calendar-filter-'+source);
   filter.onclick=()=>{
    calendarFilters[source]=!calendarFilters[source];
    filter.setAttribute('aria-pressed',String(calendarFilters[source]));
    calendar();
   };
  }
  $('weather-city').onchange=e=>widget('city',e.target.value);
  $('weather-refresh').onclick=()=>widget('weather');$('weather-source').onclick=()=>widget('weather-source');
  for(const [id,label] of [
   ['dock-gpt','GPT'],['codex-root','Codex'],['dock-claude','Claude Code'],['web-github','GitHub'],['folder-explorer','탐색기'],
   ['web-drive','Google Drive'],['folder-work','작업 폴더'],['tool-manager','작업 관리자'],['tool-settings','Windows 설정']
  ])$('widget-dock').append(button(label,()=>widget(id)));
  for(const b of document.querySelectorAll('[data-widget]'))b.onclick=()=>widget(b.dataset.widget);
  for(const b of document.querySelectorAll('[data-usage-popup]'))b.onclick=()=>openUsagePopup(b.dataset.usagePopup);
  for(const id of Object.keys(usageNames))$('usage-tab-'+id).onclick=()=>openUsagePopup(id);
  for(const tab of usageTabs){
   const button=$('usage-tab-'+tab);
   button.onclick=()=>selectUsageTab(tab);
   button.onkeydown=event=>{
    let next;
    if(event.key==='Home')next='overview';
    if(event.key==='End')next='analysis';
    if(event.key==='ArrowLeft'||event.key==='ArrowRight')next=usageTabs.find(name=>name!==tab);
    if(!next)return;
    event.preventDefault();selectUsageTab(next);$('usage-tab-'+next).focus();
   };
  }
  for(const period of [7,30])$('usage-period-'+period).onclick=()=>{usagePeriod=period;renderUsageAnalysis();};
  $('usage-dialog-close').onclick=()=>$('usage-dialog').close();
  $('usage-dialog').addEventListener('close',()=>{usagePopup=null;usagePopupCountdowns=[];});
  $('usage-dialog-refresh').onclick=()=>widget('usage-refresh');
  $('usage-dialog-accounts').onclick=()=>{$('usage-dialog').close();widget('usage-accounts');};
  $('usage-dialog-web').onclick=()=>{if(usagePopup)widget('usage-'+usagePopup);};
  $('usage-shell').onchange=renderUsageSetup;
  $('usage-save').onclick=()=>{
   const input=$('usage-reset-input');
   if(!input.value){input.focus();return;}
   if(input.reportValidity())widget('usage-claude-save',input.value);
  };
  widgetActive=!window.chrome?.webview?.__androidShim;
  nextWidgetRefresh=Date.now()+widgetRefreshMs;
  clock();updateClock();
  document.addEventListener('visibilitychange',updateClock);
  window.addEventListener('pagehide',stopClock);
  window.addEventListener('pageshow',updateClock);
 }
 const widgetRefreshMs=5*60*1000;
 let widgetActive=false,widgetsReady=false,nextWidgetRefresh;
 function stopClock(){clearInterval(clockInterval);clockInterval=null;}
 function updateWidgets(){
  clock();
  const now=Date.now();
  if(now<nextWidgetRefresh)return;
  nextWidgetRefresh=now+widgetRefreshMs;
  if(weatherStarted)widget('weather-auto');
  if(calendarState?.connected && !calendarState.busy)loadCalendar();
 }
 function updateClock(){
  stopClock();
  if(widgetsReady&&widgetActive&&!document.hidden){updateWidgets();clockInterval=setInterval(updateWidgets,1000);}
 }
 function renderWidgets(data){
  options($('weather-city'),[['','지역 선택'],...data.cities.map(city=>typeof city==='string'?[city,city]:[city.id,city.label])],data.city);
  $('weather-city').disabled=data.cityLabel===undefined && data.busy;
  $('weather-refresh').disabled=data.busy||!data.city;
  $('weather-refresh').textContent=data.busy?'조회 중':data.failed?'다시 시도':'새로고침';
  $('weather-status').textContent=[data.status,data.updated].filter(Boolean).join(' · ');
  $('weather-current').hidden=!data.weather;
  if(data.weather)$('weather-current').textContent=(data.cityLabel??data.city)+' '+data.weather.temperature+' · '+data.weather.description;
  const days=$('weather-days');days.replaceChildren();
  for(const day of data.days??[]){
   const el=node('div','','weather-day');el.append(node('small',day.date),node('b',day.description),node('span',day.high+' / '+day.low));days.append(el);
  }
  if(!weatherStarted && data.cityLabel!==undefined){weatherStarted=true;widget('weather-auto');}
 }
 window.developerView={
  setup(panel,send){publish=send;if(panel==='dev')setupConsole();else {widgetsReady=true;setupWidgets();}},
  receive(data){
   if(data.kind==='visibility'&&widgetsReady){widgetActive=data.visible===true;updateClock();}
   if(data.kind==='developer-state')renderState(data);
   if(data.kind==='developer-result')renderResult(data);
   if(data.kind==='developer-quick'){
    if(data.id==='ai-accounts')$('dev-ai').click();else quick(data.id);
   }
   if(data.kind==='widget-state')renderWidgets(data);
   if(data.kind==='ai-usage-state')renderUsage(data);
   if(data.kind==='ai-usage-setup'){usageSetup=data;renderUsageSetup();$('usage-shell').focus();}
   if(data.kind==='calendar-state')renderCalendarState(data);
   if(data.kind==='ai-account-state')renderAccounts(data);
   if(data.kind==='model-comparison')renderModels(data);
  }
 };
})();
