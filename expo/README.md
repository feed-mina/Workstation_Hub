# Workstation Hub · Expo Go 체험판

프로토타입의 하단 탭 여섯 개와 녹색 매크로 키패드를 Expo SDK 58 기반의 React Native 앱으로 옮겼습니다.

## Expo Go에서 열기

### Expo Snack

[Expo Snack에서 열기](https://snack.expo.dev/?name=Workstation%20Hub%20Android&sdkVersion=58.0.0&platform=mydevice&files=%7B%22App.js%22%3A%7B%22type%22%3A%22CODE%22%2C%22url%22%3A%22https%3A%2F%2Fraw.githubusercontent.com%2Ffeed-mina%2FWorkstation_Hub%2Frefs%2Fheads%2Fcodex%2Fexpo-go-preview%2Fexpo%2FApp.js%22%7D%2C%22services.js%22%3A%7B%22type%22%3A%22CODE%22%2C%22url%22%3A%22https%3A%2F%2Fraw.githubusercontent.com%2Ffeed-mina%2FWorkstation_Hub%2Frefs%2Fheads%2Fcodex%2Fexpo-go-preview%2Fexpo%2Fservices.js%22%7D%2C%22styles.js%22%3A%7B%22type%22%3A%22CODE%22%2C%22url%22%3A%22https%3A%2F%2Fraw.githubusercontent.com%2Ffeed-mina%2FWorkstation_Hub%2Frefs%2Fheads%2Fcodex%2Fexpo-go-preview%2Fexpo%2Fstyles.js%22%7D%7D&dependencies=%40expo%2Fvector-icons%2C%40react-native-async-storage%2Fasync-storage%2Cexpo-clipboard%2Cexpo-device%2Cexpo-file-system%2Cexpo-video%2Creact-native-safe-area-context). **My Device**에서 표시되는 코드를 안드로이드 휴대폰의 **Expo Go → Scan QR Code**로 스캔하세요. Snack에서 로그인을 요청하면 Expo 계정에 로그인하세요. 최신 Expo Go를 설치한 뒤 실행하세요.

### 내 컴퓨터에서 열기

Node.js 22.13 이상을 설치하세요. 저장소의 이 폴더에서 아래 명령을 실행합니다.

```sh
npm install
npm run check
npm run preview
```

Expo Go로 화면에 표시된 코드를 스캔하세요. 같은 와이파이에서는 `npm start`로도 열 수 있습니다. 컴퓨터에서 코드가 뜨는 터미널을 켜 두세요. 터널 사용 시 Expo CLI가 추가 도구 설치나 로그인 여부를 묻는 경우 화면 안내를 따르세요.

Android 자바스크립트 번들을 검사하려면 `npm run bundle`을 실행하세요.

## 휴대폰에서 확인할 기능

| 탭 | Expo Go 동작 |
|---|---|
| 매크로 | Work-cycle을 열고 복귀 후 고른 ChatGPT·Claude를 이어서 엽니다. 퇴근·집중 표시는 앱 안에서 바뀝니다. 유튜브·네이버 글쓰기는 외부 링크를 엽니다. 볼륨 버튼은 Android 소리 설정을 엽니다. 다른 앱의 재생·일시정지와 직접 음소거는 Kotlin 안드로이드 앱에서 지원합니다. |
| 성능 | 기기가 제공하는 이름, 전체 메모리, 내부 저장공간의 전체·여유 크기를 표시합니다. |
| 스마트홈 | 작업실 CCTV와 거실 청소기 버튼을 제공합니다. 청소기 미연결 시 예시 상태를 바꾸고, 연결 후에는 기기가 지원하는 청소 시작·일시정지·충전대 복귀 명령을 보냅니다. |
| 기록 | 이 앱의 최근 기록을 최대 60건까지 휴대폰에 보관합니다. |
| 개발자 | 테마 전환, Work-cycle 주소 편집, Codex 요청문 복사를 지원합니다. |
| 위젯 | 휴대폰 시계와 월력, 시흥 배곧 등 선택 도시의 주간 예보, Google 캘린더 웹 바로가기를 제공합니다. |

## 집 기기 연결

1. **스마트홈 → 연결 설정**에서 휴대폰이 접근할 수 있는 Home Assistant 서버의 HTTPS 주소와 장기 액세스 토큰을 입력하세요.
2. 카메라를 쓰려면 `camera.workroom`처럼 `camera.`로 시작하는 기기 이름을, 청소기를 쓰려면 `vacuum.robot`처럼 `vacuum.`으로 시작하는 이름을 입력하세요. 한 종류만 사용할 때는 나머지 항목을 비워도 됩니다.
3. 연결을 확인하고 **작업실 → CCTV 보기** 또는 **거실 → 청소 시작**을 누릅니다. 카메라가 HTTP 라이브 스트리밍(HLS)을 제공하면 앱 안에서 재생됩니다. 카메라에서 HLS를 제공하지 않으면 **Home Assistant 열기**에서 확인할 수 있습니다.
4. 토큰은 연결 중 메모리에만 보관됩니다. 앱을 다시 시작하면 다시 입력합니다. 작업 기록에 토큰, 카메라 주소, Codex 요청문 내용은 기록하지 않습니다.

청소 시작은 청소기의 기본 기능을 호출합니다. 특정 방만 지정하는 청소 스크립트 설정은 Kotlin 안드로이드 앱의 기능입니다. 휴대폰 실기기에서는 Home Assistant 접근, 카메라 종류에 따른 재생, 청소기 상태 갱신, 외부 앱 열기를 확인해 주세요.

- [Expo SDK 58](https://expo.dev/sdk/58)
- [Home Assistant 카메라](https://www.home-assistant.io/integrations/camera/)
- [기존 Kotlin 안드로이드 앱](../docs/mobile/README.md)
