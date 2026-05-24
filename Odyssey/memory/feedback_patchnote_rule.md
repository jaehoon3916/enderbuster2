---
name: feedback-patchnote-rule
description: 코드 실행/변경 시 patchnote.txt 업데이트 규칙
metadata:
  type: feedback
---

코드를 실행하거나 파일을 생성/수정할 때마다 patchnote.txt의 CHANGELOG 섹션에 즉시 기록해야 한다.

**Why:** 유저가 명시적으로 요청. 코드 실행 후 txt 파일로 패치노트 저장해두라고 지시.

**How to apply:** 파일 생성/수정/실행이 일어난 직후 patchnote.txt CHANGELOG에 날짜, 변경 내용, 파일명 추가. 대화가 끝날 때까지 미루지 말 것.
