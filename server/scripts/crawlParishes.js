// server/scripts/crawlParishes.js
// 수원교구 본당 목록(/parish/parish/1)에서 각 본당 상세 링크를 읽고,
// 상세 페이지에서 다음 정보를 수집한다.
//   - <li class="areaTitle"><span>제2대리구 > 여주이천지구</span>  (대리구 / 지구)
//   - 전화번호, 주소
//   - 페이지 스크립트의 `var coord = [...]` 에 들어 있는 본당 마커 좌표와 관할구역 폴리곤
//
// 결과는 seed/parishes_222.json 으로 저장되며, `npm run seed` 가 이 파일을 읽어 MongoDB에 적재한다.
//
// 사용법: node scripts/crawlParishes.js [출력파일]   (기본: seed/parishes_222.json)

const fs = require('fs');
const path = require('path');

const BASE_URL = 'https://www.casuwon.or.kr';
const LIST_URL = `${BASE_URL}/parish/parish/1`;
const CONCURRENCY = 5; // 동시 요청 수 (사이트 부하를 고려해 작게 유지)
const DEFAULT_OUT = path.join(__dirname, '..', 'seed', 'parishes_222.json');

async function fetchHtml(url) {
  // 주의: "Mozilla/..." 형태의 브라우저 UA를 보내면 사이트가 SSO 쿠키 리다이렉트(307)를
  // 반복해서 fetch가 실패한다. 브라우저가 아닌 UA를 사용한다.
  const res = await fetch(url, { headers: { 'User-Agent': 'parish-crawler/1.0' } });
  if (!res.ok) throw new Error(`HTTP ${res.status} - ${url}`);
  return res.text();
}

function decodeEntities(s) {
  return s
    .replace(/&gt;/g, '>')
    .replace(/&lt;/g, '<')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&amp;/g, '&');
}

function cleanText(s) {
  return decodeEntities(s.replace(/<!--[\s\S]*?-->/g, '').replace(/<[^>]+>/g, ''))
    .replace(/\s+/g, ' ')
    .trim();
}

// 상대 href → 한글 파라미터가 인코딩된 절대 URL
// "/parish/parish/2?serial=13078&church=가남"
//   → "https://www.casuwon.or.kr/parish/parish/2?serial=13078&church=%EA%B0%80%EB%82%A8"
function toAbsoluteUrl(href) {
  return new URL(href, BASE_URL).href;
}

// 목록 페이지에서 .parishBox 안의 본당 링크 추출
function parseParishLinks(html) {
  const start = html.indexOf('class="parishBox"');
  const scope = start >= 0 ? html.slice(start) : html;
  const re = /<a\s+href="(\/parish\/parish\/2\?[^"]+)"[^>]*>\s*([^<]+?)\s*<\/a>/g;

  const seen = new Set();
  const links = [];
  for (const [, href, name] of scope.matchAll(re)) {
    const url = toAbsoluteUrl(decodeEntities(href));
    if (seen.has(url)) continue;
    seen.add(url);
    const serial = new URL(url).searchParams.get('serial');
    links.push({ name: name.trim(), serial, url });
  }
  return links;
}

// 상세 페이지에서 <li class="areaTitle"> 안의 <span> 텍스트 추출
function parseAreaTitle(html) {
  const m = html.match(/<li\s+class="areaTitle"[^>]*>\s*<span>([\s\S]*?)<\/span>/);
  return m ? cleanText(m[1]) : null;
}

function parsePhone(html) {
  const m = html.match(/alt=['"]전화번호['"][^>]*>\s*<\/span>\s*<p>([\s\S]*?)<\/p>/);
  return m ? cleanText(m[1]) : '';
}

// "12662)경기도 여주시 가남읍 태평4길 11-6 가남 성당" → { postalCode: '12662', address: '경기도 ...' }
// 홈페이지와 주소 모두 <span class="add_txt"> 를 쓰므로, 아이콘(alt)으로 구분한다.
function parseAddress(html) {
  const m = html.match(/alt=['"]주소['"][\s\S]*?<span\s+class="add_txt">([\s\S]*?)<\/span>/);
  if (!m) return { postalCode: '', address: '' };
  const text = cleanText(m[1]);
  const pm = text.match(/^\(?(\d{5})\)\s*(.*)$/);
  return pm ? { postalCode: pm[1], address: pm[2].trim() } : { postalCode: '', address: text };
}

function parseHomepage(html) {
  const m = html.match(/alt=['"]홈페이지['"][\s\S]*?<span\s+class="add_txt">\s*<a\s+href="([^"]+)"/);
  return m ? decodeEntities(m[1]).trim() : '';
}

// 페이지 스크립트의 `var coord = [...];` (전체 본당의 좌표/관할구역 JSON) 파싱
function parseCoordData(html) {
  const line = html.split('\n').find((l) => l.includes('var coord = ['));
  if (!line) return null;
  const json = line.slice(line.indexOf('['), line.lastIndexOf(']') + 1);
  const list = JSON.parse(json);

  const round = (n) => Number(Number(n).toFixed(6));
  const byserial = new Map();
  for (const c of list) {
    const marker = c.ca_marker ? JSON.parse(c.ca_marker)[0] : null;
    const range = c.ca_range ? JSON.parse(c.ca_range) : [];
    byserial.set(String(c.c_serial), {
      // 사이트 데이터의 x = 위도(lat), y = 경도(lng)
      lat: marker ? round(marker.x) : null,
      lng: marker ? round(marker.y) : null,
      range: range.map((p) => [round(p.x), round(p.y)])
    });
  }
  return byserial;
}

function splitArea(area) {
  const [vicariateName = '', districtName = ''] = area ? area.split('>').map((s) => s.trim()) : [];
  const vm = vicariateName.match(/제\s*(\d+)\s*대리구/);
  return { vicariateName, vicariate: vm ? Number(vm[1]) : null, districtName };
}

// 동시 실행 수를 제한하며 순서대로 결과를 모은다
async function mapLimit(items, limit, fn) {
  const results = new Array(items.length);
  let next = 0;
  async function worker() {
    while (next < items.length) {
      const i = next++;
      results[i] = await fn(items[i], i);
    }
  }
  await Promise.all(Array.from({ length: limit }, worker));
  return results;
}

async function main() {
  const outFile = path.resolve(process.argv[2] || DEFAULT_OUT);

  console.log(`목록 페이지 읽는 중: ${LIST_URL}`);
  const links = parseParishLinks(await fetchHtml(LIST_URL));
  console.log(`본당 링크 ${links.length}개 발견`);

  let coordMap = null; // 모든 상세 페이지에 같은 전체 좌표 데이터가 있으므로 한 번만 파싱
  let done = 0;

  const results = await mapLimit(links, CONCURRENCY, async (item) => {
    let r;
    try {
      const html = await fetchHtml(item.url);
      if (!coordMap) coordMap = parseCoordData(html);
      const area = parseAreaTitle(html);
      r = { ...item, area, ...splitArea(area), phone: parsePhone(html), homepage: parseHomepage(html), ...parseAddress(html) };
    } catch (err) {
      r = { ...item, area: null, error: err.message };
    }
    done++;
    console.log(`[${done}/${links.length}] ${r.name}: ${r.area ?? `실패 (${r.error ?? 'span 없음'})`}`);
    return r;
  });

  const parishes = results.map((r) => {
    const c = coordMap?.get(String(r.serial)) || { lat: null, lng: null, range: [] };
    return {
      code: `parish_${r.serial}`,
      serial: r.serial,
      name: r.name,
      url: r.url,
      area: r.area,
      vicariate: r.vicariate ?? null,
      vicariateName: r.vicariateName ?? '',
      districtName: r.districtName ?? '',
      phone: r.phone ?? '',
      homepage: r.homepage ?? '',
      postalCode: r.postalCode ?? '',
      address: r.address ?? '',
      lat: c.lat,
      lng: c.lng,
      range: c.range,
      ...(r.error ? { error: r.error } : {})
    };
  });

  fs.mkdirSync(path.dirname(outFile), { recursive: true });
  fs.writeFileSync(outFile, JSON.stringify(parishes, null, 2), 'utf8');

  const failed = parishes.filter((p) => !p.area).length;
  const noCoord = parishes.filter((p) => p.lat == null).length;
  console.log(`\n완료: ${parishes.length - failed}개 성공, ${failed}개 실패, 좌표 없음 ${noCoord}개 → ${outFile}`);
}

if (require.main === module) {
  main().catch((err) => {
    console.error(err);
    process.exit(1);
  });
}

module.exports = { parseParishLinks, parseAreaTitle, parsePhone, parseHomepage, parseAddress, parseCoordData, toAbsoluteUrl };
