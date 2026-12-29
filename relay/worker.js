// 업무캘린더 ↔ 네이버 캘린더 중계 서버 (Cloudflare Worker)
// 브라우저가 못 하는 CalDAV 요청을 대신 전하기만 한다. 일정은 저장하지도 기록하지도 않는다.
// 비밀 값 셋: NAVER_ID(네이버 아이디), NAVER_PW(애플리케이션 비밀번호), APP_KEY(업무캘린더 화면에 나온 연결 키)
const NAVER = 'https://caldav.calendar.naver.com';
const METHODS = ['PROPFIND', 'REPORT', 'GET', 'PUT', 'DELETE'];
const ORIGINS = ['https://todayplus.github.io']; // 이 주소에서 열린 앱만 쓸 수 있다

const sha = async (s) => new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s)));
const same = async (a, b) => { const [x, y] = await Promise.all([sha(a), sha(b)]); let d = 0; for (let i = 0; i < 32; i++) d |= x[i] ^ y[i]; return d === 0; };
const b64 = (s) => btoa(String.fromCharCode(...new TextEncoder().encode(s)));

export default {
  async fetch(req, env) {
    const origin = req.headers.get('Origin') || '', allowed = [...ORIGINS, ...(env.EXTRA_ORIGIN ? [env.EXTRA_ORIGIN] : [])];
    const h = { 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff', Vary: 'Origin' };
    if (allowed.includes(origin)) Object.assign(h, { 'Access-Control-Allow-Origin': origin, 'Access-Control-Allow-Methods': 'POST', 'Access-Control-Allow-Headers': 'authorization, content-type', 'Access-Control-Max-Age': '86400', 'Access-Control-Expose-Headers': 'x-relay, x-etag' });
    // x-relay: ok = 네이버의 대답, 그 밖 = 중계 서버가 멈춘 까닭
    const stop = (status, why, more) => new Response(more || why, { status, headers: { ...h, 'x-relay': why, 'Content-Type': 'text/plain; charset=utf-8' } });

    if (req.method === 'GET') return new Response('업무캘린더 중계 서버가 켜져 있습니다. 이 주소를 복사해 업무캘린더의 네이버 탭에 붙여 넣으세요.', { headers: { ...h, 'Content-Type': 'text/plain; charset=utf-8' } });
    if (!allowed.includes(origin)) return stop(403, 'origin');
    if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: h });
    if (req.method !== 'POST') return stop(405, 'method');
    const id = (env.NAVER_ID || '').trim().replace(/@naver\.com$/i, ''), pw = (env.NAVER_PW || '').replace(/\s/g, ''), key = (env.APP_KEY || '').trim();
    const lack = [!id && 'NAVER_ID', !pw && 'NAVER_PW', !key ? 'APP_KEY' : key.length < 20 && 'APP_KEY:short'].filter(Boolean); // 이름만 알리고 값은 알리지 않는다
    if (lack.length) return stop(500, 'setup', lack.join(' '));
    if (!(await same((req.headers.get('Authorization') || '').replace(/^Bearer /, ''), key))) return stop(401, 'key');

    const text = await req.text(); if (text.length > 1e6) return stop(413, 'size');
    let q; try { q = JSON.parse(text); } catch { return stop(400, 'body'); }
    if (!METHODS.includes(q.m)) return stop(400, 'method');
    let url; try { url = new URL(String(q.path || '/').replaceAll('{id}', encodeURIComponent(id)), NAVER); } catch { return stop(400, 'path'); }
    if (url.origin !== NAVER) return stop(400, 'path');
    if (['PUT', 'DELETE'].includes(q.m) && (!/[^/]\.ics$/i.test(url.pathname) || url.search)) return stop(400, 'path'); // 일정 하나만. 캘린더째로는 못 지운다

    const to = { Authorization: 'Basic ' + b64(`${id}:${pw}`), 'User-Agent': 'work-calendar' };
    if (q.depth !== undefined) to.Depth = String(q.depth);
    if (q.match) to['If-Match'] = String(q.match);
    if (q.fresh) to['If-None-Match'] = '*';
    if (q.body) to['Content-Type'] = q.m === 'PUT' ? 'text/calendar; charset=utf-8' : 'application/xml; charset=utf-8';
    try {
      for (let i = 0; i < 4; i++) { // 다른 주소로 넘기면 네이버 안에서만 따라간다(비밀번호가 밖으로 나가지 않게)
        const r = await fetch(url.href, { method: q.m, headers: to, body: q.body || undefined, redirect: 'manual' });
        const next = r.status >= 300 && r.status < 400 && r.headers.get('Location');
        if (next) { url = new URL(next, url); if (url.origin !== NAVER) return stop(502, 'redirect'); continue; }
        const out = { ...h, 'x-relay': 'ok', 'Content-Type': 'text/plain; charset=utf-8' }, tag = r.headers.get('ETag'); if (tag) out['x-etag'] = tag;
        return new Response([204, 304].includes(r.status) ? null : r.body, { status: r.status, headers: out });
      }
      return stop(502, 'redirect');
    } catch { return stop(502, 'naver'); }
  },
};
