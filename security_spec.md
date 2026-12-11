# Security Specification — Gehad EL-Masry Educational Platform

## 1. Data Invariants
1. **Verified Identity & Zero Self-Escalation**:
   - Student access requires either a verified email account (`email_verified == true`) OR a password-authenticated student phone credential matching `^[0-9]{11}@students.gehad.app$` (whose `whatsapp` must match the authenticated phone on `/users/{uid}` creation).
   - Students creating `/users/{uid}` MUST set `uid == request.auth.uid`, `role == 'student'`, `points == 0`, `entitlements == []`, `codeHistory == []`.
   - Students CANNOT mutate `uid`, `role`, `grade`, `points`, or `createdAt` directly except controlled `points` update strictly coupled with a newly created `/results/{resultId}` batch write, or admin override.
   - Admin authority is derived ONLY from trusted DB `/admins/{uid}` OR bootstrapped verified admin email `yassohh12380@gmail.com` AND strictly requires `request.auth.token.email_verified == true`. Phone/password accounts and unverified emails can never acquire admin privileges.
2. **PII Isolation**:
   - `/users/{userId}` contains PII (`whatsapp`, `email`, `gov`). `get` is strictly restricted to `isOwner(userId) || isAdmin()`. `list` is restricted to `isAdmin() || resource.data.uid == request.auth.uid`.
   - Grade rankings use `/leaderboard/{userId}` containing ONLY non-PII (`uid`, `name`, `grade`, `points`, `examsCount`, `avgPct`).
3. **Grade Tenant Isolation**:
   - Students can ONLY list/read curriculum, exams, questions, notes, whaleBank, liveSessions, and announcements matching their locked `grade` (or `'الكل'` / `isTrial == true`).
4. **Atomic Code Redemption & Entitlement Integrity**:
   - `codes/{codeId}` forbids `list` for students (`allow list: if isAdmin()`).
   - Direct `get` on `codes/{codeId}` by a student requires `resource.data.active == true && resource.data.targetGrade == myGrade()`.
   - Redeeming a code requires an atomic WriteBatch/Transaction touching `codeRedemptions/{uid}_{codeId}` + `codes/{codeId}` (`usedCount + 1`) + `users/{uid}` (`entitlements`, `codeHistory`) validated mutually with `existsAfter`/`getAfter`, preventing forged entitlements, expired/inactive codes, cross-grade codes, and double-redemption.
5. **Immutable Exam Results (Terminal State Locking)**:
   - `/results/{resultId}` is created with `status: 'submitted'`, `userId == request.auth.uid`, and `exists(/databases/$(database)/documents/exams/$(incoming().examId))`. Once submitted, students CANNOT update or delete results (`allow update, delete: if isAdmin()`).
6. **Progress & Wrong Questions Ownership**:
   - `/progress/{progressId}` and `/wrongQuestions/{wrongId}` enforce `userId == request.auth.uid` on both `get`, `list`, `create`, and `update`.
7. **Temporal & Resource Exhaustion Guards**:
   - Every document ID uses `isValidId()` (`<= 128` chars, `^[a-zA-Z0-9_\-]+$`, or up to `256` for composite IDs like `uid_codeId` with strict regex).
   - Every `string` enforces `.size()` bounds and every `list` enforces `.size() <= MAX`.
   - Every `createdAt` and `updatedAt` equals `request.time`.

---

## 2. The "Dirty Dozen" Adversarial Payloads

| # | Attack Vector | Target Path | Expected Result |
|---|---------------|-------------|-----------------|
| 1 | **Role Self-Escalation on Register** — Student sets `role: "admin"` creating `/users/stu1` | `/users/stu1` (create) | `PERMISSION_DENIED` |
| 2 | **Shadow Ghost Field** — Student sends extra `isVerified: true` or `bypassCode: true` | `/users/stu1` (create/update) | `PERMISSION_DENIED` |
| 3 | **Email Spoofing** — Request with admin email but `token.email_verified == false` | `/courses/crs1` (create) | `PERMISSION_DENIED` |
| 4 | **PII Cross-User Read** — Student `stu2` tries `get` or blanket `list` on `/users/stu1` | `/users/stu1` (get/list) | `PERMISSION_DENIED` |
| 5 | **Student Grade Mutation** — Student tries updating `grade` from `الأول الثانوي` to `الثالث الثانوي` | `/users/stu1` (update) | `PERMISSION_DENIED` |
| 6 | **Forged Entitlement Injection** — Student adds `entitlements` without atomic `codeRedemptions` receipt | `/users/stu1` (update) | `PERMISSION_DENIED` |
| 7 | **Code Scraping (`list`)** — Student attempts `list` query on `/codes` | `/codes` (list) | `PERMISSION_DENIED` |
| 8 | **Cross-Grade Code Redemption** — `الثاني الثانوي` student tries redeeming a `الثالث الثانوي` code | `/codes/CODE3` (update) | `PERMISSION_DENIED` |
| 9 | **Exam Result Score Tampering** — Student attempts to `update` submitted `/results/res1` to `score: 100` | `/results/res1` (update) | `PERMISSION_DENIED` |
| 10 | **ID Poisoning (1KB ID)** — Attacker sends 1,500-char document ID or invalid slashes | `/progress/{1500_char_id}` (create) | `PERMISSION_DENIED` |
| 11 | **Orphaned Result Write** — Student creates `/results/res_fake` referencing non-existent `examId` | `/results/res_fake` (create) | `PERMISSION_DENIED` |
| 12 | **Client Timestamp Backdating** — Student sends hardcoded past ISO/Timestamp instead of `request.time` | `/progress/prog1` (create) | `PERMISSION_DENIED` |
