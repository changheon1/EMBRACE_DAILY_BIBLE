# 우리교회 매일성경 / Our Church Daily Bible

성서유니온 「매일성경」 순서를 따라 읽고, 묵상을 적고, 달력에 별을 모으는 교회 앱입니다.

## 내 컴퓨터에서 보기
`npm start` 후 http://localhost:5510 을 엽니다. 서버 키를 넣기 전에는 체험판으로 동작하고, 기록은 그 브라우저에만 저장됩니다.
테스트는 `npm test`.

## 환경
| | 브랜치 | 주소 | DB |
|---|---|---|---|
| DEV | `develop` | `/church_daily_bible/dev/` | Supabase DEV |
| PROD | `main` | `/church_daily_bible/` | Supabase PROD |

고칠 때는 `develop`에 올려 DEV에서 확인하고, `main`으로 합치면 PROD에 반영됩니다.

## 처음 설정
### 1. GitHub
1. 새 저장소 `church_daily_bible`를 만듭니다. 무료 계정에서 Pages를 쓰려면 Public이어야 합니다. 묵상과 사진은 저장소가 아니라 Supabase에 저장됩니다.
2. `main`과 `develop` 브랜치를 모두 올립니다.
3. Settings → Pages → Source를 **GitHub Actions**로 바꿉니다.
4. Settings → Environments → github-pages → Deployment branches에 `develop`을 추가합니다. 안 하면 DEV 배포가 거부됩니다.

### 2. Supabase (DEV, PROD 각각 한 번씩)
1. 프로젝트를 만듭니다. 지역은 교회와 가까운 곳으로 고릅니다.
2. SQL Editor에서 `supabase/migrations/001_init.sql` 전체를 실행합니다.
3. Authentication → URL Configuration의 **Site URL과 Redirect URLs**에 앱 주소를 넣습니다.
   - DEV: `https://<계정>.github.io/church_daily_bible/dev/`, `http://localhost:5510/`
   - PROD: `https://<계정>.github.io/church_daily_bible/`
4. Project URL과 publishable(anon) 키를 `app/js/config.js`에 넣습니다. **secret / service_role 키는 넣으면 안 됩니다.**

### 3. 로그인
카카오와 Google 모두 Redirect URI는 `https://<프로젝트 ID>.supabase.co/auth/v1/callback` 입니다. 두 프로젝트 주소를 모두 등록하세요.
- **카카오** ([안내](https://supabase.com/docs/guides/auth/social-login/auth-kakao)): 카카오 로그인을 켜고 REST API 키와 Client Secret을 Supabase에 넣습니다. 동의 항목은 닉네임, 프로필 사진, 이메일입니다.
  - 이메일 항목은 비즈앱만 쓸 수 있습니다. 이메일 없이 쓰려면 Supabase 카카오 설정에서 **Allow users without an email**을 켭니다.
  - 그래도 `KOE205` 오류가 나면 카카오에서 개인 개발자 비즈앱으로 전환하고 이메일 동의 항목을 켭니다.
- **Google** ([안내](https://supabase.com/docs/guides/auth/social-login/auth-google)): OAuth 클라이언트를 만들어 ID와 Secret을 Supabase에 넣습니다.
- 한 가지만 쓸 때는 `config.js`의 `providers`에서 나머지를 지웁니다.

### 4. 관리자 지정
본인이 한 번 로그인한 뒤 SQL Editor에서 실행합니다. 앱 안에서는 권한을 바꿀 수 없습니다.
```sql
select id, display_name, created_at from public.profiles order by created_at;
update public.profiles set role = 'admin' where id = '위에서 찾은 본인 id';
```

### 5. 본문 범위 넣기
관리 화면에 한 달 치를 붙여넣습니다. 엑셀에서 복사해도 됩니다.
```
2027-01-01 마태복음 1:1-17
2027-01-02 마 1:18-25 | 제목(선택)
```

### 6. (선택) 영어 본문을 ESV로
기본 영어 본문은 World English Bible입니다. ESV를 쓰려면 [api.esv.org](https://api.esv.org/)에서 키를 받아 Supabase Edge Function `esv`(`supabase/functions/esv`)를 배포하고 Secret `ESV_API_KEY`를 넣은 뒤, `config.js`에서 `esv: true`로 바꿉니다.

## 누가 무엇을 볼 수 있나
- **회원:** 자기 기록만.
- **관리자:** 모든 회원의 이름, 사진, 완료 날짜. 묵상 글은 본인이 "관리자에게도 보여주기"를 켠 것만.
- **공유 링크:** 링크를 가진 누구나 이름, 사진, 날짜, 본문 범위. 묵상 글은 본인이 포함한 경우에만. 링크는 언제든 없앨 수 있습니다.
- Supabase 프로젝트 소유자는 대시보드에서 DB 전체를 볼 수 있습니다. 소유자는 꼭 믿을 수 있는 사람으로 정하세요.
- 프로필 사진은 주소를 아는 사람이면 볼 수 있습니다.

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
