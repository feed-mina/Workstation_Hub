(() => {
  let state=null,selected='';
  const chosenDays={}, chosenSources=new Map(), volumeDrafts=new Map();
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
    const current=actual===null?'현재 볼륨 확인 중':'현재 볼륨 '+actual+'%';
    const label=element('label',null);
    const description=element('span',current+(speaker.muted?' · 음소거':''));
    label.append(description);
    row.append(label);
    if(speaker.canSetVolume) {
      const slider=element('input');
      slider.type='range';slider.min='0';slider.max='100';slider.step='1';
      slider.setAttribute('aria-label','구글 스피커 볼륨');
      slider.value=String(volumeDrafts.get(key)??actual??45);
      slider.disabled=!!state.busy;
      const apply=element('button','볼륨 적용');
      const showValue=()=>{
        description.textContent=current+(speaker.muted?' · 음소거':'')+' · 설정 '+slider.value+'%';
      };
      showValue();
      slider.oninput=()=>{volumeDrafts.set(key,Number(slider.value));showValue();};
      label.append(slider);
      apply.disabled=!!state.busy;
      apply.onclick=()=>{
        volumeDrafts.delete(key);
        press(apply);
        request('speaker-volume',slider.value);
      };
      row.append(apply);
    }
    if(speaker.canUnmute)row.append(button('음소거 해제','speaker-unmute'));
    node.append(row);
  }
  function currentRoom() { return state?.rooms.find(room=>room.id===selected); }
  function windowStatus(sensor) {
    if(!sensor||!sensor.available)return status(sensor,'연결 전');
    return sensor.state==='on'?'열림':sensor.state==='off'?'닫힘':text(sensor.state);
  }
  function render(snapshot) {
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
    if(room.playbackIssue) {
      music.append(element('p',room.playbackIssue));
      const connect=element('button','이 방 스피커 설정');
      connect.disabled=!!state.busy;
      connect.onclick=()=>send('smart-settings',{roomId:room.id});
      controls(music,[connect]);
    }
    speakerControls(music,room);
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
    const playback=state.playback;
    const output=playback?.mode==='video'?'미니PC 작은 창':playback?.room?'구글 스피커 · '+playback.room:'구글 스피커';
    const now=element('div',null,'sensor-line');
    now.setAttribute('aria-label','지금 재생');
    now.append(element('b',playback?.title||(playback?'제목 확인 대기':'재생 중인 항목 없음'),'playback-title'));
    if(playback)now.append(element('p',output+' · '+playback.state));
    music.append(now);
    controls(music,[
      button('화면 작게 띄우기','youtube-video',source?.video===true,source?.id),
      button('소리만 듣기','youtube-audio',room.playMusic===true&&source?.audio===true,source?.id),
      button('정지','youtube-stop',state.stopPlayback===true)
    ]);
    if(source&&!source.audio)music.append(element('small','스피커에서 들으려면 YouTube Music 주소를 연결하세요.'));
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
    details.append(archive,sensors);
  }
  $('smart-settings').onclick=()=>send('smart-settings');
  window.smartHomeView={render,currentRoom,windowStatus,status,request,busy:()=>!!state?.busy};
})();
