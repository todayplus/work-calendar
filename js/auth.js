// 구글 로그인: Google Identity Services 토큰 창. 토큰은 1시간짜리이고 이 브라우저에만 둔다.
import { GOOGLE_CLIENT_ID, SCOPES } from './config.js';
import { ls } from './ui.js';
export class AuthError extends Error { constructor(code, msg) { super(msg); this.code = code; } }
const KEY = 'wc:tok';
export const clientId = () => (ls.get('wc:clientId') || GOOGLE_CLIENT_ID || '').trim();
export const token = () => { const t = ls.json(KEY); return t && Date.now() < t.exp - 60e3 ? t.t : ''; };
export const dropToken = () => ls.del(KEY);
export const connected = () => ls.get('wc:connected') === '1';

let loading = null, client = null, clientFor = '', pending = null;
export function preload() {
  if (globalThis.google?.accounts?.oauth2) return Promise.resolve();
  return (loading ??= new Promise((ok, no) => {
    const s = document.createElement('script');
    s.src = 'https://accounts.google.com/gsi/client'; s.async = true; s.onload = ok;
    s.onerror = () => { loading = null; s.remove(); no(new AuthError('gis', '구글 로그인 화면을 불러오지 못했습니다. 인터넷 연결을 확인해 주세요.')); };
    document.head.append(s);
  }));
}
/** 반드시 클릭 처리 안에서 부른다(브라우저가 창을 막지 않도록). */
export async function login() {
  if (token()) return token();
  if (!clientId()) throw new AuthError('no-id', '설정에서 구글 클라이언트 ID를 넣어 주세요.');
  if (!globalThis.google?.accounts?.oauth2) await preload();
  const o = google.accounts.oauth2;
  if (!client || clientFor !== clientId()) {
    clientFor = clientId();
    client = o.initTokenClient({ client_id: clientFor, scope: SCOPES.join(' '), callback: (r) => pending?.ok(r), error_callback: (e) => pending?.no(e) });
  }
  pending?.no({ type: 'replaced' });
  return new Promise((ok, no) => {
    pending = {
      ok(r) {
        pending = null;
        if (r.error) return no(new AuthError(r.error, '구글 로그인이 취소됐거나 실패했습니다.'));
        if (!o.hasGrantedAllScopes(r, ...SCOPES)) return no(new AuthError('scope', '로그인 화면에서 캘린더 권한 두 개를 모두 선택해 주세요.'));
        ls.set(KEY, JSON.stringify({ t: r.access_token, exp: Date.now() + (+r.expires_in || 3600) * 1000 }));
        ls.set('wc:connected', '1'); ok(r.access_token);
      },
      no(e) { pending = null; no(new AuthError(e?.type || 'popup', e?.type === 'popup_failed_to_open' ? '브라우저가 로그인 창을 막았습니다. 팝업을 허용해 주세요.' : '로그인 창이 닫혔습니다.')); },
    };
    const hint = ls.get('wc:account');
    client.requestAccessToken({ prompt: '', ...(hint ? { login_hint: hint } : {}) });
  });
}
export async function logout() {
  const t = token(); dropToken(); ls.del('wc:connected'); ls.del('wc:account');
  if (t) await fetch('https://oauth2.googleapis.com/revoke', { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: 'token=' + encodeURIComponent(t) }).catch(() => {});
}
