// 30분마다 GitHub Actions가 실행합니다. 카약(항공)과 호텔스컴바인(숙소)의 공개 페이지를 읽어 prices.json을 갱신합니다.
import { readFile, writeFile } from 'node:fs/promises';

const DIR = new URL('./', import.meta.url);
const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';
const FLIGHT_URL = 'https://www.kayak.co.kr/%ED%95%AD%EA%B3%B5%EA%B6%8C/%EC%84%9C%EC%9A%B8-%EC%9D%B8%EC%B2%9C%EA%B5%AD%EC%A0%9C%EA%B3%B5%ED%95%AD-ICN/%ED%83%80%EC%9D%B4%EC%A4%91-%EC%B9%AD%EC%B7%A8%EC%95%88%EA%B0%95%EA%B3%B5%ED%95%AD-RMQ';
const HOTELS = {
  olah: 'https://www.hotelscombined.co.kr/Hotel/OLAH_Poshtel_Taichung.htm',
  hie: 'https://www.hotelscombined.co.kr/Hotel/Holiday_Inn_Express_Taichung_Park.htm',
  retro: 'https://www.hotelscombined.co.kr/Hotel/Hotelday_Taichung.htm',
  dadun: 'https://www.hotelscombined.co.kr/Hotel/Tempus_Hotel_Dadun_Building.htm',
  windsor: 'https://www.hotelscombined.co.kr/Hotel/Windsor_Hotel_Taichung.htm',
};
const STOP_AT = Date.parse('2026-12-21T03:00:00+09:00');
const num = (s) => Number(String(s).replace(/,/g, ''));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function get(url) {
  try {
    const res = await fetch(url, {
      headers: { 'user-agent': UA, 'accept-language': 'ko-KR,ko;q=0.9', accept: 'text/html,application/xhtml+xml' },
      signal: AbortSignal.timeout(25000),
    });
    return { status: res.status, html: await res.text() };
  } catch (e) {
    return { status: 0, html: '', error: String(e) };
  }
}

function toText(html) {
  return html
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&#x27;|&#39;/g, "'")
    .replace(/[\u200b\u200c\u200d\u2060\ufeff]/g, '')
    .replace(/\s+/g, ' ');
}

function isoDate(month, day) {
  const now = new Date(Date.now() + 9 * 3600 * 1000);
  const year = month < now.getUTCMonth() ? now.getUTCFullYear() + 1 : now.getUTCFullYear();
  return `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

function airlineOf(s) {
  if (/진에어/.test(s)) return ['jin', '진에어'];
  if (/트리니티|티웨이/.test(s)) return ['trinity', '트리니티항공'];
  if (/대한항공/.test(s)) return ['ke', '대한항공'];
  if (/항공사 조합/.test(s)) return ['mix', '항공사 조합'];
  if (/홍콩익스프레스/.test(s)) return ['other', '홍콩익스프레스'];
  if (/중국동방/.test(s)) return ['other', '중국동방항공'];
  return ['other', '기타'];
}

// 카드 구조: 날짜(1~2개) → 시각(2개 또는 4개) → 가격 → "n일 전"
function parseFlights(text) {
  const re = /(\d{1,2})월\s*(\d{1,2})일\s*[（(]\s*[월화수목금토일]\s*[）)]|(\d{2}:\d{2})|(\d{1,3}(?:,\d{3})+)원|(\d+)\s*(시간|일)(\s*이상)?\s*전/g;
  const deals = [];
  let cur = { dates: [], times: [], t0: null };
  let last = null;
  let lastEnd = 0;
  let m;
  while ((m = re.exec(text))) {
    if (m[1]) {
      if (cur.times.length || cur.dates.length >= 2) cur = { dates: [], times: [], t0: null };
      cur.dates.push([Number(m[1]), Number(m[2])]);
    } else if (m[3]) {
      if (cur.t0 === null) cur.t0 = m.index;
      cur.times.push(m[3]);
    } else if (m[4]) {
      const price = num(m[4]);
      const rt = cur.times.length === 4 && cur.dates.length === 2;
      const one = cur.times.length === 2 && cur.dates.length === 1;
      if ((rt || one) && price >= 50000 && price <= 3000000) {
        const seg = text.slice(cur.t0, m.index);
        const tail = text.slice(m.index + m[0].length, m.index + m[0].length + 30);
        const [al, airline] = airlineOf(tail + ' ' + seg);
        last = {
          al, airline,
          out: isoDate(cur.dates[0][0], cur.dates[0][1]),
          back: rt ? isoDate(cur.dates[1][0], cur.dates[1][1]) : null,
          times: cur.times.slice(),
          price,
          age: null,
          direct: !/경유/.test(seg),
        };
        deals.push(last);
        lastEnd = m.index + m[0].length;
      }
      cur = { dates: [], times: [], t0: null };
    } else if (m[5]) {
      if (last && !last.age && m.index - lastEnd < 80) last.age = m[0].replace(/\s+/g, ' ').trim();
    }
  }
  const seen = new Set();
  return deals.filter((d) => {
    const k = [d.al, d.out, d.back, d.price, d.times.join('')].join('|');
    if (seen.has(k)) return false;
    seen.add(k);
    return true;
  });
}

function pickByAirline(deals) {
  const out = {};
  for (const al of ['jin', 'trinity', 'ke']) {
    const c = deals
      .filter((d) => d.al === al && d.back && d.direct && d.out >= '2026-12-14' && d.out <= '2026-12-22')
      .sort((a, b) => a.price - b.price)[0];
    if (c) out[al] = { price: c.price, out: c.out, back: c.back, times: c.times, age: c.age };
  }
  return out;
}

function parseHotel(html, text) {
  const r = {};
  const meta = html.match(/10점 만점에 ([\d.]+)점을 받은 ([\d,]+)개/);
  if (meta) { r.rating = Number(meta[1]); r.reviews = num(meta[2]); }
  const date = text.match(/(\d{1,2})월 (\d{1,2})일 [월화수목금토일]\s*-\s*\d{1,2}월 \d{1,2}일 [월화수목금토일]/);
  if (date) r.date = `${String(date[1]).padStart(2, '0')}-${String(date[2]).padStart(2, '0')}`;
  const price = text.match(/특가\s*([\d,]+)원\s*\/\s*최저가 1박당 요금/);
  if (price) r.price = num(price[1]);
  const i = text.indexOf('1박당 총액');
  if (i >= 0) {
    const ag = text.slice(i, i + 400).match(/아고다\s*([\d,]+)원/);
    if (ag) r.agoda = num(ag[1]);
  }
  const avg = text.match(/평균 1박 요금은 ([\d,]+)원/);
  if (avg) r.avg = num(avg[1]);
  return r;
}

async function main() {
  if (Date.now() > STOP_AT) { console.log('trip is over, nothing to do'); return; }
  let old = {};
  try { old = JSON.parse(await readFile(new URL('prices.json', DIR), 'utf8')); } catch {}
  const nowIso = new Date().toISOString();
  const debug = [`run ${nowIso}`];

  const f = await get(FLIGHT_URL);
  const ftext = toText(f.html);
  const blocked = f.status !== 200 || /captcha|Access Denied|로봇이 아닙니다/i.test(f.html.slice(0, 5000));
  let flights = old.flights || {};
  if (!blocked) {
    const deals = parseFlights(ftext);
    const byAirline = pickByAirline(deals);
    const g = (re) => { const m = ftext.match(re); return m ? num(m[1]) : null; };
    const range = ftext.match(/일반적인 금액:\s*([\d,]+)원\s*-\s*([\d,]+)원/);
    flights = {
      status: deals.length ? 'ok' : 'parse-empty',
      http: f.status,
      fetchedAt: nowIso,
      summary: {
        rtLow: g(/왕복 최저가\s*([\d,]+)원/),
        owAvg: g(/평균 편도 항공권 가격은 약 ([\d,]+)원/),
        rangeLo: range ? num(range[1]) : null,
        rangeHi: range ? num(range[2]) : null,
      },
      byAirline: Object.keys(byAirline).length ? byAirline : (old.flights && old.flights.byAirline) || {},
      deals: deals.sort((a, b) => a.price - b.price).slice(0, 60),
    };
  } else {
    flights = { ...flights, status: 'blocked', http: f.status };
  }
  debug.push(`flights http=${f.status} blocked=${blocked} deals=${(flights.deals || []).length} error=${f.error || ''}`);
  const at = ftext.indexOf('특가 왕복 항공권');
  debug.push('--- flight text sample ---', ftext.slice(Math.max(0, at), Math.max(0, at) + 2500));

  const hotels = { ...(old.hotels || {}) };
  for (const [id, url] of Object.entries(HOTELS)) {
    await sleep(1500);
    const h = await get(url);
    if (h.status === 200) {
      const p = parseHotel(h.html, toText(h.html));
      if (p.price || p.avg) hotels[id] = { ...p, price: p.price || p.avg, status: 'ok', fetchedAt: nowIso };
      else hotels[id] = { ...(hotels[id] || {}), status: 'parse-empty' };
      debug.push(`hotel ${id} http=200 price=${p.price || ''} date=${p.date || ''} agoda=${p.agoda || ''}`);
    } else {
      hotels[id] = { ...(hotels[id] || {}), status: 'blocked' };
      debug.push(`hotel ${id} http=${h.status} error=${h.error || ''}`);
    }
  }

  const history = Array.isArray(old.history) ? old.history.slice(-300) : [];
  if (flights.status === 'ok') {
    const b = flights.byAirline;
    history.push({ t: nowIso, jin: b.jin?.price || null, trinity: b.trinity?.price || null, ke: b.ke?.price || null });
  }

  await writeFile(new URL('prices.json', DIR), JSON.stringify({ updatedAt: nowIso, flights, hotels, history }, null, 1));
  await writeFile(new URL('debug.txt', DIR), debug.join('\n'));
  console.log(debug.slice(0, 8).join('\n'));
}

main();
