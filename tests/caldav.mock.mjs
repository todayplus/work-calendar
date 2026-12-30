// 가짜 네이버 CalDAV 서버(지어낸 일정). 알려진 네이버 동작을 따른다:
// calendar-query는 주소만, 내용과 etag는 calendar-multiget에서 · GET에는 ETag 머리글이 없음 · 새 일정은 'UID.ics'로 저장 · 음력 기념일은 해마다 옮긴 예외로 옴
export const USER = 'tester', PW = 'abcdefgh1234';
const H = `/caldav/${USER}/calendar/`, esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
export function server(T) { // T: 오늘
  const c = (d) => d.replace(/-/g, ''), p = (n) => new Date(Date.parse(T) + n * 864e5).toISOString().slice(0, 10);
  const wrap = (...ev) => ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//NHN Corp//Naver Calendar 1.0//KO', 'BEGIN:VTIMEZONE', 'TZID:Asia/Seoul', 'BEGIN:STANDARD', 'DTSTART:19700101T000000', 'TZOFFSETFROM:+0900', 'TZOFFSETTO:+0900', 'END:STANDARD', 'END:VTIMEZONE', ...ev.flatMap((e) => ['BEGIN:VEVENT', ...e, 'END:VEVENT']), 'END:VCALENDAR', ''].join('\r\n');
  const M = { rev: 1, log: [], down: false, deny: false, cals: { 101: { name: '[기본] 내 캘린더', rev: 1 }, 102: { name: '가족', rev: 1 }, 103: { name: '구독 달력', rev: 1, ro: true }, 104: { name: '내 할 일', rev: 1, todo: true } }, ev: new Map() };
  const put = (cal, uid, ics) => { M.ev.set(`${H}${cal}/${uid}.ics`, { ics, tag: `"${++M.rev}"` }); M.cals[cal].rev++; }; M.put = put; M.wrap = wrap; M.H = H;
  put(101, 'dent', wrap(['UID:dent', 'SUMMARY:치과 정기 검진', `DTSTART;TZID=Asia/Seoul:${c(T)}T183000`, `DTEND;TZID=Asia/Seoul:${c(T)}T193000`, 'LOCATION:서울 시험로 1\\, 2층', 'DESCRIPTION:첫 줄\\n둘째 줄', 'X-NAVER-STICKER-ID:001', 'BEGIN:VALARM', 'TRIGGER:-PT30M', 'ACTION:DISPLAY', 'DESCRIPTION:알림 글', 'END:VALARM']));
  put(101, 'trip', wrap(['UID:trip', 'SUMMARY:가족 여행', `DTSTART;VALUE=DATE:${c(p(3))}`, `DTEND;VALUE=DATE:${c(p(6))}`]));
  put(102, 'swim', wrap(['UID:swim', 'SUMMARY:수영 강습', `DTSTART;TZID=Asia/Seoul:${c(p(-14))}T070000`, `DTEND;TZID=Asia/Seoul:${c(p(-14))}T080000`, 'RRULE:FREQ=WEEKLY', `EXDATE;TZID=Asia/Seoul:${c(p(-7))}T070000`], ['UID:swim', 'SUMMARY:수영 강습(보강)', `RECURRENCE-ID;TZID=Asia/Seoul:${c(p(7))}T070000`, `DTSTART;TZID=Asia/Seoul:${c(p(8))}T090000`, `DTEND;TZID=Asia/Seoul:${c(p(8))}T100000`]));
  put(102, 'moon', wrap(['UID:moon', 'SUMMARY:음력 생신', `DTSTART;VALUE=DATE:${c(p(-400))}`, 'RRULE:FREQ=YEARLY'], ['UID:moon', 'SUMMARY:음력 생신', `RECURRENCE-ID;VALUE=DATE:${+p(-400).slice(0, 4) + 1}${c(p(-400)).slice(4)}`, `DTSTART;VALUE=DATE:${c(p(1))}`]));
  put(103, 'sub', wrap(['UID:sub', 'SUMMARY:구독 행사', `DTSTART:${c(p(2))}T010000Z`, `DTEND:${c(p(2))}T020000Z`]));
  const ms = (list) => ({ status: 207, headers: { 'content-type': 'application/xml' }, body: `<?xml version="1.0" encoding="UTF-8"?><D:multistatus xmlns:D="DAV:" xmlns:C="urn:ietf:params:xml:ns:caldav" xmlns:CS="http://calendarserver.org/ns/" xmlns:A="http://apple.com/ns/ical/">${list.map(([h, x]) => `<D:response><D:href>${esc(h)}</D:href><D:propstat><D:prop>${x}</D:prop><D:status>HTTP/1.1 200 OK</D:status></D:propstat></D:response>`).join('')}</D:multistatus>` });
  /** 요청 하나 → {status, headers, body} */
  M.handle = (m, path, h, body = '') => {
    M.log.push([m, path, body]); if (M.down) throw new Error('down');
    if (M.deny || h.authorization !== 'Basic ' + Buffer.from(`${USER}:${PW}`).toString('base64')) return { status: 401, headers: {}, body: '' };
    if (m === 'PROPFIND' && path === '/') return ms([['/', `<D:current-user-principal><D:href>/principals/users/${USER}/</D:href></D:current-user-principal><C:calendar-home-set><D:href>${H}</D:href></C:calendar-home-set>`]]);
    if (m === 'PROPFIND' && path === H) return ms([[H, '<D:resourcetype><D:collection/></D:resourcetype>'], ...Object.entries(M.cals).map(([k, v]) => [`${H}${k}/`, `<D:resourcetype><D:collection/><C:calendar/></D:resourcetype><D:displayname>${v.name}</D:displayname><CS:getctag>${v.rev}</CS:getctag><C:supported-calendar-component-set><C:comp name="${v.todo ? 'VTODO' : 'VEVENT'}"/></C:supported-calendar-component-set><D:current-user-privilege-set><D:privilege><D:read/></D:privilege>${v.ro ? '' : '<D:privilege><D:write/></D:privilege>'}</D:current-user-privilege-set>`])]);
    const cal = path.match(new RegExp(`^${H}(\\d+)/`))?.[1];
    if (m === 'REPORT' && /calendar-query/.test(body)) return ms([...M.ev.keys()].filter((k) => k.startsWith(path)).map((k) => [k, '']));
    if (m === 'REPORT') return ms([...body.matchAll(/<D:href>([^<]+)<\/D:href>/g)].map((x) => x[1]).filter((k) => M.ev.has(k)).map((k) => [k, `<D:getetag>${esc(M.ev.get(k).tag)}</D:getetag><C:calendar-data>${esc(M.ev.get(k).ics)}</C:calendar-data>`]));
    const e = M.ev.get(path);
    if (m === 'PUT') { if (M.cals[cal]?.ro) return { status: 403, headers: {}, body: '' }; if (h['if-none-match'] === '*' ? e : !e || e.tag !== h['if-match']) return { status: 412, headers: {}, body: '' }; const md = M.mode; if (md !== 'stuck') M.mode = ''; if (md === 'one') body = body.replace(/BEGIN:VEVENT(?:(?!END:VEVENT)[\s\S])*RECURRENCE-ID[\s\S]*?END:VEVENT\r\n/g, ''); if (md === 'flat' || md === 'stuck') body = body.replace(/RRULE:.*\r\n/, ''); /* 회차별 수정을 못 받는 서버 흉내 */ put(cal, body.match(/\r\nUID:(.+)\r\n/)[1], body); return { status: e ? 204 : 201, headers: {}, body: '' }; }
    if (m === 'DELETE') { if (!e) return { status: 404, headers: {}, body: '' }; if (e.tag !== h['if-match']) return { status: 412, headers: {}, body: '' }; M.ev.delete(path); M.cals[cal].rev++; return { status: 204, headers: {}, body: '' }; }
    return { status: 404, headers: {}, body: '' };
  };
  return M;
}
