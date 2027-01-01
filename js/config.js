// 업무캘린더 설정 — 바꿀 일이 있는 값은 여기에 모아 둔다.
// 버전을 올리면 sw.js의 VERSION도 같은 값으로 바꾼다(tests/rules.test.mjs가 확인).
export const APP_VERSION = '1.11.0';

// Google Cloud 콘솔의 'OAuth 클라이언트 ID(웹 애플리케이션)'. 비밀번호가 아니라서 공개돼도 된다.
// 아이디어노트와 같은 클라이언트를 쓴다(승인된 JavaScript 원본: https://todayplus.github.io).
export const GOOGLE_CLIENT_ID = '663433717117-7paa49nft9qjs00t61rfasiglmh0dkv1.apps.googleusercontent.com';

export const SCOPES = [
  'https://www.googleapis.com/auth/calendar.events',                // 일정 읽기·쓰기
  'https://www.googleapis.com/auth/calendar.calendarlist.readonly', // 내 캘린더 목록 읽기
];

export const TZ = 'Asia/Seoul';
export const AUTO_SYNC_MS = 3 * 60 * 1000;
