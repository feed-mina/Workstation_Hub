// CI 진단 도우미: connectedDebugAndroidTest 가 실패했을 때 JUnit XML 의 실패 메시지와 기기 로그 중 관련 줄을 출력합니다.
// 사용: node tests/android-test-failures.cjs <androidTest-results 폴더> <logcat 파일>
const fs = require('fs');
const path = require('path');
const [, , resultsDir, logcatFile] = process.argv;

function walk(dir) {
 if (!dir || !fs.existsSync(dir)) return [];
 return fs.readdirSync(dir, { withFileTypes: true }).flatMap(e => e.isDirectory() ? walk(path.join(dir, e.name)) : [path.join(dir, e.name)]);
}
const decode = s => s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&#10;/g, '\n').replace(/&amp;/g, '&');

console.log('::group::Android instrumentation failures');
let failures = 0;
for (const file of walk(resultsDir).filter(f => f.endsWith('.xml'))) {
 const xml = fs.readFileSync(file, 'utf8');
 // 통과한 시험은 <testcase .../> 로 닫히므로 먼저 지워야 다음 실패가 앞 시험 이름으로 묶이지 않습니다.
 const cases = xml.replace(/<testcase\b[^>]*\/>/g, '');
 for (const m of cases.matchAll(/<testcase\b[^>]*?\sname="([^"]+)"[^>]*>([\s\S]*?)<\/testcase>/g)) {
  const failure = m[2].match(/<(failure|error)\b([^>]*)>([\s\S]*?)<\/\1>/);
  if (!failure) continue;
  failures++;
  failure[2] = (failure[2].match(/\smessage="([^"]*)"/) || [])[1];
  const body = decode(failure[3]).split('\n').filter(l => !/^\s+at (org\.junit|androidx\.test|java\.lang\.reflect|android\.app\.Instrumentation|jdk\.)/.test(l)).slice(0, 25).join('\n');
  console.log(`--- ${m[1]} (${path.basename(file)})\n${decode(failure[2] || '')}\n${body.trim() || '(메시지 없음: 시험 도중 기기 또는 계측 프로세스가 끊긴 경우입니다. 아래 기기 로그의 마지막 시각을 확인하세요.)'}`);
  console.log(`::error title=${m[1]}::${decode(failure[2] || body.split('\n')[0]).slice(0, 300).replace(/\n/g, ' ')}`);
 }
}
if (!failures) console.log(`실패 XML 을 찾지 못했습니다(${resultsDir}). 기기가 시험 도중 끊겼을 수 있습니다.`);
console.log('::endgroup::');

console.log('::group::Device log (crash, WebView, app)');
if (logcatFile && fs.existsSync(logcatFile)) {
 const lines = fs.readFileSync(logcatFile, 'utf8').split('\n');
 const pick = /FATAL|AndroidRuntime|ANR in|Fatal signal|DEBUG\s*:|chromium|cr_|WebView|WorkstationHub|minadesk|TestRunner|lowmemorykiller|am_kill|Process .* has died|backtrace|gfxstream|vulkan|SurfaceFlinger.*(error|fail)/i;
 const hits = lines.filter(l => pick.test(l));
 console.log(`logcat ${lines.length} lines, ${hits.length} matched; last 200 matched:`);
 console.log(hits.slice(-200).join('\n'));
 console.log('--- logcat tail (last 60 lines)');
 console.log(lines.slice(-60).join('\n'));
} else console.log('logcat 파일이 없습니다.');
console.log('::endgroup::');
