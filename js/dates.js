// 날짜는 모두 'YYYY-MM-DD' 글자로 다룬다(시간대 때문에 하루씩 밀리는 일을 막는다).
export const DOW = ['일', '월', '화', '수', '목', '금', '토'];
const p2 = (n) => String(n).padStart(2, '0');
const utc = (d) => new Date(d + 'T00:00:00Z');
const out = (x) => x.toISOString().slice(0, 10);

export const nowKST = () => new Date(Date.now() + 9 * 3600e3).toISOString(); // 앞부분만 쓴다
export const today = () => nowKST().slice(0, 10);
export const nowTime = () => nowKST().slice(11, 16);
export const add = (d, n) => { const x = utc(d); x.setUTCDate(x.getUTCDate() + n); return out(x); };
export const addMonths = (d, n) => {
  const x = utc(d.slice(0, 8) + '01'); x.setUTCMonth(x.getUTCMonth() + n);
  const last = new Date(Date.UTC(x.getUTCFullYear(), x.getUTCMonth() + 1, 0)).getUTCDate();
  x.setUTCDate(Math.min(+d.slice(8, 10), last)); return out(x);
};
export const dow = (d) => utc(d).getUTCDay();
export const diff = (a, b) => Math.round((utc(b) - utc(a)) / 86400e3); // b - a (일)
export const weekStart = (d, first = 0) => add(d, -((dow(d) - first + 7) % 7));
export const monthStart = (d) => d.slice(0, 8) + '01';
export const monthEnd = (d) => add(addMonths(monthStart(d), 1), -1);
export const valid = (d) => /^\d{4}-\d{2}-\d{2}$/.test(d) && !isNaN(utc(d)) && out(utc(d)) === d;
export const make = (y, m, d) => `${y}-${p2(m)}-${p2(d)}`;

// 화면·메모 표기
export const ko = (d) => `${+d.slice(5, 7)}월 ${+d.slice(8, 10)}일 (${DOW[dow(d)]})`;
export const short = (d) => `${+d.slice(5, 7)}.${+d.slice(8, 10)}(${DOW[dow(d)]})`;
export const memoDate = (d) => `${d.slice(2, 4)}.${+d.slice(5, 7)}.${+d.slice(8, 10)}(${DOW[dow(d)]})`; // 26.12.4(금)
export const tail = (d) => `(~${d.slice(2, 4)}.${+d.slice(5, 7)}.${+d.slice(8, 10)})`;               // (~27.1.13)
export const dday = (d, t = today()) => { const n = diff(t, d); return n === 0 ? 'D-day' : n > 0 ? `D-${n}` : `D+${-n}`; };
export const plusMin = (t, m) => { const n = Math.min(1439, Math.max(0, +t.slice(0, 2) * 60 + +t.slice(3, 5) + m)); return `${p2(Math.floor(n / 60))}:${p2(n % 60)}`; };
