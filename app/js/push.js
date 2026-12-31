import { CONFIG } from './config.js';

const LANG = () => new URL('lang', document.baseURI).href;
export const isIos = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
const installed = () => navigator.standalone === true || matchMedia('(display-mode: standalone)').matches;

// ok | install(아이폰은 홈 화면에 추가해야 함) | unsupported(카톡 안 브라우저 등) | blocked(사용자가 막음)
export function pushState() {
  if (isIos && !installed()) return 'install';
  if (!('serviceWorker' in navigator) || !('Notification' in window) || !('PushManager' in window)) return 'unsupported';
  return Notification.permission === 'denied' ? 'blocked' : 'ok';
}
export async function saveLang(lang) {
  try { await (await caches.open('cdb')).put(LANG(), new Response(lang)); } catch { /* 저장 못 해도 한국어로 나옴 */ }
}
async function worker() {
  await navigator.serviceWorker.register('sw.js');
  return navigator.serviceWorker.ready;
}
const bytes = (s) => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));

export async function allowNotifications() {
  return (await Notification.requestPermission()) === 'granted';
}
export async function subscribe() {
  if (!CONFIG.vapidPublicKey) return null;
  const reg = await worker();
  const sub = await reg.pushManager.getSubscription()
    ?? await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: bytes(CONFIG.vapidPublicKey) });
  return sub.endpoint;
}
export async function preview() { (await worker()).active.postMessage('preview'); }

// 이 기기의 알림 끄기. 지울 주소를 돌려줌
export async function unsubscribe() {
  const reg = await navigator.serviceWorker?.getRegistration();
  const sub = await reg?.pushManager?.getSubscription();
  if (!sub) return null;
  await sub.unsubscribe();
  return sub.endpoint;
}
