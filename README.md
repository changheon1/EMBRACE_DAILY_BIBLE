# EMBRACE DAILY BIBLE

성서유니온 「매일성경」 순서를 따라 읽고, 묵상을 적고, 달력에 별을 모으고, 피드에서 서로 격려하는 EMBRACE CHURCH 앱입니다.

## 내 컴퓨터에서 보기
`npm start` 후 http://localhost:5510 을 엽니다. 서버 키를 넣기 전에는 체험판으로 동작하고, 기록은 그 브라우저에만 저장됩니다.
테스트는 `npm test`.

## 환경
| | 저장소 | 주소 | DB |
|---|---|---|---|
| DEV | [EMBRACE_DAILY_BIBLE_dev](https://github.com/changheon1/EMBRACE_DAILY_BIBLE_dev) | https://changheon1.github.io/EMBRACE_DAILY_BIBLE_dev/ | Supabase DEV |
| PROD | [EMBRACE_DAILY_BIBLE](https://github.com/changheon1/EMBRACE_DAILY_BIBLE) | https://changheon1.github.io/EMBRACE_DAILY_BIBLE/ | Supabase PROD |

코드는 하나이고 두 곳에 올립니다. 먼저 `git push dev main`으로 DEV에서 확인하고, 괜찮으면 `git push prod main`으로 PROD에 반영합니다.

## 처음 설정
### 1. GitHub (두 저장소 각각)
Settings → Pages → Source를 **GitHub Actions**로 바꾼 뒤, Actions 탭에서 "Deploy to GitHub Pages"를 다시 실행합니다. 묵상과 사진은 저장소가 아니라 Supabase에 저장됩니다.

### 2. Supabase (DEV, PROD 각각 한 번씩)
1. 프로젝트를 만듭니다. 지역은 교회와 가까운 곳으로 고릅니다.
2. SQL Editor에서 `supabase/migrations/001_init.sql` 전체를 실행합니다.
3. Authentication → URL Configuration의 **Site URL과 Redirect URLs**에 앱 주소를 넣습니다.
   - DEV: `https://changheon1.github.io/EMBRACE_DAILY_BIBLE_dev/`, `http://localhost:5510/`
   - PROD: `https://changheon1.github.io/EMBRACE_DAILY_BIBLE/`
4. Project URL과 publishable(anon) 키를 `app/js/config.js`에 넣습니다. **secret / service_role 키는 넣으면 안 됩니다.**

### 3. 로그인
카카오와 Google 모두 Redirect URI는 `https://<프로젝트 ID>.supabase.co/auth/v1/callback` 입니다. 두 프로젝트 주소를 모두 등록하세요.
- **카카오** ([안내](https://supabase.com/docs/guides/auth/social-login/auth-kakao)): 카카오 로그인을 켜고 REST API 키와 Client Secret을 Supabase에 넣습니다. 동의 항목은 닉네임, 프로필 사진, 이메일입니다.
  - 이메일 항목은 비즈앱만 쓸 수 있습니다. 이메일 없이 쓰려면 Supabase 카카오 설정에서 **Allow users without an email**을 켭니다.
  - 그래도 `KOE205` 오류가 나면 카카오에서 개인 개발자 비즈앱으로 전환하고 이메일 동의 항목을 켭니다.
- **Google** ([안내](https://supabase.com/docs/guides/auth/social-login/auth-google)): OAuth 클라이언트를 만들어 ID와 Secret을 Supabase에 넣습니다.
- 한 가지만 쓸 때는 `config.js`의 `providers`에서 나머지를 지웁니다.

### 4. 첫 관리자 지정
본인이 한 번 로그인한 뒤 SQL Editor에서 실행합니다. 이것만 SQL로 하고, 나머지는 앱에서 합니다.
```sql
select id, display_name, created_at from public.profiles order by created_at;
update public.profiles set role = 'admin', approved = true where id = '위에서 찾은 본인 id';
```
이후 앱의 **관리 → 성도**에서 TENT를 만들고, 새로 로그인한 분을 승인하고, TENT와 TENT KEEPER를 정합니다. 승인 전에는 피드를 포함해 아무것도 볼 수 없습니다.

### 5. 본문 범위 넣기
**관리 → 본문**에 한 달 치를 붙여넣습니다. 엑셀에서 복사해도 됩니다.
```
2027-01-01 마태복음 1:1-17
2027-01-02 마 1:18-25 | 제목(선택)
```

### 6. (선택) 영어 본문을 ESV로
기본 영어 본문은 World English Bible입니다. ESV를 쓰려면 [api.esv.org](https://api.esv.org/)에서 키를 받아 Supabase Edge Function `esv`(`supabase/functions/esv`)를 배포하고 Secret `ESV_API_KEY`를 넣은 뒤, `config.js`에서 `esv: true`로 바꿉니다.

### 7. 매일 알림 (DEV, PROD 각각)
1. `npm run keys`로 키를 만들어 공개키는 `config.js`의 `vapidPublicKey`에 넣습니다.
2. Edge Function `remind`를 배포합니다: `npx supabase functions deploy remind --project-ref <프로젝트 ID>`
3. Secrets를 넣습니다: `VAPID_PRIVATE_JWK`(위에서 만든 비밀키), `VAPID_CONTACT`(예: `mailto:교회이메일`), `CRON_SECRET`(길고 무작위인 문자열).
4. `supabase/reminder_schedule.sql`의 두 값을 바꿔 SQL Editor에서 실행합니다. 바꾼 파일은 저장소에 올리지 마세요.

알림은 정한 시간부터 5분 안에 가고, 그날 별을 이미 받은 사람에게는 가지 않습니다.
- Android: Chrome에서 바로 켤 수 있습니다. 카카오톡 안에서 연 화면에서는 안 될 수 있습니다.
- iPhone: iOS 16.4 이상에서, Safari로 "홈 화면에 추가"한 앱에서만 됩니다.

## 누가 무엇을 볼 수 있나
| | 별 | 묵상 글 |
|---|---|---|
| 성도 | 자기 것 | 자기 것 + 피드에 올라온 글 |
| TENT KEEPER | 자기 TENT | 위와 같음 |
| 관리자 | 모든 성도 | 위와 같음 |

- 피드 글과 사진은 승인된 성도만 봅니다. 글쓴이와 관리자가 지울 수 있습니다.
- 공유 링크는 링크를 가진 누구나 이름, 프로필 사진, 날짜, 본문 범위를 봅니다. 묵상 글은 본인이 포함한 경우에만 보이고, 링크는 언제든 없앨 수 있습니다.
- Supabase 프로젝트 소유자는 대시보드에서 DB 전체를 볼 수 있습니다. 소유자는 꼭 믿을 수 있는 사람으로 정하세요.
- 프로필 사진은 주소를 아는 사람이면 볼 수 있습니다.

## 연말 상장
**관리 → 별 → 년**에서 순위, 달성률, 최고 연속 일수를 보고 엑셀용 CSV로 받습니다. 지난 날짜도 나중에 채울 수 있으니, 시상 기준은 교회에서 미리 정해 두세요.

## 백업
무료 Supabase에는 내려받을 수 있는 자동 백업이 없습니다. 한 달에 한 번쯤 PROD를 직접 백업하세요. 백업에는 모두의 묵상이 들어 있으니 **GitHub에 올리지 마세요** (`backups/`는 제외되어 있음).
```
npx supabase db dump --db-url "<연결 문자열>" --data-only -f backups/2027-01.sql
```
회원은 "내 정보 → 내 기록 내려받기"로 자기 글을 받을 수 있습니다.

## 본문과 저작권
- 한글: 성경전서 개역한글판. 저작재산권 보호기간이 끝난 번역입니다 ([대한성서공회 안내](https://www.bskorea.or.kr/bbs/content.php?co_id=subpage2_3_4_1)). 출처를 표시하고 본문을 바꾸지 않습니다.
- 본문은 bolls.life 공개 API에서 불러옵니다. 외부 서비스라 멈출 수 있으니, 오래 쓸 때는 본문을 우리 DB로 옮기는 것이 좋습니다.
- 개역개정 본문과 성서유니온 해설은 허락이 필요해 앱에 싣지 않고 원문 링크만 겁니다.
