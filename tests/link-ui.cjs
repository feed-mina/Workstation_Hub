// 기기 직접 연결 · 원격 명령(ui/link.js)을 PC 화면과 휴대폰 화면 두 개로 띄워, 가짜 연결 위에서 끝까지 주고받아 봅니다.
// 확인하는 것: 코드 검사, 양쪽 확인 번호 일치, 허용 전 명령 차단, 허용 목록 밖 명령 차단, 잘못된 글자 무시, 연결 종료 시 허용 해제 통지.
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const source=fs.readFileSync(path.join(__dirname,'../ui/link.js'),'utf8');
const plain=value=>JSON.parse(JSON.stringify(value));
const flush=async(times=6)=>{for(let i=0;i<times;i++)await new Promise(resolve=>setImmediate(resolve));};

class Element {
 constructor(tag='div'){this.tag=tag;this.children=[];this.dataset={};this.attributes={};this.value='';this.textContent='';this.hidden=false;this.disabled=false;this.open=false;}
 append(...children){this.children.push(...children);}
 replaceChildren(...children){this.children=children;}
 setAttribute(key,value){this.attributes[key]=value;}
 focus(){} select(){}
 showModal(){this.open=true;} close(){this.open=false;}
}
class Target {
 constructor(){this.handlers={};}
 addEventListener(name,handler){(this.handlers[name]=this.handlers[name]||[]).push(handler);}
 removeEventListener(name,handler){this.handlers[name]=(this.handlers[name]||[]).filter(item=>item!==handler);}
 emit(name,event={}){for(const handler of [...(this.handlers[name]||[])])handler(event);}
}
// 두 화면을 잇는 가짜 WebRTC. SDP 안의 표식으로 상대를 찾고, 응답이 적용되는 순간 통로를 엽니다.
function network(){
 const peers=new Map(),all=[];let count=0;
 class Channel extends Target {
  constructor(label){super();this.label=label;this.readyState='connecting';this.bufferedAmount=0;this.other=null;this.sent=[];}
  send(text){if(this.readyState!=='open')throw new Error('closed');this.sent.push(text);const other=this.other;setImmediate(()=>{if(other.readyState==='open')other.emit('message',{data:text});});}
  close(){if(this.readyState==='closed')return;this.readyState='closed';const other=this.other;if(other&&other.readyState!=='closed'){other.readyState='closed';setImmediate(()=>other.emit('close'));}}
 }
 class Peer extends Target {
  constructor(config){super();assert.deepEqual(plain(config),{iceServers:[]},'no helper servers: same-network host addresses only');
   all.push(this);this.token='peer'+(++count);this.iceGatheringState='new';this.connectionState='new';this.localDescription=null;this.remoteDescription=null;this.channel=null;peers.set(this.token,this);
   this.print=Array.from({length:32},(_,i)=>((count*37+i*11)%256).toString(16).padStart(2,'0').toUpperCase()).join(':');}
  sdp(){return ['v=0','a=x-token:'+this.token,'a=fingerprint:sha-256 '+this.print,'a=candidate:1 1 udp 2122260223 192.168.0.'+(10+count)+' 50000 typ host',''].join('\r\n');}
  createDataChannel(label){this.channel=new Channel(label);return this.channel;}
  async createOffer(){return {type:'offer',sdp:this.sdp()};}
  async createAnswer(){return {type:'answer',sdp:this.sdp()};}
  async setLocalDescription(description){this.localDescription=description;setImmediate(()=>{this.iceGatheringState='complete';this.emit('icegatheringstatechange');});}
  async setRemoteDescription(description){
   if(description.type!=='answer'){this.remoteDescription=description;return;}
   const other=peers.get(/a=x-token:(\S+)/.exec(description.sdp)[1]);
   const mine=this.channel,theirs=new Channel(mine.label);mine.other=theirs;theirs.other=mine;other.channel=theirs;
   await new Promise(resolve=>setImmediate(()=>{
    other.emit('datachannel',{channel:theirs});
    for(const peer of [this,other]){peer.connectionState='connected';}
    mine.readyState=theirs.readyState='open';mine.emit('open');theirs.emit('open');
    // 실제 브라우저처럼 통로가 열린 뒤에 답변 SDP 속성이 공개될 수 있습니다.
    this.remoteDescription=description;
    this.emit('connectionstatechange');other.emit('connectionstatechange');
    resolve();
   }));
  }
  async getStats(){return new Map();}
  close(){this.connectionState='closed';if(this.channel)this.channel.close();}
 }
 Peer.all=all;
 return Peer;
}
function screen(Peer,remote,timers={setTimeout,clearTimeout}){
 const elements=new Map(),posted=[];
 const get=id=>{if(!elements.has(id))elements.set(id,new Element());return elements.get(id);};
 const window={RTCPeerConnection:Peer,addEventListener(){}};
 const context=vm.createContext({window,document:{getElementById:get,createElement:tag=>new Element(tag)},RTCPeerConnection:Peer,crypto:globalThis.crypto,TextEncoder,TextDecoder,btoa,atob,AbortController,...timers,console});
 vm.runInContext(source,context);
 window.deviceLink.setup((type,detail={})=>posted.push({type,...detail}));
 window.deviceLink.paint({remote});
 return {get,posted,link:window.deviceLink,click:id=>get(id).onclick(),last:type=>posted.filter(item=>item.type===type).at(-1)};
}
const pcRemote={name:'DESK-PC',commands:[{id:'pc_lock',label:'PC 잠금'},{id:'volume_mute',label:'볼륨 음소거'}]};
const phoneRemote={name:'Pixel 9',commands:[]};
async function connect(Peer,first,second){
 first.click('link-offer');await flush();
 const invite=first.get('link-out').value;if(!invite.startsWith('WSH1.'))console.error('feedback:',first.get('link-feedback').textContent,'status:',first.get('link-status').textContent);assert.ok(invite.startsWith('WSH1.'),'the starting device shows an invite code');
 second.click('link-join');second.get('link-in').value=invite;second.click('link-apply');await flush();
 const answer=second.get('link-out').value;assert.ok(answer.startsWith('WSH1.')&&answer!==invite,'the joining device shows an answer code');
 first.get('link-in').value=answer;first.click('link-apply');await flush(12);
 const hasNumbers=()=>first.get('link-verify').textContent&&second.get('link-verify').textContent;
 const deadline=Date.now()+1000;
 while(!hasNumbers()&&Date.now()<deadline)await new Promise(resolve=>setTimeout(resolve,5));
 assert.ok(hasNumbers(),'both devices have finished computing their verification numbers');
 return {invite,answer};
}

(async()=>{
 // ── 검사 함수 ────────────────────────────────────────────────────────────
 {
  const {link}=screen(network(),pcRemote),core=link.core;
  const good={type:'offer',sdp:'v=0\r\na=candidate:1 1 udp 1 192.168.0.5 5000 typ host\r\n'};
  const id='0123456789abcdef0123456789abcdef',code=core.encodeCode(id,good);
  assert.deepEqual(plain(core.decodeCode('  '+code+'\n','offer')),{id,type:'offer',sdp:good.sdp});
  assert.throws(()=>core.decodeCode(code,'answer'),/응답 코드/);
  assert.throws(()=>core.decodeCode(code.slice(0,-6),'offer'),/처음부터 끝까지/);
  assert.throws(()=>core.decodeCode('hello','offer'),/처음부터 끝까지/);
  assert.throws(()=>core.encodeCode(id,{type:'offer',sdp:'v=0\r\n'}),/직접 연결 주소가 없습니다/);
  assert.throws(()=>core.encodeCode(id,{type:'offer',sdp:good.sdp+'a=candidate:2 1 udp 1 203.0.113.9 5000 typ srflx raddr 0.0.0.0 rport 0\r\n'}),/같은 네트워크/);
  assert.throws(()=>core.encodeCode(id,{type:'offer',sdp:good.sdp+'a=x:'+'A'.repeat(core.MAX_CODE)}),/너무 깁니다/);
  const bad=code=>assert.throws(()=>core.decodeCode(core.PREFIX+Buffer.from(JSON.stringify(code)).toString('base64'),'offer'),/처음부터 끝까지/);
  bad({id:'short',type:'offer',sdp:good.sdp});bad({id,type:'offer'});bad({id,type:'pranswer',sdp:good.sdp});bad([id]);
  const frame=value=>core.parseFrame(typeof value==='string'?value:JSON.stringify(value));
  assert.deepEqual(plain(frame({t:'cmd',id:'pc_lock',n:3,extra:'ignored'})),{t:'cmd',id:'pc_lock',n:3});
  assert.deepEqual(plain(frame({t:'bye',extra:1})),{t:'bye'});
  assert.deepEqual(plain(frame({t:'hello',v:1,name:' Pixel\u0000 9 ',can:['pc_lock','pc_lock']})),{t:'hello',name:'Pixel 9',can:['pc_lock']});
  for(const value of ['','not json','[]','null','"cmd"',{t:'cmd',id:'PC_LOCK',n:1},{t:'cmd',id:'pc_lock;calc',n:1},{t:'cmd',id:'pc_lock',n:0},{t:'cmd',id:'pc_lock',n:1.5},{t:'cmd',id:'pc_lock',n:'1'},
   {t:'macro',id:'pc_lock'},{type:'macro',id:'pc_lock'},{t:'hello',v:2,name:'x',can:[]},{t:'hello',v:1,name:'x',can:'pc_lock'},{t:'hello',v:1,name:'x',can:Array(9).fill('a')},
   {t:'grant',ok:'yes'},{t:'done',n:1,ok:true,text:'x'.repeat(161)},{t:'done',n:1,ok:true},{t:'cmd',id:'pc_lock',n:1,pad:'x'.repeat(core.MAX_FRAME)}])
   assert.equal(frame(value),null,'rejected frame: '+JSON.stringify(value).slice(0,60));
  assert.equal(await core.verifyNumber(id,'AA','BB'),await core.verifyNumber(id,'BB','AA'),'both devices derive the same number regardless of role');
  assert.notEqual(await core.verifyNumber(id,'AA','BB'),await core.verifyNumber(id,'AA','BC'),'a swapped certificate changes the number');
  assert.match(await core.verifyNumber(id,'AA','BB'),/^\d{6}$/);assert.equal(await core.verifyNumber(id,'AA',null),null);
  console.log('PASS link codes and frames: same-network host addresses only, role and session checks, strict frame shapes, symmetric verification number');
 }

 // ── PC(받는 쪽)와 휴대폰(조종하는 쪽) ───────────────────────────────────
 {
  const Peer=network(),pc=screen(Peer,pcRemote),phone=screen(Peer,phoneRemote);
  const {invite}=await connect(Peer,pc,phone);
  const session=pc.last('link-open').session;
  assert.match(session,/^[0-9a-f]{32}$/);assert.equal(phone.last('link-open').session,session);
  assert.equal(pc.get('link-status').textContent,'직접 연결됨');assert.equal(phone.get('link-status').textContent,'직접 연결됨');
  assert.match(pc.get('link-verify').textContent,/^\d{3} \d{3}$/);assert.equal(pc.get('link-verify').textContent,phone.get('link-verify').textContent,'both screens show the same verification number');
  assert.equal(pc.get('link-out').value,'','codes are cleared once connected');
  assert.match(pc.get('link-diag-code').textContent,/적용 완료/);
  assert.match(phone.get('link-diag-transport').textContent,/기기 정보 수신/);
  assert.match(phone.get('link-diag-verify').textContent,/6자리 비교/);
  assert.equal(phone.get('link-peer').textContent,'DESK-PC 연결됨');assert.equal(pc.get('link-peer').textContent,'Pixel 9 연결됨');
  assert.equal(phone.get('link-ask').hidden,false,'the phone can ask a PC that offers commands');
  assert.equal(pc.get('link-ask').hidden,true,'the PC cannot ask a phone that offers none');
  assert.equal(phone.get('link-remote').hidden,true,'no remote keys before the PC allows');
  assert.equal(phone.get('link-dialog-remote-keys').hidden,true);

  // 허용 전에 온 명령: 본체로 넘기지 않고 거절합니다.
  // PC 쪽 통로에 글자를 직접 넣어 "변조된 상대"를 흉내 냅니다. 돌려준 값은 그 글자 때문에 PC 본체로 넘어간 요청입니다.
  const pcSide=Peer.all[0].channel;
  const raw=text=>{const before=pc.posted.length;pcSide.emit('message',{data:text});return pc.posted.slice(before);};
  assert.deepEqual(raw(JSON.stringify({t:'cmd',id:'pc_lock',n:1})),[],'a command before approval never reaches the hub');
  await flush();
  assert.match(JSON.parse(pcSide.sent.at(-1)).text,/허용되지 않은/);

  // 허용 요청 → PC 본체에 확인 번호와 함께 한 번만 전달됩니다.
  phone.click('link-ask');await flush();
  const ask=pc.last('link-ask');
  assert.deepEqual(plain(ask),{type:'link-ask',session,code:pc.get('link-verify').textContent.replace(' ',''),name:'Pixel 9'});
  assert.equal(phone.get('link-ask').disabled,true);
  assert.match(pc.get('link-diag-permission').textContent,/허용 창에서 선택 대기/);
  pcSide.emit('message',{data:JSON.stringify({t:'ask'})});await flush();
  assert.equal(pc.posted.filter(item=>item.type==='link-ask').length,1,'a second ask in the same connection does not raise another prompt');
  pc.link.receive({kind:'link-grant',session:'f'.repeat(32),ok:true});await flush();
  assert.equal(phone.get('link-remote').hidden,true,'a grant for another connection is ignored');
  pc.link.receive({kind:'link-grant',session,ok:true});await flush();
  assert.equal(phone.get('link-remote').hidden,false,'remote keys appear after the PC user allows');
  assert.match(pc.get('link-diag-permission').textContent,/이 PC에서 허용함/);
  assert.match(phone.get('link-diag-permission').textContent,/상대 PC가 허용함/);
  assert.equal(phone.get('link-dialog-remote-keys').hidden,false);
  assert.equal(phone.get('link-ask').hidden,true);
  const keys=phone.get('link-remote-keys').children;
  assert.deepEqual(plain(keys.map(key=>[key.dataset.remote,key.textContent])),[['pc_lock','PC 잠금'],['volume_mute','PC 볼륨 음소거']],'key names come from the phone, not from the peer');

  // 명령 → PC 본체 → 결과 → 휴대폰.
  keys[0].onclick();await flush();
  const request=pc.last('link-command');
  assert.deepEqual(plain(request),{type:'link-command',session,id:'pc_lock',n:request.n});
  assert.equal(pc.posted.some(item=>item.type==='macro'),false,'peer requests never use the ordinary macro route');
  assert.equal(phone.get('link-remote-keys').children[0].disabled,true,'keys wait for the answer');
  assert.match(pc.get('link-diag-command').textContent,/PC에서 처리 중/);
  assert.match(phone.get('link-diag-command').textContent,/PC 응답 대기/);
  pcSide.emit('message',{data:JSON.stringify({t:'cmd',id:'volume_mute',n:99})});await flush();
  assert.equal(pc.posted.filter(item=>item.type==='link-command').length,1,'one command at a time');
  pc.link.receive({kind:'link-result',session,n:request.n,ok:true,text:'PC 잠금 · 요청됨'});await flush();
  assert.equal(phone.get('link-remote-status').textContent,'PC 잠금 · 요청됨');
  assert.match(pc.get('link-diag-command').textContent,/성공 · 결과 전송/);
  assert.match(phone.get('link-diag-command').textContent,/성공 · PC 잠금 · 요청됨/);
  assert.deepEqual(plain(phone.last('link-sent')),{type:'link-sent',id:'pc_lock'});
  assert.equal(phone.get('link-remote-keys').children[0].disabled,false);

  // 허용 목록 밖·모양이 틀린 요청은 허용 뒤에도 본체로 가지 않습니다.
  for(const text of [JSON.stringify({t:'cmd',id:'vscode',n:5}),JSON.stringify({t:'cmd',id:'terminal',n:6}),JSON.stringify({type:'macro',id:'pc_lock'}),JSON.stringify({t:'cmd',id:'pc_lock'}),'{"t":"cmd"','x'.repeat(600)])
   assert.deepEqual(raw(text),[],'not forwarded: '+text.slice(0,40));
  await flush();

  // 연결 확인(왕복).
  phone.click('link-ping');await flush();
  assert.match(phone.get('link-feedback').textContent,/ms 만에 응답/);
  assert.match(phone.get('link-diag-ping').textContent,/응답 받음/);

  // 끊으면 양쪽 본체에 종료가 전해지고, 이전 초대 코드는 다시 쓸 수 없습니다.
  phone.click('link-reset');await flush();
  assert.deepEqual(plain(phone.last('link-close')),{type:'link-close',session});
  assert.deepEqual(plain(pc.last('link-close')),{type:'link-close',session});
  assert.equal(pc.get('link-status').textContent,'연결 종료');
  assert.equal(pc.get('link-verify').textContent,'');
  assert.match(pc.get('link-diag-permission').textContent,/권한 해제/);
  assert.equal(phone.get('link-remote').hidden,true);
  const before=pc.posted.length;pc.link.receive({kind:'link-grant',session,ok:true});pc.link.receive({kind:'link-result',session,n:1,ok:true,text:'late'});
  assert.equal(pc.posted.length,before,'answers for a closed connection are dropped');
  pc.click('link-offer');await flush();
  assert.notEqual(pc.get('link-out').value,invite,'every start makes a new invite');
  phone.click('link-join');phone.get('link-in').value=pc.get('link-out').value;phone.click('link-apply');await flush();
  const stale=phone.get('link-out').value;
  pc.click('link-reset');pc.click('link-offer');await flush();
  pc.get('link-in').value=stale;pc.click('link-apply');await flush();
  assert.equal(pc.get('link-feedback').textContent,'이번 초대에 대한 응답 코드를 사용하세요.');
  assert.match(pc.get('link-next').textContent,/지금 화면의 초대 코드/);
  console.log('PASS link remote control: matching verification numbers, no command before approval, one prompt per connection, allow-list and shape guard, result round trip, close notice, stale answer rejected');
 }

 // ── 거절한 경우와 휴대폰끼리 ─────────────────────────────────────────────
 {
  const Peer=network(),pc=screen(Peer,pcRemote),phone=screen(Peer,phoneRemote);
  await connect(Peer,phone,pc);
  const session=pc.last('link-open').session;
  phone.click('link-ask');await flush();pc.link.receive({kind:'link-grant',session,ok:false});await flush();
  assert.equal(phone.get('link-remote').hidden,true);assert.match(phone.get('link-feedback').textContent,/허용하지 않았습니다/);
  assert.match(phone.get('link-role-note').textContent,/새로 연결하세요/);
  assert.equal(phone.get('link-ask').hidden,true,'a refused connection hides the request button');
  const asks=pc.posted.filter(item=>item.type==='link-ask').length;
  phone.click('link-ask');Peer.all[1].channel.emit('message',{data:JSON.stringify({t:'ask'})});await flush();
  assert.equal(pc.posted.filter(item=>item.type==='link-ask').length,asks,'a refused connection cannot prompt again');
 }
 {
  const Peer=network(),first=screen(Peer,phoneRemote),second=screen(Peer,{name:'Galaxy',commands:[]});
  await connect(Peer,first,second);
  assert.equal(first.get('link-ask').hidden,true);assert.equal(second.get('link-ask').hidden,true);
  assert.match(first.get('link-diag-permission').textContent,/원격 조종을 지원하지 않음/);
  console.log('PASS link refusal and phone-to-phone: refusal hides remote keys and blocks re-prompting, phones offer no commands');
 }

 // 응답이 늦거나 연결이 끊긴 경우의 안내와 새 연결에 남는 상태를 확인합니다.
 {
  const pending=new Map();
  const timers={
   setTimeout(callback,delay){const handle={};pending.set(handle,{callback,delay});return handle;},
   clearTimeout(handle){pending.delete(handle);}
  };
  const expire=delay=>{
   const match=[...pending].find(([,timer])=>timer.delay===delay);
   assert.ok(match,'expected a '+delay+'ms timer');
   pending.delete(match[0]);match[1].callback();
  };
  const Peer=network(),pc=screen(Peer,pcRemote,timers),phone=screen(Peer,phoneRemote,timers);
  await connect(Peer,pc,phone);
  const session=pc.last('link-open').session;
  phone.click('link-ask');await flush();expire(30000);
  assert.match(phone.get('link-diag-permission').textContent,/응답 지연/);
  assert.match(phone.get('link-next').textContent,/허용 창/);
  assert.equal(phone.get('link-ask').disabled,true);
  pc.link.receive({kind:'link-grant',session,ok:true});await flush();
  assert.match(phone.get('link-diag-permission').textContent,/허용함/);

  phone.get('link-dialog-remote-keys').children[1].onclick();await flush();
  const old=pc.last('link-command');expire(8000);
  assert.match(phone.get('link-diag-command').textContent,/8초 동안 응답 없음/);
  assert.match(phone.get('link-next').textContent,/실행됐는지 확인/);
  pc.link.receive({kind:'link-result',session,n:old.n,ok:true,text:'늦은 응답'});await flush();
  assert.match(phone.get('link-diag-command').textContent,/8초 동안 응답 없음/);
  phone.get('link-dialog-remote-keys').children[1].onclick();await flush();
  const current=pc.last('link-command');
  pc.link.receive({kind:'link-result',session,n:old.n,ok:true,text:'다른 요청의 응답'});await flush();
  assert.match(pc.get('link-diag-command').textContent,/PC에서 처리 중/);
  pc.link.receive({kind:'link-result',session,n:current.n,ok:false,text:'실행 실패 · 볼륨 장치 없음'});await flush();
  assert.match(phone.get('link-diag-command').textContent,/볼륨 장치 없음/);

  const pcChannel=Peer.all[0].channel;
  const send=pcChannel.send.bind(pcChannel);
  pcChannel.send=text=>{if(JSON.parse(text).t!=='pong')send(text);};
  phone.click('link-ping');await flush();expire(5000);
  assert.match(phone.get('link-diag-ping').textContent,/5초 동안 응답 없음/);
  pcChannel.send=send;
  phone.click('link-ping');await flush();
  assert.match(phone.get('link-diag-ping').textContent,/응답 받음/);

  const phonePeer=Peer.all[1];
  phonePeer.connectionState='disconnected';phonePeer.emit('connectionstatechange');
  assert.equal(phone.get('link-ping').disabled,true);
  assert.equal(phone.get('link-dialog-remote-keys').children[1].disabled,true);
  phonePeer.connectionState='connected';phonePeer.emit('connectionstatechange');
  assert.equal(phone.get('link-ping').disabled,false);
  phonePeer.connectionState='failed';phonePeer.emit('connectionstatechange');
  assert.match(phone.get('link-next').textContent,/게스트 Wi-Fi.*방화벽/);
  assert.match(phone.get('link-diag-permission').textContent,/권한 해제/);
  phone.click('link-offer');await flush();
  assert.equal(phone.get('link-diag-command').textContent,'실행 전');
  console.log('PASS link diagnostics: delayed approval, matching command replies, reply and ping timeouts, recovery, cleared permission, and retry');
 }
})().catch(error=>{console.error(error);process.exit(1);});
