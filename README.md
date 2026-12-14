# 에리카쉐어

한양대 ERICA 학생들이 음식을 함께 주문하고 물건을 빌리는 모바일 웹 앱입니다. 기본 실행 방식은 Firebase Web SDK입니다. 브라우저에서 Firebase Authentication과 Cloud Firestore로 직접 연결됩니다. 로컬 서버는 public 폴더의 정적 파일만 제공합니다.

## 실행과 Firebase 콘솔 설정

Node.js 24 환경에서 `node server.mjs`를 실행하고 [앱](http://127.0.0.1:4175/)을 엽니다. 현재 PC에서는 프로젝트에 포함한 라이브러리만으로 실행할 수 있습니다. 서비스 계정, Admin SDK 설정, 별도 Storage 버킷이 필요하지 않습니다. 프로젝트 설정은 public/firebase-config.js에 있습니다.

1. [Authentication](https://console.firebase.google.com/project/mobileapp-5651a/authentication/providers)에서 이메일/비밀번호와 이메일 링크(비밀번호가 필요 없는 로그인)를 모두 활성화합니다.
2. [승인된 도메인](https://console.firebase.google.com/project/mobileapp-5651a/authentication/settings)에서 127.0.0.1을 추가합니다. localhost 또는 실제 배포 도메인으로 접속하면 그 호스트도 등록합니다. 포트 번호와 프로토콜은 입력하지 않습니다.
3. [Firestore Database](https://console.firebase.google.com/project/mobileapp-5651a/firestore)에서 기본 데이터베이스 (default)가 없다면 Standard 버전, 프로덕션 모드로 생성합니다. 전용 프로젝트에서 규칙 탭에 firestore.rules 전체를 붙여넣고 게시합니다. 공유 프로젝트는 기존 규칙을 보존하면서 해당 경로의 허용 범위를 검토해야 합니다.
4. 데이터 탭에서 settings 컬렉션의 roles 문서에 adminEmail 문자열 필드를 만듭니다. 실제 운영자가 사용할 한양대 이메일 전체를 소문자로 저장합니다.
5. 운영자는 내 활동 → 설정 → 운영 관리에서 신고를 처리합니다. 가입과 거래에는 운영자 승인이 필요 없습니다. 기존 데모 거래와 사용자는 자동 업로드하지 않습니다.

## 회원가입과 로그인

인증 서버가 설정되면 한양대 이메일로 받은 6자리 코드를 원래 앱 화면에 입력합니다. 메일을 다른 기기에서 확인해도 됩니다. 첫 인증 때 계정을 만들고 기존 사용자는 같은 Firebase 계정으로 돌아옵니다. 인증된 `@hanyang.ac.kr` 계정은 바로 거래할 수 있습니다. 기존 대기 계정은 다음 접속 때 프로필의 인증 상태만 자동 갱신합니다. 이메일 인증으로 캠퍼스나 재학 여부까지 확인할 수는 없습니다.

프로필을 처음 만들 때 채팅 및 글쓰기 이용약관을 안내합니다. 주문 사진 인식은 별도 설정 없이 사진을 선택할 때 시작합니다.

`main`에 푸시하면 [GitHub Actions](.github/workflows/pages.yml)가 `public/`의 정적 파일만 [에리카쉐어](https://ericashare.site/)에 게시합니다. 서버 코드와 Firebase 함수·규칙은 이 워크플로에서 배포하지 않습니다.

`public/otp-config.js`는 서울 리전의 Firebase Functions `emailOtp`를 가리킵니다. 빈 문자열로 설정하면 기존 이메일 링크로 로그인하며 다른 브라우저에서 링크를 열면 이메일을 다시 묻습니다. 이미 발송한 로그인 링크는 OTP 화면 배포 후에도 처리합니다.

### AI 거래 상대

학교 계정으로 로그인하면 일반 목록에서 NPC가 등록한 반띵 10건과 대여 10건을 볼 수 있습니다. AI는 실제 학생 계정이 아니며 실물 전달이나 계좌 이체는 없습니다. 사진과 글, 수락과 마감 답변은 미리 준비합니다. 채팅을 보낼 때만 Luna가 인물별 말투와 상대의 표현에 맞춰 답합니다. 영어로 대화하는 Alex의 한국어 번역은 같은 응답에 포함됩니다.

1. 두 계정에서 같은 AI 글을 열고 각각 **채팅하기**를 누릅니다. 채팅 화면만 열면 대화방이 저장되지 않습니다. 회원이 첫 메시지를 보내면 상대가 답합니다. 문의만으로는 마감되지 않습니다.
2. “이 조건으로 거래하고 싶어요.”를 보내거나 대여 채팅에서 조건을 제안합니다. 채팅 상단의 거래 조건이나 보증금을 누르면 세부 조건이 펼쳐집니다. 변경한 금액은 협의가로 표시됩니다. 최종 조건을 확인한 뒤 **거래 수락**으로 확정합니다.
3. 한 명이 수락하면 다른 문의방에 마감 인사가 남습니다. 해당 NPC는 즉시 새 글로 다시 모집하며, 원래 글과 대화는 각 참여자의 내 활동에 남습니다. 각 NPC는 자신에게 배정된 글 세 개를 순환합니다. 총 60개 글의 제목이 달라 여러 NPC가 각자 글을 교체해도 같은 제목이 겹치지 않습니다.
4. AI 거래의 가격과 보증금은 협의 조건으로만 쓰입니다. 수락하면 반띵은 음식 수령 확인으로, 대여는 물품 전달 확인으로 바로 넘어갑니다. 음식을 받거나 대여 물품의 반납을 확인하면 후기를 남길 수 있습니다. 시간 만료로 끝난 공고는 로그인한 앱의 다음 동기화 때 교체합니다.

로컬 검증은 `firebase emulators:exec --project demo-erica-share --only auth,firestore "node npc-test.mjs"`로 실행합니다. 두 브라우저에서 같은 글로 대화하고 동시에 수락하는 상황을 검사합니다. 모델 응답은 테스트용으로 대체합니다.

### 발표용 Firebase 함수

한양대 이메일 인증을 마친 계정에서 AI 함수가 응답하면 다음 기능을 사용할 수 있습니다.

- 반띵 또는 대여 글쓰기에서 **한 줄로 초안 작성**을 펼칩니다. “내일 오후 2시부터 5시까지 제1공학관에서 공학용 계산기를 3천 원에 빌리고 싶어요”처럼 적고 입력칸을 채운 후 내용을 확인합니다.
- 반띵 글쓰기에서 **주문 사진으로 채우기**를 이용하면 선택한 사진을 OpenAI로 보내 메뉴와 금액을 읽습니다. 주소·연락처·결제 정보는 미리 가려 주세요. AI 요청이 실패하면 기기에서 다시 읽습니다. 사진을 보내지 않으려면 직접 입력합니다.
- 채팅 말풍선의 **번역**을 눌러 한국어, 영어, 중국어, 일본어 중 선택합니다. 번역문은 상대방에게 전송되지 않습니다.
- 대여 상대 선택 후 채팅에서 **거래 진행 → 조건 제안·수정 → 채팅에서 조건 채우기**를 누릅니다. 실제 제안과 동의는 양측이 직접 진행합니다.

AI 모델은 `gpt-6-luna`, 서버는 `functions:otp:ericaAi`입니다. Firebase Secret Manager의 `OPENAI_API_KEY`를 사용합니다. `node --test ai-test.mjs receipt-test.mjs`와 `node ai-ui-test.cjs`는 API 비용 없이 응답 형식과 시연 경로를 검사합니다. 로컬 SQLite 데모에서는 실제 API를 호출하지 않습니다.

`functions/index.mjs`는 Node.js 22에서 실행됩니다. 의존성은 `npm ci --prefix functions`로 설치합니다. 실행 계정은 Secret Manager의 `ERICA_OTP_CONFIG`에서 발신 주소, Gmail 앱 비밀번호, OTP 검증용 키를 가져옵니다. 실제 값은 소스나 설정 파일에 넣지 않습니다. 함수의 최소 인스턴스는 0, 최대는 1입니다. 배포와 발표 종료 후 정리 절차는 [SECURITY.md](SECURITY.md)를 참고하세요.

로컬 OTP 검증에는 Auth 및 Firestore 에뮬레이터와 `node web-test.cjs`를 사용하세요. 일반 개발 서버는 운영 인증 서비스에 연결됩니다.

### 별도의 Node.js 서버로 운영할 경우

1. 별도 Node.js 24 서버에서 `npm ci --omit=dev`로 의존성을 설치합니다. `.env.example`에 표시된 값을 서버 환경으로 주입합니다. `OTP_APP_URL`은 경로까지 포함한 웹 앱 주소입니다. SMTP 발송 계정과 무작위 비밀값은 서버에만 둡니다. Firebase Admin SDK는 해당 프로젝트의 애플리케이션 기본 사용자 인증 정보(ADC)를 사용합니다.
2. `npm run start:otp`로 인증 서버를 실행하고 HTTPS로 `/otp`를 제공합니다. 서버는 코드 검증에 성공한 경우에만 Firebase 로그인 링크를 발급합니다. 앱은 링크를 메일이나 주소창에 노출하지 않고 Firebase SDK에 전달합니다. Firebase 이메일 링크 제공자와 승인 도메인을 유지하세요.
3. 테스트 환경에서 발송과 인증을 확인한 후 `public/otp-config.js`의 기본 내보내기에 HTTPS 주소 전체(예시 `https://auth.example.org/otp`)를 지정합니다. 웹 배포는 별도로 진행합니다. 보안 및 배포 점검은 [SECURITY.md](SECURITY.md)를 참고하세요.
4. 로컬 확인은 Auth와 Firestore 에뮬레이터가 실행 중인 상태에서 `node web-test.cjs`로 진행합니다. 외부 메일 대신 메모리에서 코드를 전달하고 에뮬레이터에서 가입, 기존 계정 로그인, 재사용 거부, 게시글 접근 거부를 검사합니다.

이메일 인증 후 게시글 권한 안내가 뜨면 운영 Firestore 규칙에서 `/posts/{pid}`의 이메일 인증 회원 읽기와 하위 경로 조건이 로컬 규칙과 일치하는지 확인합니다. 게시글을 읽을 수 없어도 프로필과 로그아웃은 사용할 수 있습니다.

## 구현

- React 18.3.1과 브라우저의 Babel Standalone 7.28.5가 JSX 화면을 구성합니다. public/boot.js가 JSX를 불러와 변환합니다. sdk-entry.js의 빌드는 Firebase 라이브러리만 갱신하며 앱 화면은 사전 컴파일하지 않습니다.
- 시작할 때 Firebase와 core.jsx, login.jsx를 동시에 불러옵니다. 로그인 후에는 core.jsx의 viewFiles에 등록된 화면별 파일과 common.jsx, ux.jsx, feed.jsx를 브라우저에서 한 번씩 변환합니다. 새 화면을 추가할 때는 해당 화면의 직접 진입과 새로고침도 확인합니다. 정적 파일 변경 시 index.html의 배포 버전을 올려 캐시를 갱신합니다.
- 홈 첫 진입은 모집 중인 공고를 먼저 표시하고 내 거래와 알림을 실시간으로 이어서 받습니다. 전체 검색과 거래 이력에 필요한 공고·프로필은 이후 화면에서 불러옵니다. 목록은 24개씩 렌더링합니다. 계좌·신고 구독은 사용하는 화면을 벗어나면 해제합니다.
- 새 아이콘을 추가하면 `node tools/startup-icons.mjs`로 icons.js를 다시 만듭니다. 화면 글꼴은 `fonttools`와 `brotli`가 있는 Python에서 `python tools/startup-font.py`로 생성합니다. 포함되지 않은 글자는 원본 Pretendard로 표시합니다. 두 원본의 라이선스는 public/vendor에 있습니다.
- `node startup-test.cjs`는 로컬 데모에서 화면별 로딩, 실패 후 재시도, 목록 스크롤, 실시간 갱신을 검사합니다. web-test.cjs는 에뮬레이터에서 로그인 전 다운로드 목록과 화면별 구독도 검사합니다.
- public/firebase-web.js가 인증과 Firestore 실시간 구독을 담당합니다. 프로필과 인증 상태는 profiles, 개인 이메일·찜·차단은 people, 공고·후기·거래 단계는 posts에 저장합니다. 계좌·송금 상태는 posts 아래 private/data, 주문 사진은 proofs, 대화는 rooms 아래 messages에 저장합니다. alerts는 앱 내 알림, reports는 신고입니다.
- public/domain.js가 거래 단계를 검사합니다. Firestore 규칙에서도 사용자 자격, 참여 여부, 변경 가능한 필드, 거래 버전을 확인합니다. 클라이언트는 송금과 환불 여부를 표시하며 실제 계좌 이체는 외부에서 진행합니다. 주문 후 증빙 첨부는 글쓰기의 AI 자동 입력과 별도로 진행합니다.
- 최초 연결에는 공고가 없습니다. 계정 두 개를 일반 창과 시크릿 창에서 사용해 거래를 시연할 수 있습니다. 상용 배포 전 규칙 검토, 요금 및 데이터 보관 정책, 분쟁 처리 절차가 필요합니다.
- 로컬 테스트는 npm ci 후 node --test tests.mjs를 사용합니다. 이 PC의 ./emulator.ps1 -Test는 전용 Firebase 에뮬레이터와 Chrome으로 API 및 직접 연결 테스트를 실행합니다. 이미 로컬 에뮬레이터를 실행했다면 node web-test.cjs로 직접 연결 테스트만 수행할 수 있습니다. 4276 포트는 에뮬레이터 전용입니다.
- 기존 SQLite 시연은 PowerShell에서 `$env:BACKEND='sqlite'; node server.mjs`로 실행합니다. 이 모드는 4173 포트와 local.sqlite를 사용합니다. 새 PowerShell 세션에서는 다시 Web SDK가 기본입니다.

## 기존 SQLite 데모 시나리오
### 반띵 시연

1. 윤서로 페퍼로니 피자에 참여합니다. 인원이 차면 계좌와 1인 부담액이 보입니다.
2. 윤서가 8,500원 송금 완료를 표시합니다. 하늘로 전환해 내 활동에서 해당 파티를 열고 입금을 확인합니다.
3. 하늘이 주문 내역 예시 이미지를 첨부하고 예상 총액 17,000원을 확인합니다. 수령 위치를 안내한 뒤 두 계정이 각각 수령을 확인하면 후기를 쓸 수 있습니다.
4. 직접 글을 쓸 때는 홈의 +를 이용합니다. 주문 사진을 선택하면 AI가 먼저 읽고 실패하면 브라우저의 Tesseract.js가 처리합니다. 인식된 메뉴, 비용, 할인과 총액을 확인하고 잘못 읽은 항목은 수정합니다. 나눗셈의 원 단위 잔액은 파티장이 부담합니다.

### 대여 시연

1. 윤서가 HDMI 젠더 요청에 대여 의사를 보내고 채팅합니다. 민준이 해당 글에서 윤서를 거래 상대로 선택합니다.
2. 윤서가 계좌, 구성품, 일정과 금액을 제안합니다. 상대가 수정하면 다시 동의해야 합니다.
3. 민준이 대여료와 보증금 합계 12,000원 송금을 표시하고 윤서가 입금 확인을 합니다.
4. 양쪽이 전달을 확인합니다. 민준이 반납 확인을 요청한 뒤 양쪽이 구성품을 확인하고, 윤서가 보증금 10,000원 반환을 표시합니다. 민준이 수령을 확인하면 완료됩니다.

## 리소스

React, React DOM, Babel Standalone, Lucide, Pretendard, Tesseract.js 라이선스는 public/vendor에 있습니다. 한글과 영어 인식 데이터는 @tesseract.js-data의 kor, eng 모델입니다. 마크는 프로젝트 전용 SVG입니다. 홈의 반띵·대여 배너 사진은 이 앱을 위해 AI로 생성했으며 문구는 React로 표시합니다. 샘플 사진은 Unsplash의 [피자](https://images.unsplash.com/photo-1604382354936-07c5d9983bd3), [치킨](https://images.unsplash.com/photo-1562967914-608f82629710), [버거](https://images.unsplash.com/photo-1568901346375-23c9450c58cd), [초밥](https://images.unsplash.com/photo-1579871494447-9811cf80d66c), [파스타](https://images.unsplash.com/photo-1473093295043-cdd812d0e601), [샐러드](https://images.unsplash.com/photo-1512621776951-a57141f2eefd)입니다.
