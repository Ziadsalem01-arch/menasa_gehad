# Security Summary

**Reviewed Files**: 22
**Issues Resolved**: 3

### Issues Resolved
| Area | File | Line | What Was Happening | Impact | Status | How It Was Fixed |
|---|---|---|---|---|---|---|
| Outbound Request / Redirect Guard | `server.ts` | 45 | `/api/fetch-sheet-csv` only checked the initial URL host and followed redirects automatically without a timeout or path prefix check. | Medium | Fixed | Restricted initial paths to `/spreadsheets/`, enabled `redirect: 'manual'` checking every redirect hop against `docs.google.com` or `*.googleusercontent.com` over HTTPS, added a 10s request timeout (`AbortSignal.timeout(10000)`), and enforced a 5 MB payload cap. |
| Authentication & Admin Privilege Isolation | `firestore.rules` | 23 | Transitioning students to phone-and-password authentication (unverified synthetic emails) would expose admin gates if `isVerified()` accepted password logins uniformly. | High | Fixed | Split `isEmailVerified()` from `isPhoneStudentAuth()`. Restricted `isBootstrapAdmin()` and `isAdmin()` strictly to `isEmailVerified()`, locked student phone auth strictly to `^[0-9]{11}@students\.gehad\.app$`, and bound profile `email` + `whatsapp` to `request.auth.token.email` on `/users/{uid}` creation. |
| Firestore Backend Connectivity & Rules Sync | `src/firebase.ts` | 13 | Firestore rules were not yet deployed on the database instance and WebChannel streaming/auto-detect probes stalled for 10s (`Backend didn't respond within 10 seconds`). | High | Fixed | Deployed hardened `firestore.rules` to the project database and initialized Firestore with `experimentalForceLongPolling: true` to use resilient XHR long-polling immediately. |

### Safeguards Verified
| Area | File | How It's Protected |
|---|---|---|
| PII Isolation | `firestore.rules` | `/users/{userId}` restricts `get` to `isOwner(userId) || isAdmin()` and `list` to owner-matched UID queries or admin; `/leaderboard` stores only non-PII ranking fields. |
| Tenant & Grade Isolation | `firestore.rules` | Curriculum, questions, exams, notes, live sessions, and announcements enforce `targetGrade == requesterGrade()` on both `get` and `list`. |
| Immutable Student Grade & Roles | `firestore.rules` | Student updates use action-based `affectedKeys().hasOnly(...)` allowlists enforcing `role == existing().role` and `grade == existing().grade`. |
| Atomic Code Redemption | `firestore.rules` | `/codes` forbids student `list`; redeeming a code requires atomic `existsAfter`/`getAfter` consistency across `/codeRedemptions`, `/codes`, and `/users`. |
| Terminal Exam Result Locking | `firestore.rules` | Submitted `/results/{resultId}` documents verify `/exams/{examId}` existence and lock updates/deletes strictly to admins. |
| HTML Exam Sandboxing | `src/components/student/ExamRunnerPanel.tsx` | Admin HTML exams and Whale Bank items render inside `<iframe sandbox="allow-scripts allow-forms allow-modals">` without `allow-same-origin`. |
| External Link Validation | `src/components/student/LearnTab.tsx` | Note and external resource URLs pass `isSafeHttpUrl(...)` before rendering clickable anchor tags. |
| Dependencies | `package.json` | Dependency audit reported 0 known vulnerabilities across 443 audited packages. |

---

## PoC Verification

### 1. External Redirect Bypass on `/api/fetch-sheet-csv`
#### Summary
| Field | Value |
|---|---|
| Issue Type | Outbound Fetch Redirect Bypass & Missing Timeout |
| Impact | Medium |
| Affected File | `server.ts:45` |
| Test Scenario | `POST /api/fetch-sheet-csv` with `{ "csvUrl": "https://docs.google.com/spreadsheets/d/123/export?format=csv" }` whose server responds with `302 Location: http://169.254.169.254/latest/meta-data/` (or `{ "csvUrl": "https://docs.google.com/other-service" }`). |

#### How It Was Fixed
Added `/spreadsheets/` path validation, manual redirect handling (`redirect: 'manual'`), strict HTTPS + Google Sheets/googleusercontent hostname verification per hop, a 10-second `AbortSignal.timeout(10000)`, and a 5 MB response cap.

#### Step-by-Step Trace
| Step | What Happens in the Code | Outcome |
|---|---|---|
| 1 | Payload arrives at `/api/fetch-sheet-csv` (`server.ts:28`). Non-`/spreadsheets/` paths fail at `server.ts:43-47`. | Rejected (400) |
| 2 | Fetch executes with `{ redirect: 'manual', signal: AbortSignal.timeout(10000) }` (`server.ts:57-60`). | Redirect intercepted |
| 3 | Redirect target `http://169.254.169.254/latest/meta-data/` fails `nextUrl.protocol !== 'https:' \|\| !isAllowedSheetRedirectHost(nextUrl.hostname)` (`server.ts:74-77`). | **Handled Safely (400)** |

#### Conclusion
**Fix Verified** - Neither non-spreadsheet paths nor off-allowlist HTTP/internal redirects can be fetched by the CSV sync proxy.

---

### 2. Privilege & Phone Spoofing Guard Across Student Phone Auth vs. Admin Auth
#### Summary
| Field | Value |
|---|---|
| Issue Type | Broken Identity Isolation / Admin Privilege Escalation |
| Impact | High |
| Affected File | `firestore.rules:23` |
| Test Scenario | Attacker registers via Firebase Auth password provider using `yassohh12380@gmail.com` (`email_verified: false`), or a phone student (`01011112222@students.gehad.app`) tries creating `/users/{uid}` with `role: 'admin'` or a mismatched `whatsapp: '01099998888'`. |

#### How It Was Fixed
Separated `isEmailVerified()` (used exclusively by `isBootstrapAdmin()` and `isAdmin()`) from `isPhoneStudentAuth()` (password provider with `^[0-9]{11}@students\.gehad\.app$`), and forced phone-student `/users/{uid}` writes to match `role == 'student'` and `incoming().whatsapp + '@students.gehad.app' == request.auth.token.email`.

#### Step-by-Step Trace
| Step | What Happens in the Code | Outcome |
|---|---|---|
| 1 | Unverified password token for `yassohh12380@gmail.com` enters Firestore rules (`firestore.rules:23-47`). | Evaluated |
| 2 | `isEmailVerified()` returns `false`, blocking `isBootstrapAdmin()` and `isAdmin()`; `isPhoneStudentAuth()` also returns `false` because the email is not an 11-digit `@students.gehad.app` address. | Rejected (Denied) |
| 3 | Valid student phone credential (`01011112222@students.gehad.app`) sending `role: 'admin'` or mismatched `whatsapp` hits `/users/{userId}` create checks (`firestore.rules:528-546`). | **Handled Safely (PERMISSION_DENIED)** |

#### Conclusion
**Fix Verified** - Password-authenticated student credentials cannot escalate to admin privileges or spoof another phone number's profile record.

---

### 3. Firestore Client Connection Timeout Resolution
#### Summary
| Field | Value |
|---|---|
| Issue Type | Unprovisioned Database Rules & Transport Hang |
| Impact | High |
| Affected File | `src/firebase.ts:13` |
| Test Scenario | App boots on Web Preview / proxied network and executes `getDocFromServer(doc(db, 'test', 'connection'))`. |

#### How It Was Fixed
Deployed `firestore.rules` to the remixed database instance (`ai-studio-remixremixremixr-542c3748-e9bb-4e41-9f04-b197179bd047`) and configured `initializeFirestore` with `{ experimentalForceLongPolling: true }` so Firestore connects over standard XHR long-polling without stalling on WebChannel streaming probes.

#### Step-by-Step Trace
| Step | What Happens in the Code | Outcome |
|---|---|---|
| 1 | Browser/SDK opens Firestore connection using `initializeFirestore(..., { experimentalForceLongPolling: true })` (`src/firebase.ts:13-24`). | Resilient long-polling transport selected |
| 2 | Server evaluates deployed `/test/connection` rule (`firestore.rules:509-512`). | **Handled Safely (Connected)** |

#### Conclusion
**Fix Verified** - The database responds immediately without 10-second offline timeout errors.
