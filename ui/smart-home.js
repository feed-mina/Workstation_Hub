(() => {
  let state=null,selected='',volumeInput=null;
  const chosenDays={}, chosenSources=new Map(), chosenOutputs=new Map(), volumeDrafts=new Map();
  try { selected=localStorage.getItem('smart-room')||''; } catch {}
  const labels={cleaning:'청소 중',docked:'충전대',returning:'복귀 중',paused:'일시정지',idle:'대기',error:'기기 확인 필요',playing:'재생 중',recording:'녹화 중',streaming:'스트리밍 중',running:'작동 중',open:'열림',closed:'닫힘',off:'꺼짐',on:'켜짐'};
  const text=value=>labels[value]||value;
  function element(tag,content,className) {
    const node=document.createElement(tag);
    if(content!=null)node.textContent=content;
    if(className)node.className=className;
    return node;
  }
  function request(action,itemId) { send('smart',{action,roomId:selected,itemId}); }
  function button(label,action,enabled=true,itemId=null) {
    const node=element('button',label);
    node.disabled=!enabled||!!state?.busy;
    node.onclick=()=>{press(node);request(action,itemId);};
    return node;
  }
  function status(entity,empty) { return !entity?empty:entity.available?text(entity.state):'확인 불가'; }
  function card(title,description) {
    const node=element('article',null,'device-card');
    node.append(element('h2',title),element('p',description));
    return node;
  }
  function controls(node,buttons) {
    const row=element('div',null,'device-controls');
    row.append(...buttons);node.append(row);
  }
  function speakerControls(node,room) {
    const speaker=room.speaker;
    if(!speaker)return;
    const actual=Number.isInteger(speaker.volume)?speaker.volume:null;
    const key=room.id+'|'+speaker.id;
    const row=element('div',null,'device-controls speaker-volume');
    const current=actual===null?'현재 볼륨 확인 불가':'현재 볼륨 '+actual+'%';
    const label=element('label',null);
    const description=element('span',current+(speaker.muted?' · 음소거':''));
    label.append(description);
    row.append(label);
    const input=volumeInput=element('input');
    input.type=actual===null?'number':'range';input.min='0';input.max='100';input.step='1';
    input.setAttribute('aria-label','구글 스피커 설정 볼륨 (%)');
    input.placeholder='0~100';
    const valid=value=>/^\d{1,3}$/.test(value)&&Number(value)<=100;
    const draft=volumeDrafts.get(key);
    input.value=String((actual===null||valid(draft)?draft:null)??actual??'');
    input.disabled=!!state.busy||!speaker.canSetVolume;
    const apply=element('button','볼륨 적용');
    const showValue=()=>{
      description.textContent=current+(speaker.muted?' · 음소거':'')+(valid(input.value)?' · 설정 '+input.value+'%':' · 설정할 볼륨 (%)');
      apply.disabled=input.disabled||!valid(input.value);
    };
    showValue();
    input.oninput=()=>{volumeDrafts.set(key,input.value);showValue();};
    label.append(input);
    apply.onclick=()=>{
      if(apply.disabled)return;
      volumeDrafts.delete(key);
      press(apply);
      request('speaker-volume',input.value);
    };
    row.append(apply);
    if(speaker.canUnmute)row.append(button('음소거 해제','speaker-unmute'));
    node.append(row);
    if(!speaker.canSetVolume)node.append(element('small',speaker.available?'Home Assistant에서 볼륨 조절 지원을 확인하세요.':'Home Assistant에서 스피커 연결을 확인하세요.'));
  }
  const reservationStatuses={scheduled:'예약됨',waiting:'전달 대기',sent:'스피커로 전달됨',missed:'시간 지남',expired:'공유 만료',
    expires_before:'예약 전 공유 만료',revoked:'공유 해제'};
  const reservationModes={full:'전체',summary5:'요약 5분',summary10:'요약 10분'};
  function reservationRow(list,title,detail,actions=[]) {
    const row=element('li',null,actions.length?'sensor-line speaker-routine':'sensor-line');
    const description=element('div');
    description.append(element('b',title),element('small',detail));
    row.append(description);
    if(actions.length) {
      const buttons=element('div',null,'speaker-routine-actions');
      buttons.append(...actions);
      row.append(buttons);
    }
    list.append(row);
  }
  function reservationsCard(room) {
    const data=room.speakerReservations;
    if(!data)return null;
    const panel=card('예약 재생','한국 시간 · 집 자동화와 Work-Cycle');
    const actual=Number.isInteger(room.speaker?.volume)?room.speaker.volume+'%':'확인 불가';
    const preset=Number.isInteger(data.presetVolume)?data.presetVolume+'%':'확인 불가';
    panel.append(element('p','예약 안내 볼륨 '+preset+(preset==='확인 불가'?'':' · '+data.settingStatus)),
      element('p','스피커 현재 볼륨 '+actual+(room.speaker?.muted?' · 음소거':'')));
    controls(panel,[button('Work-Cycle 예약·볼륨 설정','speaker-work-cycle')]);
    const heading=element('div',null,'row');
    heading.append(element('h3','집 자동화 · 매일'),button('+ 추가','speaker-routine-add',data.canAdd===true));
    panel.append(heading);
    if(data.speechChosen===false)panel.append(element('small','새 예약을 추가하려면 스마트홈 설정에서 음성 읽기 엔진을 고르세요.'));
    const daily=element('ul',null,'speaker-reservation-list');
    for(const row of data.home||[]) {
      const enabled=row.enabled===true;
      const label=enabled?'끄기':'켜기';
      const toggle=button(label,enabled?'speaker-routine-off':'speaker-routine-on',Boolean(row.id)&&row.canToggle===true,row.id);
      toggle.setAttribute('aria-label',row.title+' 예약 '+label);
      const edit=button('시간 변경','speaker-routine-time',row.canEdit===true,row.id);
      edit.setAttribute('aria-label',row.title+' 예약 시간 변경');
      reservationRow(daily,(row.time||'시간 확인 불가')+' · '+row.title,
        [row.status,row.next?'다음 '+row.next:'',row.last?'마지막 실행 시작 '+row.last:'실행 기록 확인 불가'].filter(Boolean).join(' · '),[edit,toggle]);
    }
    panel.append(daily.children.length?daily:element('p','반복 안내를 확인할 수 없습니다.'));
    if((data.home||[]).some(row=>!row.time))
      panel.append(element('small','시간을 불러오려면 Home Assistant 관리자 연결을 확인하세요.'));
    panel.append(element('h3','Work-Cycle · 회의록 예약'));
    const reports=element('ul',null,'speaker-reservation-list');
    if(data.workCycleReady) {
      for(const row of data.workCycle||[])reservationRow(reports,row.at+' · '+row.title,
        [reservationStatuses[row.status]||'상태 미확인',reservationModes[row.mode],row.sentAt?'전달 '+row.sentAt:''].filter(Boolean).join(' · '));
      panel.append(reports.children.length?reports:element('p','오늘 이후 예약이 없습니다.'));
      if(data.checkedAt)panel.append(element('small','마지막 조회 '+data.checkedAt+' KST'));
      if(data.truncated)panel.append(element('small','최근 예약 30개를 표시합니다. 전체 목록은 Work-Cycle에서 확인하세요.'));
    } else panel.append(element('p','Work-Cycle 예약을 조회할 수 없습니다. 연결 상태를 확인하거나 Work-Cycle에서 확인하세요.'));
    panel.append(element('small','실행 시작과 스피커 전달은 실제 음성 재생 확인과 구분됩니다.'));
    return panel;
  }
  function reservationSetupCard(room) {
    const panel=card('예약 재생','예약 재생에 쓸 구글 스피커와 음성 읽기 엔진을 고르세요.');
    panel.append(element('small','고른 스피커를 연결한 방에 예약 재생 카드가 나옵니다. 고른 값은 이 PC에만 저장합니다.'));
    const open=element('button','예약 재생 설정');
    open.disabled=!!state.busy;
    open.onclick=()=>send('smart-settings',{roomId:room.id});
    controls(panel,[open]);
    return panel;
  }
  // Where YouTube sound should come out for this room. Kept in this screen's own storage on this PC.
  // Until someone chooses, a room whose speaker can play music keeps sending "소리만 듣기" to that speaker.
  function playbackOutput(node,room) {
    const select=element('select');
    select.setAttribute('aria-label','소리 나올 곳');
    for(const [value,name] of [['computer','컴퓨터'],['google','구글 스피커']]) {
      const option=element('option',name);
      option.value=value;select.append(option);
    }
    let output=chosenOutputs.get(room.id);
    if(output===undefined)try {output=localStorage.getItem('youtube-output-'+room.id);} catch {}
    select.value=output==='google'||output==='computer'?output:room.playMusic===true?'google':'computer';
    select.disabled=!!state.busy;
    select.onchange=()=>{
      chosenOutputs.set(room.id,select.value);
      try {localStorage.setItem('youtube-output-'+room.id,select.value);} catch {}
      render(state);
      $('smart-cards').querySelector('select[aria-label="소리 나올 곳"]')?.focus();
    };
    const label=element('label','소리 나올 곳');
    controls(node,[label,select]);
    return select.value;
  }
  function currentRoom() { return state?.rooms.find(room=>room.id===selected); }
  function windowStatus(sensor) {
    if(!sensor||!sensor.available)return status(sensor,'연결 전');
    return sensor.state==='on'?'열림':sensor.state==='off'?'닫힘':text(sensor.state);
  }
  function render(snapshot) {
    const refocusVolume=volumeInput && document.activeElement===volumeInput;
    volumeInput=null;
    if(!snapshot) { state=null;return; }
    state=snapshot;
    $('smart-settings').disabled=!!state.busy;
    if(!state.rooms.some(room=>room.id===selected))selected=state.rooms[0]?.id||'';
    const room=currentRoom();
    $('smart-status').textContent=state.status;
    $('smart-updated').textContent=state.updatedUtc?'HA 확인 · '+new Date(state.updatedUtc).toLocaleTimeString('ko-KR'):'설정에서 집과 기기를 연결하세요.';
    $('smart-status').classList.toggle('connected',state.connected);
    $('smart-error').textContent=state.error||'';
    $('smart-rooms').replaceChildren();
    for(const item of state.rooms) {
      const tab=element('button',item.name);
      tab.setAttribute('aria-pressed',String(item.id===selected));
      tab.onclick=()=>{selected=item.id;try{localStorage.setItem('smart-room',selected);}catch{}render(state);paintHome(model.home);window.roomView.sync();};
      $('smart-rooms').append(tab);
    }
    const cards=$('smart-cards'),details=$('smart-details');
    cards.replaceChildren();details.replaceChildren();
    if(!room)return;
    const vacuum=card('청소',status(room.vacuum,'청소기를 연결하세요.'));
    controls(vacuum,[button('시작','start',room.start),button('일시정지','pause',room.pause),button('복귀','return',room.home)]);
    controls(vacuum,[button('이 방 다시 청소','room-clean',room.roomClean)]);
    if(!room.roomClean)vacuum.append(element('small','방별 청소는 HA에서 검증한 스크립트를 연결하면 켜집니다.'));
    const speaker=room.speaker;
    const music=card('구글 스피커 연결',speaker?speaker.name+' · '+status(speaker,'연결 전'):'이 방에 연결된 스피커 없음');
    speakerControls(music,room);
    if(room.playbackIssue) {
      music.append(element('p',room.playbackIssue));
      const connect=element('button','이 방 스피커 설정');
      connect.disabled=!!state.busy;
      connect.onclick=()=>send('smart-settings',{roomId:room.id});
      controls(music,[connect]);
    }
    const sources=room.youtubeSources||[];
    let stored=chosenSources.get(room.id);
    if(stored===undefined)try {stored=localStorage.getItem('youtube-source-'+room.id);} catch {}
    const source=sources.find(item=>item.id===stored)||sources[0];
    controls(music,[button('유튜브 보관함 열기','youtube-library'),button('링크 연결','youtube-add')]);
    if(sources.length) {
      const select=element('select');
      select.setAttribute('aria-label','연결한 영상·재생목록');
      select.disabled=!!state.busy;
      for(const item of sources) {
        const option=element('option',item.name);
        option.value=item.id;select.append(option);
      }
      select.value=source.id;
      select.onchange=()=>{
        chosenSources.set(room.id,select.value);
        try {localStorage.setItem('youtube-source-'+room.id,select.value);}catch{}
        render(state);
        $('smart-cards').querySelector('select[aria-label="연결한 영상·재생목록"]')?.focus();
      };
      controls(music,[select,button('링크 제거','youtube-remove',true,source.id)]);
    } else music.append(element('small','보관함에서 영상이나 재생목록을 연 뒤 주소를 연결하세요.'));
    const destination=state.playbackOutputs?playbackOutput(music,room):null;
    const computerAudio=destination==='computer';
    const playback=state.playback;
    const output=playback?.mode==='video'?'작은 창 · '+(playback.output||'Windows 소리 출력'):playback?.room?'구글 스피커 · '+playback.room:'구글 스피커';
    const now=element('div',null,'sensor-line');
    now.setAttribute('aria-label','지금 재생');
    now.append(element('b',playback?.title||(playback?'제목 확인 대기':'재생 중인 항목 없음'),'playback-title'));
    if(playback)now.append(element('p',output+' · '+playback.state));
    music.append(now);
    controls(music,[
      button('화면 작게 띄우기',destination==='google'?'youtube-video-google':'youtube-video',source?.video===true,source?.id),
      button('소리만 듣기',computerAudio?'youtube-audio-computer':'youtube-audio',
        computerAudio?source?.computerAudio===true:room.playMusic===true&&source?.audio===true,source?.id),
      button('정지','youtube-stop',state.stopPlayback===true)
    ]);
    if(source?.video===true||playback?.mode==='video') {
      music.append(element('small','작은 창의 소리를 구글 스피커로 들으려면 블루투스로 연결한 뒤 Windows 출력에서 스피커를 선택하고 음소거를 해제하세요.'));
      controls(music,[button('Windows 소리 출력 설정','youtube-output')]);
    }
    if(destination==='google')music.append(element('small','구글 스피커: 소리만 듣기는 이 방에 연결한 스피커로 재생합니다. 작은 창은 바로 재생하지 않으니 Windows 소리 출력에서 스피커를 고른 뒤 재생을 누르세요.'));
    if(computerAudio&&source?.computerAudio)music.append(element('small','컴퓨터: 소리만 듣기는 YouTube Music을 브라우저에서 엽니다. 재생과 정지는 브라우저에서 하세요.'));
    if(source&&!(computerAudio?source.computerAudio:source.audio))music.append(element('small',computerAudio?
      '컴퓨터에서 소리만 들으려면 YouTube Music 주소를 연결하세요. 일반 유튜브는 작은 창에서 볼 수 있습니다.':
      '소리만 듣기에 사용할 YouTube Music 곡 또는 Music Assistant 재생목록의 주소를 연결하세요.'));
    const sensors=card('집 상태','');
    sensors.append(element('div','창문 · '+windowStatus(room.window),'sensor-line'),element('div','건조기 · '+status(room.dryer,'연결 전'),'sensor-line'));
    if(room.camera||room.cameraPreview) sensors.append(element('div','CCTV · '+status(room.camera,'확인 불가'),'sensor-line'));
    const archive=card('영상 보관',state.archive?.status||'영상 기록을 확인하세요.');
    controls(archive,[button('영상 가져오기','import'),button('전송 폴더','open-inbox'),button('보관 폴더','open-archive')]);
    archive.append(element('small',[state.watch?'폴더 수집 켜짐':'폴더 수집 꺼짐',state.daily?'예약 편집 켜짐':'예약 편집 꺼짐',state.autoUpload?'자동 업로드 켜짐':'업로드 확인 후 실행'].join(' · ')));
    const photos=(state.archive?.photoCounts||[]).filter(item=>item.roomId===room.id);
    for(const collection of photos.slice(-3))archive.append(element('p',`${collection.day} · 사진 ${collection.count.toLocaleString()}장 · 최대 수집 간격 ${Math.round(collection.longestGapSeconds)}초`,'archive-note'));
    const items=(state.archive?.items||[]).filter(item=>item.roomId===room.id);
    for(const item of items.slice(0,8)) {
      const row=element('div',null,'archive-row');
      row.append(element('b',item.name),element('small',`${item.day} · ${item.state} · ${(item.bytes/1048576).toFixed(1)}MB`));
      if(!item.used)row.append(button(item.dateConfirmed?'촬영 시각 수정':'촬영 시각 확인','date',true,item.id));
      archive.append(row);
    }
    const tenMinuteClips=state.videoMode==='clips10';
    const datedItems=items.filter(item=>item.dateConfirmed&&(!tenMinuteClips||!item.image));
    const days=[...new Set([...datedItems.map(item=>item.day),...(!tenMinuteClips?photos.map(item=>item.day):[])])].sort().reverse();
    if(days.length) {
      const date=document.createElement('select');date.setAttribute('aria-label','편집할 촬영 날짜');
      for(const day of days) { const option=element('option',day);option.value=day;date.append(option); }
      if(days.includes(chosenDays[room.id]))date.value=chosenDays[room.id];
      date.onchange=()=>{chosenDays[room.id]=date.value;};
      const prepare=element('button',tenMinuteClips?'10분 타임랩스 만들기':'선택한 날짜 편집');prepare.disabled=!!state.busy;prepare.onclick=()=>request('prepare',date.value);
      const row=element('div',null,'device-controls');row.append(date,prepare);archive.append(row);
    }
    for(const job of (state.archive?.jobs||[]).filter(item=>item.roomId===room.id).slice(0,8)) {
      const row=element('div',null,'archive-row');
      row.append(element('b',job.day+(job.mode==='clips10'?' · 타임랩스 10분':'')+' · 원본 '+job.count+'개'),element('p',job.detail));
      if(job.extra>0)row.append(element('small','늦게 도착한 원본 '+job.extra+'개 · 기존 작업에는 자동 추가되지 않습니다.'));
      const actions=[];
      if(job.extra>0)actions.push(button('늦게 온 원본만 추가 편집','prepare-extra',true,job.id));
      if(['ready','processing','upload-retry','uploading','done'].includes(job.state))actions.push(button(job.state==='done'?'비공개 영상 보기':'완성 영상 보기','open-job',true,job.id));
      if(job.state==='ready')actions.push(button('비공개 업로드','upload',state.youtubeConnected,job.id));
      if(['error','upload-retry','processing'].includes(job.state))actions.push(button('재시도','retry',true,job.id));
      if(job.state==='review')actions.push(button('업로드 결과 확인','resolve-upload',true,job.id));
      if(actions.length)controls(row,actions);
      archive.append(row);
    }
    if(!items.length&&!photos.length)archive.append(element('p','가져온 영상이 없습니다. U+ 앱에서 갤러리에 저장한 파일을 전송 폴더에 넣거나 직접 선택하세요.','archive-note'));
    cards.append(vacuum,music);
    if(refocusVolume && volumeInput && !volumeInput.disabled)volumeInput.focus({preventScroll:true});
    const reservations=reservationsCard(room);
    if(reservations)details.append(reservations);
    else if(room.reservationSetup)details.append(reservationSetupCard(room));
    details.append(archive,sensors);
  }
  $('smart-settings').onclick=()=>send('smart-settings');
  window.smartHomeView={render,currentRoom,windowStatus,status,request,busy:()=>!!state?.busy};
})();
