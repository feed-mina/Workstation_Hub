import ICAL from './ical-vendor';

export const WORK_CYCLE_EXPORT = 'https://work-cycle.evolvix.workers.dev/interview-export.html';
export const MAX_FEED_BYTES = 4 * 1024 * 1024;
export const GOOGLE_CALENDAR = 'https://calendar.google.com/calendar/u/0/r';
const SECONDS_LIMIT = 65000;
const SHORT_TIME = /^([01]\d|2[0-3]):[0-5]\d$/;

export function httpsUrl(value) {
  const raw = value.trim();
  if (raw.length > 1200 || !/^https:\/\/[a-z0-9][a-z0-9.-]*(?::[0-9]{1,5})?(?:[/?#][^\s\\]*)?$/i.test(raw)) {
    throw new Error('https://로 시작하는 올바른 주소를 입력해 주세요.');
  }
  const url = new URL(raw);
  if (!url.hostname || url.username || url.password) throw new Error('주소를 다시 확인해 주세요.');
  return url.href;
}

export function googleFeedUrl(value) {
  const uri = httpsUrl(value);
  const url = new URL(uri);
  if (url.origin !== 'https://calendar.google.com' ||
      !/^\/calendar\/ical\/[^/]+\/(?:private-[^/]+|public)\/basic\.ics$/.test(url.pathname)) {
    throw new Error('Google 캘린더 설정의 iCal 형식 주소를 입력해 주세요.');
  }
  return uri;
}

const two = number => String(number).padStart(2, '0');
export function dateKey(date) {
  return date.getFullYear() + '-' + two(date.getMonth() + 1) + '-' + two(date.getDate());
}
function localTime(date) {
  return two(date.getHours()) + ':' + two(date.getMinutes());
}
function validDate(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const day = new Date(value + 'T00:00:00');
  return Number.isFinite(+day) && dateKey(day) === value;
}
function eventTime(value) {
  return typeof value === 'string' && SHORT_TIME.test(value.slice(0, 5)) ? value.slice(0, 5) : '';
}

function scheduleRows(rows, isWorkCycle) {
  if (!Array.isArray(rows) || rows.length > 12000) throw new Error('일정 목록 형식을 확인해 주세요.');
  return rows.flatMap((row, index) => {
    if (!row || !validDate(row.date) || typeof row.title !== 'string' ||
        (isWorkCycle && row.scope && row.scope !== 'personal') ||
        ['취소', 'cancelled', 'canceled'].includes(String(row.status).toLowerCase())) return [];
    const title = row.title.trim().slice(0, 200);
    if (!title) return [];
    return [{
      key: String(row.id ?? index), title, date: row.date,
      start: eventTime(row.start_time ?? row.startTime),
      end: eventTime(row.end_time ?? row.endTime),
      allDay: row.allDay === true,
    }];
  });
}

export function parseWorkCycle(data) {
  if (data?.source !== 'work-cycle' || data.scope !== 'personal' ||
      (!Array.isArray(data.rows) && !(data.version === 1 && Array.isArray(data.schedules)))) {
    throw new Error('Work-cycle에서 받은 개인 일정 파일을 선택해 주세요.');
  }
  return scheduleRows(data.rows ?? data.schedules, true);
}

export function mergeWorkCycle(previous, uploaded) {
  const items = new Map(previous.map(row => [row.key, row]));
  uploaded.forEach(row => items.set(row.key, row));
  return [...items.values()].sort((a, b) => b.date.localeCompare(a.date)).slice(0, 1000);
}

function calendarDate(time) {
  return time.year + '-' + two(time.month) + '-' + two(time.day);
}
function calendarStamp(time, localZone) {
  if (time.isDate || time.zone === ICAL.Timezone.localTimezone) {
    const wallTime = time.isDate ? '00:00:00' : two(time.hour) + ':' + two(time.minute) + ':' + two(time.second);
    if (!time.isDate && localZone) {
      const zoned = time.clone();
      zoned.zone = localZone;
      return zoned.toJSDate();
    }
    return new Date(calendarDate(time) + 'T' + wallTime);
  }
  return time.toJSDate();
}

export function iCalendarEvents(raw, date) {
  if (!/^\s*(?:\uFEFF)?BEGIN:VCALENDAR\b/i.test(raw)) throw new Error('iCal(.ics) 일정 주소인지 확인해 주세요.');
  const root = new ICAL.Component(ICAL.parse(raw.replace(/^\uFEFF/, '')));
  const timezoneId = root.getFirstPropertyValue('x-wr-timezone');
  const localZone = timezoneId ? root.getTimeZoneByID(timezoneId) : null;
  const items = [];
  const startOfDay = new Date(date + 'T00:00:00');
  const nextDay = new Date(startOfDay);
  nextDay.setDate(nextDay.getDate() + 1);
  const overridden = new Map();
  const events = root.getAllSubcomponents('vevent').map(component => new ICAL.Event(component, { exceptions: [] }));
  const add = (event, start, end, occurrence) => {
    if (!start || !end || event.component.getFirstPropertyValue('status') === 'CANCELLED') return;
    const startDate = calendarStamp(start, localZone);
    const endDate = calendarStamp(end, localZone);
    if (!(startDate < nextDay && (endDate > startOfDay || startDate >= startOfDay))) return;
    items.push({
      key: (event.uid || 'event') + ':' + (occurrence || start.toString()) + ':' + items.length,
      title: String(event.summary || '제목 없는 일정').slice(0, 200),
      start: start.isDate ? '' : (startDate < startOfDay ? '00:00' : localTime(startDate)),
      end: start.isDate ? '' : (endDate >= nextDay ? '24:00' : endDate > startDate ? localTime(endDate) : ''),
      allDay: start.isDate,
    });
  };
  for (const event of events) {
    if (!event.isRecurrenceException()) continue;
    if (!overridden.has(event.uid)) overridden.set(event.uid, []);
    overridden.get(event.uid).push(event);
    add(event, event.startDate, event.startDate && event.endDate, event.recurrenceId?.toString());
  }
  let considered = 0;
  for (const event of events) {
    if (event.isRecurrenceException() || !event.startDate || event.component.getFirstPropertyValue('status') === 'CANCELLED') continue;
    if (!event.isRecurring()) {
      add(event, event.startDate, event.endDate);
      continue;
    }
    for (const exception of overridden.get(event.uid) || []) event.relateException(exception);
    const iterator = event.iterator();
    let time;
    while ((time = iterator.next())) {
      if (++considered > SECONDS_LIMIT) throw new Error('반복 일정이 너무 많아요. 일정이 적은 캘린더를 연결해 주세요.');
      if (calendarStamp(time, localZone) >= nextDay) break;
      const info = event.getOccurrenceDetails(time);
      // Individual overrides are collected separately, including ones that moved into this day.
      if (info.item !== event && info.item.recurrenceId?.toUnixTime() === time.toUnixTime()) continue;
      add(info.item, info.startDate, info.endDate, time.toString());
    }
  }
  return items;
}

export function eventsForDay(raw, day) {
  if (/^\s*(?:\uFEFF)?BEGIN:VCALENDAR\b/i.test(raw)) return iCalendarEvents(raw, day);
  let data;
  try { data = JSON.parse(raw); }
  catch { throw new Error('일정 주소가 iCal 또는 JSON 일정을 보내는지 확인해 주세요.'); }
  const rows = data?.source === 'work-cycle' ? parseWorkCycle(data) : scheduleRows(data?.events, false);
  return rows.filter(row => row.date === day);
}

export async function readSchedule(url, day, signal) {
  const address = httpsUrl(url.replaceAll('{date}', day));
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 12000);
  const cancel = () => controller.abort();
  if (signal.aborted) cancel();
  signal.addEventListener('abort', cancel, { once: true });
  try {
    const res = await fetch(address, {
      headers: { Accept: 'text/calendar, application/json' }, credentials: 'omit',
      cache: 'no-store', signal: controller.signal,
    });
    if (!res.ok) throw new Error('일정 주소에서 응답을 받지 못했어요. 주소와 접근 권한을 확인해 주세요.');
    if (Number(res.headers.get('content-length')) > MAX_FEED_BYTES) throw new Error('일정 파일이 너무 커요.');
    const raw = await res.text();
    if (raw.length > MAX_FEED_BYTES) throw new Error('일정 파일이 너무 커요.');
    return eventsForDay(raw, day);
  } catch (error) {
    if (controller.signal.aborted) throw new Error('일정 연결 시간이 지났어요. 다시 불러와 주세요.');
    if (error instanceof TypeError) throw new Error('일정 주소에 연결하지 못했어요.');
    throw error;
  } finally {
    clearTimeout(timeout);
    signal.removeEventListener('abort', cancel);
  }
}
