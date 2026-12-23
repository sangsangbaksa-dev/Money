---
date: 2026-12-23T14:02:10.329Z
project: Money
session: 0bf3ec4a
schema_version: 1
next_steps_count: 3
has_blockers: true
keywords: suneungsiljeon rename, markingday, progress rounds, omr tape fix, vercel deploy, academy test data
headline: Rename Korean exam-practice PWA 마킹데이 → 수능실전 (folder markingday/, repo sangsangbaksa-dev/Money), new URL suneungsiljeon.v
---

# Session Handoff Snapshot
> **Generated:** 12/23/2026, 2:02:10 PM

## 🎯 High-Level Objective
* **Goal:** Rename Korean exam-practice PWA 마킹데이 → 수능실전 (folder markingday/, repo sangsangbaksa-dev/Money), new URL suneungsiljeon.vercel.app, old markingday.vercel.app redirects, user data kept. Then improve app one verified commit at a time: exam realism (실전감) → academy feature (academy's own test papers as per-question data). Intent: attract students + academy customers; self-paced via send_later rounds (max 8, 3-line log per round in markingday/docs/PROGRESS.md).

## 📌 Current State & Next Steps
* **Status:** Done: rename + redirect + data retention (internal names md.*, sw cache markingday-v*, IndexedDB markingday, folder markingday/ kept on purpose so user data survives); old-host app redirect = moveHome() in public/js/main.js (waits for account sync, waits until no exam running, stays if unsynced guest records); static pages inline redirect script. Round 1 feature: setup option fix (free|tape) in exam/setup.js, 6s row lock in exam/omr.js (TAPE_MS, after() helper), css .r.taping in css/exam.css, test scripts/test-exam-tape.mjs. Remaining: rounds 2–8 (more realism, then academy per-question test paper data); user must set Supabase Site URL; logged-in sync-then-move redirect path unverified (no test account).
* **Blocker:** Supabase Auth URL Configuration (Site URL → https://suneungsiljeon.vercel.app, add Redirect URL) needs user; no tool. Branch claude/markingday-1223 (other session) also uses sw v157/v158 → renumber on merge.
* **Next Action:** Round 2 wakeup fires 2026-12-23T14:05Z (trig_01T4miBHgmo9dj4v9ooF2DRg): one more realism improvement or start academy per-question test paper data

### Remaining Queue
- [ ] Each round: check.mjs + smoke.mjs, bump sw V (v158+), commit '수능실전: <한 줄>, sw vNN', push claude/inspiring-goldberg-rxpg99, log 3 lines in PROGRESS.md, schedule next send_later until round 8
- [ ] At round 8: ask approval list at once (Supabase URL, optional folder rename)

## 🛠️ Modified Files Delta
* markingday/public/js/main.js: moveHome old-host redirect after sync
* markingday/public/*.html static pages: inline old-host redirect script, name/og updates
* markingday/public/icons/wordmark.svg, lockup.svg, og jpgs: new 수능실전 wordmark
* markingday/public/js/exam/omr.js: tape fix lock 6s
* markingday/public/js/exam/setup.js: fix option in CFG0 + select
* markingday/public/css/exam.css: .r.taping style + reduced-motion
* markingday/public/sw.js: V markingday-v157
* markingday/scripts/test-exam-tape.mjs: new test
* markingday/promo/blender/*: promo mp4, preview, script, blend, font
* markingday/docs/PROGRESS.md: round log + approval list

## 🚫 Failed Approaches (DO NOT RETRY)
* Approach: Playwright redirect sim against real vercel.app hosts → Result: HSTS preload forced live site → Lesson: use context.route serving local files
* Approach: request_promote on preview deployment → Result: not allowed for preview target → Lesson: create_deployment with deploymentId + target production
* Approach: git add markingday while subagent still rendering → Result: half-done promo files (promo.blend1) committed in 16da65a → Lesson: git add only edited files
* Approach: screenshot in bare test harness → Result: unstyled page → Lesson: inject styles.css + css/exam.css, shoot #omr element

## 🙋 User Decisions (made by the human)
- **New app name 수능실전**
  - Rejected: other candidates offered (asked for more first)
- **Deploy to Vercel production immediately, then create PR and merge to main**
- **Continue improvements 실전감 → 학원용 via send_later every 30 min, max 8 rounds; ask irreversible actions at end**

## Summary
Rename done, merged (PR #115 squash → main 80151f9), production redeployed from main, sw v157, both domains live. Round 1 realism: OMR '답 고치기 · 수정테이프 6초' option. Blender 3D promo committed (markingday/promo/blender/). Working branch claude/inspiring-goldberg-rxpg99 reset onto merged main, latest 70c0891.

---
*A short hint surfaces on session start; full context loads only if your next prompt matches a keyword above, or via manual `/handoff-resume`. The same record is available as a sibling `.json` file for external tools.*