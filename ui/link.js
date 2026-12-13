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
 const NETWORK_NEXT='두 기기를 같은 Wi-Fi 또는 공유기에 연결하세요. 게스트 Wi-Fi, VPN과 Windows의 개인 네트워크 방화벽 알림도 확인하세요.';
 const RECONNECT='양쪽에서 연결을 끊고 새 초대 코드로 시작하세요.';
 const UNSUPPORTED='이 기기의 WebView에서 직접 연결을 시작할 수 없습니다.';
 const UPDATE_VIEW='Windows의 WebView2 또는 Android의 시스템 WebView와 허브 앱을 업데이트하세요.';
 class LinkError extends Error {
  constructor(message,next){super(message);this.next=next;}
 }

 // ── 검사만 하는 함수 (화면·연결과 무관, 시험에서 직접 호출) ─────────────────
 function checkCandidates(sdp){
  const candidates=(sdp||'').split(/\r?\n/).filter(line=>line.startsWith('a=candidate:'));
  if(candidates.length===0)throw new LinkError('직접 연결 주소가 없습니다.',NETWORK_NEXT);
  if(candidates.some(line=>line.trim().split(/\s+/).slice(6,8).join(' ')!=='typ host'))throw new LinkError('같은 네트워크에서 만든 직접 연결 코드를 사용하세요.','상대 기기에서 새 코드를 만들고 전체를 다시 복사하세요.');
 }
 function encodeCode(id,description){
  checkCandidates(description.sdp);
  const bytes=new TextEncoder().encode(JSON.stringify({id,type:description.type,sdp:description.sdp}));
  let binary='';for(const byte of bytes)binary+=String.fromCharCode(byte);
  const code=PREFIX+btoa(binary);
  if(code.length>MAX_CODE)throw new LinkError('연결 코드가 너무 깁니다.','사용하지 않는 VPN을 끈 뒤 새 코드를 만드세요.');
  return code;
 }
 function decodeCode(raw,type){
  const code=String(raw||'').trim();let data;
  try{
   if(!code.startsWith(PREFIX)||code.length>MAX_CODE)throw new Error();
   const bytes=Uint8Array.from(atob(code.slice(PREFIX.length)),character=>character.charCodeAt(0));
   data=JSON.parse(new TextDecoder().decode(bytes));
   if(!data||typeof data.id!=='string'||!SESSION.test(data.id)||typeof data.sdp!=='string'||!['offer','answer'].includes(data.type))throw new Error();
  }catch{throw new LinkError('코드의 처음부터 끝까지 복사했는지 확인하세요.','상대 화면에서 코드 복사를 눌러 전체 코드를 다시 붙여넣으세요.');}
  if(data.type!==type)throw new LinkError(type==='offer'?'초대 코드를 붙여넣으세요.':'응답 코드를 붙여넣으세요.','상대 화면의 코드 제목을 확인하고 다시 복사하세요.');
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
 function feedback(message='',error=false,next=''){
  $('link-feedback').textContent=message;$('link-feedback').dataset.error=String(error);
  $('link-next').textContent=next;show('link-next',!!next);
 }
 function show(id,visible){$(id).hidden=!visible;}
 function diagnostic(row,label,state=''){
  const field=$('link-diag-'+row);
  if(field.textContent!==label)field.textContent=label;
  field.dataset.state=state;
 }
 function clearDiagnostics(){
  diagnostic('code','시작 전');
  diagnostic('transport','연결 전');
  diagnostic('verify','연결 후 표시');
  diagnostic('permission','연결 후 확인');
  diagnostic('ping','연결 후 확인');
  diagnostic('command','실행 전');
 }
 function permission(session,offers){
  if(session.granted===true)return ['상대 PC가 허용함','ok'];
  if(session.granted===false)return ['상대 PC가 허용하지 않음','error'];
  if(session.asked)return session.grantTimedOut
   ?['PC 응답 지연 · PC에서 허용 창을 확인하세요.','error']
   :['PC에서 확인 번호를 비교하고 허용할 때까지 대기 중'];
  if(session.serving)return ['이 PC에서 허용함','ok'];
  if(session.decided)return ['이 PC에서 허용하지 않음','error'];
  if(session.askHandled)return [session.verifyFailed?'확인 번호를 만들 수 없어 허용할 수 없음':session.verify?'이 PC의 허용 창에서 선택 대기 중':'확인 번호 생성 대기 중'];
  if(local.commands.length>0)return ['요청이 오면 이 PC에서 허용 여부 선택'];
  if(offers.length>0)return ['요청 전 · 번호를 비교한 뒤 상대 PC 조종 요청'];
  return [session.peerInfo?'상대 기기에서 원격 조종을 지원하지 않음':'상대 기기의 지원 기능 확인 중'];
 }
 function render(){
  const session=active,open=!!session&&session.open;
  show('link-roles',!session&&!joining&&!!window.RTCPeerConnection);show('link-reset',!!session||joining);
  show('link-connected',open);show('link-lead',!open);
  $('link-open').textContent=open?'기기 연결됨':'기기 연결';
  $('link-open').setAttribute('aria-pressed',String(open));
  if(!open){show('link-remote',false);show('link-dialog-remote-keys',false);$('link-verify').textContent='';show('link-verify',false);return;}
  show('link-verify',!!session.verify);
  $('link-verify').textContent=session.verify?session.verify.slice(0,3)+' '+session.verify.slice(3):'';
  const peer=session.peerInfo,offers=peer?peer.can.filter(id=>Object.prototype.hasOwnProperty.call(REMOTE_LABELS,id)):[];
  diagnostic('permission',...permission(session,offers));
  $('link-peer').textContent=peer?(peer.name||'상대 기기')+' 연결됨':'상대 기기 확인 중';
  // 거절된 연결에서는 다시 요청할 수 없습니다(상대 PC도 확인 창을 한 번만 띄웁니다).
  show('link-ask',offers.length>0&&session.granted===null);$('link-ask').disabled=session.asked||!session.verify||session.recovering;
  $('link-ask').textContent=session.asked&&session.granted===null?'상대 PC에서 허용을 기다리는 중':'상대 PC 조종 요청';
  $('link-role-note').textContent=session.granted===false?'다시 요청하려면 연결을 끊고 새로 연결하세요.':'';
  $('link-ping').disabled=session.recovering;
  const remoteIds=session.granted===true?offers:[];
  const disabled=!!session.waiting||session.recovering;
  const signature=session.id+'|'+remoteIds.join(',')+'|'+disabled;
  show('link-remote',remoteIds.length>0);
  show('link-dialog-remote-keys',remoteIds.length>0);
  if(signature!==lastRemote){
   lastRemote=signature;
   for(const target of ['link-remote-keys','link-dialog-remote-keys']){
    $(target).replaceChildren(...remoteIds.map(id=>{
     const button=document.createElement('button');button.type='button';button.dataset.remote=id;button.textContent=REMOTE_LABELS[id];
     button.disabled=disabled;button.onclick=()=>command(id);return button;
    }));
   }
  }
  $('link-remote-title').textContent=(peer&&peer.name?peer.name:'연결된 PC')+' 리모컨';
 }
 function remoteStatus(text){$('link-remote-status').textContent=text;}
 function commandStatus(text,state=''){
  diagnostic('command',text,state);remoteStatus(text);
 }

 // ── 연결 ───────────────────────────────────────────────────────────────
 function closeActive(){
  const session=active;active=null;lastRemote='';
  if(!session)return;
  session.cancel.abort();
  for(const timer of [session.timer,session.commandTimer,session.busyTimer,session.pingTimer,session.grantTimer,session.helloTimer])clearTimeout(timer);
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
  remoteStatus('');clearDiagnostics();status('연결 대기');feedback();render();
  if(!window.RTCPeerConnection){
   status('직접 연결 미지원','error');diagnostic('transport','WebView에서 직접 연결 미지원','error');
   feedback(UNSUPPORTED,true,UPDATE_VIEW);
  }
 }
 function fail(session,message,next,label='연결 실패',row='transport'){
  if(active!==session)return;
  closeActive();joining=false;
  for(const id of ['link-in-field','link-out-field'])show(id,false);
  $('link-in').value=$('link-out').value='';$('link-in').disabled=$('link-apply').disabled=false;
  $('link-step').textContent='';
  const ended=label==='연결 종료';
  status(label,ended?'':'error');feedback(message,!ended,next);
  diagnostic(row,label,ended?'':'error');
  if(row==='code')diagnostic('transport','연결 전');
  if(session&&session.open){
   diagnostic('verify','연결 종료로 지워짐');
   diagnostic('permission','연결 종료로 권한 해제');
   if(session.waiting||session.busy)commandStatus('연결이 끊겨 명령 결과를 확인할 수 없음','error');
   if(session.pingN)diagnostic('ping','연결이 끊겨 왕복 확인 중단','error');
  }
  render();
 }
 function waitForCandidates(session){
  const {peer,cancel}=session;
  if(peer.iceGatheringState==='complete')return Promise.resolve();
  return new Promise((resolve,reject)=>{
   // 수집이 끝났다는 신호가 늦는 기기가 있습니다. 주소를 하나라도 모았다면 3초 뒤에는 그 주소로 진행하고, 12초까지 하나도 없으면 실패로 봅니다.
   const found=()=>/^a=candidate:/m.test(peer.localDescription&&peer.localDescription.sdp||'');
   const early=setTimeout(()=>{if(found())finish();},3000);
   const timer=setTimeout(()=>finish(found()?null:new LinkError('직접 연결 주소를 수집하는 시간이 초과됐습니다.',NETWORK_NEXT)),12000);
   function finish(error){clearTimeout(early);clearTimeout(timer);peer.removeEventListener('icegatheringstatechange',onChange);cancel.signal.removeEventListener('abort',onAbort);if(error)reject(error);else resolve();}
   function onChange(){if(peer.iceGatheringState==='complete')finish();}
   function onAbort(){finish(new Error('연결을 끊었습니다.'));}
   peer.addEventListener('icegatheringstatechange',onChange);cancel.signal.addEventListener('abort',onAbort);
   if(cancel.signal.aborted)onAbort();
  });
 }
 async function localCode(session,description){
  diagnostic('transport','이 기기의 직접 연결 주소 확인 중');
  await session.peer.setLocalDescription(description);
  await waitForCandidates(session);
  const local=session.peer.localDescription;
  const code=encodeCode(session.id,local);
  if(active===session){
   const count=local.sdp.split(/\r?\n/).filter(line=>line.startsWith('a=candidate:')).length;
   diagnostic('transport','이 기기의 직접 연결 주소 '+count+'개 준비 · 상대 연결 대기');
  }
  return code;
 }
 function expectConnection(session){
  clearTimeout(session.timer);
  session.timer=setTimeout(()=>fail(session,session.open?'직접 연결을 복구하지 못했습니다.':'30초 동안 두 기기 사이에 연결 통로가 열리지 않았습니다.',
   session.open?NETWORK_NEXT+' '+RECONNECT:'응답 코드 적용 여부를 확인하세요. '+NETWORK_NEXT+' '+RECONNECT),30000);
 }
 function newSession(id){
  const peer=new RTCPeerConnection({iceServers:[]});
  const session={id,peer,cancel:new AbortController(),channel:null,open:false,recovering:false,verify:null,verifyFailed:false,peerInfo:null,descriptionsReady:false,
   asked:false,granted:null,grantTimedOut:false,serving:false,askHandled:false,pendingAsk:false,decided:false,waiting:null,busy:null,sequence:0,pingN:0,pingAt:0};
  active=session;joining=false;
  peer.addEventListener('connectionstatechange',()=>{
   if(active!==session)return;
   if(peer.connectionState==='failed')fail(session,'두 기기 사이의 직접 연결에 실패했습니다.',NETWORK_NEXT+' '+RECONNECT);
   else if(peer.connectionState==='connecting'&&!session.open){
    status('연결 확인 중');diagnostic('transport','두 기기 사이의 연결 통로 확인 중');expectConnection(session);
   }
   else if(peer.connectionState==='disconnected'&&session.open){
    session.recovering=true;status('연결 복구 중');diagnostic('transport','통로가 끊겨 복구 중');expectConnection(session);render();
   }
   else if(peer.connectionState==='connected'&&session.recovering){
    session.recovering=false;clearTimeout(session.timer);status('직접 연결됨','open');diagnostic('transport','연결 통로 열림','ok');render();
   }
  });
  render();
  return session;
 }
 function transmit(session,frame){
  const channel=session.channel;
  if(!channel||channel.readyState!=='open'||channel.bufferedAmount>65536)return false;
  try{channel.send(JSON.stringify(frame));return true;}catch{return false;}
 }
 function opened(session){
  if(active!==session||session.open)return;
  session.open=true;clearTimeout(session.timer);
  for(const id of ['link-in-field','link-out-field'])show(id,false);
  $('link-in').value=$('link-out').value='';
  status('직접 연결됨','open');$('link-step').textContent='';feedback();
  diagnostic('code','초대·응답 코드 적용 완료','ok');
  diagnostic('transport','연결 통로 열림 · 상대 기기 정보 기다리는 중','ok');
  diagnostic('verify','번호 계산 중');
  diagnostic('ping','연결 확인을 눌러 왕복 테스트');
  session.helloTimer=setTimeout(()=>{
   diagnostic('transport','통로는 열렸지만 상대 기기 정보 응답 없음','error');
   feedback('상대 허브가 기기 정보를 보내지 않았습니다.',true,'양쪽 허브 앱을 업데이트하고 새 코드로 연결하세요.');
  },8000);
  post('link-open',{session:session.id});
  transmit(session,{t:'hello',v:VERSION,name:local.name,can:local.commands.map(c=>c.id)});
  render();
  verifySession(session);
 }
 // 데이터 통로가 먼저 열릴 수 있으므로 WebRTC가 양쪽 SDP 적용을 마친 뒤 지문을 읽습니다.
 async function verifySession(session){
  if(active!==session||!session.open||!session.descriptionsReady)return;
  const {localDescription,remoteDescription}=session.peer;
  try{
   const number=await verifyNumber(session.id,fingerprint(localDescription&&localDescription.sdp),fingerprint(remoteDescription&&remoteDescription.sdp));
   if(active!==session)return;
   if(number){
    session.verify=number;
    diagnostic('verify','양쪽 화면에서 6자리 비교 · 다르면 연결 끊기','ok');
    if(session.pendingAsk){session.pendingAsk=false;askNative(session);}
    render();return;
   }
  }catch{/* 번호 계산 실패는 아래에서 표시합니다. */}
  if(active===session){
   session.verifyFailed=true;
   diagnostic('verify','확인 번호 생성 실패','error');
   feedback('연결은 열렸지만 확인 번호를 만들 수 없습니다.',true,UPDATE_VIEW+' '+RECONNECT);
   render();
  }
 }
 function askNative(session){
  if(!session.verify){session.pendingAsk=true;return;}
  post('link-ask',{session:session.id,code:session.verify,name:session.peerInfo?session.peerInfo.name:''});
 }
 function incoming(session,raw){
  if(active!==session||!session.open)return;
  const frame=parseFrame(raw);if(!frame)return;
  switch(frame.t){
   case 'hello':
    if(!session.peerInfo){
     session.peerInfo={name:frame.name,can:frame.can};clearTimeout(session.helloTimer);
     if(!session.recovering)diagnostic('transport','연결 통로 열림 · 상대 기기 정보 수신','ok');
     render();
    }break;
   case 'ask':
    if(local.commands.length===0){transmit(session,{t:'grant',ok:false});break;}
    if(session.askHandled){if(session.decided)transmit(session,{t:'grant',ok:session.serving});break;}
    session.askHandled=true;askNative(session);render();break;
   case 'grant':
    if(session.asked&&session.granted===null){
     session.granted=frame.ok;clearTimeout(session.grantTimer);remoteStatus('');
     feedback(frame.ok?'상대 PC가 허용했습니다.':'상대 PC에서 허용하지 않았습니다.',!frame.ok,frame.ok?'':RECONNECT);render();
    }break;
   case 'cmd':
    if(!session.serving||!local.commands.some(c=>c.id===frame.id)){transmit(session,{t:'done',n:frame.n,ok:false,text:'허용되지 않은 요청입니다.'});break;}
    if(session.busy){transmit(session,{t:'done',n:frame.n,ok:false,text:'이전 요청을 처리하는 중입니다.'});break;}
    // 허브 본체의 답이 오지 않아도 다음 요청이 영영 막히지 않게 합니다.
    session.busy={n:frame.n,id:frame.id};
    commandStatus(REMOTE_LABELS[frame.id]+' 요청 수신 · PC에서 처리 중');
    session.busyTimer=setTimeout(()=>{
     session.busy=null;commandStatus('PC에서 명령 결과를 받지 못함','error');
     feedback('PC 본체에서 10초 동안 명령 결과가 오지 않았습니다.',true,'PC에서 실행 여부를 확인한 뒤 필요한 경우 다시 요청하세요.');
    },10000);
    post('link-command',{session:session.id,id:frame.id,n:frame.n});break;
   case 'done':
    if(session.waiting&&session.waiting.n===frame.n){
     const id=session.waiting.id;session.waiting=null;clearTimeout(session.commandTimer);
     const result=frame.text||(frame.ok?'PC에서 실행 요청을 처리했습니다.':'PC에서 실행하지 못했습니다.');
     diagnostic('command',frame.ok?'성공 · '+result:'실패 · '+REMOTE_LABELS[id]+' · '+result,frame.ok?'ok':'error');
     remoteStatus((frame.ok?'':'실패 · ')+result);
     if(frame.ok){feedback();post('link-sent',{id});}
     else feedback(result,true,'PC의 허용 상태와 실행 상태를 확인하고, 다시 보낼 때는 1초 이상 기다리세요.');
     render();
    }break;
   case 'ping':transmit(session,{t:'pong',n:frame.n});break;
   case 'bye':fail(session,'상대 기기에서 연결을 끊었습니다.',RECONNECT,'연결 종료');break;
   case 'pong':
    if(session.pingN===frame.n){
     session.pingN=0;clearTimeout(session.pingTimer);
     const elapsed=Math.max(0,Date.now()-session.pingAt);
     diagnostic('ping','응답 받음 · '+elapsed+'ms','ok');
     feedback('상대 기기가 '+elapsed+'ms 만에 응답했습니다.');
    }break;
  }
 }
 function attach(session,channel){
  session.channel=channel;
  channel.addEventListener('open',()=>{opened(session);});
  channel.addEventListener('close',()=>fail(session,'두 기기 사이의 연결 통로가 닫혔습니다.',RECONNECT,'연결 종료'));
  channel.addEventListener('error',()=>fail(session,'연결 통로에 오류가 발생했습니다.',NETWORK_NEXT+' '+RECONNECT));
  channel.addEventListener('message',({data})=>incoming(session,data));
  if(channel.readyState==='open')opened(session);
 }
 function command(id){
  const session=active;
  if(!session||!session.open||session.recovering||session.granted!==true||session.waiting)return;
  const n=++session.sequence;
  if(!transmit(session,{t:'cmd',id,n})){
   commandStatus(REMOTE_LABELS[id]+' · 전송 실패','error');
   feedback('명령을 전송하지 못했습니다.',true,'연결 확인을 눌러 상대 PC가 응답하는지 확인하세요.');return;
  }
  feedback();session.waiting={n,id};commandStatus(REMOTE_LABELS[id]+' 요청 중 · PC 응답 대기');
  session.commandTimer=setTimeout(()=>{
   if(active!==session||!session.waiting||session.waiting.n!==n)return;
   session.waiting=null;commandStatus(REMOTE_LABELS[id]+' · 8초 동안 응답 없음','error');
   feedback('상대 PC의 응답이 없어 실행 결과를 확인할 수 없습니다.',true,'PC에서 명령이 실행됐는지 확인한 뒤 필요한 경우 다시 보내세요.');
   render();
  },8000);
  render();
 }
 async function offer(){
  if(active||joining||!window.RTCPeerConnection)return;
  clearDiagnostics();status('코드 준비 중');feedback();diagnostic('code','초대 코드 만드는 중');let session;
  try{
   const bytes=crypto.getRandomValues(new Uint8Array(16));
   session=newSession(Array.from(bytes,byte=>byte.toString(16).padStart(2,'0')).join(''));
   attach(session,session.peer.createDataChannel(CHANNEL));
   const code=await localCode(session,await session.peer.createOffer());
   if(active!==session)return;
   $('link-out-label').textContent='상대에게 보낼 초대 코드';$('link-out').value=code;show('link-out-field',true);
   $('link-in-label').textContent='상대에게 받은 응답 코드';$('link-apply').textContent='응답 코드 적용';show('link-in-field',true);
   $('link-step').textContent='초대 코드를 상대에게 보내고, 받은 응답 코드를 아래에 붙여넣으세요.';status('응답 코드 대기');
   diagnostic('code','초대 코드 준비 완료 · 응답 코드 대기');
  }catch(error){
   fail(session||null,error instanceof LinkError?error.message:'이 기기에서 초대 코드를 만들 수 없습니다.',
    error instanceof LinkError?error.next:UPDATE_VIEW+' '+NETWORK_NEXT,'연결 실패',error instanceof LinkError?'transport':'code');
  }
 }
 function join(){
  if(active||joining||!window.RTCPeerConnection)return;
  joining=true;clearDiagnostics();diagnostic('code','초대 코드 입력 대기');render();
  $('link-in-label').textContent='상대에게 받은 초대 코드';$('link-apply').textContent='응답 코드 만들기';show('link-in-field',true);
  $('link-step').textContent='상대 기기에서 만든 초대 코드를 붙여넣으세요.';status('초대 코드 대기');feedback();$('link-in').focus();
 }
 async function apply(){
  const initiating=active!==null;let code;
  try{
   code=decodeCode($('link-in').value,initiating?'answer':'offer');
   if(initiating&&code.id!==active.id)throw new LinkError('이번 초대에 대한 응답 코드를 사용하세요.','상대 기기에 지금 화면의 초대 코드를 보내 새 응답 코드를 받으세요.');
  }catch(error){diagnostic('code','입력한 코드 확인 필요','error');feedback(error.message,true,error.next);return;}
  $('link-in').disabled=$('link-apply').disabled=true;feedback();
  let session=active;
  try{
   if(initiating){
    status('연결 확인 중');$('link-step').textContent='두 기기 사이의 길을 찾는 중입니다.';
    diagnostic('code','응답 코드 적용 중');diagnostic('transport','두 기기 사이의 연결 통로 확인 중');expectConnection(session);
    await session.peer.setRemoteDescription({type:code.type,sdp:code.sdp});
    session.descriptionsReady=true;verifySession(session);return;
   }
   session=newSession(code.id);
   session.peer.addEventListener('datachannel',({channel})=>{
    if(active!==session||session.channel||channel.label!==CHANNEL)channel.close();else attach(session,channel);
   });
   status('코드 준비 중');diagnostic('code','초대 코드 적용 · 응답 코드 만드는 중');
   await session.peer.setRemoteDescription({type:code.type,sdp:code.sdp});
   const response=await localCode(session,await session.peer.createAnswer());
   if(active!==session)return;
   session.descriptionsReady=true;verifySession(session);
   show('link-in-field',false);$('link-in').value='';
   $('link-out-label').textContent='상대에게 보낼 응답 코드';$('link-out').value=response;show('link-out-field',true);
   $('link-step').textContent='응답 코드를 돌려보내세요. 상대가 적용하면 연결됩니다.';
   if(!session.open){
    status('상대의 코드 적용 대기');diagnostic('code','응답 코드 준비 완료 · 시작한 기기에서 적용 대기');
    if(session.peer.connectionState==='connecting')expectConnection(session);
   }
  }catch(error){
   fail(session||null,error instanceof LinkError?error.message:'코드의 연결 정보를 WebView에서 적용하지 못했습니다.',
    error instanceof LinkError?error.next:RECONNECT,'연결 실패',error instanceof LinkError?'transport':'code');
  }
 }
 function setup(send){
  post=send;
  $('link-open').onclick=()=>{$('link-dialog').showModal();render();};
  $('link-close').onclick=()=>$('link-dialog').close();
  $('link-offer').onclick=offer;$('link-join').onclick=join;$('link-apply').onclick=apply;
  $('link-reset').onclick=reset;
  $('link-copy').onclick=()=>{const code=$('link-out').value;if(code){post('link-copy',{code});$('link-out').focus();$('link-out').select();}};
  $('link-ask').onclick=()=>{
   const session=active;if(!session||!session.open||!session.verify||session.asked||session.recovering)return;
   if(!transmit(session,{t:'ask'})){
    diagnostic('permission','허용 요청 전송 실패','error');
    feedback('상대 PC에 허용 요청을 보내지 못했습니다.',true,'연결 확인을 누르고 응답을 받은 뒤 다시 요청하세요.');return;
   }
   session.asked=true;remoteStatus('');feedback();
   session.grantTimer=setTimeout(()=>{
    session.grantTimedOut=true;render();
    feedback('30초 동안 원격 조종 허용 응답을 받지 못했습니다.',true,'Windows에서 허용 창이 떠 있는지 확인하세요. 창이 없으면 양쪽에서 연결을 끊고 새로 연결하세요.');
   },30000);
   render();
  };
  $('link-ping').onclick=()=>{
   const session=active;if(!session||!session.open||session.recovering)return;
   clearTimeout(session.pingTimer);
   session.pingN=++session.sequence;session.pingAt=Date.now();
   if(!transmit(session,{t:'ping',n:session.pingN})){
    session.pingN=0;diagnostic('ping','연결 확인 요청 전송 실패','error');feedback('연결 확인을 보내지 못했습니다.',true,NETWORK_NEXT);return;
   }
   diagnostic('ping','상대 기기 응답 대기 중');feedback('연결 확인 응답을 기다리는 중입니다.');
   session.pingTimer=setTimeout(()=>{
    session.pingN=0;diagnostic('ping','5초 동안 응답 없음','error');
    feedback('상대 기기에서 연결 확인에 응답하지 않았습니다.',true,'상대의 매크로 창이 열려 있고 휴대폰 화면이 켜져 있는지 확인하세요. '+NETWORK_NEXT);
   },5000);
  };
  window.addEventListener('pagehide',reset);
  reset();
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
  if(data.kind==='link-copied'){
   if(!$('link-out-field').hidden)feedback(data.ok?'코드를 복사했습니다.':'클립보드에 복사하지 못했습니다.',!data.ok,data.ok?'':'선택된 코드를 직접 복사하세요.');
   return;
  }
  if(!session||!session.open||data.session!==session.id)return;
  if(data.kind==='link-grant'){
   session.decided=true;session.serving=data.ok===true;
   const sent=transmit(session,{t:'grant',ok:session.serving});render();
   if(!sent)feedback('이 PC의 허용 결정을 상대 기기에 보내지 못했습니다.',true,RECONNECT);
  }
  if(data.kind==='link-result'){
   if(!sequence(data.n))return;
   const result=String(data.text||'').slice(0,160);
   const sent=transmit(session,{t:'done',n:data.n,ok:data.ok===true,text:result});
   if(!session.busy||session.busy.n!==data.n)return;
   const id=session.busy.id;session.busy=null;clearTimeout(session.busyTimer);
   const outcome=data.ok===true?'성공':'실패';
   commandStatus(REMOTE_LABELS[id]+' · '+outcome+(sent?' · 결과 전송':' · 결과 전송 실패'),sent&&data.ok===true?'ok':'error');
   if(!sent)feedback('PC의 명령 결과를 상대 기기에 보내지 못했습니다.',true,'연결 확인을 누르고 PC에서 명령이 실행됐는지 확인하세요.');
   else if(data.ok!==true)feedback(result||'PC에서 명령을 실행하지 못했습니다.',true,'이 PC의 조종 권한과 명령 실행 상태를 확인하세요.');
   else feedback();
  }
 }
 window.deviceLink={setup,paint,receive,reset,core:{checkCandidates,encodeCode,decodeCode,fingerprint,verifyNumber,parseFrame,PREFIX,MAX_CODE,MAX_FRAME}};
})();
