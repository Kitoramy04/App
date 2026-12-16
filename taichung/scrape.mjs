// GitHub Actions가 10분마다 실행합니다.
// 매번: 티키티킷(땡처리), 트립닷컴(날짜별)
// 30분마다: 카약, 대한항공 직판, 스카이스캐너(시도), 호텔스컴바인(판매처별 숙소가), 트래비스타(쿠폰 코드 유효 확인)
import { readFile, writeFile } from 'node:fs/promises';

const DIR = new URL('./', import.meta.url);
const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';
const TIKI = [
  'https://www.tikitikit.kr/flights/%ED%83%80%EC%9D%B4%EC%A4%91',
  'https://www.tikitikit.kr/flights/%ED%83%80%EC%9D%B4%EB%B2%A0%EC%9D%B4',
];
const TRIP_OUT = 'https://kr.trip.com/flights/airport-icn-city-rmq/';
const TRIP_BACK = 'https://kr.trip.com/flights/airport-rmq-icn/';
const KAYAK = 'https://www.kayak.co.kr/%ED%95%AD%EA%B3%B5%EA%B6%8C/%EC%84%9C%EC%9A%B8-%EC%9D%B8%EC%B2%9C%EA%B5%AD%EC%A0%9C%EA%B3%B5%ED%95%AD-ICN/%ED%83%80%EC%9D%B4%EC%A4%91-%EC%B9%AD%EC%B7%A8%EC%95%88%EA%B0%95%EA%B3%B5%ED%95%AD-RMQ';
const KOREANAIR = 'https://www.koreanair.com/flights/ko-kr/flights-to-taichung';
const SKYSCANNER = 'https://www.skyscanner.co.kr/routes/icn/rmq/incheon-international-to-taichung.html';
const HOTELS = {
  olah: 'https://www.hotelscombined.co.kr/Hotel/OLAH_Poshtel_Taichung.htm',
  hie: 'https://www.hotelscombined.co.kr/Hotel/Holiday_Inn_Express_Taichung_Park.htm',
  retro: 'https://www.hotelscombined.co.kr/Hotel/Hotelday_Taichung.htm',
  dadun: 'https://www.hotelscombined.co.kr/Hotel/Tempus_Hotel_Dadun_Building.htm',
  windsor: 'https://www.hotelscombined.co.kr/Hotel/Windsor_Hotel_Taichung.htm',
};
const COUPONS = {
  agoda: 'https://travista.co.kr/agoda-deals-promo-code/',
  trip: 'https://travista.co.kr/trip-deals-promo-code/',
};
const AGENCIES = ['노랑풍선', '하나투어', '모두투어', '온라인투어', '땡처리닷컴', '트립닷컴'];
const STOP_AT = Date.parse('2026-12-21T03:00:00+09:00');
const num = (s) => Number(String(s).replace(/,/g, ''));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const pad = (n) => String(n).padStart(2, '0');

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

// 로고 이미지의 alt 글자(판매처·항공사 이름)도 본문으로 살립니다.
function toText(html) {
  return html
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<img\b[^>]*\balt="([^"]*)"[^>]*>/gi, ' $1 ')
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
  return `${year}-${pad(month)}-${pad(day)}`;
}

// ---------- 티키티킷 (땡처리) ----------
function parseTiki(html) {
  const items = [];
  const re = /<a\b[^>]*href="([^"]*\/flight\/[^"]+)"[^>]*>([\s\S]*?)<\/a>/gi;
  const row = /^(.*?)\s*(인천|김포|부산|대구|청주|제주|무안|양양)\s*(\d{1,2})\.(\d{1,2})\s*\([월화수목금토일]\)\s*(\d{2}:\d{2})\s*(\d+)일\s*(.+?)\s*(\d{1,2})\.(\d{1,2})\s*\([월화수목금토일]\)\s*(\d{2}:\d{2})\s*(?:(\d+)석(?:\s*미만)?\s*남음)?\s*(?:-\s*(\d+)\s*%)?\s*([\d,]+)\s*원/;
  let m;
  while ((m = re.exec(html))) {
    const r = toText(m[2]).trim().match(row);
    if (!r) continue;
    let url = m[1].replace(/&amp;/g, '&');
    try { url = new URL(url, 'https://www.tikitikit.kr').href; } catch {}
    let lead = r[1].trim();
    let agency = '';
    for (const a of AGENCIES) if (lead.includes(a)) { agency = a; lead = lead.replace(a, '').trim(); break; }
    let out = isoDate(Number(r[3]), Number(r[4]));
    let back = isoDate(Number(r[8]), Number(r[9]));
    try {
      const s = new URL(url).searchParams.get('schedule') || '';
      const d = [...s.matchAll(/(\d{4})[-.](\d{2})[-.](\d{2})/g)];
      if (d.length >= 2) { out = `${d[0][1]}-${d[0][2]}-${d[0][3]}`; back = `${d[1][1]}-${d[1][2]}-${d[1][3]}`; }
    } catch {}
    items.push({
      agency, airline: lead, from: r[2], dest: r[7].trim(), out, outTime: r[5], back, backTime: r[10],
      days: Number(r[6]), seats: r[11] ? Number(r[11]) : null, off: r[12] ? Number(r[12]) : null, price: num(r[13]), url,
    });
  }
  const asOf = toText(html).match(/(\d{1,2}월 \d{1,2}일 \d{2}:\d{2}) 기준/);
  return { items, asOf: asOf ? asOf[1] + ' 기준' : '' };
}

// ---------- 트립닷컴 (날짜별 가격) ----------
function parseTrip(text) {
  const legRe = /([A-Z]{3})\s*(\d{2}:\d{2})\s*(\d+시간(?:\s*\d+분)?)\s*(직항|\d회 경유)\s*([A-Z]{3})\s*(\d{2}:\d{2})\s*(\S+)\s*-\s*(\S+)[\s|]*(\d{1,2})월\s*(\d{1,2})일\s*\([월화수목금토일]\)[\s|]*([가-힣A-Za-z ,]{2,30}?)(?=\s*(?:요금|항공편|[A-Z]{3}\s*\d{2}:|\d))/g;
  const priceRe = /(\d{1,3}(?:,\d{3})+)\s*원/g;
  const legs = [];
  let m;
  while ((m = legRe.exec(text))) {
    legs.push({ i: m.index, end: m.index + m[0].length, dep: m[1], dt: m[2], direct: m[4] === '직항', arr: m[5], at: m[6], date: isoDate(Number(m[9]), Number(m[10])), airline: m[11].trim() });
  }
  const prices = [];
  while ((m = priceRe.exec(text))) prices.push({ i: m.index, v: num(m[1]) });
  const oneWay = [];
  const rt = [];
  for (let k = 0; k < legs.length; k++) {
    const a = legs[k];
    let b = legs[k + 1];
    const between = b ? prices.some((p) => p.i > a.end && p.i < b.i) : true;
    if (!(b && !between && b.i - a.end < 700 && b.dep !== a.dep)) b = null;
    const last = b || a;
    const next = legs[k + (b ? 2 : 1)];
    const limit = Math.min(next ? next.i : Infinity, last.end + 700);
    const ps = prices.filter((p) => p.i > last.end && p.i < limit && p.v >= 30000 && p.v <= 3000000).map((p) => p.v);
    if (b) k++;
    if (!ps.length) continue;
    const price = Math.min(...ps);
    if (b) rt.push({ out: a.date, back: b.date, times: [a.dt, a.at, b.dt, b.at], airline: a.airline === b.airline ? a.airline : a.airline + ' / ' + b.airline, direct: a.direct && b.direct, price });
    else oneWay.push({ date: a.date, dt: a.dt, at: a.at, dep: a.dep, arr: a.arr, airline: a.airline, direct: a.direct, price });
  }
  const uniq = (list, key) => { const s = new Set(); return list.filter((x) => { const k2 = key(x); if (s.has(k2)) return false; s.add(k2); return true; }); };
  return {
    oneWay: uniq(oneWay, (x) => [x.date, x.dt, x.airline, x.price].join('|')).sort((x, y) => (x.date + x.dt < y.date + y.dt ? -1 : 1)),
    rt: uniq(rt, (x) => [x.out, x.back, x.times.join(''), x.price].join('|')).sort((x, y) => x.price - y.price).slice(0, 40),
  };
}

// ---------- 카약 (항공사별 12월 왕복) ----------
function airlineOf(s) {
  if (/진에어/.test(s)) return 'jin';
  if (/트리니티|티웨이/.test(s)) return 'trinity';
  if (/대한항공/.test(s)) return 'ke';
  return 'other';
}
function parseKayak(text) {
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
      if (cur.times.length === 4 && cur.dates.length === 2 && price >= 50000 && price <= 3000000) {
        const seg = text.slice(cur.t0, m.index);
        const tail = text.slice(m.index + m[0].length, m.index + m[0].length + 30);
        last = { al: airlineOf(tail), out: isoDate(cur.dates[0][0], cur.dates[0][1]), back: isoDate(cur.dates[1][0], cur.dates[1][1]), times: cur.times.slice(), price, age: null, direct: !/경유/.test(seg) };
        deals.push(last);
        lastEnd = m.index + m[0].length;
      }
      cur = { dates: [], times: [], t0: null };
    } else if (m[5]) {
      if (last && !last.age && m.index - lastEnd < 80) last.age = m[0].replace(/\s+/g, ' ').trim();
    }
  }
  const by = {};
  for (const al of ['jin', 'trinity', 'ke']) {
    const c = deals.filter((d) => d.al === al && d.direct && d.out >= '2026-12-14' && d.out <= '2026-12-22').sort((a, b) => a.price - b.price)[0];
    if (c) by[al] = { price: c.price, out: c.out, back: c.back, times: c.times, age: c.age };
  }
  return by;
}

// ---------- 대한항공 직판 (왕복 요금표) ----------
function parseKoreanAir(text) {
  const re = /(\d{2})년\s*(\d{1,2})월\s*(\d{1,2})일\s*-\s*(\d{2})년\s*(\d{1,2})월\s*(\d{1,2})일\s*최저가\s*KRW\s*([\d,]+)/g;
  const items = [];
  const seen = new Set();
  let m;
  while ((m = re.exec(text))) {
    const it = { out: `20${m[1]}-${pad(m[2])}-${pad(m[3])}`, back: `20${m[4]}-${pad(m[5])}-${pad(m[6])}`, price: num(m[7]) };
    const k = it.out + it.back + it.price;
    if (!seen.has(k)) { seen.add(k); items.push(it); }
  }
  return items;
}

// ---------- 호텔스컴바인 (판매처별 가격: 아고다·트립닷컴 등) ----------
function provName(s) {
  const t = s.replace(/상품 확인/g, '').trim();
  if (/아고다|agoda/i.test(t)) return '아고다';
  if (/트립닷컴|trip\.com/i.test(t)) return '트립닷컴';
  if (/booking/i.test(t)) return 'Booking.com';
  return t.slice(-14).trim();
}
function parseHotel(html, text) {
  const r = { prov: [] };
  const meta = html.match(/10점 만점에 ([\d.]+)점을 받은 ([\d,]+)개/);
  if (meta) { r.rating = Number(meta[1]); r.reviews = num(meta[2]); }
  const date = text.match(/(\d{1,2})월 (\d{1,2})일 [월화수목금토일]\s*-\s*\d{1,2}월 \d{1,2}일 [월화수목금토일]/);
  if (date) r.date = `${pad(date[1])}-${pad(date[2])}`;
  const price = text.match(/특가\s*([\d,]+)원\s*\/\s*최저가 1박당 요금/);
  if (price) r.price = num(price[1]);
  const i = text.indexOf('1박당 총액');
  if (i >= 0) {
    let seg = text.slice(i + 6, i + 500);
    const cut = seg.indexOf('특가 상품');
    if (cut > 0) seg = seg.slice(0, cut);
    r.sample = seg.slice(0, 160);
    const re = /([^\d]{1,24}?)\s*([\d,]{5,9})원/g;
    let m;
    while ((m = re.exec(seg)) && r.prov.length < 4) {
      const name = provName(m[1]);
      if (name) r.prov.push([name, num(m[2])]);
    }
  }
  return r;
}

// ---------- 트래비스타 (지금 올라와 있는 쿠폰 코드) ----------
function parseCodes(text) {
  const out = new Set();
  const re = /([A-Z][A-Z0-9]{3,19})\s*코드 복사/g;
  let m;
  while ((m = re.exec(text))) out.add(m[1]);
  return [...out];
}

async function main() {
  if (Date.now() > STOP_AT) { console.log('trip is over, nothing to do'); return; }
  let old = {};
  try { old = JSON.parse(await readFile(new URL('prices.json', DIR), 'utf8')); } catch {}
  const nowIso = new Date().toISOString();
  const slow = Math.floor(Date.now() / 600000) % 3 === 0 || !old.ttang || !old.coupons;
  const debug = { run: nowIso, slow, lines: [] };
  const log = (s) => debug.lines.push(s);

  // 1. 티키티킷
  let ttang = old.ttang || { items: [], asOf: '' };
  const tItems = [];
  let tAsOf = '';
  let tOk = false;
  for (const url of TIKI) {
    const r = await get(url);
    log(`tikitikit http=${r.status} ${r.error || ''}`);
    if (r.status === 200) { const p = parseTiki(r.html); tItems.push(...p.items); tAsOf = tAsOf || p.asOf; tOk = true; }
    await sleep(800);
  }
  if (tOk) {
    const seen = new Set();
    ttang = { status: 'ok', fetchedAt: nowIso, asOf: tAsOf, items: tItems.filter((x) => !seen.has(x.url) && seen.add(x.url)) };
  } else ttang = { ...ttang, status: 'blocked' };
  log(`tikitikit items=${ttang.items.length} first=${JSON.stringify(ttang.items[0] || null)}`);

  // 2. 트립닷컴
  let trip = old.trip || { out: [], back: [], rt: [] };
  const to = await get(TRIP_OUT);
  await sleep(800);
  const tb = await get(TRIP_BACK);
  const toT = toText(to.html);
  if (to.status === 200) { const p = parseTrip(toT); trip = { ...trip, status: p.oneWay.length || p.rt.length ? 'ok' : 'parse-empty', fetchedAt: nowIso, out: p.oneWay, rt: p.rt }; }
  else trip = { ...trip, status: 'blocked' };
  if (tb.status === 200) { const p = parseTrip(toText(tb.html)); trip = { ...trip, back: p.oneWay }; }
  log(`trip out http=${to.status} back http=${tb.status} out=${(trip.out || []).length} back=${(trip.back || []).length} rt=${(trip.rt || []).length}`);
  const at = toT.indexOf('항공권 특가');
  debug.tripSample = toT.slice(Math.max(0, at), Math.max(0, at) + 1200);

  // 3. 느린 출처
  let flights = old.flights || {};
  let koreanair = old.koreanair || {};
  let skyscanner = old.skyscanner || {};
  const hotels = { ...(old.hotels || {}) };
  let coupons = old.coupons || {};
  if (slow) {
    const k = await get(KAYAK);
    if (k.status === 200) {
      const by = parseKayak(toText(k.html));
      flights = { status: Object.keys(by).length ? 'ok' : 'parse-empty', fetchedAt: nowIso, byAirline: Object.keys(by).length ? by : flights.byAirline || {} };
    } else flights = { ...flights, status: 'blocked' };
    log(`kayak http=${k.status} airlines=${Object.keys(flights.byAirline || {}).join(',')}`);

    await sleep(800);
    const ka = await get(KOREANAIR);
    if (ka.status === 200) {
      const items = parseKoreanAir(toText(ka.html));
      koreanair = { status: items.length ? 'ok' : 'parse-empty', fetchedAt: items.length ? nowIso : koreanair.fetchedAt, items: items.length ? items : koreanair.items || [] };
    } else koreanair = { ...koreanair, status: 'blocked' };
    log(`koreanair http=${ka.status} items=${(koreanair.items || []).length}`);

    await sleep(800);
    const sk = await get(SKYSCANNER);
    const skT = toText(sk.html);
    const skLow = skT.match(/12월\s*최저가\s*₩\s*([\d,]+)/);
    skyscanner = sk.status === 200 && skLow ? { status: 'ok', fetchedAt: nowIso, decLow: num(skLow[1]) } : { ...skyscanner, status: 'blocked' };
    log(`skyscanner http=${sk.status} decLow=${skLow ? skLow[1] : ''}`);

    for (const [id, url] of Object.entries(HOTELS)) {
      await sleep(1200);
      const h = await get(url);
      if (h.status === 200) {
        const p = parseHotel(h.html, toText(h.html));
        log(`hotel ${id} price=${p.price || ''} date=${p.date || ''} prov=${JSON.stringify(p.prov)} sample=${p.sample || ''}`);
        delete p.sample;
        if (p.price) hotels[id] = { ...p, status: 'ok', fetchedAt: nowIso };
      } else log(`hotel ${id} http=${h.status}`);
    }

    const present = { ...((coupons && coupons.present) || {}) };
    let cOk = false;
    for (const [brand, url] of Object.entries(COUPONS)) {
      await sleep(800);
      const c = await get(url);
      if (c.status === 200) { const codes = parseCodes(toText(c.html)); if (codes.length) { present[brand] = codes; cOk = true; } log(`coupons ${brand}=${codes.length}`); }
      else log(`coupons ${brand} http=${c.status}`);
    }
    coupons = cOk ? { status: 'ok', fetchedAt: nowIso, present } : { ...coupons, status: 'blocked' };
  }

  const history = Array.isArray(old.history) ? old.history.slice(-400) : [];
  const b = flights.byAirline || {};
  if (slow && flights.status === 'ok') history.push({ t: nowIso, jin: b.jin?.price || null, trinity: b.trinity?.price || null, ke: b.ke?.price || null });

  await writeFile(new URL('prices.json', DIR), JSON.stringify({ updatedAt: nowIso, ttang, trip, flights, koreanair, skyscanner, hotels, coupons, history }, null, 1));
  await writeFile(new URL('debug.json', DIR), JSON.stringify(debug, null, 1));
  console.log(debug.lines.join('\n'));
}

main();
