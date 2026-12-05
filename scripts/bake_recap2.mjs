// 정산판 v2 고정 그림 굽기 — _recap2_bake.html 을 headless Edge 로 열어
//   recap2/img/static.jpg (2400×1800) 와 recap2/layout.json(바뀌는 것을 그릴 자리 + 그림 버전) 을 만든다.
// 사진을 바꾸거나 schedule.json·seating.json 이 바뀌면 다시 돌린다:
//   node scripts/bake_recap2.mjs
// (node 가 PATH 에 없으면: cmd /c "set PATH=%PATH%;C:\Program Files\nodejs&& node scripts\bake_recap2.mjs")
//
// 글꼴은 필요한 글자만 자른 부분 글꼴(recap2/fonts/*.woff2, OFL). 배우가 새로 들어오면 그 이름 글자가 없을 수 있으니
// 원본 TTF(Google Fonts ofl/ibmplexsanskr, ofl/courierprime)에서 다시 자른다:
//   pyftsubset IBMPlexSansKR-Medium.ttf --text-file=chars.txt --flavor=woff2 --layout-features='*' --output-file=recap2/fonts/IBMPlexSansKR-Medium.woff2
//   (chars.txt = show-info.json 의 배역명·배우명 + '백암아트홀·이끼숲곳' + ASCII. Regular 도 같이)
import { createRequire } from 'module';
import http from 'http';
import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import { fileURLToPath } from 'url';

const require = createRequire('D:/workspace/making-shorts/package.json');   // puppeteer-core 가 깔린 곳
const puppeteer = require('puppeteer-core');
const EDGE = 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

const TYPES = { '.html': 'text/html; charset=utf-8', '.json': 'application/json', '.js': 'text/javascript',
  '.png': 'image/png', '.jpg': 'image/jpeg', '.woff2': 'font/woff2' };
const server = http.createServer((req, res) => {
  const p = path.join(ROOT, decodeURIComponent(new URL(req.url, 'http://x').pathname));
  if (!p.startsWith(ROOT) || !fs.existsSync(p) || fs.statSync(p).isDirectory()) { res.writeHead(404); return res.end(); }
  res.writeHead(200, { 'Content-Type': TYPES[path.extname(p)] || 'application/octet-stream' });
  fs.createReadStream(p).pipe(res);
});
await new Promise(r => server.listen(0, '127.0.0.1', r));
const base = `http://127.0.0.1:${server.address().port}/`;

const browser = await puppeteer.launch({ executablePath: EDGE, headless: 'new' });
try {
  const page = await browser.newPage();
  await page.setViewport({ width: 1200, height: 900, deviceScaleFactor: 2 });
  const bad = [];
  page.on('requestfailed', r => bad.push(r.url()));
  page.on('response', r => { if (r.status() >= 400 && !r.url().endsWith('/favicon.ico')) bad.push(r.status() + ' ' + r.url()); });
  page.on('pageerror', e => bad.push('JS ' + e.message));
  await page.goto(base + '_recap2_bake.html', { waitUntil: 'networkidle0' });
  await page.waitForFunction(() => window.BAKE, { timeout: 15000 });
  const layout = await page.evaluate(() => window.BAKE);
  const fontsOk = await page.evaluate(() => [...document.fonts].every(f => f.status === 'loaded'));
  if (bad.length || !fontsOk) throw new Error('굽기 실패 — 못 받은 파일/글꼴: ' + bad.join(', ') + (fontsOk ? '' : ' (글꼴 로드 안 됨)'));
  const out = path.join(ROOT, 'recap2/img/static.jpg');
  await page.screenshot({ path: out, clip: { x: 0, y: 0, width: 1200, height: 900 }, type: 'jpeg', quality: 92 });
  // 그림과 자리표가 어긋나지 않게: 그림 해시를 자리표에 적고, 정산판은 그림을 ?v=해시 로 받는다
  layout.version = crypto.createHash('sha1').update(fs.readFileSync(out)).digest('hex').slice(0, 10);
  fs.writeFileSync(path.join(ROOT, 'recap2/layout.json'), JSON.stringify(layout));
  console.log('static.jpg', fs.statSync(out).size, 'bytes · layout.json —', layout.cells.length, 'cells,', layout.seats.length, 'seats, schedule', layout.scheduleLength, '· v', layout.version);
} finally {
  await browser.close();
  server.close();
}
