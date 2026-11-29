const VACUUM_FEATURES = { start: 8192, pause: 4, return_to_base: 16 };

export const VACUUM_BUTTONS = [
  { id: 'start', title: '청소 시작', demo: 'cleaning' },
  { id: 'pause', title: '일시정지', demo: 'paused' },
  { id: 'return_to_base', title: '충전대 복귀', demo: 'returning' },
];

export const VACUUM_STATES = {
  docked: '충전 중', cleaning: '청소 중', paused: '일시정지',
  returning: '충전대 복귀 중', idle: '대기 중', error: '기기 오류',
  unavailable: '연결 끊김', unknown: '상태 확인 대기',
};

export const CITIES = {
  '시흥 배곧': [37.373, 126.726],
  서울: [37.5665, 126.9780],
  인천: [37.4563, 126.7052],
  부산: [35.1796, 129.0756],
};

export function httpsOrigin(input) {
  const url = input.trim();
  const match = /^https:\/\/([a-z0-9][a-z0-9.-]*|\[[a-f0-9:]+\])(?::(\d{1,5}))?\/?$/i.exec(url);
  if (!match || (match[2] && (Number(match[2]) < 1 || Number(match[2]) > 65535))) {
    throw new Error('Home Assistant의 HTTPS 주소만 입력해 주세요. 예시: https://home.example.com');
  }
  return url.replace(/\/$/, '');
}

function entity(input, domain) {
  const id = input.trim();
  if (id && !new RegExp('^' + domain + '\\.[a-z0-9_]+$').test(id)) {
    throw new Error(domain + '.으로 시작하는 Home Assistant 기기 이름을 입력해 주세요.');
  }
  return id;
}

export function makeConnection(form) {
  const origin = httpsOrigin(form.origin);
  const token = form.token.trim();
  if (!token || /\s/.test(token)) throw new Error('Home Assistant 장기 액세스 토큰을 확인해 주세요.');
  return { origin, token, camera: entity(form.camera, 'camera'), vacuum: entity(form.vacuum, 'vacuum') };
}

async function requestJson(url, { token, method = 'GET', body } = {}) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 10000);
  try {
    const headers = { Accept: 'application/json' };
    if (token) headers.Authorization = 'Bearer ' + token;
    if (body) headers['Content-Type'] = 'application/json';
    const response = await fetch(url, { method, headers, body: body && JSON.stringify(body), signal: controller.signal });
    if (response.status === 401 || response.status === 403) throw new Error('토큰 또는 기기 제어 권한을 확인해 주세요.');
    if (response.status === 404) throw new Error('Home Assistant 주소 또는 기기 이름을 확인해 주세요.');
    if (!response.ok) throw new Error('서버 요청에 실패했어요. 잠시 후 다시 시도해 주세요.');
    return await response.json();
  } catch (error) {
    if (controller.signal.aborted || error instanceof TypeError) {
      throw new Error('서버에 연결할 수 없어요. 휴대폰에서 해당 HTTPS 주소가 열리는지 확인해 주세요.');
    }
    throw error;
  } finally {
    clearTimeout(timer);
  }
}

export async function discoverHomeDevices(connection) {
  const states = await requestJson(connection.origin + '/api/states', { token: connection.token });
  if (!Array.isArray(states)) throw new Error('Home Assistant 기기 목록을 읽지 못했어요.');
  const choices = { camera: [], vacuum: [] };
  for (const state of states) {
    const id = state?.entity_id;
    if (typeof id !== 'string' || !/^(camera|vacuum)\.[a-z0-9_]+$/.test(id)) continue;
    const domain = id.split('.')[0];
    const name = state.attributes?.friendly_name;
    choices[domain].push({ id, label: typeof name === 'string' && name.trim() ? name.trim().slice(0, 160) : id });
  }
  for (const list of Object.values(choices)) list.sort((a, b) => a.label.localeCompare(b.label) || a.id.localeCompare(b.id));
  return choices;
}

export async function checkHome(connection) {
  await requestJson(connection.origin + '/api/', { token: connection.token });
  if (connection.camera) await requestJson(connection.origin + '/api/states/' + connection.camera, { token: connection.token });
  if (connection.vacuum) return readVacuum(connection);
  return null;
}

export function readVacuum(connection) {
  return requestJson(connection.origin + '/api/states/' + connection.vacuum, { token: connection.token });
}

export function supportsVacuum(state, action) {
  return Boolean(state && state.state !== 'unknown' && state.state !== 'unavailable' &&
    (Number(state.attributes?.supported_features) & VACUUM_FEATURES[action]));
}

export function controlVacuum(connection, action) {
  if (!Object.hasOwn(VACUUM_FEATURES, action) || !connection.vacuum) {
    throw new Error('청소기를 연결하고 지원되는 버튼을 눌러 주세요.');
  }
  return requestJson(connection.origin + '/api/services/vacuum/' + action, {
    token: connection.token,
    method: 'POST',
    body: { entity_id: connection.vacuum },
  });
}

export function cameraStream(connection, signal) {
  if (!connection.camera) return Promise.reject(new Error('연결 설정에서 카메라 이름을 입력해 주세요.'));
  if (signal.aborted) return Promise.reject(new Error('카메라 연결을 닫았어요.'));
  return new Promise((resolve, reject) => {
    const socket = new WebSocket(connection.origin.replace(/^https:/i, 'wss:') + '/api/websocket');
    let complete = false;
    const finish = (error, value) => {
      if (complete) return;
      complete = true;
      clearTimeout(timer);
      signal.removeEventListener('abort', cancel);
      socket.close();
      if (error) reject(new Error(error));
      else resolve(value);
    };
    const cancel = () => finish('카메라 연결을 닫았어요.');
    const timer = setTimeout(() => finish('카메라 연결 시간이 지났어요. 다시 시도해 주세요.'), 20000);
    signal.addEventListener('abort', cancel, { once: true });
    socket.onerror = () => finish('카메라 연결에 실패했어요.');
    socket.onclose = () => finish('카메라 연결이 종료됐어요.');
    socket.onmessage = ({ data }) => {
      let message;
      try { message = JSON.parse(data); } catch { return; }
      if (message.type === 'auth_required') {
        socket.send(JSON.stringify({ type: 'auth', access_token: connection.token }));
      } else if (message.type === 'auth_ok') {
        socket.send(JSON.stringify({ id: 1, type: 'camera/stream', entity_id: connection.camera, format: 'hls' }));
      } else if (message.type === 'auth_invalid') {
        finish('카메라를 볼 수 있는 Home Assistant 토큰을 확인해 주세요.');
      } else if (message.type === 'result' && message.id === 1) {
        const path = message.result?.url;
        if (message.success && typeof path === 'string' && /^\/api\/hls\/[a-z0-9_-]+\/[a-z0-9_.-]+\.m3u8(?:\?[^#]*)?$/i.test(path)) {
          finish(null, connection.origin + path);
        } else {
          finish('이 카메라에서 재생할 실시간 스트림을 확인할 수 없어요. Home Assistant 화면에서 먼저 재생해 보세요.');
        }
      }
    };
  });
}

export async function weeklyWeather(city) {
  const [latitude, longitude] = CITIES[city];
  const query = 'latitude=' + latitude + '&longitude=' + longitude +
    '&daily=weather_code,temperature_2m_max,temperature_2m_min&timezone=Asia%2FSeoul&forecast_days=7';
  const { daily } = await requestJson('https://api.open-meteo.com/v1/forecast?' + query);
  if (!daily?.time?.length) throw new Error('날씨를 가져오지 못했어요.');
  return daily.time.map((date, index) => {
    const code = daily.weather_code[index];
    const description = code === 0 ? '맑음' : code < 4 ? '구름' : code < 50 ? '안개' :
      code >= 95 ? '뇌우' : (code >= 71 && code <= 77) || code >= 85 ? '눈' : '비';
    return { date, description, high: Math.round(daily.temperature_2m_max[index]), low: Math.round(daily.temperature_2m_min[index]) };
  });
}
