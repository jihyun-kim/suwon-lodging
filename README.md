# 수원교구 숙박시설 지도

수원교구 대리구·지구·본당 지도([suwon-diocese](../suwon-diocese)) 위에 숙박시설을 3가지 유형으로 나누어 수용 인원과 함께 표시한다.

| 유형 | 마커 | 인원 |
|---|---|---|
| 1. 성당 | 남색 ● | 홈스테이 + 성당스테이 (본당 222곳, 시드가 자동 생성) |
| 2. 교구시설 | 보라 ■ | 수용 인원 (교구 내 특정 시설, 이후 지정 → 화면에서 추가) |
| 3. 지자체 공동시설 | 초록 ◆ | 수용 인원 (이후 지정 → 화면에서 추가) |

- 마커 안의 숫자 = 수용 인원. 점선 테두리 흰 마커 = 아직 인원을 입력하지 않은 시설
- 빈 칸은 '미입력', 0 은 '수용 불가'로 구분한다

## 실행

```bash
# MongoDB: suwon-diocese 의 MongoDB 를 같이 쓴다 (DB 이름: suwon_lodging)
cd server && npm install && npm run seed && npm run dev   # API: http://localhost:4100
cd client && npm install && npm run dev                   # 화면: http://localhost:5174
```

suwon-diocese(4000 / 5173)와 포트가 달라서 동시에 띄울 수 있다.

## 사용법

- **성당 인원 입력**: 목록이나 지도에서 성당을 누르면 입력 패널이 뜬다 → 홈스테이·성당스테이 인원 입력 후 저장
- **교구시설 / 지자체 공동시설 추가**: 사이드바의 `+ 교구시설 추가` / `+ 지자체 공동시설 추가` → 지도에서 위치 클릭 → 이름·인원 입력 후 추가.
  대리구·지구는 위치가 속한 본당 관할구역으로 자동 지정된다
- 사이드바의 유형 카드를 누르면 그 유형을 지도·목록에서 켜고 끈다. 카드 숫자는 현재 필터(대리구·지구·검색) 기준 합계

## 데이터

- `npm run seed`: 본당·지구·경계선을 다시 계산하고 성당 숙박시설을 만든다. **이미 입력한 인원과 메모는 유지된다**
- API: `GET /api/lodgings`, `POST /api/lodgings` (교구/지자체 시설 추가), `PUT /api/lodgings/:code` (인원 수정), `DELETE /api/lodgings/:code` (교구/지자체 시설만)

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
