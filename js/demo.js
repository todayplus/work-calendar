// 예시 일정(모두 지어낸 이름과 사건). 오늘 날짜를 기준으로 만든다.
import { today, add, addMonths, dow, monthStart, tail } from './dates.js';
import { memoInfo, logLine } from './rules.js';
export function fill(S) {
  const W = 'demo-work', P = 'demo-me', H = 'demo#holiday@';
  S.cals = [{ id: W, name: '홍길동_일정', color: '#2447c8', role: 'owner' }, { id: P, name: '개인일정', color: '#8a6d3b', role: 'owner' }, { id: H, name: '대한민국의 휴일', color: '#0b8043', role: 'reader', holiday: true }];
  S.set = { work: W, show: [P, H], alias: '', staff: '' };
  const t = today(); let n = 0, seed = 7; const rnd = (m) => (seed = (seed * 16807) % 2147483647) % m;
  const put = (cal, summary, s, x = {}, memo = '') => { const id = 'd' + n++, k = `${cal}|${id}`; S.lite.set(k, { k, id, cal, summary, s, e: s, t0: '', t1: '', color: '', link: '', rec: '', loc: '', rem: [], ...x, ...memoInfo(memo) }); S.memos.set(k, memo); };
  const wd = (d) => { while ([0, 6].includes(dow(d))) d = add(d, 1); return d; };
  const C = ['가온테크(김하늘 대표)', '누리바이오(박서준 팀장)', '다온로보틱스', '라온패키지(이도윤)', '마루에너지(최지우 이사)', '한빛대 산학협력단', '새솔디자인', '아라푸드(정유진)'];
  const I = ['저전력 토양 수분 감지 장치', '영상 기반 병충해 판별 시스템 및 방법', '협동로봇용 진공 그리퍼', '친환경 완충 포장재', '열전 소자 냉각 모듈', '초음파 세척 노즐', '배터리 잔량 예측 방법', '음성 안내 키오스크', '접이식 배송 상자', '실내 공기질 제어 시스템'];
  const D = ['휴대용 스피커', '포장용 상자', '전기면도기', '조명기구', '컵 뚜껑'];
  const code = (p) => `${p}${t.slice(2, 4)}-${String(20 + n).padStart(3, '0')}`;
  // 지난 11개월: 끝난 일
  for (let m = -11; m <= 0; m++) for (let i = 0; i < 9 + rnd(9); i++) {
    const d = wd(add(addMonths(monthStart(t), m), rnd(27))); if (d >= t) continue;
    const ty = ['초안', '초안', '출원', '출원', 'OA검토', '검토', '우선심사', '기일'][rnd(8)], de = rnd(4) === 0 && ty !== '우선심사';
    const word = { 초안: '초안송부', 출원: '출원완료', OA검토: '검토보고서 송부', 검토: '검토의견송부', 우선심사: '우선심사신청 완료', 기일: '의견서,보정서 제출' }[ty];
    put(W, `[完][홍길동][${ty}]${de ? '[디자인]' : ''}${rnd(4) === 0 && ty === '초안' ? '[외주]' : ''}${ty === '검토' ? '' : code(de ? 'SD' : 'SP') + '_'}${C[rnd(8)]}_${de ? D[rnd(5)] : I[rnd(10)]}`, d, { color: ty === '기일' ? '11' : '' }, `${logLine(add(d, -9), '메일접수')}\n\n${logLine(d, word)}`);
    if (i === 0) put(W, `[登][홍길동][등록]${code('SP')}_${C[rnd(8)]}_${I[rnd(10)]}`, d, { color: '9' }, logLine(d, '등록결정'));
  }
  const X = (ty, tags, body, off, memo = '', x = {}) => put(W, `[홍길동][${ty}]${tags}${body}`, off < 0 ? add(t, off) : off === 0 ? t : wd(add(t, off)), x, memo);
  const Y = t.slice(2, 4), old = (d, s) => logLine(add(t, -d), s);
  X('초안', '', `SP${Y}-201_가온테크(김하늘 대표)_저전력 토양 수분 감지 장치`, 0, `${old(12, '메일접수')}\n\n${old(5, '견적서, 계약서, 필요정보 요청메일 발송')}\n\n${old(2, '계약서, 인적정보 접수')}`);
  X('초안', '[본출원]', `다온로보틱스_협동로봇용 진공 그리퍼[SP${+Y - 1}-088]${tail(add(t, 6))}`, 0, `${old(41, '내방 상담')}\n\n${old(38, '진행 요청(FROM 윤 책임)')}`);
  X('OA검토', '[최후]', `SP${+Y - 1}-140_마루에너지(최지우 이사)_열전 소자 냉각 모듈`, 0, `10-2025-0100001\n29.2\n제출기일 : 확인\n\n${old(3, 'OA대응요청')}`);
  X('검토', '', '누리바이오(박서준 팀장)_영상 기반 병충해 판별 시스템', 0, old(1, '단톡방 문의'));
  X('출원', '[디자인][외주]', `SD${Y}-052_새솔디자인_(1)휴대용 스피커`, 1, `${old(8, '외주의뢰(TO 도면팀)')}\n\n${old(1, '초안컨펌, 출원지시')}`);
  X('우선심사', '', `SP${Y}-188_가온테크(김하늘 대표)_배터리 잔량 예측 방법`, 1, old(4, '출원완료'));
  X('초안', '[디자인]', `SD${Y}-053_라온패키지(이도윤)_접이식 배송 상자`, 2);
  X('기일', '[부분]', `SP${+Y - 1}-131_한빛대 산학협력단_초음파 세척 노즐`, 4, `10-2025-0100002\n29.2\n\n${old(20, '검토보고서 송부')}\n\n${old(6, '보정안 컨펌')}`, { color: '11' });
  X('기일', '[US][FOA]', `${+Y - 1}OP0101US_아라푸드_친환경 완충 포장재`, 18, '', { color: '11' });
  X('검토', '', '한빛대 산학협력단_기술이전 대상 3건 검토', -3, old(35, '메일접수'));
  X('초안', '[외주]', `SP${Y}-176_아라푸드(정유진)_실내 공기질 제어 시스템`, -2, `${old(52, '외주의뢰(TO 협력사)')}`);
  X('초안', '', `SP${Y}-203_누리바이오(박서준 팀장)_음성 안내 키오스크${tail(add(t, 12))}`, 14, old(9, '메일접수'));
  for (let i = 0; i < 12; i++) X(['초안', '검토', '출원'][rnd(3)], rnd(4) === 0 ? '[디자인]' : '', `${C[rnd(8)]}_${I[rnd(10)]}`, 2 + rnd(20), old(3 + rnd(50), '메일접수'));
  put(W, '가온테크 방문', t, { t0: '14:00', t1: '15:00', loc: '회의실 A', rem: 'default' });
  put(W, '한빛대 산학협력단 줌 회의', wd(add(t, 2)), { t0: '10:30', t1: '11:30', rem: 'default' });
  put(P, '치과', wd(add(t, 3)), { t0: '18:30', t1: '19:30', rem: 'default' });
  for (const [md, nm] of [['01-01', '새해첫날'], ['03-01', '삼일절'], ['05-05', '어린이날'], ['06-06', '현충일'], ['08-15', '광복절'], ['10-03', '개천절'], ['10-09', '한글날'], ['12-25', '크리스마스']]) for (const y of [-1, 0, 1]) put(H, nm, `${+t.slice(0, 4) + y}-${md}`);
}
