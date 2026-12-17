# 수원교구 숙박시설 지도

수원교구 대리구·지구·본당 지도([suwon-diocese](../suwon-diocese)) 위에 숙박시설을 3가지 유형으로 나누어 수용 인원과 함께 표시한다.

| 유형 | 마커 | 인원 |
|---|---|---|
| 1. 성당 | 남색 ● | 홈스테이 + 성당스테이 (본당 222곳, 시드가 자동 생성) |
| 2. 교구시설 | 보라 ■ | 수용 인원 (교구 내 특정 시설, 이후 지정 → 화면에서 추가) |
| 3. 지자체 공동시설 | 초록 ◆ | 수용 인원 (이후 지정 → 화면에서 추가) |

- 마커 안의 숫자 = 수용 인원. 점선 테두리 흰 마커 = 아직 인원을 입력하지 않은 시설
- 빈 칸은 '미입력', 0 은 '수용 불가'로 구분한다
- 구성: React + 카카오맵 SDK 화면(`client/`), Express + MongoDB 서버(`server/`)
- 저장소: https://github.com/jihyun-kim/suwon-lodging (Public). `.env` 는 올리지 않고 `.env.example` 만 올린다

## 실행

```bash
# MongoDB: suwon-diocese 의 MongoDB 를 같이 쓴다 (DB 이름: suwon_lodging)
cd server && npm install && npm run seed && npm run dev   # API: http://localhost:4100
cd client && npm install && npm run dev                   # 화면: http://localhost:5174
```

suwon-diocese(4000 / 5173)와 포트가 달라서 동시에 띄울 수 있다.

배경지도(카카오맵)와 주소로 위치 찾기에는 카카오 키 두 개가 필요하다. 둘 다 프로젝트 최상위 `.env` 에 넣는다
([developers.kakao.com](https://developers.kakao.com) → 내 애플리케이션 → 앱 키):

```
KAKAO_REST_API_KEY=REST API 키        # 서버: 주소 → 좌표
VITE_KAKAO_JS_KEY=JavaScript 키       # 화면: 카카오맵 배경지도
```

- 앱 설정에서 **카카오맵 사용 설정을 ON** 으로 켜야 한다 (꺼져 있으면 403 `disabled OPEN_MAP_AND_LOCAL service`)
- **플랫폼 → Web → 사이트 도메인** 에 `http://localhost:5174` 를 등록해야 지도가 뜬다 (배포하면 그 주소도 추가)
- `.env` 를 고친 뒤에는 서버와 화면(`npm run dev`)을 다시 시작한다

## 사용법

- **성당 인원 입력**: 목록이나 지도에서 성당을 누르면 입력 패널이 뜬다 → 홈스테이·성당스테이 인원 입력 후 저장
- **교구시설 / 지자체 공동시설 추가**: 사이드바의 `+ 교구시설 추가` / `+ 지자체 공동시설 추가` → 입력 패널에 주소 입력 후 `위치 찾기`(또는 Enter)
  → 후보가 여럿이면 하나를 고름 → 지도에 `+` 로 위치 표시 → 이름·인원 입력 후 추가.
  대리구·지구는 위치가 속한 본당 관할구역으로 자동 지정된다
  - 주소 검색에서 못 찾으면 장소 이름(예: 수원교구청)으로도 찾는다
  - 이미 등록한 시설도 주소를 고치고 `위치 찾기`를 누르면 위치가 옮겨진다. 주소만 고치고 위치를 다시 찾지 않으면 저장되지 않는다
- 사이드바의 유형 카드를 누르면 그 유형을 지도·목록에서 켜고 끈다. 카드 숫자는 현재 필터(대리구·지구·검색) 기준 합계

## 데이터

- `npm run seed`: 본당·지구·경계선을 다시 계산하고 성당 숙박시설을 만든다. **이미 입력한 인원과 메모는 유지된다**
- API: `GET /api/lodgings`, `POST /api/lodgings` (교구/지자체 시설 추가), `PUT /api/lodgings/:code` (인원 수정), `DELETE /api/lodgings/:code` (교구/지자체 시설만), `GET /api/geocode?query=주소` (카카오 로컬 API로 주소 → 좌표)

## 작업 메모

### 2026-12-17 프로젝트 시작

요청: 숙박시설을 3가지 스타일로 구분하여 인원으로 표시
1. 성당: 홈스테이와 성당스테이
2. 교구시설: 교구 안의 특정 시설 (이후 지정)
3. 지자체 공동시설 (이후 지정)

정한 것
- 폴더: suwon-diocese 옆에 독립 프로젝트로 만듦 (~/workspace/suwon-lodging, 별도 git 저장소)
- 구성: suwon-diocese 를 복사해서 확장 (React + Leaflet 클라이언트, Express + MongoDB 서버, 본당 222곳 데이터, 경계선 계산)
- DB: 같은 MongoDB 를 쓰고 DB 이름만 suwon_lodging 으로 분리. 포트 4100(서버) / 5174(화면)
- 인원 데이터: 처음에는 비워 두고 화면에서 직접 입력 (CSV 가져오기는 하지 않음)

만든 것
- 서버
  - `server/models/Lodging.js`: 숙박시설 (category: parish / diocese / municipal, 성당은 homestay·churchstay, 그 밖에는 capacity)
  - `server/routes/lodgings.js`: 조회·추가·수정·삭제 API. 새 시설의 대리구·지구는 위치가 속한 본당 관할구역으로 자동 지정
  - `server/seed/seedParishes.js`: 본당마다 성당 숙박시설 1개를 만듦. 다시 시드해도 입력한 인원·메모는 유지
- 화면
  - `client/src/lodging.js`: 3가지 유형의 이름·색·모양 정의와 인원 합계 계산
  - `client/src/components/MapView.jsx`: 유형별 마커(● ■ ◆) 안에 인원 숫자, 미입력은 점선 흰 마커
  - `client/src/components/LodgingEditor.jsx`: 인원 입력 패널 (성당: 홈스테이·성당스테이 / 시설: 이름·주소·전화·인원)
  - `client/src/components/Sidebar.jsx`: 유형 카드(켜기/끄기, 합계), 시설 추가 버튼, 목록에 인원 표시
  - `client/src/components/Header.jsx`: 유형별 인원과 전체 합계

확인한 것
- 시드: 성당 숙박시설 222개 생성
- API: 인원 입력, 음수 거부, 교구시설 추가(위치로 팔달장안지구 자동 지정), 성당 삭제 거부, 교구시설 삭제
- 다시 시드해도 입력한 인원·메모 유지
- 화면 빌드 통과 (브라우저 화면 확인은 아직)

남은 일
- 교구시설, 지자체 공동시설 목록 지정 → 화면에서 추가하거나 한 번에 등록
- 성당별 홈스테이·성당스테이 인원 입력

### 2026-12-17 GitHub 등록

- 공개 저장소 https://github.com/jihyun-kim/suwon-lodging 를 만들고 `main` 브랜치로 첫 커밋을 올림
- `.env`(MongoDB 주소, 카카오 키)가 `.gitignore` 에 빠져 있어서 추가함. 값을 비운 `.env.example` 만 올린다
- 올리기 전에 커밋 파일에서 비밀번호·키가 박혀 있지 않은지 확인함

### 2026-12-17 교구시설·지자체 공동시설: 주소로 위치 지정

요청: 교구시설, 지자체 공동시설을 추가할 때 지도를 클릭하는 대신 주소를 읽어서 위치를 정한다

정한 것
- 주소 → 좌표는 카카오 로컬 API (한국 도로명·지번 주소 정확도가 가장 높음)
- REST API 키는 서버에서만 쓴다. 화면은 서버의 `/api/geocode` 를 부르고 키를 모른다
- 주소 검색에서 못 찾으면 키워드(장소 이름) 검색으로 한 번 더 찾는다
- 위치를 정한 뒤 주소를 고쳤는데 위치를 다시 찾지 않으면 저장을 막는다 (주소와 지도 위치가 어긋나지 않도록)

만든 것
- `server/routes/geocode.js`: `GET /api/geocode?query=` → `{ results: [{ label, address, roadAddress, lat, lng }] }`.
  카카오 오류는 원인별로 알려 준다 (키 없음 503, 키가 틀림, 카카오맵 서비스 꺼짐)
- `LodgingEditor.jsx`: 주소 칸 + `위치 찾기` 버튼(Enter 도 됨), 후보 목록, 위치 상태 표시. 기존 시설도 주소로 위치를 옮길 수 있음
- `App.jsx`, `MapView.jsx`: 지도 클릭으로 추가하던 방식(십자 커서, 안내 띠) 제거. 찾은 위치로 지도를 옮기고 `+` 로 표시

### 2026-12-17 오류 수정: 카카오 키를 넣었는데 "키가 설정되지 않았습니다"

원인 1: 서버를 `server/` 에서 실행하는데 `.env` 는 최상위 폴더에 있어서 `dotenv` 가 읽지 못했다
- `server/index.js`, `server/seed/seedParishes.js` 가 최상위 `.env` 를 경로로 지정해서 읽도록 고침
- 이때부터 `.env` 의 `MONGODB_URI` 도 실제로 적용됨. 값이 기본값과 같아서(`127.0.0.1:27017/suwon_lodging`) 데이터 영향 없음

원인 2: 카카오 앱에서 카카오맵 서비스가 꺼져 있었다 (403 `App disabled OPEN_MAP_AND_LOCAL service`)
- 카카오 developers 의 앱 설정에서 카카오맵 사용 설정을 ON 으로 켜야 한다
- 이 경우에도 예전에는 '키가 올바르지 않습니다'로만 나와서, 카카오가 보낸 실제 원인을 보여 주도록 고침

### 2026-12-17 배경지도를 카카오맵으로 변경

요청: 배경지도(OpenStreetMap)를 카카오지도로 바꾼다

정한 것
- 타일만 바꾸는 비공식 방법 대신 카카오맵 공식 JavaScript SDK 로 지도 코드를 새로 씀 (약관상 안전, 스카이뷰 전환 가능)
- JavaScript 키는 `VITE_KAKAO_JS_KEY` 로 최상위 `.env` 에 둔다. 브라우저에 보이는 키라서 카카오 앱의 플랫폼(Web) 도메인 등록으로 보호된다
- 화면도 서버와 같은 최상위 `.env` 를 읽도록 `vite.config.js` 에 `envDir: '..'`. 화면에는 `VITE_` 로 시작하는 값만 들어가므로 REST 키·DB 주소는 노출되지 않음

만든 것
- `client/src/kakaoLoader.js`: SDK 를 한 번만 불러옴. 키가 없거나 도메인 미등록이면 지도 자리에 원인을 표시
- `MapView.jsx` (Leaflet → 카카오맵): 교구·대리구 경계, 지구 경계·이름, 본당 관할구역 222개(올리면 강조, 누르면 깜빡임),
  숙박 마커(● ■ ◆ + 인원), 저장 전 `+` 위치를 모두 옮김. 지도/스카이뷰 전환, 확대·축소 버튼 추가
  - 켜고 끄는 레이어는 작은 `Group` 클래스로, 툴팁은 직접 만든 오버레이 하나를 돌려 씀 (카카오맵에는 툴팁 기능이 없음)
  - 확대 단계는 기존 Leaflet zoom 을 카카오 level 로 바꿔 씀 (`level = 20 - zoom`)
- `leaflet` 패키지 제거

확인한 것
- 화면 빌드 통과
- 서버 경계·지구·본당 데이터의 좌표 모양(다각형 4단 / 구분선 3단 / 본당 구역 2단)이 새 코드와 맞음
- 주소 검색 API: 빈 주소 400, 키 없음 503, 카카오 응답을 흉내 낸 데이터로 주소·장소 이름 검색 결과 확인

남은 일
- 카카오 developers 설정: JavaScript 키를 `.env` 에 넣기, 플랫폼 Web 에 `http://localhost:5174` 등록, 카카오맵 사용 설정 ON
- 브라우저에서 지도 확인: 처음 확대 수준, 지구·본당 선택 시 확대, 툴팁 모양
- 실제 카카오 API 로 주소 검색 확인
- 교구시설·지자체 공동시설 목록 지정, 성당별 인원 입력
- 주소 검색·카카오맵 변경분 커밋 및 push (아직 안 함)
