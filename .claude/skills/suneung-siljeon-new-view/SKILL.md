---
name: suneung-siljeon-new-view
description: 수능실전에 새 화면(#해시 라우트)이나 새 모듈을 추가하는 절차. 새 탭·새 페이지·새 기능 화면을 만들 때 사용.
---
# 수능실전 새 화면 추가

1. 위치: 시험 흐름이면 `public/js/exam/`, 그 밖의 화면은 `public/js/views/<이름>.js`. 300줄을 넘길 것 같으면 처음부터 화면/계산을 나눈다.
2. 뼈대:
   ```js
   import { go } from '../core/router.js';
   import { store } from '../core/store.js';
   import { head } from '../core/ui.js';
   import { $, app, esc } from '../core/util.js';

   // <이 화면이 하는 일 한 줄>
   export function myview(arg) {
     app.innerHTML = `${head('제목')}<section class="card">…</section>`;
     $('#btn')?.addEventListener('click', () => go('home'));
   }
   ```
   - 사용자 글자는 꼭 `esc()`로 감싼다.
   - 타이머를 돌리면 `S`에 칸을 두고(공용 변경: 지휘자), 화면을 떠날 때 `onNavigate(v => …)`로 정리한다.
3. 등록(공용 파일): `public/js/main.js`에 import 추가, `registerViews({ … })`에 `해시이름: 함수`.
4. 탭 강조: 하단 탭이 아니면 `core/router.js` `render` 안 tab 매핑 객체에 `해시이름: '부모탭'`. 하단 탭이면 `TABS`에 추가.
5. 스타일은 `public/styles.css`(공용) 또는 화면 전용 css. 새 css 파일이면 `index.html`에 link.
6. 스모크에 추가: `suneung-siljeon/scripts/smoke.mjs`의 `VIEWS` 배열에 해시이름.
7. `suneung-siljeon-ship`으로 마무리 (check --fix가 sw 목록에 새 파일을 넣어 줌, V +1, map.mjs).
