// server/scripts/crawlAreaTitles.js
// 1) https://www.casuwon.or.kr/parish/parish/1 의 .parishBox 안 <a href> 를 모두 읽는다
// 2) href 를 한글이 인코딩된 절대 URL 로 변환한다
//    /parish/parish/2?serial=13078&church=가남
//    → https://www.casuwon.or.kr/parish/parish/2?serial=13078&church=%EA%B0%80%EB%82%A8
// 3) 각 상세 페이지의 <li class="areaTitle"><span>...</span> 텍스트를 읽는다
//
// 사용법: node scripts/crawlAreaTitles.js            (화면 출력)
//         node scripts/crawlAreaTitles.js out.json   (JSON 파일로도 저장)

const fs = require('fs');

const BASE_URL = 'https://www.casuwon.or.kr';
const LIST_URL = `${BASE_URL}/parish/parish/1`;

// 브라우저형 UA(Mozilla/...)를 보내면 사이트가 리다이렉트를 반복하므로 일반 UA 사용
async function getHtml(url) {
  const res = await fetch(url, { headers: { 'User-Agent': 'parish-crawler/1.0' } });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.text();
}

async function main() {
  // 1) 목록 페이지에서 링크 추출
  const listHtml = await getHtml(LIST_URL);
  const box = listHtml.slice(listHtml.indexOf('class="parishBox"'));
  const links = [...box.matchAll(/<a\s+href="(\/parish\/parish\/2\?[^"]+)"[^>]*>\s*([^<]+?)\s*<\/a>/g)].map(
    ([, href, name]) => ({
      name,
      url: new URL(href.replace(/&amp;/g, '&'), BASE_URL).href // 2) 한글 인코딩된 절대 URL
    })
  );
  console.log(`본당 ${links.length}개\n`);

  // 3) 상세 페이지에서 areaTitle span 읽기 (사이트 부하를 줄이려고 순서대로 요청)
  const results = [];
  for (const { name, url } of links) {
    try {
      const html = await getHtml(url);
      const m = html.match(/<li\s+class="areaTitle"[^>]*>\s*<span>([\s\S]*?)<\/span>/);
      const area = m ? m[1].replace(/&gt;/g, '>').replace(/\s+/g, ' ').trim() : null;
      results.push({ name, url, area });
      console.log(`${name}\t${area}\t${url}`);
    } catch (err) {
      results.push({ name, url, area: null, error: err.message });
      console.log(`${name}\t실패: ${err.message}`);
    }
  }

  if (process.argv[2]) {
    fs.writeFileSync(process.argv[2], JSON.stringify(results, null, 2), 'utf8');
    console.log(`\n저장: ${process.argv[2]}`);
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
