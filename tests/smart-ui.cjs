const fs=require('fs'),vm=require('vm'),assert=require('assert'),path=require('path');
function node(tag='div') {
  return {tag,children:[],attributes:{},classList:{toggle(){}},textContent:'',append(...items){this.children.push(...items);},replaceChildren(...items){this.children=items;},setAttribute(k,v){this.attributes[k]=v;}};
}
const ids=Object.fromEntries(['smart-settings','smart-status','smart-updated','smart-error','smart-rooms','smart-cards','smart-details'].map(id=>[id,node()]));
const sent=[];
const context=vm.createContext({window:{},localStorage:{getItem(){return '';},setItem(){}},document:{createElement:node},$:id=>ids[id],send:(type,detail)=>sent.push({type,...detail}),press(){}});
vm.runInContext(fs.readFileSync(path.join(__dirname,'../ui/smart-home.js'),'utf8'),context);
const room={id:'bedroom',name:'침실',window:{state:'unknown',available:false},start:false,pause:false,home:false,roomClean:false,classic:false,pop:false,stopMusic:false};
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
state.connected=true;room.start=true;room.classic=true;room.window={state:'off',available:true};
state.archive.jobs=[{id:'job',roomId:'bedroom',day:'2026-11-23',count:30,state:'review',detail:'Studio 확인 필요',extra:2}];
context.window.smartHomeView.render(state);
assert(!button('시작').disabled);button('클래식 ▶').onclick();
assert.deepEqual(sent.at(-1),{type:'smart',action:'classic',roomId:'bedroom',itemId:null});
assert(text(ids['smart-details']).includes('창문 · 닫힘'));
assert.equal(context.window.smartHomeView.windowStatus(room.window),'닫힘');
assert(button('업로드 결과 확인'));assert(button('늦게 온 원본만 추가 편집'));
state.busy=true;context.window.smartHomeView.render(state);
assert(button('시작').disabled&&ids['smart-settings'].disabled);
state.busy=false;
state.videoMode='clips10';
state.archive.items=[
  {name:'여행.mp4',roomId:'bedroom',day:'2026-11-23',dateConfirmed:true,image:false,bytes:100},
  {name:'사진.jpg',roomId:'bedroom',day:'2026-11-24',dateConfirmed:true,image:true,bytes:100}
];
state.archive.photoCounts=[{roomId:'bedroom',day:'2026-11-25',count:2,longestGapSeconds:6}];
state.archive.jobs[0].mode='clips10';
context.window.smartHomeView.render(state);
const dates=all(ids['smart-cards']).find(item=>item.tag==='select');
assert.deepEqual(dates.children.map(option=>option.value),['2026-11-23']);
dates.value='2026-11-23';
button('10분 타임랩스 만들기').onclick();
assert.deepEqual(sent.at(-1),{type:'smart',action:'prepare',roomId:'bedroom',itemId:'2026-11-23'});
assert(text(ids['smart-cards']).includes('타임랩스 10분'));
console.log('PASS smart-home UI: room controls, upload review, and ten-minute clip selection');
