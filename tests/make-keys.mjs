// npm run keys : 알림용 키 한 쌍 만들기 (DEV, PROD 각각 한 번)
import { createKeys } from '../supabase/functions/remind/vapid.js';
const { publicKey, privateJwk } = await createKeys();
console.log(`\napp/js/config.js 의 vapidPublicKey (공개해도 됨):\n${publicKey}\n`);
console.log(`Supabase Secret VAPID_PRIVATE_JWK (절대 공개하지 마세요):\n${privateJwk}\n`);
