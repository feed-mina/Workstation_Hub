// 시간대 테마의 Android 정지 모드 회귀 검사. Node 만 필요합니다.
// Android 앱(html.android)과 동작 줄이기에서는 requestAnimationFrame 루프·캔버스·움직이는 층을 만들지 않고
// 색만 긴 간격 타이머로 맞춥니다. 데스크톱은 기존처럼 움직입니다. (API 36 에뮬레이터 시간 초과의 원인이었던 상시 루프 방지)
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const assert = require('assert');
const source = fs.readFileSync(path.join(__dirname, '../ui/time-theme.js'), 'utf8');
const css = fs.readFileSync(path.join(__dirname, '../ui/time-theme.css'), 'utf8');

function run({ android = false, reduce = false } = {}) {
 const created = [], frames = [], timers = [], vars = {}, mediaListeners = [], headerChildren = [];
 const classes = new Set(android ? ['android'] : []);
 const element = tag => ({ tag, id: '', className: '', style: {}, setAttribute() {}, prepend() {},
  getContext: () => ({ setTransform() {}, clearRect() {}, beginPath() {}, arc() {}, fill() {}, set fillStyle(v) {} }) });
 const media = { matches: reduce, addEventListener: (type, f) => mediaListeners.push(f) };
 const context = {
  console, Math, Date, URLSearchParams, Number, Array,
  location: { search: '?panel=macro' }, innerWidth: 412, innerHeight: 915, devicePixelRatio: 2.6,
  screen: { width: 412, height: 915 }, screenX: 0, screenY: 0,
  matchMedia: () => media,
  requestAnimationFrame: f => { frames.push(f); return frames.length; },
  setTimeout: (f, ms) => { timers.push({ f, ms }); return timers.length; },
  clearTimeout() {}, addEventListener() {},
  document: {
   documentElement: { classList: { contains: c => classes.has(c) }, style: { setProperty: (k, v) => { vars[k] = v; } } },
   body: { prepend: el => created.push(el) },
   createElement: tag => element(tag),
   querySelector: s => s === 'body > header' ? Object.assign(element('header'), { prepend: el => headerChildren.push(el) }) : null,
   addEventListener() {}
  }
 };
 context.window = context;
 vm.createContext(context);
 vm.runInContext(source, context);
 return { context, created, frames, timers, vars, media, mediaListeners, headerChildren };
}

// 1. Android: 루프·캔버스 없이 색만, 30초 이상 간격
{
 const t = run({ android: true });
 assert.equal(t.frames.length, 0, 'Android 에서는 requestAnimationFrame 을 요청하지 않습니다');
 assert.deepEqual(t.created.map(e => e.id), [], 'Android 에서는 고정 색 층·빛 줄기·테두리·입자 층을 만들지 않습니다');
 assert.equal(t.headerChildren.length, 0, 'Android 에서는 별빛 층도 만들지 않습니다');
 assert.ok(t.timers.length === 1 && t.timers[0].ms >= 30000, '색은 긴 간격 타이머 하나로만 맞춥니다');
 assert.match(t.vars['--tt-tint'], /^rgb\(\d+ \d+ \d+\)$/, '시각에 맞는 색은 그대로 적용합니다');
 assert.ok(Number(t.vars['--tt-wash']) > 0);
 assert.equal(t.vars['--tt-band'], undefined, '움직임 변수는 쓰지 않습니다');
 assert.equal(t.vars['--tt-ea'], undefined);
 const before = t.vars['--tt-wash'];
 t.timers[0].f(); t.timers[0].f();
 assert.equal(t.frames.length, 0, '타이머가 다시 돌아도 루프를 시작하지 않습니다');
 assert.equal(t.vars['--tt-wash'], before, '정지 모드에서는 숨쉬기 변화가 없습니다');
 assert.equal(t.context.timeTheme.still(), true);
}

// 2. 데스크톱 동작 줄이기: Android 와 같은 정지 모드, 설정을 끄면 움직임 재개
{
 const t = run({ reduce: true });
 assert.equal(t.frames.length, 0);
 assert.ok(t.timers[0].ms >= 30000);
 t.media.matches = false; for (const f of t.mediaListeners) f();
 assert.equal(t.frames.length, 1, '동작 줄이기를 끄면 다시 움직입니다');
 t.frames[0](1000);
 assert.ok(t.created.some(e => e.id === 'tt-motes'), '처음 움직일 때 입자 캔버스를 만듭니다');
}

// 3. 데스크톱 기본: 기존처럼 움직임
{
 const t = run();
 assert.equal(t.frames.length, 1);
 t.frames[0](1000);
 assert.deepEqual(t.created.map(e => e.id).sort(), ['tt-edge', 'tt-motes', 'tt-sweep', 'tt-wash']);
 assert.equal(t.headerChildren.length, 1, '데스크톱은 별빛 층을 유지합니다');
 assert.ok(t.vars['--tt-band'] && t.vars['--tt-ea'], '빛 줄기와 테두리 변수를 씁니다');
 assert.equal(t.frames.length, 2, '루프는 계속 다음 프레임을 요청합니다');
}

// 4. CSS 에도 같은 규칙 (스크립트보다 먼저 그려지는 경우 대비)
assert.ok(css.includes('html.android :is(#tt-wash,#tt-sweep,#tt-edge,#tt-motes,.tt-stars){display:none}'));
console.log('PASS · time theme still mode: Android tints the header only (no fixed, motion or star layers) on one slow timer; reduced motion is still; desktop motion unchanged');
