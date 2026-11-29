import React, { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, AppState, KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { getDocumentAsync } from 'expo-document-picker';
import {
  dateKey, GOOGLE_CALENDAR, googleFeedUrl, httpsUrl, MAX_FEED_BYTES,
  mergeWorkCycle, parseWorkCycle, readSchedule, WORK_CYCLE_EXPORT,
} from './calendar';
import { styles as s } from './styles';

const PREFS_KEY = 'workstation-hub-expo-preview:widget-prefs';
const GOOGLE_KEY = 'workstation-hub-expo-preview.google-calendar';
const SITE_FEEDS_KEY = 'workstation-hub-expo-preview.site-feeds';
const NAVER_MAIL = 'https://mail.naver.com/';
const GOOGLE_MEET = 'https://meet.google.com/';
const EMPTY_SITE = { id: '', title: '', url: '', feed: '' };
const localSettings = () => Platform.OS === 'web' ? Promise.resolve(null) : import('expo-secure-store');

async function textFromPick(asset) {
  if (Number(asset.size) > MAX_FEED_BYTES) throw new Error('일정 파일이 너무 커요.');
  if (asset.file?.text) return asset.file.text();
  const { File } = await import('expo-file-system');
  const file = new File(asset.uri);
  try {
    if (file.size > MAX_FEED_BYTES) throw new Error('일정 파일이 너무 커요.');
    return await file.text();
  } finally {
    try { file.delete(); } catch {}
  }
}

function ScheduleGroup({ label, status, events }) {
  return (
    <View style={s.scheduleGroup}>
      <Text style={s.scheduleSource}>{label}</Text>
      {status ? <Text style={s.muted}>{status}</Text> : events.length === 0 ?
        <Text style={s.muted}>이 날짜에 일정이 없어요.</Text> :
        [...events].sort((a, b) => Number(b.allDay) - Number(a.allDay) || a.start.localeCompare(b.start)).map((entry, i) =>
          <View style={s.scheduleRow} key={entry.key + '-' + i}>
            <Text style={s.scheduleTime}>{entry.allDay ? '종일' : entry.start ? entry.start + (entry.end ? '–' + entry.end : '') : '시간 미정'}</Text>
            <Text style={s.scheduleTitle}>{entry.title}</Text>
          </View>)}
    </View>
  );
}

export default function WidgetCalendar({ now, workCycle, Button, Card, Field, openExternal, extraLinks, children }) {
  const [date, setDate] = useState(() => dateKey(now));
  const [shownMonth, setShownMonth] = useState(() => new Date(now.getFullYear(), now.getMonth(), 1));
  const [sites, setSites] = useState([]);
  const [siteFeeds, setSiteFeeds] = useState({});
  const [workRows, setWorkRows] = useState([]);
  const [workImportedAt, setWorkImportedAt] = useState(0);
  const [google, setGoogle] = useState('');
  const [results, setResults] = useState({});
  const [retry, setRetry] = useState(0);
  const [loaded, setLoaded] = useState(false);
  const [sheet, setSheet] = useState(null);
  const [draft, setDraft] = useState(EMPTY_SITE);
  const [secret, setSecret] = useState('');
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const pendingAction = useRef(false);
  const returnFromBrowser = useRef(false);
  const cache = useRef(new Map());

  useEffect(() => {
    let current = true;
    async function restore() {
      try {
        const [saved, secure] = await Promise.all([AsyncStorage.getItem(PREFS_KEY), localSettings()]);
        if (!current) return;
        if (saved) {
          const prefs = JSON.parse(saved);
          if (Array.isArray(prefs.sites)) setSites(prefs.sites);
          if (Array.isArray(prefs.workRows)) setWorkRows(prefs.workRows);
          setWorkImportedAt(Number(prefs.workImportedAt) || 0);
        }
        if (secure) {
          const [calendar, feeds] = await Promise.all([secure.getItemAsync(GOOGLE_KEY), secure.getItemAsync(SITE_FEEDS_KEY)]);
          if (!current) return;
          if (calendar) setGoogle(googleFeedUrl(calendar));
          if (feeds) setSiteFeeds(JSON.parse(feeds));
        }
      } catch {
        if (current) setMessage('저장된 연결을 읽지 못했어요. 설정을 다시 확인해 주세요.');
      } finally {
        if (current) setLoaded(true);
      }
    }
    restore();
    const subscription = AppState.addEventListener('change', state => {
      if (state === 'active' && returnFromBrowser.current) {
        returnFromBrowser.current = false;
        setRetry(value => value + 1);
      }
    });
    return () => { current = false; subscription.remove(); };
  }, []);

  useEffect(() => {
    if (!loaded) return;
    const controller = new AbortController();
    const sources = [
      ...(google ? [['google', google]] : []),
      ...sites.filter(site => siteFeeds[site.id]).map(site => [site.id, siteFeeds[site.id]]),
    ];
    setResults({});
    for (const [id, url] of sources) {
      const key = id + ':' + date;
      const cached = cache.current.get(key);
      if (cached && Date.now() - cached.saved < 60000) {
        setResults(current => ({ ...current, [id]: { date, url, events: cached.events } }));
        continue;
      }
      readSchedule(url, date, controller.signal).then(events => {
        if (controller.signal.aborted) return;
        if (cache.current.size >= 40) cache.current.clear();
        cache.current.set(key, { saved: Date.now(), events });
        setResults(current => ({ ...current, [id]: { date, url, events } }));
      }, error => {
        if (!controller.signal.aborted) setResults(current => ({ ...current, [id]: { date, url, error: error.message } }));
      });
    }
    return () => controller.abort();
  }, [date, google, sites, siteFeeds, loaded, retry]);

  function refresh() {
    cache.current.clear();
    setResults({});
    setRetry(value => value + 1);
  }
  function show(name) {
    setMessage('');
    setSheet(name);
  }
  function editSite(site = EMPTY_SITE) {
    setDraft({ ...site, feed: siteFeeds[site.id] || '' });
    show('site');
  }
  async function mutate(action) {
    if (pendingAction.current) return;
    pendingAction.current = true;
    setBusy(true);
    setMessage('');
    try { await action(); }
    catch (error) { setMessage(error.message || '저장하지 못했어요. 다시 시도해 주세요.'); }
    finally {
      pendingAction.current = false;
      setBusy(false);
    }
  }
  async function storePrefs(nextSites, rows, importedAt) {
    await AsyncStorage.setItem(PREFS_KEY, JSON.stringify({ sites: nextSites, workRows: rows, workImportedAt: importedAt }));
    setSites(nextSites);
    setWorkRows(rows);
    setWorkImportedAt(importedAt);
  }
  async function saveGoogle(disconnect = false) {
    await mutate(async () => {
      const address = disconnect ? '' : googleFeedUrl(secret);
      const store = await localSettings();
      if (address) await readSchedule(address, date, new AbortController().signal);
      if (store) {
        if (address) await store.setItemAsync(GOOGLE_KEY, address);
        else await store.deleteItemAsync(GOOGLE_KEY);
      }
      refresh();
      setGoogle(address);
      setSecret('');
      setSheet(null);
    });
  }
  async function saveSite(remove = false) {
    await mutate(async () => {
      const title = draft.title.trim().slice(0, 32);
      if (!remove && !title) throw new Error('사이트 이름을 입력해 주세요.');
      if (!remove && !draft.id && sites.length >= 15) throw new Error('사이트는 최대 15개까지 추가할 수 있어요.');
      const id = draft.id || 'site-' + Date.now().toString(36);
      const url = remove ? '' : httpsUrl(draft.url);
      const feed = remove ? '' : draft.feed.trim();
      if (feed) httpsUrl(feed.replaceAll('{date}', date));
      const nextSites = remove ? sites.filter(site => site.id !== id) :
        draft.id ? sites.map(site => site.id === id ? { id, title, url } : site) : [...sites, { id, title, url }];
      const nextFeeds = { ...siteFeeds };
      if (feed) nextFeeds[id] = feed;
      else delete nextFeeds[id];
      const store = await localSettings();
      if (store) {
        await store.setItemAsync(SITE_FEEDS_KEY, JSON.stringify(nextFeeds));
        try { await storePrefs(nextSites, workRows, workImportedAt); }
        catch (error) { await store.setItemAsync(SITE_FEEDS_KEY, JSON.stringify(siteFeeds)).catch(() => {}); throw error; }
      } else {
        await storePrefs(nextSites, workRows, workImportedAt);
      }
      refresh();
      setSiteFeeds(nextFeeds);
      setSheet(null);
    });
  }
  async function importWorkCycle() {
    const pick = getDocumentAsync({ type: ['application/json', 'text/plain', 'application/octet-stream'], copyToCacheDirectory: true });
    await mutate(async () => {
      const result = await pick;
      if (result.canceled) return;
      const raw = await textFromPick(result.assets[0]);
      if (raw.length > MAX_FEED_BYTES) throw new Error('일정 파일이 너무 커요.');
      let payload;
      try { payload = JSON.parse(raw.replace(/^\uFEFF/, '')); }
      catch { throw new Error('Work-cycle에서 받은 JSON 파일을 선택해 주세요.'); }
      const rows = parseWorkCycle(payload);
      if (!rows.length) throw new Error('파일에 가져올 개인 일정이 없어요.');
      const importedDay = rows.some(row => row.date === date) ? date : [...rows].sort((a, b) => a.date.localeCompare(b.date))[0].date;
      await storePrefs(sites, mergeWorkCycle(workRows, rows), Date.now());
      selectDay(new Date(importedDay + 'T00:00:00'));
      setSheet(null);
      setMessage('Work-cycle 일정 ' + rows.length + '건을 가져왔어요.');
    });
  }
  function selectDay(next) {
    cache.current.clear();
    setDate(dateKey(next));
    setShownMonth(new Date(next.getFullYear(), next.getMonth(), 1));
  }
  function changeMonth(offset) {
    const next = new Date(shownMonth.getFullYear(), shownMonth.getMonth() + offset, 1);
    selectDay(next);
  }
  function openDated(url) {
    returnFromBrowser.current = true;
    openExternal(url);
  }
  function remoteGroup(id, url, label) {
    const value = results[id];
    const ready = value?.date === date && value?.url === url;
    return <ScheduleGroup key={id} label={label} events={ready ? value.events || [] : []} status={ready ? value.error : '일정 불러오는 중'} />;
  }

  const today = dateKey(now);
  const startDay = shownMonth.getDay();
  const month = shownMonth.getMonth();
  const year = shownMonth.getFullYear();
  const days = new Date(year, month + 1, 0).getDate();
  const selectedDate = date.split('-');
  const siteSources = sites.filter(site => siteFeeds[site.id]);
  const titles = { source: '일정 연결', google: 'Google 캘린더 연결', sites: '내 사이트 관리', site: draft.id ? '사이트 편집' : '사이트 추가' };
  return (
    <>
      <Card title={year + '년 ' + (month + 1) + '월'}>
        <Text style={s.value}>{now.toLocaleTimeString('ko-KR', { hour: '2-digit', minute: '2-digit', hour12: false })}</Text>
        <View style={s.actions}>
          <Button label="이전 달" onPress={() => changeMonth(-1)} />
          <Button label="오늘" onPress={() => selectDay(now)} />
          <Button label="다음 달" onPress={() => changeMonth(1)} />
        </View>
        <View style={s.calendar}>
          {[...'일월화수목금토'].map(day => <Text key={day} style={s.calendarCell}>{day}</Text>)}
          {Array.from({ length: startDay }, (_, i) => <View key={'empty-' + i} style={s.calendarDay} />)}
          {Array.from({ length: days }, (_, i) => {
            const day = new Date(year, month, i + 1);
            const key = dateKey(day);
            return (
              <Pressable accessibilityRole="button" accessibilityLabel={year + '년 ' + (month + 1) + '월 ' + (i + 1) + '일' + (key === today ? ', 오늘' : '')}
                accessibilityState={{ selected: key === date }} key={key} onPress={() => key === date ? refresh() : selectDay(day)}
                style={[s.calendarDay, key === today && s.calendarCurrent, key === date && s.calendarPicked]}>
                <Text style={[s.calendarNumber, key === date && s.calendarPickedNumber]}>{i + 1}</Text>
              </Pressable>
            );
          })}
        </View>
        <View style={s.scheduleHeader}>
          <Text accessibilityRole="header" style={s.cardTitle}>{Number(selectedDate[1])}월 {Number(selectedDate[2])}일 일정</Text>
          <Button label="일정 연결" disabled={!loaded} onPress={() => show('source')} />
        </View>
        {!loaded ? <ActivityIndicator accessibilityLabel="일정 설정 불러오는 중" color="#b8f392" /> : <>
          {google ? remoteGroup('google', google, 'Google 캘린더') :
            <ScheduleGroup label="Google 캘린더" status="읽기 전용 주소를 연결하면 이곳에 일정이 표시돼요." events={[]} />}
          <ScheduleGroup label="Work-cycle · 개인 일정 파일"
            status={workImportedAt ? '' : '가져온 파일이 없어요.'} events={workRows.filter(row => row.date === date)} />
          {siteSources.map(site => remoteGroup(site.id, siteFeeds[site.id], site.title))}
          <Button label="일정 새로고침" onPress={refresh} disabled={!google && !siteSources.length} />
        </>}
        {!sheet && message ? <Text accessibilityLiveRegion="polite" style={s.notice}>{message}</Text> : null}
      </Card>
      {children}
      <Card title="빠른 실행">
        <View style={s.actions}>
          <Button label="Google 캘린더" onPress={() => openDated(GOOGLE_CALENDAR + '/day/' + selectedDate.map(Number).join('/'))} />
          <Button label="Google Meet" onPress={() => openExternal(GOOGLE_MEET)} />
          <Button label="네이버 메일" onPress={() => openExternal(NAVER_MAIL)} />
          <Button label="Work-cycle" onPress={() => openExternal(workCycle)} />
          {sites.map(site => <Button key={site.id} label={site.title} onPress={() => openExternal(site.url)} />)}
          {extraLinks.map(([title, url]) => <Button key={title} label={title} onPress={() => openExternal(url)} />)}
          <Button label="사이트 추가·관리" onPress={() => show('sites')} disabled={!loaded} />
        </View>
      </Card>
      <Modal visible={Boolean(sheet)} transparent animationType="fade" onRequestClose={() => { if (!busy) setSheet(null); }} statusBarTranslucent>
        <KeyboardAvoidingView style={s.overlay} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
          <SafeAreaView style={s.modalSafe}>
            <View style={s.dialog}>
              <View style={s.caption}><Text accessibilityRole="header" style={s.dialogTitle}>{titles[sheet]}</Text>
                <Button label="닫기" disabled={busy} onPress={() => { setMessage(''); setSecret(''); setSheet(null); }} /></View>
              <ScrollView contentContainerStyle={s.dialogBody} keyboardShouldPersistTaps="handled">
                {sheet === 'source' && <>
                  <Button label={google ? 'Google 캘린더 연결 관리' : 'Google 캘린더 연결'} onPress={() => { setSecret(''); show('google'); }} />
                  <Text style={s.muted}>Work-cycle에서 개인 일정을 선택해 파일로 받은 뒤 이곳에서 불러오세요.</Text>
                  <Button label="Work-cycle 일정 내보내기" disabled={busy} onPress={() => openDated(WORK_CYCLE_EXPORT)} />
                  <Button label="Work-cycle 일정 파일 가져오기" disabled={busy} onPress={importWorkCycle} />
                  <Button label="사이트 일정 주소 추가·관리" disabled={busy} onPress={() => show('sites')} />
                </>}
                {sheet === 'google' && <>
                  <Text style={s.muted}>PC Google 캘린더에서 설정 → 내 캘린더 → 캘린더 통합 → iCal 형식의 비공개 주소를 복사해 붙여넣으세요. 주소는 휴대폰 안에 안전하게 저장돼요.</Text>
                  {google ? <Text style={s.accent}>연결됨</Text> : null}
                  <Field label="Google 캘린더 iCal 주소" secret value={secret} onChangeText={setSecret} placeholder="https://calendar.google.com/…/basic.ics" />
                  <Button label={busy ? '확인 중' : '연결 확인 및 저장'} disabled={busy || !secret.trim()} primary onPress={() => saveGoogle()} />
                  {google ? <Button label="Google 캘린더 연결 해제" disabled={busy} onPress={() => saveGoogle(true)} /> : null}
                </>}
                {sheet === 'sites' && <>
                  {sites.map(site => <Button key={site.id} label={site.title + ' 편집'} onPress={() => editSite(site)} />)}
                  <Button label="새 사이트 추가" primary onPress={() => editSite()} />
                </>}
                {sheet === 'site' && <>
                  <Field label="사이트 이름" value={draft.title} onChangeText={value => setDraft(current => ({ ...current, title: value }))} placeholder="예: 면접 데스크" />
                  <Field label="사이트 주소" value={draft.url} onChangeText={value => setDraft(current => ({ ...current, url: value }))} placeholder="https://…" />
                  <Field label="일정 주소 · 선택" secret value={draft.feed} onChangeText={value => setDraft(current => ({ ...current, feed: value }))} placeholder="iCal(.ics) 또는 JSON 일정 주소" />
                  <Text style={s.muted}>일정 주소를 넣으면 날짜를 눌렀을 때 일정을 가져와요. 예를 들어 주소에 {'{date}'}를 넣으면 선택한 날짜로 바뀝니다.</Text>
                  <Button label="사이트 저장" disabled={busy} primary onPress={() => saveSite()} />
                  {draft.id ? <Button label="이 사이트 바로가기 삭제" disabled={busy} onPress={() => saveSite(true)} /> : null}
                </>}
                {message ? <Text accessibilityRole="alert" style={s.error}>{message}</Text> : null}
              </ScrollView>
            </View>
          </SafeAreaView>
        </KeyboardAvoidingView>
      </Modal>
    </>
  );
}
