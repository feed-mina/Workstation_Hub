'use strict';
// 시간대 테마 (0.10)
// - 기본 녹색은 그대로 두고 PC 시각을 따라 아침엔 금빛, 밤엔 푸른빛이 아주 옅게 섞인다. 테마 버튼은 없다.
// - 05·07·…·03시가 기준점이고 그 사이는 코사인 완화로 천천히 이어진다. TimeTheme.cs 와 같은 표다.
// - 모션: 색이 숨 쉬듯 변하고, 모든 창을 가로지르는 느린 빛 한 줄기, 창 가장자리를 도는 빛, 떠오르는 작은 입자, 밤 별빛.
//   모든 창이 같은 시계(Date.now)와 화면 좌표를 써서 여섯 창이 하나의 장면처럼 이어진다.
// - 정지 모드: 동작 줄이기 설정이거나 Android 앱(hub-bridge.js 가 html.android 를 붙임)이면 색만 30초마다 맞추고
//   빛 줄기·테두리·입자·숨쉬기·별 깜빡임은 만들지 않는다. 휴대폰 배터리와 소프트웨어 렌더링 에뮬레이터 부하 때문이다.
// - Android 는 여기에 더해 화면 전체 고정 층(tt-wash)과 별빛 층도 만들지 않고 머리 줄 색만 바꾼다.
(function () {
  const ANCHORS = [
    [5, '#c98aa0', 18], [7, '#ffcf7a', 24], [9, '#ffe9b0', 21], [11, '#dff5c8', 18], [13, '#fff1b0', 20], [15, '#ffd3a0', 21],
    [17, '#ff9f6a', 26], [19, '#d07aa8', 23], [21, '#7f8cff', 21], [23, '#4fb8d8', 20], [1, '#6f6fd8', 18], [3, '#3f8f7a', 14]
  ].map(([h, hex, k]) => ({ h, k, rgb: [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16)) }));
  const MIX = { wash: 0.22, head: 0.75 };            // 창 바탕 약 3~6%, 머리 줄 약 10~20%
  const MOTION = { breath: 0.2, breathSec: 16, sweepSec: 40, edgeSec: 36, fps: 20, stillMs: 30000 };
  const PANELS = ['macro', 'pc', 'home', 'log', 'dev', 'widgets'];
  const root = document.documentElement.style;
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  const android = () => document.documentElement.classList.contains('android');
  const still = () => reduced.matches || android();
  const panelIndex = Math.max(0, PANELS.indexOf(new URLSearchParams(location.search).get('panel')));

  function hourOf(d) { return d.getHours() + d.getMinutes() / 60 + d.getSeconds() / 3600; }
  function tintAt(t) {
    const s = (t - 5 + 24) % 24, i = Math.floor(s / 2), a = ANCHORS[i], b = ANCHORS[(i + 1) % 12];
    const u = (1 - Math.cos((s - i * 2) / 2 * Math.PI)) / 2;
    return { rgb: a.rgb.map((v, j) => Math.round(v + (b.rgb[j] - v) * u)), k: a.k + (b.k - a.k) * u };
  }
  function nightness(t) {
    if (t >= 20 || t < 4) return 1;
    if (t >= 18) return (1 - Math.cos((t - 18) / 2 * Math.PI)) / 2;
    if (t < 5.5) return 1 - (1 - Math.cos((t - 4) / 1.5 * Math.PI)) / 2;
    return 0;
  }

  // 레이어 만들기
  function layer(tag, id) { const el = document.createElement(tag); el.id = id; el.setAttribute('aria-hidden', 'true'); document.body.prepend(el); return el; }
  let wash, sweep, edge, motes, ctx, stars;
  function build() {
    // Android 앱에는 화면 전체를 덮는 고정 층과 별빛 층을 두지 않는다. API 36 에뮬레이터가 이 층을 그리다 멈췄다.
    // 색은 머리 줄(header::before)에만 스며든다.
    if (android()) return;
    wash = layer('div', 'tt-wash');
    const header = document.querySelector('body > header');
    if (header) { stars = document.createElement('i'); stars.className = 'tt-stars'; stars.setAttribute('aria-hidden', 'true'); header.prepend(stars); }
  }
  // 움직이는 층은 처음 움직일 때만 만든다. 정지 모드에서는 캔버스 자체가 없다.
  function buildMotion() {
    if (motes) return;
    sweep = layer('div', 'tt-sweep');
    edge = layer('div', 'tt-edge');
    motes = layer('canvas', 'tt-motes'); ctx = motes.getContext('2d');
    addEventListener('resize', size); size();
  }
  let dpr = 1;
  function size() {
    if (!motes) return;
    dpr = Math.min(devicePixelRatio || 1, 1.5);
    motes.width = Math.round(innerWidth * dpr); motes.height = Math.round(innerHeight * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  // 입자는 화면 전체 좌표에 한 번만 흩뿌려 두고 각 창은 자기 위치만큼 잘라 그린다
  let seed = 11; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const PARTICLES = Array.from({ length: 150 }, () => ({ x: rnd(), y: rnd(), vx: (rnd() - 0.5) * 0.0035, vy: 0.005 + rnd() * 0.009, r: 0.8 + rnd() * 1.4, p: rnd() * 6.283, w: 0.6 + rnd() * 1.2 }));

  function screenBox() {
    const sw = Math.max(screen.width || innerWidth, innerWidth), sh = Math.max(screen.height || innerHeight, innerHeight);
    const sx = Number.isFinite(window.screenX) ? window.screenX : 0, sy = Number.isFinite(window.screenY) ? window.screenY : 0;
    return { sw, sh, sx, sy };
  }

  let last = 0, lastSig = '';
  function paint(now) {
    const d = new Date(), t = hourOf(d), T = Date.now() / 1000;
    const c = tintAt(t), night = nightness(t), moving = !still();
    const breath = moving ? 1 + MOTION.breath * Math.sin(T / MOTION.breathSec * Math.PI * 2) : 1;
    const sig = c.rgb.join() + (c.k * breath).toFixed(2) + night.toFixed(2);
    if (sig !== lastSig) {
      root.setProperty('--tt-tint', 'rgb(' + c.rgb.join(' ') + ')');
      root.setProperty('--tt-wash', (c.k * breath * MIX.wash / 100).toFixed(4));
      root.setProperty('--tt-head', (c.k * breath * MIX.head / 100).toFixed(4));
      root.setProperty('--tt-night', night.toFixed(3));
      lastSig = sig;
    }
    if (!moving) { if (ctx) ctx.clearRect(0, 0, innerWidth, innerHeight); return; }
    buildMotion();
    const box = screenBox();
    // 빛 한 줄기: 화면 왼쪽 밖에서 오른쪽 밖까지 sweepSec 초에 한 번
    const band = Math.round(box.sw * 0.7);
    const bx = -band + ((T % MOTION.sweepSec) / MOTION.sweepSec) * (box.sw + band);
    root.setProperty('--tt-band', band + 'px');
    sweep.style.transform = 'translate3d(' + Math.round(bx - box.sx) + 'px,0,0)';
    // 가장자리 빛과 별빛
    root.setProperty('--tt-ea', ((T / MOTION.edgeSec * 360 + panelIndex * 61) % 360).toFixed(1) + 'deg');
    root.setProperty('--tt-tw', (0.5 + 0.5 * Math.sin(T * 1.7)).toFixed(3));
    // 입자
    ctx.clearRect(0, 0, innerWidth, innerHeight);
    const col = c.rgb.map(v => Math.round(v + (255 - v) * 0.45)).join(',');
    for (const m of PARTICLES) {
      const x = (((m.x + m.vx * T) % 1) + 1) % 1 * box.sw - box.sx;
      const y = (1 - ((m.y + m.vy * T) % 1)) * box.sh - box.sy;
      if (x < -4 || y < -4 || x > innerWidth + 4 || y > innerHeight + 4) continue;
      ctx.fillStyle = 'rgba(' + col + ',' + (0.14 + 0.26 * (0.5 + 0.5 * Math.sin(T * m.w + m.p))).toFixed(3) + ')';
      ctx.beginPath(); ctx.arc(x, y, m.r, 0, 6.2832); ctx.fill();
    }
  }
  // 움직일 때는 requestAnimationFrame(최대 fps), 정지 모드에서는 stillMs 간격 타이머 하나만 돈다.
  let looping = false, timer = 0;
  function loop(now) {
    if (still()) { looping = false; schedule(); return; }
    if (now - last >= 1000 / MOTION.fps) { last = now; paint(now); }
    requestAnimationFrame(loop);
  }
  function schedule() {
    clearTimeout(timer); timer = 0;
    if (still()) { paint(0); timer = setTimeout(schedule, MOTION.stillMs); return; }
    if (!looping) { looping = true; last = 0; requestAnimationFrame(loop); }
  }
  function start() {
    build(); schedule();
    if (typeof reduced.addEventListener === 'function') reduced.addEventListener('change', schedule);
  }
  if (document.body) start(); else document.addEventListener('DOMContentLoaded', start, { once: true });
  function setContextIcon(id, icon, label) {
    const node = document.getElementById(id);
    const visible = Boolean(icon && label);
    node.toggleAttribute('hidden', !visible);
    if (!visible) return;
    node.setAttribute('aria-label', label);
    node.querySelector('title').textContent = label;
    node.querySelector('use').setAttribute('href', 'time-theme-icons.svg#' + icon);
  }

  function renderContext({ periodIcon, period, weatherIcon, weather, temperature }) {
    setContextIcon('time-context-period', periodIcon, period);
    setContextIcon('time-context-weather', weatherIcon, weather);
    const value = document.getElementById('time-context-temperature');
    value.textContent = temperature || '';
    value.hidden = !temperature;
    document.getElementById('time-context').hidden = false;
  }

  window.timeTheme = { tintAt, nightness, still, renderContext };
})();
