// 앱 설정. Supabase의 URL과 anon(publishable) 키는 공개되어도 되는 값입니다.
// service_role(secret) 키는 절대 여기에 넣지 마세요.
const ENVIRONMENTS = {
  dev:  { supabaseUrl: '', supabaseKey: '', vapidPublicKey: '', esv: false },
  prod: { supabaseUrl: '', supabaseKey: '', vapidPublicKey: '', esv: false },
};

export const APP = {
  name: { ko: 'EMBRACE DAILY BIBLE', en: 'EMBRACE DAILY BIBLE' },
  providers: ['kakao', 'google'],
};

// 내 컴퓨터(localhost)와 /dev/ 주소는 DEV, 나머지는 PROD
export function pickEnv({ hostname, pathname }) {
  const local = hostname === 'localhost' || hostname === '127.0.0.1';
  return local || pathname.split('/').includes('dev') ? 'dev' : 'prod';
}

export const ENV = pickEnv(globalThis.location ?? { hostname: 'localhost', pathname: '/' });
export const CONFIG = ENVIRONMENTS[ENV];
export const CONFIGURED = Boolean(CONFIG.supabaseUrl && CONFIG.supabaseKey);
export const DEMO = ENV === 'dev' && !CONFIGURED;
