const fs=require('fs'),vm=require('vm'),assert=require('assert'),path=require('path');
function node(tag='div') {
  return {tag,children:[],attributes:{},classList:{toggle(){}},textContent:'',append(...items){this.children.push(...items);},querySelector(){return null;},replaceChildren(...items){this.children=items;},setAttribute(k,v){this.attributes[k]=v;}};
}
const ids=Object.fromEntries(['smart-settings','smart-status','smart-updated','smart-error','smart-rooms','smart-cards','smart-details'].map(id=>[id,node()]));
const sent=[];
const context=vm.createContext({window:{},localStorage:{getItem(){return '';},setItem(){}},document:{createElement:node},$:id=>ids[id],send:(type,detail)=>sent.push({type,...detail}),press(){}});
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
state.busy=true;context.window.smartHomeView.render(state);
assert(button('시작').disabled&&ids['smart-settings'].disabled);
assert(speakerSlider().disabled&&button('볼륨 적용').disabled&&button('음소거 해제').disabled);
console.log('PASS smart-home UI: capability gating, unknown sensor, mapped room action, review, late originals, busy controls');

const playerMessages=[];
let options, activeIndex=0, stopped=false;
const idsInQueue=['ZYXwVuT9876','AbCdEfG1234'];
const player={getPlayerState:()=>stopped?0:1,getPlaylist:()=>idsInQueue,getPlaylistIndex:()=>activeIndex,
  playVideoAt(index){activeIndex=index;},getVideoUrl:()=>('https://www.youtube.com/watch?v='+idsInQueue[activeIndex])};
const tiny={window:{chrome:{webview:{postMessage:message=>playerMessages.push(message)}}}, location:{search:'?v=AbCdEfG1234&list=PLdemo12',origin:'https://minadesk.workstationhub'},
  document:{createElement:node,head:node()},URL,URLSearchParams,YT:{Player:function(_id,config){options=config;return player;}},
  setTimeout:()=>1,clearTimeout(){},setInterval:()=>2,clearInterval(){}};
vm.runInNewContext(fs.readFileSync(path.join(__dirname,'../ui/youtube/player.js'),'utf8'),tiny);
tiny.window.onYouTubeIframeAPIReady();
options.events.onReady();
options.events.onStateChange();
assert.equal(activeIndex,1);
options.events.onStateChange();
assert.equal(playerMessages.at(-1).video,'AbCdEfG1234');
activeIndex=0;options.events.onStateChange();
assert.equal(playerMessages.at(-1).video,'ZYXwVuT9876');
stopped=true;options.events.onStateChange();
assert.equal(playerMessages.at(-1).state,'ended');
console.log('PASS YouTube player: linked start item, next video identity, ended state');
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
