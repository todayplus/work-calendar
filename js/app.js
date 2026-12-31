import { S, load, onChange, sync, connect, pendingOps, failedOps, rebuild } from './sync.js';
import * as auth from './auth.js';
import { AUTO_SYNC_MS } from './config.js';
import { parseQuick } from './rules.js';
import { today, plusMin, nowTime } from './dates.js';
import { $, $$, toast, pref, savePref, ls, esc, keepHost, popFiles, popped } from './ui.js';
import * as cal from './calendar.js';
import * as dash from './dashboard.js';
import * as naver from './naverui.js';
import { loadNaver, demo as naverDemo } from './naver.js';
import { openEdit, openSearch, openSettings, openSetup, openProblems, applyTheme, myTag, openNotices } from './editor.js';

const DEMO = document.documentElement.dataset.demo === '1' || new URLSearchParams(location.search).has('demo');
const TABS = ['cal', 'naver', 'dash'], PAGE = { cal, naver, dash }, HINT = { naver: '빠른 입력: 금요일 저녁 7시 가족 모임' };
let tab = 'cal', raf = 0;

function showTab(t, push = true) {
  tab = t; for (const m of TABS) $('#' + m).hidden = m !== t;
  for (const b of $$('[data-tab]')) b.setAttribute('aria-current', b.dataset.tab === t ? 'page' : 'false');
  if (push && location.hash !== '#' + t) history.replaceState(null, '', '#' + t);
  const q = $('#quickIn'); q.dataset.hint ||= q.placeholder; q.placeholder = HINT[t] || q.dataset.hint;
  draw(); if (t === 'naver' && !DEMO) naver.wake();
}
function draw() { cancelAnimationFrame(raf); raf = requestAnimationFrame(() => { cal.index(); dash.setMe(myTag()); PAGE[tab].render(); badge(); }); }
function badge() {
  const n = (cal.st.byDay.get(today()) || []).filter((v) => v.work && !v.closed && v.cal === S.set.work).length;
  if (navigator.setAppBadge && !DEMO) (n ? navigator.setAppBadge(n) : navigator.clearAppBadge()).catch(() => {});
}
function status() {
  const p = $('#pill'), n = pendingOps().length, bad = failedOps().length, on = auth.connected();
  const [text, cls] = DEMO ? ['예시', ''] : bad ? [`확인 ${bad}건`, 'bad'] : !on ? ['구글 연결', 'go'] : S.busy ? ['동기화 중', 'busy'] : navigator.onLine === false ? [n ? `오프라인 · 대기 ${n}` : '오프라인', '']
    : auth.token() && !S.set.work ? ['캘린더 고르기', 'go'] : !auth.token() ? [n ? `다시 연결 · 대기 ${n}` : '다시 연결', 'go'] : S.error ? ['오류', 'bad'] : n ? [`보내는 중 ${n}`, 'busy'] : ['동기화됨', 'ok'];
  p.textContent = text; p.className = cls; p.title = S.error || (S.last ? '마지막 동기화 ' + new Date(S.last).toLocaleTimeString('ko-KR') : '');
  const box = $('#notice');
  const msg = DEMO ? '' : S.error ? esc(S.error) : !on ? '<b>구글 캘린더를 연결하면 시작합니다.</b> 연결 전에는 <a href="?demo=1">예시로 둘러볼</a> 수 있습니다.' : '';
  box.hidden = !msg; box.innerHTML = msg;
}
async function onPill() {
  if (DEMO) return toast('예시 화면입니다. 고친 내용은 저장되지 않습니다.');
  if (failedOps().length) return openProblems();
  try { if (!auth.token()) await connect(); if (!S.set.work) return openSetup(); await sync(); if (S.error) toast(S.error, '', null, 9000); }
  catch (e) { toast(e.message, '', null, 9000); }
}
function remind() {
  if (!pref.remind || typeof Notification !== 'function' || Notification.permission !== 'granted') return;
  const t = today(), now = nowTime(), done = ls.json('wc:rung', {}), list = (cal.st.byDay.get(t) || []).filter((v) => !v.closed);
  const ring = (id, title, body) => { if (done[id] === t) return; done[id] = t; for (const k in done) if (done[k] !== t) delete done[k]; ls.set('wc:rung', JSON.stringify(done)); navigator.serviceWorker?.ready.then((r) => r.showNotification(title, { body, icon: 'icons/icon-192.png', tag: id })).catch(() => {}); };
  for (const v of list) if (v.t0 && now >= plusMin(v.t0, -10) && now < v.t0) ring(v.k, `${v.t0} ${v.title}`, v.loc || '10분 전입니다');
  const dl = list.filter((v) => v.type === '기일'); if (dl.length && now >= '09:00') ring('dl', `오늘 기일 ${dl.length}건`, dl.map((v) => v.name).join('\n'));
}

document.addEventListener('click', (e) => {
  const b = e.target.closest('[data-act],[data-tab]'); if (!b) return;
  if (b.dataset.tab) return showTab(b.dataset.tab);
  ({ new: () => (tab === 'naver' ? naver.openEdit() : newEvent({ s: b.dataset.date || cal.st.day })), search: () => find(), settings: openSettings, sync: onPill })[b.dataset.act]?.();
});
const find = () => (tab === 'naver' ? naver.openSearch() : openSearch());
function newEvent(x) { if (!S.set.work) { toast('먼저 구글 캘린더를 연결해 주세요.'); return; } openEdit(x); }
$('#quick').addEventListener('submit', (e) => {
  e.preventDefault(); const i = $('#quickIn'), v = i.value.trim();
  if (tab === 'naver') { const q = v ? parseQuick(v, today(), true) : null; i.value = ''; i.blur(); return naver.openEdit(q ? { s: q.date, t0: q.t0, title: q.body } : {}); }
  if (!v) return newEvent({ s: cal.st.day });
  const q = parseQuick(v); i.value = ''; i.blur(); newEvent({ s: q.date, t0: q.t0, typeTag: q.typeTag || (q.t0 ? '' : '검토'), tags: q.tags, body: q.body });
});
document.addEventListener('keydown', (e) => {
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); if (!$('dialog[open]')) find(); return; }
  if (e.ctrlKey || e.metaKey || e.altKey || $('dialog[open]') || /INPUT|TEXTAREA|SELECT/.test(e.target.tagName)) return;
  const views = { KeyM: 'month', KeyW: 'week', KeyD: 'day', KeyL: 'list' };
  if (e.code === 'KeyN') { if (tab === 'naver') naver.openEdit(); else newEvent({ s: cal.st.day }); } else if (e.key === '/') find(); else if (e.code === 'KeyG') showTab(TABS[(TABS.indexOf(tab) + 1) % 3]);
  else if (tab === 'naver' && e.code !== 'KeyD' && views[e.code]) naver.setView(views[e.code]); else if (tab === 'naver' && (e.code === 'KeyT' || /^Arrow(Left|Right)$/.test(e.key))) naver.go(e.code === 'KeyT' ? 0 : e.key === 'ArrowLeft' ? -1 : 1);
  else if (tab === 'cal' && views[e.code]) { savePref({ view: views[e.code] }); draw(); } else if (tab === 'cal' && e.code === 'KeyT') cal.go(0); else if (tab === 'cal' && e.key === 'ArrowLeft') cal.go(-1); else if (tab === 'cal' && e.key === 'ArrowRight') cal.go(1); else return;
  e.preventDefault();
});

// PDF를 화면 아무 데나 끌어다 놓으면 통지서로 읽는다. 안내는 파일을 끌고 있는 동안만 맨 위 줄에 뜬다(일정을 가리지 않게).
const hasFile = (e) => [...(e.dataTransfer?.types || [])].includes('Files');
let dragT = 0; const fileDrag = (on) => { clearTimeout(dragT); document.body.classList.toggle('filedrag', on); if (on) dragT = setTimeout(() => fileDrag(false), 800); }; // 창 밖으로 나가거나 취소하면 dragover가 끊긴다
document.addEventListener('dragover', (e) => { if (hasFile(e)) { e.preventDefault(); fileDrag(!$('dialog[open]:not(.dropdlg)')); } });
function dropped(files, open) {
  open ||= popped();
  const f = files.filter((x) => /\.pdf$/i.test(x.name)); if (!f.length) return toast('PDF 파일만 넣을 수 있습니다.');
  if (!S.set.work) return toast('먼저 구글 캘린더를 연결해 주세요.'); if (open && !open.matches('.dropdlg')) return toast('지금 연 통지서를 먼저 등록하거나 닫아 주세요.'); keepHost(true); open?.close(); openNotices(f);
}
popFiles(dropped);
document.addEventListener('drop', (e) => { if (!hasFile(e)) return; e.preventDefault(); fileDrag(false); dropped([...e.dataTransfer.files], $('dialog[open]:not(.dropdlg)') || $('dialog.dropdlg')); });

async function start() {
  applyTheme(); cal.bind(); dash.bind(); naver.bind(); onChange((w) => { status(); if (w === 'data') draw(); });
  if (DEMO) { S.demo = true; const { fill } = await import('./demo.js'); fill(S); rebuild(); cal.st.day = today(); naverDemo(); }
  else { const { open } = await import('./store.js'); await open(); await load().catch(() => {}); await loadNaver().catch(() => {}); }
  const h = location.hash.slice(1); showTab(TABS.includes(h) ? h : 'cal', false); status();
  if (DEMO) return;
  const q = new URLSearchParams(location.search), shared = ['title', 'text', 'url'].map((k) => q.get(k)).filter(Boolean); // 휴대폰 '공유하기'로 받은 글
  if (shared.length || h === 'new') { history.replaceState(null, '', location.pathname + '#cal'); newEvent({ s: today(), typeTag: '검토', body: (q.get('title') || '').slice(0, 80), memo: shared.join('\n') }); }
  auth.preload().catch(() => {});
  sync();
  let day = today();
  setInterval(() => { if (document.visibilityState === 'visible') { sync(); if (tab === 'naver') naver.wake(); } }, AUTO_SYNC_MS);
  setInterval(() => { remind(); if (today() !== day) { if (cal.st.day === day) cal.st.day = today(); if (naver.st.day === day) naver.st.day = today(); day = today(); rebuild(); draw(); } }, 30000);
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') { sync(); if (tab === 'naver') naver.wake(); } });
  addEventListener('online', () => sync()); addEventListener('offline', status);
  if ('serviceWorker' in navigator && location.protocol === 'https:' || location.hostname === 'localhost') navigator.serviceWorker?.register('sw.js').catch(() => {});
}
start();
