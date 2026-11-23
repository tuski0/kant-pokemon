# 앱 업데이트 (설정 화면 "업데이트 확인")

저장소가 비공개라 GitHub 릴리스 대신 **우리 서버**가 업데이트 파일을 내려준다. 앱은 켜고 5초 뒤 한 번, 그 뒤 30분마다 서버에 묻고, 새 버전이 있으면 게임 창에 "지금 업데이트 / 나중에" 창을 띄운다(`updateNotice.ts`·`UpdateOverlay.tsx`). 설정 화면의 "업데이트 확인" 버튼으로도 묻는다. 설치는 사용자가 고를 때만 한다. 요청에는 플랫폼·현재 버전만 들어가고 계정 정보는 없다.

## 구조
- 서버: `GET /updates/<target>/<arch>/<현재버전>` → 새 버전이 있으면 `200 {version, notes, pub_date, url, signature}`, 없으면 `204`. 파일은 `GET /updates/files/<파일명>`.
- 파일 위치: `data/updates/`(Git 제외, `UPDATES_PATH`로 변경). `manifest.json`(최신 버전·플랫폼별 파일·서명)과 설치 파일. 업데이트 주소의 기준은 요청 호스트이고, 프록시 뒤에서 `http`로 보이면 `UPDATES_BASE_URL=https://kant-pokemon.duckdns.org`를 서버 환경에 지정한다.
- 앱: Rust(`updater.rs`)가 서버 주소(`KANT_SERVER_URL`/빌드 기본값)로 확인·내려받기·설치·재시작을 한다. 서명은 `tauri.conf.json`의 `plugins.updater.pubkey`로 확인한다. `pnpm dev:desktop`(개발 모드)에서는 "개발 중에는 업데이트할 수 없습니다"가 뜬다.
- 이미 배포한 설치 파일에는 이 기능이 없다. **첫 설치는 직접** 새 설치 파일로 한다.

## 서명 키 (한 번만)
- 개인 키: `~/.tauri/kant-updater.key`(저장소 밖, 비밀번호 없음). **커밋·공유 금지**, 잃어버리면 이미 설치된 앱이 업데이트를 받을 수 없으니 따로 백업한다.
- 공개 키는 `apps/desktop/src-tauri/tauri.conf.json`에 들어 있다.
- GitHub 저장소 → Settings → Secrets and variables → Actions → New repository secret: 이름 `TAURI_SIGNING_PRIVATE_KEY`, 값은 개인 키 파일의 **전체 내용**(`cat ~/.tauri/kant-updater.key`). 비밀번호가 없는 키라 `TAURI_SIGNING_PRIVATE_KEY_PASSWORD`는 만들지 않아도 된다.

## 새 버전 내는 순서
1. 버전 올리기: 기준은 **`apps/desktop/src-tauri/tauri.conf.json`의 `version`**(앱이 보여 주는 버전, 서버가 비교하는 값). `Cargo.toml`·`package.json`의 버전은 쓰이지 않으니 맞출 필요 없다.
2. 커밋·푸시 후 GitHub Actions → release → Run workflow. Windows(`.exe`+`.exe.sig`)와 Mac(`.dmg`, `.app.tar.gz`+`.sig`) 아티팩트가 만들어진다.
3. 아티팩트를 내려받아 각각 폴더에 푼다(예: `~/dl/kant-windows`, `~/dl/kant-mac-arm64`).
4. 서버가 있는 곳(또는 파일을 옮긴 뒤 서버 폴더)에서 올린다:
   ```bash
   node deploy/publish-update.mjs 0.1.1 "바뀐 점 한 줄" ~/dl/kant-windows ~/dl/kant-mac-arm64
   ```
   `data/updates/`에 파일이 복사되고 `manifest.json`이 갱신된다(`manifest.json`은 마지막에 써서 파일이 다 올라간 뒤에야 새 버전이 보인다). 서버 재시작은 필요 없다. 같은 버전에 플랫폼 하나만 나중에 올리면 합쳐지고, 새 버전을 올리면 올리지 않은 플랫폼은 업데이트 안내가 없다.
5. 설치된 앱(자동 확인이 들어간 버전 이상)은 켜고 5초 안에, 켜 둔 앱은 30분 안에 "새 버전(v0.1.1)이 나왔습니다" 창이 뜬다. "지금 업데이트"를 고르면 받아서 설치하고 앱이 다시 시작된다. 설정 → "업데이트 확인"으로 바로 받을 수도 있다(자동 확인이 없는 옛 버전은 이 방법만 된다).

## 종단 시험 (직접)
0.1.0 빌드 설치 → 버전을 0.1.1로 올려 빌드 → 서버에 올림 → 설치된 앱에서 위 5번. 새 버전으로 다시 열리면 정상. Mac은 업데이트 뒤 입력 모니터링 권한이 다시 필요한지 확인한다.
