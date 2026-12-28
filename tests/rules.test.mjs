// 실행: node tests/rules.test.mjs  (일정 내용은 모두 지어낸 예시)
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as R from '../js/rules.js';
import * as D from '../js/dates.js';
import { APP_VERSION } from '../js/config.js';
let n = 0; const t = (name, f) => { f(); n++; };
const ev = (summary, x = {}) => R.derive({ summary, s: '2026-12-30', e: '2026-12-30', t0: '', t1: '', ...x });

t('기본 제목', () => { const e = ev('[完][홍길동][초안][본출원]SP26-162_가온테크(김하늘 대표)_급수 장치[SP26-144](~27.11.5)', { s: '2026-11-30', ml: { d: '2026-11-28' } });
  assert.deepEqual([e.status, e.staff, e.type, e.code, e.client, e.name, e.due, e.done, e.refs], ['done', '홍길동', '초안', 'SP26-162', '가온테크', '급수 장치', '2027-11-05', '2026-11-28', ['SP26-144']]); });
t('번호가 가운데', () => { const e = ev('[홍길동][출원]가온테크_SP26-157_급수 장치'); assert.deepEqual([e.code, e.client, e.name], ['SP26-157', '가온테크', '급수 장치']); });
t('해외 번호(고객사)', () => { const e = ev('[홍길동][기일][US][FOA]23OP0911US(가온)_수전(DUAL)'); assert.deepEqual([e.type, e.code, e.client, e.abroad, e.due], ['기일', '23OP0911US', '가온', true, '2026-12-30']); });
t('태그 추가·이름 바꾸기·숨기기: 예전 제목도 알아보고 집계는 그대로', () => {
  const set = R.tagSet(); assert.equal(R.packTags(set), null);
  set.types.find((x) => x.id === '초안').name = '명세서'; set.types.push({ id: '연차료', name: '연차료', as: '등록', color: 5, off: false, old: [], custom: true }); set.groups[1].tags.find((x) => x.id === 'US').name = '미국'; set.groups[4].tags.push({ id: '긴급', name: '긴급', off: false, old: ['급함'], custom: true }); set.types.find((x) => x.id === '작성').off = true;
  const cfg = JSON.parse(JSON.stringify(R.packTags(set))); R.setTags(cfg);
  try {
    assert.equal(R.composeTitle({ staff: '홍길동', typeTag: '초안', tags: ['긴급', 'US'], body: '가온_센서' }), '[홍길동][명세서][미국][긴급]가온_센서');
    for (const x of ['[홍길동][명세서][미국][급함]가온_센서', '[홍길동][초안][US][긴급]가온_센서']) { const v = ev(x); assert.deepEqual([v.type, v.typeTag, v.tags, v.tl], ['초안', '초안', ['US', '긴급'], '명세서']); }
    const y = ev('[홍길동][연차료]SP20-001_가온_센서'); assert.deepEqual([y.type, y.tl, y.tc, y.staff], ['등록', '연차료', 5, '홍길동']);
    assert.ok(!R.TYPE_TAGS.includes('작성')); assert.equal(ev('[홍길동][작성]가온_센서').type, '기타');
    assert.deepEqual([R.parseQuick('명세서 미국 가온_센서', '2026-12-28')].map((x) => [x.typeTag, x.tags])[0], ['초안', ['US']]);
    assert.deepEqual(R.packTags(R.tagSet()), cfg);
  } finally { R.setTags(null); }
  assert.equal(ev('[홍길동][초안]가온_센서').tl, '초안'); assert.ok(R.badName('完') && R.badName('a]b') && R.badName('SP26-001') && !R.badName('연차료'));
});
t('배지에 적을 권리', () => { const b = (x) => ev(x).badge; assert.deepEqual(['[홍길동][초안]가온_센서', '[홍길동][기일]SD26-075_가온_마개', '[홍길동][출원][디자인]가온_용기', '[홍길동][검토]가온_아이디어', '[홍길동][검토]SP26-100_가온_센서', '[홍길동][검토]가온_특허 상담', '[홍길동][검토]가온_디자인 문의', '[홍길동][출원][상표]가온_로고', '가온 방문'].map(b), ['특허', '디자인', '디자인', '', '특허', '특허', '디자인', '상표', '']); });
t('디자인', () => { assert.equal(ev('[홍길동][초안]SD26-075_가온_마개').right, '디자인'); assert.equal(ev('[홍길동][초안][디자인]가온_마개').right, '디자인'); assert.equal(ev('[홍길동][초안]SP26-075_가온_마개').right, '특허'); });
t('미팅·연차', () => { assert.equal(ev('가온테크 방문', { t0: '14:00' }).type, '미팅'); assert.equal(ev('연차(건강검진)', { t0: '09:00' }).type, '휴가'); assert.equal(ev('[完]가온 내방', { t0: '09:00' }).work, false); });
t('# 태그는 본문', () => { const e = ev('[홍길동][초안]가온_[#38][이도현]낙상 예측'); assert.equal(e.name, '[#38][이도현]낙상 예측'); });
t('제목 왕복', () => { for (const s of ['[完-포기][홍길동][출원][본출원]SP26-1_가온_x', '[登][홍길동][등록][부분]가온_x', '[홍길동][출원][디자인][외주]SD26-084_가온_(1)x', '[홍길동][기일][최후][부분]가온_x']) assert.equal(R.composeTitle(R.parseTitle(s)), s); });
t('상태만 바꾸기', () => { assert.equal(R.setStatus('[홍길동][초안]a', 'done'), '[完][홍길동][초안]a'); assert.equal(R.setStatus('[完-포기][홍길동]a', 'open'), '[홍길동]a'); assert.equal(R.setStatus('[完]a', 'reg'), '[登]a'); });
t('기한 꼬리표', () => { assert.equal(R.setDue('a(~26.1.2)', '2027-01-13'), 'a(~27.1.13)'); assert.equal(R.setDue('a(~26.1.2)', ''), 'a'); assert.equal(R.dueOf('a(~11월중순)', '2026-01-01'), ''); });

const VM = '<style type="text/css">\np { margin: 0 } </style><p class="Normal ">26.12.2(수) 초안송부</p><p class="Normal ">&nbsp;</p><p class="Normal "><span style="x">메일 <a href="https://a.b">링크</a></span></p>';
t('메모 읽기', () => assert.equal(R.htmlToText(VM), '26.12.2(수) 초안송부\n\n메일 링크'));
t('메모 덧붙이기는 앞을 그대로 둔다', () => { const h = R.appendMemo(VM, ['26.12.4(금) 출원완료']); assert.ok(h.startsWith(VM)); assert.equal(R.htmlToText(h), R.appendText(R.htmlToText(VM), ['26.12.4(금) 출원완료'])); });
t('메모 중간 고치기', () => { const h = R.mergeMemo(VM, '26.12.2(수) 초안송부\n새 줄 <b>\n메일 링크'); assert.ok(h.includes('href="https://a.b"') && h.includes('<style') && h.includes('새 줄 &lt;b&gt;')); assert.equal(R.htmlToText(h), '26.12.2(수) 초안송부\n새 줄 <b>\n메일 링크'); });
t('메모 끝 지우기', () => assert.equal(R.htmlToText(R.mergeMemo(VM, '26.12.2(수) 초안송부')), '26.12.2(수) 초안송부'));
t('표가 든 메모', () => { const h = '<div><table><tr><td><p>가</p></td><td><p>나</p></td></tr></table></div><p>다</p>'; assert.equal(R.htmlToText(h), '가\n나\n다'); assert.equal(R.htmlToText(R.mergeMemo(h, '가\n라\n다')), '가\n라\n다'); });
t('글자만 있는 메모', () => { assert.equal(R.htmlToText('a &amp; b\nc'), 'a & b\nc'); assert.equal(R.htmlToText(R.appendMemo('a\nb', ['c'])), 'a\nb\n\nc'); assert.equal(R.htmlToText(R.appendMemo('', ['c'])), 'c'); });
t('메모 정보', () => { const i = R.memoInfo('10-2026-0105275\n2026.06.10 출원\n26.12.4(금) 출원완료\n제출기일 : 27.4.1(목)'); assert.equal(i.app, '10-2026-0105275'); assert.equal(i.ml.d, '2026-12-04'); });

const B = '2026-12-27'; // 일요일
t('빠른 입력', () => {
  const q = (s) => R.parseQuick(s, B);
  assert.deepEqual([q('내일 초안 가온_장치 ~1.13').date, q('내일 초안 가온_장치 ~1.13').typeTag, q('내일 초안 가온_장치 ~1.13').body], ['2026-12-28', '초안', '가온_장치(~27.1.13)']);
  assert.deepEqual([q('다음주 화 오후 3시 가온 내방').date, q('다음주 화 오후 3시 가온 내방').t0, q('다음주 화 오후 3시 가온 내방').body], ['2026-12-29', '15:00', '가온 내방']);
  assert.equal(q('1/5 출원 디자인 가온_용기').date, '2027-01-05'); assert.deepEqual(q('1/5 출원 디자인 가온_용기').tags, ['디자인']);
  assert.equal(q('금요일 2시반 통화').date, '2027-01-01'); assert.equal(q('금요일 2시반 통화').t0, '14:30');
  assert.equal(q('우선심사 가온').typeTag, '우선심사'); assert.equal(q('가온 검토자료').typeTag, '');
});
t('날짜', () => { assert.equal(D.addMonths('2026-01-31', 1), '2026-02-28'); assert.equal(D.memoDate('2026-12-04'), '26.12.4(금)'); assert.equal(D.weekStart(B, 1), '2026-12-21'); assert.equal(D.monthEnd('2026-12-05'), '2026-12-31'); });
t('버전 일치', () => assert.ok(readFileSync(new URL('../sw.js', import.meta.url), 'utf8').includes(`VERSION = '${APP_VERSION}'`)));
console.log(`rules: ${n}개 통과`);
