import React, { useEffect, useRef, useState } from 'react';
import {
  Alert, AppState, Image, KeyboardAvoidingView, Linking, Modal, Platform, Pressable,
  ScrollView, StatusBar, Text, TextInput, useWindowDimensions, View,
} from 'react-native';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Clipboard from 'expo-clipboard';
import * as Device from 'expo-device';
import { useEvent } from 'expo';
import { useVideoPlayer, VideoView } from 'expo-video';
import {
  cameraStream, checkHome, CITIES, controlVacuum, discoverHomeDevices, httpsOrigin, makeConnection, readVacuum,
  supportsVacuum, VACUUM_BUTTONS, VACUUM_STATES, weeklyWeather,
} from './services';
import { styles as s } from './styles';
import WidgetCalendar from './WidgetCalendar';

const MASCOT = { uri: 'data:image/webp;base64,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' };
const TABS = [
  ['macro', '매크로', '매크로 패드'], ['performance', '성능', '휴대폰 성능'],
  ['home', '스마트홈', '스마트홈'], ['log', '기록', '작업 기록'],
  ['developer', '개발자', '개발자 컨트롤'], ['widgets', '위젯', '보조 위젯'],
];
const LINKS = {
  workCycle: 'https://work-cycle.evolvix.workers.dev/',
  chatgpt: 'https://chatgpt.com/',
  claude: 'https://claude.ai/new',
  youtube: 'https://www.youtube.com/upload',
  blog: 'https://blog.naver.com/GoBlogWrite.naver',
};
const START_APPS = [
  { label: 'ChatGPT', links: [['ChatGPT 열기', LINKS.chatgpt]] },
  { label: 'Claude', links: [['Claude 열기', LINKS.claude]] },
  { label: 'ChatGPT + Claude', links: [['ChatGPT 열기', LINKS.chatgpt], ['Claude 열기', LINKS.claude]] },
];
const EMPTY_CONNECTION = { origin: '', token: '', camera: '', vacuum: '' };
const LOG_KEY = 'workstation-hub-expo-preview:log';
const HOME_ADDRESSES_KEY = 'workstation-hub-expo-preview:home-addresses';
const ROOMS = ['작업실', '거실', '세탁실'];
const dateStamp = date => date.toLocaleTimeString('ko-KR', { hour: '2-digit', minute: '2-digit', hour12: false });

function Button({ label, onPress, selected, disabled, primary }) {
  const accessibilityState = { disabled: Boolean(disabled) };
  if (selected !== undefined) accessibilityState.selected = selected;
  return (
    <Pressable accessibilityRole="button" accessibilityState={accessibilityState} disabled={disabled}
      onPress={onPress} style={({ pressed }) => [
        s.button, primary && s.primary, selected && s.selected, pressed && s.pressed, disabled && s.disabled,
      ]}>
      <Text style={[s.buttonText, primary && s.primaryText]}>{label}</Text>
    </Pressable>
  );
}

function MacroKey({ action, icon, label, detail, active, children }) {
  const { width } = useWindowDimensions();
  const tileWidth = (Math.min(width, 570) - 40) / 3 - 2;
  return (
    <View style={[s.tile, { width: tileWidth }, active && s.tileActive]}>
      <Pressable style={({ pressed }) => [s.tilePress, pressed && s.pressed]}
        onPress={action} accessibilityRole="button" accessibilityLabel={label}
        accessibilityHint={detail} accessibilityState={active === undefined ? {} : { selected: active }}>
        <View style={s.tileAccent} />
        <Ionicons name={icon} size={24} color="#284b39" />
        <Text style={s.tileLabel}>{label}</Text>
        <Text style={s.tileDetail}>{detail}</Text>
      </Pressable>
      {children}
    </View>
  );
}

function Card({ title, children }) {
  return <View style={s.card}>{title && <Text style={s.cardTitle}>{title}</Text>}{children}</View>;
}

function Field({ label, value, onChangeText, placeholder, secret, multiline, onFocus, editable = true }) {
  return (
    <View style={s.field}>
      <Text style={s.muted}>{label}</Text>
      <TextInput accessibilityLabel={label} style={[s.input, multiline && s.multiline]}
        value={value} onChangeText={onChangeText} placeholder={placeholder}
        placeholderTextColor="#a6beae" autoCorrect={false} autoCapitalize={multiline ? 'sentences' : 'none'}
        secureTextEntry={secret} multiline={multiline} editable={editable} onFocus={onFocus} />
    </View>
  );
}

function formatBytes(bytes) {
  return typeof bytes === 'number' && Number.isFinite(bytes) ? (bytes / 1e9).toFixed(1) + ' GB' : '정보 없음';
}

function Performance() {
  const [disk, setDisk] = useState(null);
  useEffect(() => {
    if (Platform.OS !== 'android') return;
    let active = true;
    import('expo-file-system').then(({ Paths }) => {
      if (active) setDisk({ free: Paths.availableDiskSpace, total: Paths.totalDiskSpace });
    }).catch(() => {});
    return () => { active = false; };
  }, []);
  return (
    <>
      <Card title="이 휴대폰"><Text style={s.muted}>{Device.modelName || '기기 이름을 확인할 수 없어요.'}</Text></Card>
      <Card title="전체 메모리"><Text style={s.value}>{formatBytes(Device.totalMemory)}</Text></Card>
      <Card title="내부 저장공간">{disk ? <><Text style={s.value}>{formatBytes(disk.free)} 여유</Text><Text style={s.muted}>전체 {formatBytes(disk.total)}</Text></> : <Text style={s.muted}>Android에서 저장공간 수치를 확인할 수 있어요.</Text>}</Card>
      <Text style={s.muted}>실시간 메모리 사용률, CPU·GPU와 온도는 Android 전용 앱의 지원 범위를 따릅니다.</Text>
    </>
  );
}

function Widgets({ openExternal, workCycle }) {
  const [now, setNow] = useState(() => new Date());
  const [city, setCity] = useState('시흥 배곧');
  const [forecast, setForecast] = useState({ data: null });
  const [retry, setRetry] = useState(0);
  useEffect(() => {
    const timer = setInterval(() => setNow(new Date()), 15000);
    return () => clearInterval(timer);
  }, []);
  useEffect(() => {
    let active = true;
    setForecast({ data: null });
    weeklyWeather(city).then(
      data => { if (active) setForecast({ data }); },
      error => { if (active) setForecast({ error: error.message }); },
    );
    return () => { active = false; };
  }, [city, retry]);
  return (
    <WidgetCalendar now={now} workCycle={workCycle} Button={Button} Card={Card} Field={Field} openExternal={openExternal}
      extraLinks={[["ChatGPT 웹", LINKS.chatgpt], ["Claude 웹", LINKS.claude]]}>
      <Card title="주간 날씨">
        <View style={s.actions}>
          {Object.keys(CITIES).map(name => <Button key={name} label={name} selected={city === name} onPress={() => setCity(name)} />)}
        </View>
        {forecast.error ? <><Text style={s.muted}>날씨를 불러오지 못했어요.</Text><Button label="다시 불러오기" onPress={() => setRetry(n => n + 1)} /></> :
          forecast.data ? forecast.data.map(({ date, description, high, low }) =>
            <View key={date} style={s.weather}><Text style={s.body}>{date.slice(5).replace('-', '/')}</Text><Text style={s.muted}>{description} {high}° / {low}°</Text></View>) :
            <Text style={s.muted}>불러오는 중</Text>}
        <Text style={s.muted}>예보 제공 Open-Meteo</Text>
      </Card>
    </WidgetCalendar>
  );
}

function CameraPlayer({ uri }) {
  const player = useVideoPlayer({ uri, contentType: 'hls' }, player => {
    player.muted = true;
    player.play();
  });
  const { status } = useEvent(player, 'statusChange', { status: player.status });
  return (
    <>
      <VideoView player={player} nativeControls contentFit="contain" style={s.video} />
      {status === 'error' ?
        <Text accessibilityRole="alert" style={s.error}>영상을 재생할 수 없어요. Home Assistant에서 카메라가 재생되는지 확인해 주세요.</Text> :
        <Text style={s.muted}>{status === 'readyToPlay' ? 'Home Assistant 실시간 영상' : '영상 불러오는 중'}</Text>}
    </>
  );
}

function Camera({ connection, openSettings, openExternal }) {
  const [result, setResult] = useState({});
  const [retry, setRetry] = useState(0);
  useEffect(() => {
    if (!connection?.camera) return;
    const controller = new AbortController();
    setResult({});
    cameraStream(connection, controller.signal).then(
      uri => { if (!controller.signal.aborted) setResult({ uri }); },
      error => { if (!controller.signal.aborted) setResult({ error: error.message }); },
    );
    return () => controller.abort();
  }, [connection, retry]);
  if (!connection?.camera) {
    return <>
      <View style={s.cameraEmpty}><Ionicons name="videocam-outline" size={32} color="#b8f392" />
        <Text style={s.cardTitle}>카메라 미연결</Text><Text style={s.muted}>연결하면 이곳에서 실시간 영상을 볼 수 있어요.</Text>
      </View>
      <Button label="카메라 연결 설정" primary onPress={openSettings} />
    </>;
  }
  return (
    <>
      {result.uri && <CameraPlayer uri={result.uri} />}
      {!result.uri && <View style={s.cameraEmpty}><Ionicons name="videocam-outline" size={32} color="#b8f392" />
        <Text style={s.body}>{result.error || '실시간 영상 연결 중'}</Text></View>}
      <View style={s.actions}>
        <Button label="다시 연결" onPress={() => { setResult({}); setRetry(value => value + 1); }} />
        <Button label="Home Assistant 열기" onPress={() => openExternal(connection.origin)} />
      </View>
    </>
  );
}

function WorkstationHub() {
  const [tab, setTab] = useState('macro');
  const [mode, setMode] = useState('대기');
  const [focus, setFocus] = useState(false);
  const [neon, setNeon] = useState(false);
  const [appChoice, setAppChoice] = useState(2);
  const [workCycle, setWorkCycle] = useState(LINKS.workCycle);
  const [draftLink, setDraftLink] = useState('');
  const [request, setRequest] = useState('Workstation Hub의 안드로이드 탭 6개를 점검해 줘.');
  const [sheet, setSheet] = useState(null);
  const [room, setRoom] = useState('작업실');
  const [log, setLog] = useState([]);
  const [loaded, setLoaded] = useState(false);
  const [connection, setConnection] = useState(null);
  const [draft, setDraft] = useState(EMPTY_CONNECTION);
  const [homeAddresses, setHomeAddresses] = useState([]);
  const [inventory, setInventory] = useState(null);
  const [homePicker, setHomePicker] = useState('');
  const [homeBusy, setHomeBusy] = useState('');
  const [vacuum, setVacuum] = useState({ state: null });
  const [demoVacuum, setDemoVacuum] = useState('docked');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [foreground, setForeground] = useState(AppState.currentState !== 'background');
  const scroll = useRef(null);
  const diskQueue = useRef(Promise.resolve());
  const commandInProgress = useRef(false);
  const vacuumRevision = useRef(0);

  useEffect(() => {
    let active = true;
    AsyncStorage.getItem(LOG_KEY).then(text => {
      if (!active || !text) return;
      const entries = JSON.parse(text);
      if (Array.isArray(entries)) setLog(current => [...current, ...entries].slice(0, 60));
    }).catch(() => {}).finally(() => { if (active) setLoaded(true); });
    AsyncStorage.getItem(HOME_ADDRESSES_KEY).then(text => {
      if (!active || !text) return;
      const addresses = JSON.parse(text);
      if (Array.isArray(addresses)) setHomeAddresses(addresses.filter(value => typeof value === 'string').slice(0, 6));
    }).catch(() => {});
    const change = AppState.addEventListener('change', state => setForeground(state === 'active'));
    return () => { active = false; change.remove(); };
  }, []);
  useEffect(() => {
    if (!loaded) return;
    const value = JSON.stringify(log);
    diskQueue.current = diskQueue.current.then(() => AsyncStorage.setItem(LOG_KEY, value)).catch(() => {});
  }, [log, loaded]);
  useEffect(() => {
    if (tab !== 'home' || !connection?.vacuum || !foreground) return;
    let active = true;
    let pending = false;
    async function refresh() {
      if (pending || commandInProgress.current) return;
      pending = true;
      const revision = vacuumRevision.current;
      try {
        const state = await readVacuum(connection);
        if (active && revision === vacuumRevision.current) setVacuum({ state });
      } catch (error) {
        if (active && revision === vacuumRevision.current) setVacuum({ state: null, error: error.message });
      } finally {
        pending = false;
      }
    }
    refresh();
    const timer = setInterval(refresh, 10000);
    return () => { active = false; clearInterval(timer); };
  }, [tab, connection, foreground]);

  function show(next) {
    if (next !== tab) scroll.current?.scrollTo({ y: 0, animated: false });
    setMessage('');
    setTab(next);
  }
  function record(label, title) {
    setLog(entries => [{ label, title, time: Date.now() }, ...entries].slice(0, 60));
  }
  async function openExternal(url) {
    try { await Linking.openURL(url); }
    catch { Alert.alert('화면을 열 수 없어요', '휴대폰에 사용할 수 있는 브라우저가 있는지 확인해 주세요.'); }
  }
  async function startWork() {
    setMode('업무');
    record('매크로', '업무 시작 · ' + START_APPS[appChoice].label);
    setSheet('work');
    await openExternal(workCycle);
  }
  function showSettings() {
    setDraft(connection ? { ...connection, token: '' } : { ...EMPTY_CONNECTION, origin: homeAddresses[0] || '' });
    setInventory(null);
    setHomePicker('');
    setMessage('');
    setSheet('settings');
  }
  function editHomeField(key, value) {
    if (key === 'origin' || key === 'token') {
      setInventory(null);
      setDraft(current => ({
        ...current, [key]: value,
        ...(key === 'origin' && current.origin.trim().replace(/\/$/, '') !== value.trim().replace(/\/$/, '') ?
          { camera: '', vacuum: '', token: '' } : {}),
      }));
    } else {
      setDraft(current => ({ ...current, [key]: value }));
    }
  }
  function homeDraft() {
    const origin = httpsOrigin(draft.origin);
    return { ...draft, origin, token: draft.token || (origin === connection?.origin ? connection.token : '') };
  }
  async function loadHomeDevices() {
    if (commandInProgress.current) return;
    commandInProgress.current = true;
    setBusy(true);
    setHomeBusy('discover');
    setMessage('');
    try {
      const target = makeConnection({ ...homeDraft(), camera: '', vacuum: '' });
      const devices = await discoverHomeDevices(target);
      const addresses = [target.origin, ...homeAddresses.filter(address => address !== target.origin)].slice(0, 6);
      await AsyncStorage.setItem(HOME_ADDRESSES_KEY, JSON.stringify(addresses)).catch(() => {});
      setHomeAddresses(addresses);
      setInventory(devices);
      setHomePicker(devices.vacuum.length ? 'vacuum' : 'camera');
      setMessage('청소기 ' + devices.vacuum.length + '대 · 카메라 ' + devices.camera.length + '대. 입력창을 눌러 선택하세요.');
    } catch (error) {
      setInventory(null);
      setMessage(error.message);
    } finally {
      commandInProgress.current = false;
      setBusy(false);
      setHomeBusy('');
    }
  }
  async function saveHome() {
    if (commandInProgress.current) return;
    commandInProgress.current = true;
    setBusy(true);
    setHomeBusy('save');
    setMessage('');
    try {
      const normalized = makeConnection(homeDraft());
      const state = await checkHome(normalized);
      const addresses = [normalized.origin, ...homeAddresses.filter(address => address !== normalized.origin)].slice(0, 6);
      await AsyncStorage.setItem(HOME_ADDRESSES_KEY, JSON.stringify(addresses)).catch(() => {});
      setHomeAddresses(addresses);
      setVacuum({ state });
      setConnection(normalized);
      setDraft(EMPTY_CONNECTION);
      setSheet(null);
      setMessage('Home Assistant 연결을 저장했어요.');
    } catch (error) {
      setMessage(error.message);
    } finally {
      commandInProgress.current = false;
      setBusy(false);
      setHomeBusy('');
    }
  }
  async function runVacuum(action) {
    if (!connection) {
      setDemoVacuum(action.demo);
      record('체험', action.title + ' · 로봇청소기 예시');
      return;
    }
    if (commandInProgress.current || !supportsVacuum(vacuum.state, action.id)) return;
    commandInProgress.current = true;
    vacuumRevision.current++;
    setBusy(true);
    setMessage('');
    try {
      await controlVacuum(connection, action.id);
      setMessage(action.title + ' 명령을 보냈어요.');
      record('스마트홈', action.title + ' 명령 요청');
      try { setVacuum({ state: await readVacuum(connection) }); }
      catch (error) { setVacuum({ state: null, error: error.message }); }
    } catch (error) {
      setMessage(error.message);
    } finally {
      commandInProgress.current = false;
      setBusy(false);
    }
  }
  async function copyRequest() {
    const content = request.trim();
    if (!content) { setMessage('복사할 요청문을 입력해 주세요.'); return; }
    try {
      await Clipboard.setStringAsync(content);
      record('개발자', 'Codex 요청문 복사');
      setMessage('복사했어요. ChatGPT에서 붙여넣을 수 있어요.');
    } catch {
      setMessage('클립보드에 복사하지 못했어요.');
    }
  }
  async function phoneSound() {
    if (Platform.OS !== 'android') { Alert.alert('미디어 소리', '휴대폰의 볼륨 버튼으로 조절할 수 있어요.'); return; }
    try { await Linking.sendIntent('android.settings.SOUND_SETTINGS'); }
    catch { Alert.alert('미디어 소리', '휴대폰의 볼륨 버튼으로 조절할 수 있어요.'); }
  }
  function dismissSheet() {
    if (busy) return;
    if (sheet === 'settings') { setDraft(EMPTY_CONNECTION); setMessage(''); }
    setSheet(null);
  }
  function saveWorkCycle() {
    const next = draftLink.trim();
    try {
      const url = new URL(next);
      if (url.protocol !== 'https:' || !url.hostname || url.username || url.password) throw new Error();
      setWorkCycle(next);
      setSheet(null);
      setMessage('업무 시작 주소를 바꿨어요.');
    } catch {
      setMessage('https://로 시작하는 웹 주소를 입력해 주세요.');
    }
  }

  const macro = (
    <>
      <View style={s.caption}><Text style={s.muted}>매크로 키패드</Text><Button label="개발자 컨트롤" onPress={() => show('developer')} /></View>
      <View style={s.keys}>
        <MacroKey action={startWork} icon="rocket-outline" label="업무 시작" detail="Work-cycle · 인공지능">
          <Pressable accessibilityRole="button" accessibilityLabel={'업무 시작 앱 선택 · ' + START_APPS[appChoice].label} style={s.selector} onPress={() => setSheet('apps')}>
            <Text style={s.selectorText}>{START_APPS[appChoice].label}</Text>
            <Ionicons name="chevron-down" size={13} color="#284b39" />
          </Pressable>
        </MacroKey>
        <MacroKey action={phoneSound} icon="volume-mute-outline" label="볼륨 음소거" detail="휴대폰 소리 설정" />
        <MacroKey action={() => Alert.alert('재생 / 정지', 'Expo Go에서는 다른 앱의 재생을 조작할 수 없어요. Android 전용 Workstation Hub에서 지원해요.')}
          icon="play-outline" label="재생 / 정지" detail="Android 전용 앱" />
        <MacroKey action={() => { setFocus(!focus); record('매크로', '집중 표시 ' + (focus ? '꺼짐' : '켜짐')); }}
          icon="notifications-off-outline" label="집중 표시" detail="앱 안에 표시" active={focus} />
        <MacroKey action={() => openExternal(LINKS.youtube)} icon="cloud-upload-outline" label="유튜브 업로드" detail="업로드 링크 열기" />
        <MacroKey action={() => openExternal(LINKS.blog)} icon="create-outline" label="네이버 블로그" detail="글쓰기 링크 열기" />
      </View>
      <View style={s.mode}><Image source={MASCOT} style={s.mascot} />
        <View style={s.modeContent}><Text style={s.modeTitle}>{mode} 모드{focus ? ' · 집중 중' : ''}</Text>
          <Text style={s.modeText}>{mode === '업무' ? 'Work-cycle · ' + START_APPS[appChoice].label : '업무 시작에 함께 열 앱을 고를 수 있어요.'}</Text>
        </View>
      </View>
    </>
  );
  const home = (
    <>
      <View style={s.caption}><Text style={s.muted}>{connection ? 'Home Assistant 연결됨' : 'Home Assistant · 체험 모드'}</Text>
        <Button label="연결 설정" disabled={busy} onPress={showSettings} /></View>
      <View style={s.actions}>
        {ROOMS.map(name => <Button key={name} label={name} selected={room === name} onPress={() => { setRoom(name); setMessage(''); }} />)}
      </View>
      {room === '작업실' && <Card>
        <View style={s.caption}><View style={s.flex}>
          <Text style={s.cardTitle}>작업실 CCTV</Text><Text style={s.muted}>{connection?.camera ? '연결한 카메라 · 실시간 보기' : '카메라 연결 필요'}</Text>
        </View><Button label="CCTV 보기" primary onPress={() => setSheet('camera')} /></View>
      </Card>}
      {room === '거실' && <Card>
        <View style={s.caption}><Text style={s.cardTitle}>로봇청소기</Text>
          <Text style={s.accent}>{connection ? (connection.vacuum ? VACUUM_STATES[vacuum.state?.state] || '상태 확인 대기' : '기기 미연결') : VACUUM_STATES[demoVacuum] + ' · 예시'}</Text>
        </View>
        <View style={s.actions}>{VACUUM_BUTTONS.map(action =>
          <Button key={action.id} label={action.title} primary={action.id === 'start'} onPress={() => runVacuum(action)}
            disabled={busy || Boolean(connection && !supportsVacuum(vacuum.state, action.id))} />)}
        </View>
        <Text style={s.muted}>{vacuum.error || (connection ? '청소기의 기본 청소 모드를 시작합니다.' : '실제 청소기는 연결 설정에서 등록해 주세요.')}</Text>
      </Card>}
      {room === '세탁실' && <Card title="세탁실"><Text style={s.muted}>등록된 기기가 없어요.</Text></Card>}
    </>
  );
  const developer = (
    <>
      <View style={s.actions}>
        <Button label={neon ? '녹색 테마' : '네온 테마'} onPress={() => setNeon(!neon)} />
        <Button label="바로가기 설정" onPress={() => { setMessage(''); setDraftLink(workCycle); setSheet('links'); }} />
      </View>
      <Card title="Codex 작업">
        <Field label="요청문" value={request} onChangeText={setRequest} multiline />
        <View style={s.actions}>
          <Button label="요청문 복사" primary onPress={copyRequest} />
          <Button label="ChatGPT 열기" onPress={() => openExternal(LINKS.chatgpt)} />
        </View>
      </Card>
      <Card title="웹앱 바로가기"><Button label="Work-cycle 열기" onPress={() => openExternal(workCycle)} /></Card>
    </>
  );
  const history = (
    <Card title="이 휴대폰의 작업 기록">
      {log.length ? log.map(({ label, title, time }, index) =>
        <View key={time + '-' + index} style={s.history}><Text style={s.muted}>{dateStamp(new Date(time))} · {label}</Text><Text style={s.body}>{title}</Text></View>) :
        <Text style={s.muted}>업무 시작이나 청소기 체험을 해보면 여기에 표시돼요.</Text>}
    </Card>
  );

  function homeOptions(key, options, emptyText) {
    if (homePicker !== key) return null;
    if (!options.length) return <Text style={s.muted}>{emptyText}</Text>;
    return <View style={s.homeOptions}>
      {options.map(({ id, label }) => <Pressable key={id || 'not-linked'} accessibilityRole="button"
        accessibilityState={{ selected: draft[key] === id, disabled: busy }} disabled={busy}
        onPress={() => { editHomeField(key, id); setHomePicker(''); }} style={s.homeOption}>
        <Text style={s.body}>{label}</Text>
        {id && id !== label ? <Text style={s.muted}>{id}</Text> : null}
      </Pressable>)}
    </View>;
  }

  const panels = { macro, performance: <Performance />, home, log: history, developer, widgets: <Widgets openExternal={openExternal} workCycle={workCycle} /> };
  const sheetTitle = { apps: '업무 시작에 열 앱', work: '업무 이어서 하기', links: '바로가기 설정', settings: 'Home Assistant 연결 설정', camera: '작업실 CCTV', about: '앱 정보' };
  return (
    <SafeAreaView style={[s.safe, neon && s.neon]} edges={['top', 'bottom', 'left', 'right']}>
      <StatusBar barStyle="light-content" />
      <View style={s.app}>
        <View style={[s.appBar, neon && s.neonBar]}>
          <Text style={s.appName}>Mini Workstation Hub</Text><Button label="앱 정보" onPress={() => setSheet('about')} />
        </View>
        <View style={[s.header, neon && s.neonBar]}>
          <Image source={MASCOT} style={s.mascot} />
          <View style={s.flex}><Text style={s.brand}>MINA DESK</Text><Text accessibilityRole="header" style={s.title}>{TABS.find(([id]) => id === tab)[2]}</Text></View>
          <Text style={s.badge}>Expo Go</Text>
        </View>
        <ScrollView ref={scroll} style={s.flex} contentContainerStyle={s.panel} keyboardShouldPersistTaps="handled">
          {panels[tab]}
          {message && sheet !== 'settings' && sheet !== 'links' &&
            <Text accessibilityLiveRegion="polite" style={s.notice}>{message}</Text>}
        </ScrollView>
        <View style={[s.tabs, neon && s.neonBar]}>
          {TABS.map(([id, label]) => <Pressable key={id} accessibilityRole="tab" accessibilityState={{ selected: tab === id }}
            onPress={() => show(id)} style={[s.tab, tab === id && s.tabSelected]}>
            <Text style={[s.tabText, tab === id && s.tabTextSelected]}>{label}</Text>
          </Pressable>)}
        </View>
      </View>
      <Modal visible={sheet !== null} transparent animationType="fade" onRequestClose={dismissSheet} statusBarTranslucent>
        <KeyboardAvoidingView style={s.overlay} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
          <SafeAreaView style={s.modalSafe}>
            <View style={s.dialog}>
              <View style={s.caption}><Text accessibilityRole="header" style={s.dialogTitle}>{sheetTitle[sheet]}</Text>
                <Button label="닫기" disabled={busy} onPress={dismissSheet} /></View>
              <ScrollView contentContainerStyle={s.dialogBody} keyboardShouldPersistTaps="handled">
                {sheet === 'apps' && START_APPS.map(({ label }, index) =>
                  <Button key={label} label={label} selected={index === appChoice} onPress={() => { setAppChoice(index); setSheet(null); }} />)}
                {sheet === 'work' && <>
                  <Text style={s.muted}>Work-cycle을 연 뒤, 이어서 사용할 앱을 누르세요.</Text>
                  {START_APPS[appChoice].links.map(([label, url]) => <Button key={label} label={label} onPress={() => openExternal(url)} />)}
                </>}
                {sheet === 'links' && <>
                  <Field label="Work-cycle 주소" value={draftLink} onChangeText={setDraftLink} />
                  <Button label="이 실행에서 사용" primary onPress={saveWorkCycle} />
                </>}
                {sheet === 'settings' && <>
                  <Text style={s.muted}>PC 앱에서 쓰는 Home Assistant HTTPS 주소를 처음 한 번 입력하세요. 연결한 주소는 다음에 목록에서 고를 수 있어요.</Text>
                  <Field label="Home Assistant 주소" value={draft.origin} editable={!busy} placeholder="https://home.example.com"
                    onFocus={() => setHomePicker('origin')} onChangeText={value => editHomeField('origin', value)} />
                  <Button label="저장된 주소 보기" disabled={busy} onPress={() => setHomePicker(homePicker === 'origin' ? '' : 'origin')} />
                  {homeOptions('origin', homeAddresses.map(id => ({ id, label: id })), '아직 저장된 주소가 없어요. PC 앱에 있는 주소를 입력해 주세요.')}
                  <Field label="장기 액세스 토큰" value={draft.token} editable={!busy} secret
                    placeholder={connection ? '같은 주소에서는 기존 토큰 사용 가능' : 'Home Assistant에서 발급한 토큰'}
                    onFocus={() => setHomePicker('')} onChangeText={value => editHomeField('token', value)} />
                  <Button label={homeBusy === 'discover' ? '기기 목록 불러오는 중' : '연결 확인 · 기기 목록 불러오기'} disabled={busy} onPress={loadHomeDevices} />
                  {[
                    ['vacuum', '청소기 기기 이름', 'vacuum.robot'],
                    ['camera', '카메라 기기 이름', 'camera.workroom'],
                  ].map(([key, label, placeholder]) => <View key={key} style={s.field}>
                    <Field label={label} placeholder={placeholder} value={draft[key]} editable={!busy}
                      onFocus={() => setHomePicker(key)} onChangeText={value => editHomeField(key, value)} />
                    <Button label={key === 'vacuum' ? '청소기 목록' : '카메라 목록'} disabled={busy}
                      onPress={() => setHomePicker(homePicker === key ? '' : key)} />
                    {homeOptions(key, inventory ? [...inventory[key], { id: '', label: '연결 안 함' }] : [],
                      '먼저 연결을 확인하고 기기 목록을 불러와 주세요. 기기 이름을 직접 넣을 수도 있어요.')}
                  </View>)}
                  <Text style={s.muted}>토큰은 이 실행 동안만 사용합니다.</Text>
                  <Button label={homeBusy === 'save' ? '저장 중' : '연결 저장'} disabled={busy} primary onPress={saveHome} />
                  {connection && <Button label="연결 해제" disabled={busy} onPress={() => {
                    setConnection(null); setDraft(EMPTY_CONNECTION); setVacuum({ state: null }); setMessage(''); setSheet(null);
                  }} />}
                </>}
                {sheet === 'camera' && foreground && <Camera connection={connection} openSettings={showSettings} openExternal={openExternal} />}
                {sheet === 'about' && <Text style={s.body}>Workstation Hub · Expo SDK 58 체험판. Home Assistant를 연결하기 전에는 청소기 버튼이 예시 상태를 바꿔요.</Text>}
                {message && (sheet === 'settings' || sheet === 'links') && <Text accessibilityRole="alert" style={s.error}>{message}</Text>}
              </ScrollView>
            </View>
          </SafeAreaView>
        </KeyboardAvoidingView>
      </Modal>
    </SafeAreaView>
  );
}

export default function App() {
  return <SafeAreaProvider><WorkstationHub /></SafeAreaProvider>;
}
