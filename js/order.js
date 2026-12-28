// 업무 지시서: 사건 정보 + 지시사항 + 사건 경과(메모)를 A4 PDF로 만든다. 화면과 무관하고, PDF 도구와 글꼴은 밖에서 받는다.
import { make, valid, memoDate, dday } from './dates.js';
import { DAY, tagName } from './rules.js';

const tidy = (s) => String(s || '').replace(/[\u200b-\u200d\ufeff]/g, '').replace(/[\u00a0\u2003\u2002\t]/g, ' ').trimEnd();
const HEAD = /^(?:20)?(\d{2})\.\s?(\d{1,2})\.\s?(\d{1,2})\.?\s*(\([일월화수목금토]\))?[\s_]*(.*)$/;
const APP = /^(?:10|20|30|40)-20\d{2}-\d{7}(?:호)?$/;

/** 메모 → { head: 머리말 줄, items: [{ d, title, body: [줄] }] } */
export function history(memo) {
  const head = [], items = [];
  for (const raw of String(memo || '').split('\n')) {
    const line = tidy(raw), m = line.trim().match(HEAD), d = m && make('20' + m[1], m[2], m[3]), last = items.at(-1);
    // 메일 본문 속 날짜와 사건 머리말(2026.06.10 출원)은 경과로 보지 않는다
    if (m && valid(d) && (m[5] || m[4]) && !(last && d < last.d && !DAY.test(line.trim())) && !/^(출원|우선심사\s*결정)$/.test(m[5]) && !/^(까지|부터|에|에는|자|일자|경|이전|이후|이내|중|은|는|의|,|~|-)(?=[\s,.]|$)/.test(m[5]) && !(/^20/.test(line.trim()) && !last)) { items.push({ d, title: m[5].replace(/\s+/g, ' ').trim(), body: [] }); continue; }
    const to = last ? last.body : head; if (line.trim() || (to.length && to.at(-1) !== '')) to.push(line.trim() ? line : '');
  }
  for (const l of [head, ...items.map((i) => i.body)]) while (l.length && !l.at(-1)) l.pop();
  return { head, items };
}
const keyOf = (i) => i.d + i.title.replace(/[\s,.·()]/g, '').slice(0, 14);
/** 같은 사건 일정들의 메모를 하나로. 메모는 단계마다 이어 적으므로 겹치는 줄은 본문이 긴 쪽만 남긴다. */
export function mergeHistory(memos) {
  const map = new Map(); let head = [];
  for (const m of memos) { const h = history(m); if (!head.length) head = h.head; for (const i of h.items) { const k = keyOf(i), o = map.get(k); if (!o) map.set(k, { ...i }); else if (i.body.join('').length > o.body.join('').length) o.body = i.body; } }
  return { head, items: [...map.values()].map((x, n) => [x, n]).sort((a, b) => a[0].d.localeCompare(b[0].d) || a[1] - b[1]).map(([x]) => x) };
}

const ACT = { 기일: 'OA 대응', OA검토: 'OA 검토', 초안: '초안', 출원: '출원', 우선심사: '우선심사', 등록: '등록', 검토: '검토', 자진보정: '자진보정' };
/** 지시서에 적을 사건 정보. 모르는 것은 비워 두고 화면에서 고칠 수 있게 한다. */
export function caseInfo(v, h) {
  const all = [...h.head, ...h.items.flatMap((i) => i.body)].map((l) => l.trim());
  const after = (re) => { const l = all.filter((x) => re.test(x)); return l.length ? l.at(-1).replace(re, '').trim() : ''; };
  const filed = h.items.filter((i) => /출원\s*완료/.test(i.title)).map((i) => i.body.map((l) => l.trim()).find((l) => APP.test(l))).filter(Boolean);
  const app = (APP.test(all[0] || '') && all[0]) || filed.at(-1) || v.app || '', before = /^(초안|출원)$/.test(v.type) && !v.closed && app;
  return {
    code: v.code || '', client: (v.body.replace(v.code || '\0', '').replace(/^_+/, '').split('_').slice(0, -1)[0] || v.client || '').trim(), name: v.name || v.title,
    kind: [v.badge, ACT[v.type] || v.type, ...v.tags.filter((t) => t !== v.right).map(tagName)].filter((x, i, a) => x && a.indexOf(x) === i).join(' · '),
    appLabel: /^\d{2}OP/.test(v.code || '') && app ? '국내 출원번호' : before ? '앞선 출원번호' : '출원번호', app, applicant: after(/^출원인\s*[:：]\s*/), inventor: after(/^발명자\s*[:：]\s*/), refs: v.refs.filter((r) => r !== v.code).join(', '),
    dueLabel: v.type === '기일' ? '제출기일' : '기한', due: v.type === '기일' ? v.s : v.due || '',
    // 머리말 가운데 절차에 관한 줄만. 개인적인 메모나 명함은 저절로 싣지 않는다
    memo: h.head.map((l) => l.trim()).filter((l) => l && !APP.test(l) && !/^(발명자|출원인|제출기일|재심사기일)/.test(l) && /출원|심사|우선권|등록|명칭|^제\s?\d+류|^최후|^부분|^\d{2}(\.\d+)+$/.test(l)).join(' / '),
  };
}
/** 자주 쓰는 지시. 눌러서 넣고 고쳐 쓴다. */
export const orders = (v, c) => {
  const who = c.client ? c.client.replace(/^.*\((.+)\)$/, '$1') + '께' : '고객께', due = c.due ? ` (${c.dueLabel} ${memoDate(c.due)})` : '';
  const fresh = ['신건 접수', `신건입니다. 관리번호 생성해 주시고, ${who} 견적서, 계약서, 필요서류 요청메일 보내주세요.`], bill = ['비용 청구', '세금계산서 발행과 비용 청구 진행해 주세요.'], tell = ['완료 알림', '처리 후 완료 여부를 알려 주세요.'];
  const own = {
    검토: [fresh], 초안: [fresh, ['출원 진행', `초안이 컨펌되었습니다. 출원 진행해 주세요${due}.`]],
    출원: [['출원 진행', `초안이 컨펌되었습니다. 출원 진행해 주세요${due}.`], ['출원서류 송부', `출원 완료 후 ${who} 출원서와 출원번호통지서 송부해 주세요.`], fresh],
    우선심사: [['우선심사 신청', '우선심사신청서 제출해 주세요.']], OA검토: [['기일연장', `기일연장 신청해 주세요${due}.`]],
    기일: [['의견서·보정서 제출', `의견서와 보정서 제출해 주세요${due}.`], ['기일연장', `기일연장 신청해 주세요${due}.`]],
    등록: [['등록료 안내', `등록결정되었습니다. ${who} 등록료 납부 안내메일 보내주세요.`], ['등록료 납부', '등록료 납부 진행해 주세요.']], 자진보정: [['자진보정 제출', '자진보정서 제출해 주세요.']],
  }[v.type] || [fresh];
  return [...own, bill, tell];
};
const clean = (s) => String(s || '').replace(/[^\p{L}\p{N} ._-]/gu, ' ').replace(/\s+/g, ' ').trim();
export const fileName = (o) => [o.date.slice(2).replace(/-/g, ''), o.text.trim() ? '업무지시' : '사건경과', clean(o.info.code), clean(o.info.client.replace(/\(.*\)$/, '')), clean(o.info.name).slice(0, 36).trim()].filter(Boolean).join('_');
/** 메신저에 붙일 문구 */
export const message = (o) => [`${o.to && !/팀$/.test(o.to) ? `@${o.to.replace(/^@/, '')} ` : ''}${[o.info.code, o.info.client, o.info.name].filter(Boolean).join(' ')}`, o.text.trim(), o.by ? `처리 기한: ${memoDate(o.by)}` : ''].filter(Boolean).join('\n');

// ---------- PDF ----------
const W = 595.28, H = 841.89, L = 46, R = W - 46, TOP = H - 46, BOT = 52;
/** 글꼴에서 쓴 글자만 남긴다. PDF 도구에 든 기능은 이 글꼴에서 글자가 빠져 HarfBuzz로 한다. */
export async function subsetter(wasm) {
  const { instance: { exports: x } } = await WebAssembly.instantiate(wasm); x._initialize?.();
  return (font, text) => {
    const p = x.malloc(font.length); new Uint8Array(x.memory.buffer).set(font, p);
    const blob = x.hb_blob_create(p, font.length, 2, 0, 0), face = x.hb_face_create(blob, 0), inp = x.hb_subset_input_create_or_fail(), set = x.hb_subset_input_unicode_set(inp);
    for (const c of new Set(text)) x.hb_set_add(set, c.codePointAt(0));
    const sub = x.hb_subset_or_fail(face, inp); let out = null;
    if (sub) { const b = x.hb_face_reference_blob(sub), at = x.hb_blob_get_data(b, 0), n = x.hb_blob_get_length(b); if (n) out = new Uint8Array(x.memory.buffer).slice(at, at + n); x.hb_blob_destroy(b); x.hb_face_destroy(sub); }
    x.hb_subset_input_destroy(inp); x.hb_face_destroy(face); x.hb_blob_destroy(blob); x.free(p);
    if (!out) throw new Error('글꼴을 준비하지 못했습니다'); return out;
  };
}
/** lib: { PDFDocument, rgb, fontkit, regular, bold, subset } · o: { date, to, from, by, text, info, items, body } */
export async function toPdf(lib, o) {
  const doc = await lib.PDFDocument.create(); doc.registerFontkit(lib.fontkit);
  const used = JSON.stringify(o) + '업무 지시서사건 경과지시일작성일수신발신고객사구분앞선국내출원번호제출기일기한출원인발명자이전지시사항처리건내용없음D-day+□()~·|/ 0123456789.일월화수목금토';
  const reg = await doc.embedFont(lib.subset(lib.regular, used)), bold = await doc.embedFont(lib.subset(lib.bold, used));
  const has = new Set(reg.getCharacterSet()), C = (h) => lib.rgb(...[0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16) / 255));
  const INK = C('1f2226'), SOFT = C('5b616a'), LINE = C('d5d8dd'), MAIN = C('2347c5'), TINT = C('f2f5ff'), RED = C('b3261e');
  const safe = (s) => [...tidy(s)].map((c) => (has.has(c.codePointAt(0)) ? c : '□')).join('');
  const memo = new Map(), cw = (f, c) => { const k = (f === bold ? 'b' : 'r') + c; let w = memo.get(k); if (w === undefined) memo.set(k, w = f.widthOfTextAtSize(c, 1000) / 1000); return w; };
  const width = (f, s, z) => { let w = 0; for (const c of s) w += cw(f, c); return w * z; };
  // 띄어쓰기에서 줄을 바꾸고, 한 덩어리가 줄보다 길면 글자에서 끊는다
  const wrap = (f, z, text, max) => {
    const out = []; let line = '', w = 0;
    for (const word of safe(text).split(/(?<= )/)) {
      const ww = width(f, word, z), bare = width(f, word.trimEnd(), z);
      if (w + bare <= max) { line += word; w += ww; continue; }
      if (line.trim()) { out.push(line.trimEnd()); line = ''; w = 0; }
      if (bare <= max) { line = word; w = ww; continue; }
      for (const c of word) { const x = cw(f, c) * z; if (w + x > max) { out.push(line); line = ''; w = 0; } line += c; w += x; }
    }
    if (line.trim() || !out.length) out.push(line.trimEnd()); return out;
  };
  let page, y; const next = () => { page = doc.addPage([W, H]); y = TOP; };
  const put = (s, x, z, f = reg, color = INK, at = y) => { if (s) page.drawText(s, { x, y: at, size: z, font: f, color }); };
  const room = (h) => { if (y - h < BOT) next(); };
  const rule = (x1, x2, at, c = LINE, t = 0.7) => page.drawLine({ start: { x: x1, y: at }, end: { x: x2, y: at }, thickness: t, color: c });
  next();
  // 머리
  const title = o.text.trim() ? '업무 지시서' : '사건 경과'; y -= 16; put(title, L, 21, bold);
  const meta = safe([`${o.text.trim() ? '지시일' : '작성일'} ${memoDate(o.date)}`, o.to && `수신 ${o.to}`, o.from && `발신 ${o.from}`].filter(Boolean).join('   |   ')); put(meta, R - width(reg, meta, 9.5), 9.5, reg, SOFT);
  y -= 11; rule(L, R, y, MAIN, 1.6); y -= 20;
  // 사건
  for (const l of wrap(bold, 13.5, [o.info.code, o.info.name].filter(Boolean).join('  '), R - L)) { put(l, L, 13.5, bold); y -= 18; } y -= 1;
  const cells = [['고객사', o.info.client], ['구분', o.info.kind], [o.info.appLabel, o.info.app], [o.info.dueLabel, o.info.due && `${memoDate(o.info.due)}  ${dday(o.info.due, o.date)}`, true], ['출원인', o.info.applicant], ['발명자', o.info.inventor], ['이전 번호', o.info.refs]].filter((c) => c[1]);
  const half = (R - L) / 2, lab = 62; rule(L, R, y);
  for (let i = 0; i < cells.length; i += 2) {
    const pair = cells.slice(i, i + 2), full = pair.length === 1, t = pair.map((c) => wrap(c[2] ? bold : reg, 9.5, c[1], (full ? R - L : half) - lab - 12)), h = Math.max(...t.map((x) => x.length)) * 13.5 + 8;
    pair.forEach((c, j) => { const x = L + j * half; page.drawRectangle({ x, y: y - h, width: lab, height: h, color: C('f4f5f7') }); put(safe(c[0]), x + 7, 9, reg, SOFT, y - 14.5); t[j].forEach((l, n) => put(l, x + lab + 7, 9.5, c[2] ? bold : reg, c[2] ? RED : INK, y - 14.5 - n * 13.5)); });
    y -= h; rule(L, R, y);
  }
  if (o.info.memo) { y -= 14; for (const l of wrap(reg, 9, o.info.memo, R - L)) { put(l, L, 9, reg, SOFT); y -= 12.5; } y += 6; }
  y -= 18;
  // 지시사항
  if (o.text.trim()) {
    const lines = o.text.trim().split('\n').flatMap((l) => wrap(reg, 11.5, l, R - L - 28)); if (o.by) lines.push(null);
    const LH = 18.5; let i = 0, first = true;
    while (i < lines.length) {
      if (y - (first ? 34 : 14) - LH * 2 < BOT) next();
      const headH = first ? 30 : 12, n = Math.max(1, Math.min(lines.length - i, Math.floor((y - BOT - headH - 6) / LH))), h = headH + n * LH + 4;
      page.drawRectangle({ x: L, y: y - h, width: R - L, height: h, color: TINT, borderColor: MAIN, borderWidth: 1 });
      if (first) put('지시사항', L + 14, 11, bold, MAIN, y - 19);
      for (let k = 0; k < n; k++) { const t = lines[i + k], at = y - headH - 9 - k * LH; if (t === null) put(`처리 기한  ${memoDate(o.by)}`, L + 14, 11.5, bold, RED, at); else put(t, L + 14, 11.5, reg, INK, at); }
      i += n; y -= h + 22; first = false;
    }
  }
  // 경과
  if (o.items.length) {
    room(60); put('사건 경과', L, 12.5, bold); const s = `${memoDate(o.items[0].d)} ~ ${memoDate(o.items.at(-1).d)} · ${o.items.length}건`; put(s, R - width(reg, s, 9), 9, reg, SOFT); y -= 8; rule(L, R, y, INK, 0.9); y -= 16;
    const X = L + 82, max = R - X;
    for (const it of o.items) {
      const head = wrap(bold, 10.5, it.title || '(내용 없음)', max), body = o.body ? it.body : [];
      room(head.length * 15 + (body.length ? 28 : 6)); put(memoDate(it.d), L, 9.5, reg, SOFT);
      for (const l of head) { room(14); put(l, X, 10.5, bold); y -= 15; }
      for (const b of body) { if (!b) { y -= 5; continue; } for (const l of wrap(reg, 9, b, max)) { room(12); put(l, X, 9, reg, INK); y -= 13; } }
      y -= 4; if (y > BOT + 14) rule(L, R, y + 5, C('e8eaed'), 0.5); y -= 10;
    }
  }
  const ps = doc.getPages(), foot = wrap(reg, 8, [o.info.code, o.info.client, o.info.name].filter(Boolean).join(' · '), R - L - 60)[0];
  ps.forEach((p, i) => { page = p; put(foot, L, 8, reg, SOFT, 30); const n = `${i + 1} / ${ps.length}`; put(n, R - width(reg, n, 8), 8, reg, SOFT, 30); });
  doc.setTitle(fileName(o)); doc.setCreator('업무캘린더'); if (o.from) doc.setAuthor(o.from);
  return { bytes: await doc.save(), pages: ps.length };
}
