(() => {
  const query = new URLSearchParams(location.search);
  const validVideo = /^[A-Za-z0-9_-]{11}$/;
  const video = query.get('v');
  const list = query.get('list');
  const autoplay = query.get('autoplay') === '0' ? 0 : 1;
  const post = (state, id) => window.chrome?.webview?.postMessage({state, video:id || ''});
  const fail = () => {
    clearTimeout(loadTimeout);
    clearInterval(trackTimer);
    post('error');
  };
  let player, trackTimer, lastMessage, checkedStart = false;
  const loadTimeout = setTimeout(fail, 12000);

  function update() {
    const state = player.getPlayerState();
    const statuses = {0:'ended',1:'playing',2:'paused',3:'buffering'};
    if (!statuses[state]) return;
    if (state === 1 && !checkedStart && video && list) {
      const videos = player.getPlaylist();
      if (videos?.length) {
        checkedStart = true;
        const start = videos.indexOf(video);
        if (start >= 0 && start !== player.getPlaylistIndex()) {
          player.playVideoAt(start);
          return;
        }
      }
    }
    let id = '';
    if (state === 1 || state === 2) {
      try { id = new URL(player.getVideoUrl()).searchParams.get('v'); } catch {}
      if (!validVideo.test(id || '')) return;
    }
    const message = statuses[state] + (id || '');
    if (message === lastMessage) return;
    lastMessage = message;
    post(statuses[state], id);
  }

  if (!(video && validVideo.test(video)) && !(list && /^[A-Za-z0-9_-]{2,128}$/.test(list))) {
    fail();
    return;
  }
  window.onYouTubeIframeAPIReady = () => {
    player = new YT.Player('player', {
      width:'100%', height:'100%',
      videoId:video || undefined,
      playerVars:{
        origin:location.origin, autoplay, playsinline:1,
        ...(list ? {listType:'playlist',list} : {})
      },
      events:{
        onReady:() => {
          clearTimeout(loadTimeout);
          post('ready');
          trackTimer = setInterval(update, 700);
        },
        onStateChange:update,
        onError:fail,
        onAutoplayBlocked:() => post('ready')
      }
    });
  };
  const script = document.createElement('script');
  script.src = 'https://www.youtube.com/iframe_api';
  script.onerror = fail;
  document.head.append(script);
})();
