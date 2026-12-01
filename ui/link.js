'use strict';
// 기기 직접 연결 · 원격 명령 (매크로 화면 전용).
// - 연결: docs/direct-connect 프로토타입과 같은 방식. 초대 코드와 응답 코드를 사람이 옮기고, 같은 네트워크의 host 주소만 씁니다.
// - 원격 명령: 상대 기기가 보낸 글자는 "자료"입니다. 여기서 모양·종류를 검사한 요청만 허브 본체로 넘기고,
//   허브 본체가 허용 목록과 사용자의 허용 여부를 다시 확인합니다. 받은 글자를 기존 매크로 통로(send('macro'))에 그대로 넘기지 않습니다.
(()=>{
 const $=id=>document.getElementById(id);
 const PREFIX='WSH1.',MAX_CODE=8000,MAX_FRAME=500,CHANNEL='hub-link',VERSION=1;
 const SESSION=/^[0-9a-f]{32}$/,COMMAND=/^[a-z_]{1,32}$/;
 // 조종하는 쪽 화면에 보일 이름. 상대가 보낸 글자를 버튼 이름으로 쓰지 않습니다.
 const REMOTE_LABELS={pc_lock:'PC 잠금',volume_mute:'PC 볼륨 음소거'};
 let post=()=>{},active=null,joining=false,local={name:'',commands:[]},lastRemote='';

 // ── 검사만 하는 함수 (화면·연결과 무관, 시험에서 직접 호출) ─────────────────
 function checkCandidates(sdp){
  const candidates=(sdp||'').split(/\r?\n/).filter(line=>line.startsWith('a=candidate:'));
  if(candidates.length===0)throw new Error('직접 연결 주소가 없습니다. 네트워크 연결을 확인하세요.');
  if(candidates.some(line=>line.trim().split(/\s+/).slice(6,8).join(' ')!=='typ host'))throw new Error('같은 네트워크에서 만든 직접 연결 코드를 사용하세요.');
 }
 function encodeCode(id,description){
  checkCandidates(description.sdp);
  const bytes=new TextEncoder().encode(JSON.stringify({id,type:description.type,sdp:description.sdp}));
  let binary='';for(const byte of bytes)binary+=String.fromCharCode(byte);
  const code=PREFIX+btoa(binary);
  if(code.length>MAX_CODE)throw new Error('연결 코드가 너무 깁니다.');
  return code;
 }
 function decodeCode(raw,type){
  const code=String(raw||'').trim();let data;
  try{
   if(!code.startsWith(PREFIX)||code.length>MAX_CODE)throw new Error();
   const bytes=Uint8Array.from(atob(code.slice(PREFIX.length)),character=>character.charCodeAt(0));
   data=JSON.parse(new TextDecoder().decode(bytes));
   if(!data||typeof data.id!=='string'||!SESSION.test(data.id)||typeof data.sdp!=='string'||!['offer','answer'].includes(data.type))throw new Error();
  }catch{throw new Error('코드의 처음부터 끝까지 복사했는지 확인하세요.');}
  if(data.type!==type)throw new Error(type==='offer'?'초대 코드를 붙여넣으세요.':'응답 코드를 붙여넣으세요.');
  checkCandidates(data.sdp);
  return {id:data.id,type:data.type,sdp:data.sdp};
 }
 function fingerprint(sdp){
  const match=/^a=fingerprint:sha-256 ([0-9A-Fa-f:]{95})\s*$/m.exec(sdp||'');
  return match?match[1].toUpperCase():null;
 }
 // 두 기기의 인증서 지문과 세션 번호로 만든 6자리. 코드가 중간에서 바뀌었다면 양쪽 숫자가 달라집니다.
 async function verifyNumber(id,first,second){
  if(!first||!second)return null;
  const text=id+'\n'+[first,second].sort().join('\n');
  const digest=new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(text)));
  const value=((digest[0]<<24)|(digest[1]<<16)|(digest[2]<<8)|digest[3])>>>0;
  return String(value%1000000).padStart(6,'0');
 }
 const cleanName=value=>typeof value==='string'?value.replace(/[\u0000-\u001f\u007f]/g,'').trim().slice(0,24):'';
 const sequence=value=>Number.isInteger(value)&&value>0&&value<=1000000000;
 // 상대 기기에서 온 글자 한 줄을 검사합니다. 통과하면 필요한 칸만 담은 새 객체를, 아니면 null 을 돌려줍니다.
 function parseFrame(text){
  if(typeof text!=='string'||text.length===0||text.length>MAX_FRAME)return null;
  let data;try{data=JSON.parse(text);}catch{return null;}
  if(!data||typeof data!=='object'||Array.isArray(data))return null;
  switch(data.t){
   case 'hello':
    if(data.v!==VERSION||!Array.isArray(data.can)||data.can.length>8)return null;
    if(data.can.some(id=>typeof id!=='string'||!COMMAND.test(id)))return null;
    return {t:'hello',name:cleanName(data.name),can:[...new Set(data.can)]};
   case 'ask':case 'bye':return {t:data.t};
   case 'grant':return typeof data.ok==='boolean'?{t:'grant',ok:data.ok}:null;
   case 'cmd':return typeof data.id==='string'&&COMMAND.test(data.id)&&sequence(data.n)?{t:'cmd',id:data.id,n:data.n}:null;
   case 'done':return sequence(data.n)&&typeof data.ok==='boolean'&&typeof data.text==='string'&&data.text.length<=160?{t:'done',n:data.n,ok:data.ok,text:data.text.replace(/[\u0000-\u001f\u007f]/g,' ')}:null;
   case 'ping':case 'pong':return sequence(data.n)?{t:data.t,n:data.n}:null;
   default:return null;
  }
 }

 // ── 화면 ───────────────────────────────────────────────────────────────
 function status(label,state=''){$('link-status').textContent=label;$('link-status').dataset.state=state;}
 function feedback(message='',error=false){$('link-feedback').textContent=message;$('link-feedback').dataset.error=String(error);}
 function show(id,visible){$(id).hidden=!visible;}
 function render(){
  const session=active,open=!!session&&session.open;
  show('link-roles',!session&&!joining);show('link-reset',!!session||joining);
  show('link-connected',open);
  $('link-open').textContent=open?'기기 연결됨':'기기 연결';
  $('link-open').setAttribute('aria-pressed',String(open));
  if(!open){show('link-remote',false);$('link-verify').textContent='';show('link-verify-row',false);return;}
  show('link-verify-row',!!session.verify);
  $('link-verify').textContent=session.verify?session.verify.slice(0,3)+' '+session.verify.slice(3):'';
  const peer=session.peerInfo,offers=peer?peer.can.filter(id=>Object.prototype.hasOwnProperty.call(REMOTE_LABELS,id)):[];
  $('link-peer').textContent=peer?(peer.name||'상대 기기')+' 연결됨':'상대 기기 확인 중';
  // 거절된 연결에서는 다시 요청할 수 없습니다(상대 PC도 확인 창을 한 번만 띄웁니다).
  show('link-ask',offers.length>0&&session.granted===null);$('link-ask').disabled=session.asked;
  $('link-ask').textContent=session.asked&&session.granted===null?'상대 PC에서 허용을 기다리는 중':'상대 PC 조종 요청';
  $('link-role-note').textContent=session.granted===true?'매크로 패드 위쪽의 리모컨에서 명령을 보낼 수 있습니다.':session.granted===false?'상대 PC에서 허용하지 않았습니다. 다시 요청하려면 연결을 끊고 새로 연결하세요.':session.serving?'이 기기는 상대의 '+local.commands.map(c=>c.label).join(' · ')+' 요청을 받습니다. 연결을 끊으면 허용도 끝납니다.':
   local.commands.length>0?'상대가 조종을 요청하면 이 PC에 확인 창이 뜹니다.':offers.length>0?'상대 PC가 허용하면 아래 명령을 보낼 수 있습니다.':'상대 기기는 원격 명령을 받지 않습니다.';
  const signature=session.id+'|'+(session.granted===true?offers.join(','):'')+'|'+(session.waiting?'w':'');
  show('link-remote',session.granted===true&&offers.length>0);
  if(signature!==lastRemote){
   lastRemote=signature;
   const keys=offers.map(id=>{
    const button=document.createElement('button');button.type='button';button.dataset.remote=id;button.textContent=REMOTE_LABELS[id];
    button.disabled=!!session.waiting;button.onclick=()=>command(id);return button;
   });
   $('link-remote-keys').replaceChildren(...(session.granted===true?keys:[]));
  }
  $('link-remote-title').textContent=(peer&&peer.name?peer.name:'연결된 PC')+' 리모컨';
 }
 function remoteStatus(text){$('link-remote-status').textContent=text;}

 // ── 연결 ───────────────────────────────────────────────────────────────
 function closeActive(){
  const session=active;active=null;lastRemote='';
  if(!session)return;
  session.cancel.abort();clearTimeout(session.timer);clearTimeout(session.commandTimer);clearTimeout(session.busyTimer);
  // 상대가 바로 알 수 있게 끊는다고 먼저 알리고, 그 한 줄이 나갈 시간을 준 뒤 닫습니다.
  const {peer,channel,open}=session;
  if(open)transmit(session,{t:'bye'});
  const shut=()=>{if(channel)try{channel.close();}catch{}try{peer.close();}catch{}};
  if(open)setTimeout(shut,200);else shut();
  if(open)post('link-close',{session:session.id});
 }
 function reset(){
  closeActive();joining=false;
  for(const id of ['link-in-field','link-out-field'])show(id,false);
  $('link-in').value=$('link-out').value='';$('link-in').disabled=$('link-apply').disabled=false;
  $('link-step').textContent='한 기기에서 연결을 시작하고, 다른 기기는 코드로 참여하세요.';
  remoteStatus('');status('연결 대기');feedback();render();
 }
 function fail(session,message,label='연결 실패'){
  if(active!==session)return;
  closeActive();joining=false;
  for(const id of ['link-in-field','link-out-field'])show(id,false);
  $('link-in').value=$('link-out').value='';$('link-in').disabled=$('link-apply').disabled=false;
  $('link-step').textContent='양쪽에서 연결을 끊은 뒤 새 코드로 시작하세요.';
  remoteStatus('');status(label,label==='연결 종료'?'':'error');feedback(message,label!=='연결 종료');render();
 }
 function waitForCandidates(session){
  const {peer,cancel}=session;
  if(peer.iceGatheringState==='complete')return Promise.resolve();
  return new Promise((resolve,reject)=>{
   // 수집이 끝났다는 신호가 늦는 기기가 있습니다. 주소를 하나라도 모았다면 3초 뒤에는 그 주소로 진행하고, 12초까지 하나도 없으면 실패로 봅니다.
   const found=()=>/^a=candidate:/m.test(peer.localDescription&&peer.localDescription.sdp||'');
   const early=setTimeout(()=>{if(found())finish();},3000);
   const timer=setTimeout(()=>finish(found()?null:new Error('직접 연결 주소를 수집하는 시간이 초과됐습니다.')),12000);
   function finish(error){clearTimeout(early);clearTimeout(timer);peer.removeEventListener('icegatheringstatechange',onChange);cancel.signal.removeEventListener('abort',onAbort);if(error)reject(error);else resolve();}
   function onChange(){if(peer.iceGatheringState==='complete')finish();}
   function onAbort(){finish(new Error('연결을 끊었습니다.'));}
   peer.addEventListener('icegatheringstatechange',onChange);cancel.signal.addEventListener('abort',onAbort);
   if(cancel.signal.aborted)onAbort();
  });
 }
 async function localCode(session,description){
  await session.peer.setLocalDescription(description);
  await waitForCandidates(session);
  return encodeCode(session.id,session.peer.localDescription);
 }
 function expectConnection(session){
  clearTimeout(session.timer);
  session.timer=setTimeout(()=>fail(session,'응답 코드를 상대 기기에 적용했는지, 두 기기가 같은 네트워크인지 확인하세요.'),30000);
 }
 function newSession(id){
  const peer=new RTCPeerConnection({iceServers:[]});
  const session={id,peer,cancel:new AbortController(),channel:null,timer:null,commandTimer:null,open:false,verify:null,peerInfo:null,
   asked:false,granted:null,serving:false,askHandled:false,pendingAsk:false,decided:false,waiting:null,busy:false,busyTimer:null,sequence:0,pingN:0,pingAt:0};
  active=session;joining=false;
  peer.addEventListener('connectionstatechange',()=>{
   if(active!==session)return;
   if(peer.connectionState==='failed')fail(session,'같은 네트워크인지 확인하고 게스트 Wi-Fi, VPN, 방화벽 설정을 확인하세요.');
   else if(peer.connectionState==='disconnected'&&session.open){status('연결 복구 중');expectConnection(session);}
   else if(peer.connectionState==='connected'&&session.open){clearTimeout(session.timer);status('직접 연결됨','open');}
  });
  render();
  return session;
 }
 function transmit(session,frame){
  const channel=session.channel;
  if(!channel||channel.readyState!=='open'||channel.bufferedAmount>65536)return false;
  try{channel.send(JSON.stringify(frame));return true;}catch{return false;}
 }
 async function opened(session){
  if(active!==session||session.open)return;
  session.open=true;clearTimeout(session.timer);
  for(const id of ['link-in-field','link-out-field'])show(id,false);
  $('link-in').value=$('link-out').value='';
  status('직접 연결됨','open');$('link-step').textContent='두 기기 화면의 확인 번호가 같은지 확인하세요.';feedback();
  post('link-open',{session:session.id});
  transmit(session,{t:'hello',v:VERSION,name:local.name,can:local.commands.map(c=>c.id)});
  render();
  try{
   const number=await verifyNumber(session.id,fingerprint(session.peer.localDescription&&session.peer.localDescription.sdp),fingerprint(session.peer.remoteDescription&&session.peer.remoteDescription.sdp));
   if(active!==session)return;
   session.verify=number;render();
   if(session.pendingAsk){session.pendingAsk=false;askNative(session);}
  }catch{/* 확인 번호를 만들 수 없으면 조종 요청을 받지 않습니다. */}
 }
 function askNative(session){
  if(!session.verify){session.pendingAsk=true;return;}
  post('link-ask',{session:session.id,code:session.verify,name:session.peerInfo?session.peerInfo.name:''});
 }
 function incoming(session,raw){
  if(active!==session||!session.open)return;
  const frame=parseFrame(raw);if(!frame)return;
  switch(frame.t){
   case 'hello':if(!session.peerInfo){session.peerInfo={name:frame.name,can:frame.can};render();}break;
   case 'ask':
    if(local.commands.length===0){transmit(session,{t:'grant',ok:false});break;}
    if(session.askHandled){if(session.decided)transmit(session,{t:'grant',ok:session.serving});break;}
    session.askHandled=true;askNative(session);break;
   case 'grant':if(session.asked&&session.granted===null){session.granted=frame.ok;remoteStatus('');feedback(frame.ok?'상대 PC가 허용했습니다.':'상대 PC에서 허용하지 않았습니다.',!frame.ok);render();}break;
   case 'cmd':
    if(!session.serving||!local.commands.some(c=>c.id===frame.id)){transmit(session,{t:'done',n:frame.n,ok:false,text:'허용되지 않은 요청입니다.'});break;}
    if(session.busy){transmit(session,{t:'done',n:frame.n,ok:false,text:'이전 요청을 처리하는 중입니다.'});break;}
    // 허브 본체의 답이 오지 않아도 다음 요청이 영영 막히지 않게 합니다.
    session.busy=true;clearTimeout(session.busyTimer);session.busyTimer=setTimeout(()=>{session.busy=false;},10000);
    post('link-command',{session:session.id,id:frame.id,n:frame.n});break;
   case 'done':
    if(session.waiting&&session.waiting.n===frame.n){
     const id=session.waiting.id;session.waiting=null;clearTimeout(session.commandTimer);
     remoteStatus((frame.ok?'':'실패 · ')+frame.text);if(frame.ok)post('link-sent',{id});render();
    }break;
   case 'ping':transmit(session,{t:'pong',n:frame.n});break;
   case 'bye':fail(session,'상대 기기에서 연결을 끊었습니다.','연결 종료');break;
   case 'pong':if(session.pingN===frame.n){session.pingN=0;feedback('상대 기기가 '+Math.max(0,Date.now()-session.pingAt)+'ms 만에 응답했습니다.');}break;
  }
 }
 function attach(session,channel){
  session.channel=channel;
  channel.addEventListener('open',()=>{opened(session);});
  channel.addEventListener('close',()=>fail(session,'상대 기기에서 연결을 끊었습니다.','연결 종료'));
  channel.addEventListener('error',()=>fail(session,'연결 통로에 오류가 발생했습니다.'));
  channel.addEventListener('message',({data})=>incoming(session,data));
  if(channel.readyState==='open')opened(session);
 }
 function command(id){
  const session=active;
  if(!session||!session.open||session.granted!==true||session.waiting)return;
  const n=++session.sequence;
  if(!transmit(session,{t:'cmd',id,n})){remoteStatus('보내지 못했습니다. 연결 상태를 확인하세요.');return;}
  session.waiting={n,id};remoteStatus(REMOTE_LABELS[id]+' 요청 중');
  session.commandTimer=setTimeout(()=>{if(active===session&&session.waiting&&session.waiting.n===n){session.waiting=null;remoteStatus('상대 PC의 응답이 없습니다.');render();}},8000);
  render();
 }
 async function offer(){
  status('코드 준비 중');feedback();let session;
  try{
   const bytes=crypto.getRandomValues(new Uint8Array(16));
   session=newSession(Array.from(bytes,byte=>byte.toString(16).padStart(2,'0')).join(''));
   attach(session,session.peer.createDataChannel(CHANNEL));
   const code=await localCode(session,await session.peer.createOffer());
   if(active!==session)return;
   $('link-out-label').textContent='상대에게 보낼 초대 코드';$('link-out').value=code;show('link-out-field',true);
   $('link-in-label').textContent='상대에게 받은 응답 코드';$('link-apply').textContent='응답 코드 적용';show('link-in-field',true);
   $('link-step').textContent='초대 코드를 상대에게 보내고, 받은 응답 코드를 아래에 붙여넣으세요.';status('응답 코드 대기');
  }catch(error){if(session)fail(session,error.message);else{status('연결 실패','error');feedback(error.message,true);}}
 }
 function join(){
  joining=true;render();
  $('link-in-label').textContent='상대에게 받은 초대 코드';$('link-apply').textContent='응답 코드 만들기';show('link-in-field',true);
  $('link-step').textContent='상대 기기에서 만든 초대 코드를 붙여넣으세요.';status('초대 코드 대기');feedback();$('link-in').focus();
 }
 async function apply(){
  const initiating=active!==null;let code;
  try{
   code=decodeCode($('link-in').value,initiating?'answer':'offer');
   if(initiating&&code.id!==active.id)throw new Error('이번 초대에 대한 응답 코드를 사용하세요.');
  }catch(error){feedback(error.message,true);return;}
  $('link-in').disabled=$('link-apply').disabled=true;feedback();
  let session=active;
  try{
   if(initiating){
    status('연결 확인 중');$('link-step').textContent='두 기기 사이의 길을 찾는 중입니다.';expectConnection(session);
    await session.peer.setRemoteDescription({type:code.type,sdp:code.sdp});return;
   }
   session=newSession(code.id);
   session.peer.addEventListener('datachannel',({channel})=>{
    if(active!==session||session.channel||channel.label!==CHANNEL)channel.close();else attach(session,channel);
   });
   status('코드 준비 중');
   await session.peer.setRemoteDescription({type:code.type,sdp:code.sdp});
   const response=await localCode(session,await session.peer.createAnswer());
   if(active!==session)return;
   show('link-in-field',false);$('link-in').value='';
   $('link-out-label').textContent='상대에게 보낼 응답 코드';$('link-out').value=response;show('link-out-field',true);
   $('link-step').textContent='응답 코드를 돌려보내세요. 상대가 적용하면 연결됩니다.';
   if(!session.open)status('상대의 코드 적용 대기');
   session.peer.addEventListener('connectionstatechange',()=>{if(active===session&&!session.open&&session.peer.connectionState==='connecting')expectConnection(session);});
   if(!session.open&&session.peer.connectionState==='connecting')expectConnection(session);
  }catch(error){if(session)fail(session,error.message);else feedback(error.message,true);}
 }
 function setup(send){
  post=send;
  $('link-open').onclick=()=>{$('link-dialog').showModal();render();};
  $('link-close').onclick=()=>$('link-dialog').close();
  $('link-offer').onclick=offer;$('link-join').onclick=join;$('link-apply').onclick=apply;
  $('link-reset').onclick=reset;
  $('link-copy').onclick=()=>{const code=$('link-out').value;if(code){post('link-copy',{code});$('link-out').focus();$('link-out').select();}};
  $('link-ask').onclick=()=>{
   const session=active;if(!session||!session.open||session.asked)return;
   if(transmit(session,{t:'ask'})){session.asked=true;remoteStatus('');render();}
  };
  $('link-ping').onclick=()=>{
   const session=active;if(!session||!session.open)return;
   session.pingN=++session.sequence;session.pingAt=Date.now();
   if(!transmit(session,{t:'ping',n:session.pingN}))feedback('보내지 못했습니다. 연결 상태를 확인하세요.',true);else feedback('응답을 기다리는 중입니다.');
  };
  window.addEventListener('pagehide',reset);
  if(!window.RTCPeerConnection){$('link-open').disabled=true;$('link-open').title='이 기기의 화면 부품이 직접 연결을 지원하지 않습니다.';}
  status('연결 대기');render();
 }
 // 허브 본체가 보낸 상태. 이 기기가 받아 줄 수 있는 명령과 기기 이름이 들어 있습니다.
 function paint(state){
  const remote=state&&state.remote||{};
  local={name:cleanName(remote.name),commands:(Array.isArray(remote.commands)?remote.commands:[]).filter(c=>c&&typeof c.id==='string'&&COMMAND.test(c.id)&&typeof c.label==='string').map(c=>({id:c.id,label:c.label.slice(0,24)}))};
  if(active&&active.open)render();
 }
 // 허브 본체의 답. 세션 번호가 지금 연결과 같을 때만 상대에게 전합니다.
 function receive(data){
  const session=active;
  if(data.kind==='link-copied'){feedback(data.ok?'코드를 복사했습니다.':'선택된 코드를 직접 복사하세요.');return;}
  if(!session||!session.open||data.session!==session.id)return;
  if(data.kind==='link-grant'){
   session.decided=true;session.serving=data.ok===true;
   transmit(session,{t:'grant',ok:session.serving});render();
  }
  if(data.kind==='link-result'){
   session.busy=false;clearTimeout(session.busyTimer);
   if(sequence(data.n))transmit(session,{t:'done',n:data.n,ok:data.ok===true,text:String(data.text||'').slice(0,160)});
  }
 }
 window.deviceLink={setup,paint,receive,reset,core:{checkCandidates,encodeCode,decodeCode,fingerprint,verifyNumber,parseFrame,PREFIX,MAX_CODE,MAX_FRAME}};
})();
