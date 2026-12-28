const fs=require('fs'),vm=require('vm'),assert=require('assert'),path=require('path');
function node(tag='div') {
  return {tag,children:[],attributes:{},classList:{toggle(){}},textContent:'',append(...items){this.children.push(...items);},querySelector(){return null;},replaceChildren(...items){this.children=items;},setAttribute(k,v){this.attributes[k]=v;}};
}
const ids=Object.fromEntries(['smart-settings','smart-status','smart-updated','smart-error','smart-rooms','smart-cards','smart-details'].map(id=>[id,node()]));
const sent=[];
const storage=new Map();
const context=vm.createContext({window:{},localStorage:{getItem(key){return storage.get(key)??'';},setItem(key,value){storage.set(key,value);}},document:{createElement:node},$:id=>ids[id],send:(type,detail)=>sent.push({type,...detail}),press(){}});
vm.runInContext(fs.readFileSync(path.join(__dirname,'../ui/smart-home.js'),'utf8'),context);
const room={id:'bedroom',name:'침실',window:{state:'unknown',available:false},start:false,pause:false,home:false,roomClean:false,playMusic:false,youtubeSources:[]};
const state={status:'연결 전',rooms:[room],archive:{items:[],jobs:[],photoCounts:[]}};
function all(root){return [root,...root.children.flatMap(all)];}
function text(root){return all(root).map(item=>item.textContent).join(' ');}
function button(label){return ['smart-cards','smart-details'].flatMap(id=>all(ids[id])).find(item=>item.tag==='button'&&item.textContent===label);}
context.window.smartHomeView.render(state);
assert(button('시작').disabled);
assert.deepEqual(ids['smart-cards'].children.map(card=>card.children[0].textContent),['청소','구글 스피커 연결']);
assert.deepEqual(ids['smart-details'].children.map(card=>card.children[0].textContent),['영상 보관','집 상태']);
const html=fs.readFileSync(path.join(__dirname,'../ui/desk.html'),'utf8');
const order=['id="smart-cards"','id="open-room"','id="smart-details"','책상 스탠드','모니터 라이트바','작업실 냉방'].map(label=>html.indexOf(label));
assert(order.every((position,index)=>position>=0&&(index===0||position>order[index-1])));
assert.equal(context.window.smartHomeView.currentRoom(),room);
assert.equal(context.window.smartHomeView.windowStatus(room.window),'확인 불가');
assert(text(ids['smart-details']).includes('창문 · 확인 불가'));
assert(!text(ids['smart-details']).includes('창문 · 닫힘'));
assert(button('화면 작게 띄우기').disabled && button('소리만 듣기').disabled && button('정지').disabled);
room.playbackIssue='이 방에서 사용할 구글 스피커를 선택하세요.';
context.window.smartHomeView.render(state);
button('이 방 스피커 설정').onclick();
assert.deepEqual(sent.at(-1),{type:'smart-settings',roomId:'bedroom'});
assert(!button('볼륨 적용'));
button('유튜브 보관함 열기').onclick();
assert.deepEqual(sent.at(-1),{type:'smart',action:'youtube-library',roomId:'bedroom',itemId:null});
state.connected=true;room.start=true;room.playMusic=true;room.playbackIssue=null;room.window={state:'off',available:true};
room.speaker={id:'media_player.nest',name:'구글네스트',available:true,state:'idle',volume:45,muted:true,canSetVolume:true,canUnmute:true};
room.youtubeSources=[{id:'list',name:'유튜브 목록',video:true,audio:false},{id:'track',name:'곡',video:true,audio:true}];
state.archive.jobs=[{id:'job',roomId:'bedroom',day:'2026-11-23',count:30,state:'review',detail:'Studio 확인 필요',extra:2}];
context.window.smartHomeView.render(state);
assert(!button('시작').disabled && !button('화면 작게 띄우기').disabled && button('소리만 듣기').disabled);
assert(text(ids['smart-cards']).includes('블루투스로 연결한 뒤 Windows 출력에서 스피커를 선택'));
assert(text(ids['smart-cards']).includes('소리만 듣기에 사용할 YouTube Music'));
button('Windows 소리 출력 설정').onclick();
assert.deepEqual(sent.at(-1),{type:'smart',action:'youtube-output',roomId:'bedroom',itemId:null});
const speakerSlider=()=>all(ids['smart-cards']).find(item=>item.type==='range');
assert.equal(speakerSlider().value,'45');
assert(text(ids['smart-cards']).includes('현재 볼륨 45% · 음소거'));
speakerSlider().value='58';speakerSlider().oninput();
room.speaker.volume=46;
context.window.smartHomeView.render(state);
assert.equal(speakerSlider().value,'58');
assert(text(ids['smart-cards']).includes('현재 볼륨 46%'));
button('볼륨 적용').onclick();
assert.deepEqual(sent.at(-1),{type:'smart',action:'speaker-volume',roomId:'bedroom',itemId:'58'});
button('음소거 해제').onclick();
assert.deepEqual(sent.at(-1),{type:'smart',action:'speaker-unmute',roomId:'bedroom',itemId:null});
button('화면 작게 띄우기').onclick();
assert.deepEqual(sent.at(-1),{type:'smart',action:'youtube-video',roomId:'bedroom',itemId:'list'});
const select=all(ids['smart-cards']).find(n=>n.tag==='select');select.value='track';select.onchange();
assert(!button('소리만 듣기').disabled);
button('소리만 듣기').onclick();
assert.deepEqual(sent.at(-1),{type:'smart',action:'youtube-audio',roomId:'bedroom',itemId:'track'});
state.playback={mode:'speaker',title:'현재 곡 제목',state:'재생 중',room:'침실'};state.stopPlayback=true;
context.window.smartHomeView.render(state);
assert(text(ids['smart-cards']).includes('현재 곡 제목'));
button('정지').onclick();
assert.deepEqual(sent.at(-1),{type:'smart',action:'youtube-stop',roomId:'bedroom',itemId:null});
assert(text(ids['smart-details']).includes('창문 · 닫힘'));
assert.equal(context.window.smartHomeView.windowStatus(room.window),'닫힘');
assert(button('업로드 결과 확인'));assert(button('늦게 온 원본만 추가 편집'));
// Sound output choice: only hosts that announce it show the box (the phone app does not).
const outputSelect=()=>all(ids['smart-cards']).find(n=>n.attributes['aria-label']==='소리 나올 곳');
assert(!outputSelect());
state.playbackOutputs=true;
room.youtubeSources[1].computerAudio=true;
context.window.smartHomeView.render(state);
assert.equal(outputSelect().value,'google','a room whose speaker can play music keeps the speaker until someone chooses');
assert.deepEqual(outputSelect().children.map(option=>[option.value,option.textContent]),[['computer','컴퓨터'],['google','구글 스피커']]);
button('소리만 듣기').onclick();
assert.deepEqual(sent.at(-1),{type:'smart',action:'youtube-audio',roomId:'bedroom',itemId:'track'});
button('화면 작게 띄우기').onclick();
assert.deepEqual(sent.at(-1),{type:'smart',action:'youtube-video-google',roomId:'bedroom',itemId:'track'});
assert(text(ids['smart-cards']).includes('구글 스피커: 소리만 듣기는 이 방에 연결한 스피커로 재생합니다.'));
assert(button('Windows 소리 출력 설정'),'the existing Windows sound button stays');
assert(!storage.has('youtube-output-bedroom'),'nothing is stored until a choice is made');
outputSelect().value='computer';outputSelect().onchange();
assert.equal(storage.get('youtube-output-bedroom'),'computer');
assert.deepEqual([...storage.keys()].filter(key=>key.includes('output')),['youtube-output-bedroom'],'only the choice for this room is stored');
assert.equal(outputSelect().value,'computer');
button('소리만 듣기').onclick();
assert.deepEqual(sent.at(-1),{type:'smart',action:'youtube-audio-computer',roomId:'bedroom',itemId:'track'});
button('화면 작게 띄우기').onclick();
assert.deepEqual(sent.at(-1),{type:'smart',action:'youtube-video',roomId:'bedroom',itemId:'track'});
assert(text(ids['smart-cards']).includes('컴퓨터: 소리만 듣기는 YouTube Music을 브라우저에서 엽니다.'));
assert(!text(ids['smart-cards']).includes('구글 스피커: 소리만 듣기는'));
const sourceSelect=()=>all(ids['smart-cards']).find(n=>n.attributes['aria-label']==='연결한 영상·재생목록');
sourceSelect().value='list';sourceSelect().onchange();
assert.equal(outputSelect().value,'computer','the choice survives a redraw');
assert(button('소리만 듣기').disabled&&!button('화면 작게 띄우기').disabled,'a plain YouTube link cannot be audio-only on the computer');
assert(text(ids['smart-cards']).includes('컴퓨터에서 소리만 들으려면 YouTube Music 주소를 연결하세요.'));
state.busy=true;context.window.smartHomeView.render(state);assert(outputSelect().disabled);state.busy=false;
const savedPlayback=state.playback;
state.playback={mode:'video',title:'영상 제목',state:'재생 중',room:null,output:'Windows 소리 출력 · 구글 스피커'};
context.window.smartHomeView.render(state);
assert(text(ids['smart-cards']).includes('작은 창 · Windows 소리 출력 · 구글 스피커 · 재생 중'));
state.playback={mode:'video',title:'영상 제목',state:'재생 중',room:null};
context.window.smartHomeView.render(state);
assert(text(ids['smart-cards']).includes('작은 창 · Windows 소리 출력 · 재생 중'),'an older host without a label keeps the previous wording');
state.playback=savedPlayback;
// A room without a music-ready speaker starts on the computer, and a stored choice wins on the next start.
const office={id:'office',name:'작업실',window:null,start:false,pause:false,home:false,roomClean:false,playMusic:false,
  youtubeSources:[{id:'song',name:'곡',video:true,audio:true,computerAudio:true}]};
state.rooms=[office];context.window.smartHomeView.render(state);
assert.equal(outputSelect().value,'computer');
assert(!button('소리만 듣기').disabled,'YouTube Music can be heard on the computer without a speaker');
storage.set('youtube-output-office','google');context.window.smartHomeView.render(state);
assert.equal(outputSelect().value,'google');
assert(button('소리만 듣기').disabled,'the speaker route still needs a speaker that can play music');
storage.set('youtube-output-office','elsewhere');context.window.smartHomeView.render(state);
assert.equal(outputSelect().value,'computer','an unknown stored value is ignored');
state.rooms=[room];state.playbackOutputs=false;storage.delete('youtube-output-bedroom');storage.delete('youtube-output-office');
context.window.smartHomeView.render(state);
{const s=all(ids['smart-cards']).find(n=>n.attributes['aria-label']==='연결한 영상·재생목록');s.value='track';s.onchange();}
assert(!outputSelect());
state.busy=true;context.window.smartHomeView.render(state);
assert(button('시작').disabled&&ids['smart-settings'].disabled);
assert(speakerSlider().disabled&&button('볼륨 적용').disabled&&button('음소거 해제').disabled);
state.busy=false;
room.reservationSetup=true;context.window.smartHomeView.render(state);
assert(text(ids['smart-details']).includes('예약 재생에 쓸 구글 스피커와 음성 읽기 엔진을 고르세요.'));
assert(!button('+ 추가'));
button('예약 재생 설정').onclick();
assert.deepEqual(sent.at(-1),{type:'smart-settings',roomId:'bedroom'});
room.reservationSetup=false;context.window.smartHomeView.render(state);
assert(!text(ids['smart-details']).includes('예약 재생'));
room.speaker.volume=null;
room.speakerReservations={presetVolume:32,settingStatus:'적용 확인',workCycleReady:true,checkedAt:'12/05 11:24',canAdd:true,
  home:[{id:'codex_daily_morning_0800',title:'아침 시작',time:'08:00',status:'켜짐',enabled:true,canToggle:true,canEdit:true,last:'12/04 08:00'},
    {id:'codex_daily_break_1400',title:'잠깐 쉬기',time:'14:00',status:'꺼짐',enabled:false,canToggle:true},
    {id:'codex_daily_study_2000',title:'공부 시작',time:'20:00',status:'확인 불가',enabled:null,canToggle:false}],
  workCycle:[{title:'일본어 예약',at:'12/05 11:22',status:'sent',mode:'full'}]};
context.window.smartHomeView.render(state);
const unknownInput=all(ids['smart-cards']).find(item=>item.type==='number');
assert(unknownInput&&!unknownInput.disabled&&unknownInput.value===''&&button('볼륨 적용').disabled);
assert(text(ids['smart-cards']).includes('현재 볼륨 확인 불가'));
unknownInput.value='101';unknownInput.oninput();assert(button('볼륨 적용').disabled);
unknownInput.value='45';unknownInput.oninput();button('볼륨 적용').onclick();
assert.deepEqual(sent.at(-1),{type:'smart',action:'speaker-volume',roomId:'bedroom',itemId:'45'});
const toggleFor=label=>all(ids['smart-details']).find(item=>item.attributes['aria-label']===label);
button('+ 추가').onclick();
assert.deepEqual(sent.at(-1),{type:'smart',action:'speaker-routine-add',roomId:'bedroom',itemId:null});
toggleFor('아침 시작 예약 시간 변경').onclick();
assert.deepEqual(sent.at(-1),{type:'smart',action:'speaker-routine-time',roomId:'bedroom',itemId:'codex_daily_morning_0800'});
assert(toggleFor('공부 시작 예약 시간 변경').disabled);
toggleFor('아침 시작 예약 끄기').onclick();
assert.deepEqual(sent.at(-1),{type:'smart',action:'speaker-routine-off',roomId:'bedroom',itemId:'codex_daily_morning_0800'});
toggleFor('잠깐 쉬기 예약 켜기').onclick();
assert.deepEqual(sent.at(-1),{type:'smart',action:'speaker-routine-on',roomId:'bedroom',itemId:'codex_daily_break_1400'});
assert(toggleFor('공부 시작 예약 켜기').disabled);
room.speaker.canSetVolume=false;state.busy=true;context.window.smartHomeView.render(state);
assert(toggleFor('아침 시작 예약 끄기').disabled&&button('볼륨 적용').disabled);
state.busy=false;context.window.smartHomeView.render(state);
assert(all(ids['smart-cards']).find(item=>item.type==='number').disabled);
assert(text(ids['smart-details']).includes('예약 안내 볼륨 32%'));
assert(text(ids['smart-details']).includes('08:00 · 아침 시작'));
assert(text(ids['smart-details']).includes('스피커로 전달됨'));
assert(!text(ids['smart-details']).includes('음성 읽기 엔진을 고르세요'));
room.speakerReservations.speechChosen=false;context.window.smartHomeView.render(state);
assert(text(ids['smart-details']).includes('새 예약을 추가하려면 스마트홈 설정에서 음성 읽기 엔진을 고르세요.'));
button('Work-Cycle 예약·볼륨 설정').onclick();
assert.deepEqual(sent.at(-1),{type:'smart',action:'speaker-work-cycle',roomId:'bedroom',itemId:null});
room.speakerReservations.workCycleReady=false;
context.window.smartHomeView.render(state);
assert(text(ids['smart-details']).includes('예약을 조회할 수 없습니다'));
assert(!text(ids['smart-details']).includes('오늘 이후 예약이 없습니다'));
console.log('PASS smart-home UI: capability gating, unknown sensor, mapped room action, review, late originals, busy controls');

const playerMessages=[];
let options, activeIndex=0, stopped=false;
const idsInQueue=['ZYXwVuT9876','AbCdEfG1234'];
const player={getPlayerState:()=>stopped?0:1,getPlaylist:()=>idsInQueue,getPlaylistIndex:()=>activeIndex,
  playVideoAt(index){activeIndex=index;},getVideoUrl:()=>('https://www.youtube.com/watch?v='+idsInQueue[activeIndex])};
const tiny={window:{chrome:{webview:{postMessage:message=>playerMessages.push(message)}}}, location:{search:'?v=AbCdEfG1234&list=PLdemo12',origin:'https://minadesk.workstationhub'},
  document:{createElement:node,head:node()},URL,URLSearchParams,YT:{Player:function(_id,config){options=config;return player;}},
  setTimeout:()=>1,clearTimeout(){},setInterval:()=>2,clearInterval(){}};
const playerScript=fs.readFileSync(path.join(__dirname,'../ui/youtube/player.js'),'utf8');
vm.runInNewContext(playerScript,tiny);
tiny.window.onYouTubeIframeAPIReady();
assert.equal(options.playerVars.autoplay,1,'the small window still starts by itself for the computer');
options.events.onReady();
options.events.onStateChange();
assert.equal(activeIndex,1);
options.events.onStateChange();
assert.equal(playerMessages.at(-1).video,'AbCdEfG1234');
activeIndex=0;options.events.onStateChange();
assert.equal(playerMessages.at(-1).video,'ZYXwVuT9876');
stopped=true;options.events.onStateChange();
assert.equal(playerMessages.at(-1).state,'ended');
for(const [search,expected] of [['?v=AbCdEfG1234&autoplay=0',0],['?v=AbCdEfG1234&autoplay=2',1]]) {
  tiny.location.search=search;
  vm.runInNewContext(playerScript,tiny);
  tiny.window.onYouTubeIframeAPIReady();
  assert.equal(options.playerVars.autoplay,expected,search);
}
console.log('PASS YouTube player: linked start item, next video identity, ended state, waiting for the output choice');
state.busy=false;
state.videoMode='clips10';
state.archive.items=[
  {name:'여행.mp4',roomId:'bedroom',day:'2026-11-23',dateConfirmed:true,image:false,bytes:100},
  {name:'사진.jpg',roomId:'bedroom',day:'2026-11-24',dateConfirmed:true,image:true,bytes:100}
];
state.archive.photoCounts=[{roomId:'bedroom',day:'2026-11-25',count:2,longestGapSeconds:6}];
state.archive.jobs[0].mode='clips10';
context.window.smartHomeView.render(state);
const dates=all(ids['smart-details']).find(item=>item.tag==='select'&&item.attributes['aria-label']==='편집할 촬영 날짜');
assert.deepEqual(dates.children.map(option=>option.value),['2026-11-23']);
dates.value='2026-11-23';
button('10분 타임랩스 만들기').onclick();
assert.deepEqual(sent.at(-1),{type:'smart',action:'prepare',roomId:'bedroom',itemId:'2026-11-23'});
assert(text(ids['smart-details']).includes('타임랩스 10분'));
console.log('PASS smart-home UI: room controls, upload review, and ten-minute clip selection');
