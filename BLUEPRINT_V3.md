# CAMPUS CONNECT: BLUEPRINT v3

ROLE: Senior full-stack engineer. Build "Campus Connect", a university event discovery, registration and department-discussion platform. Every requirement is MANDATORY. Never stub a security control, except the two documented adapters in 0.3.

## 0. RUNTIME SCOPE (read first)
0.1 Stack: Next.js (App Router) + TypeScript + Tailwind + Prisma + SQLite (default) + Zod + bcryptjs (cost 12) + Vitest. Playwright only for one smoke test, if it installs cleanly.
0.2 One-command run: `npm run setup` (install, migrate, seed) then `npm run dev`. Must work with zero external services, no Docker, no cloud keys. `.env.example` has placeholders only.
0.3 Adapters (interface + default local implementation + README note on swapping):
  - `lib/adapters/malwareScan.ts`: `scan(buffer) -> {clean, reason}`. Default `StubScanner` returns clean and logs "STUB: no real malware scan". All other upload checks stay active.
  - `lib/adapters/storage.ts`: `put/get/delete`. Default `LocalDiskStorage` writes to `./storage` (outside `public/`). Files are served only via `/api/files/[id]` after a permission check.
  - `lib/adapters/rateLimiter.ts`: default in-memory implementation. Document that production needs Redis.
0.4 DB portability: use String columns plus CHECK constraints (added in a custom migration SQL), not Prisma enums. Switching to PostgreSQL then means changing the provider line, DATABASE_URL, and re-running migrate. Document the exact steps in README ("Deploying with a live URL").
0.5 Scope cuts: all user content is PLAIN TEXT (no rich text, no HTML). React escaping plus validation covers XSS. No event posters. No tags table. No email sending.

## 1. SECURITY BASELINE
- Auth: server-side sessions. Random 256-bit token in an HttpOnly, Secure (in prod), SameSite=Lax cookie. Only the SHA-256 hash of the token is stored in `sessions`. Idle timeout 30 min (sliding), absolute 7 days. Rotate the session on login and on role change. Logout deletes the DB row and clears the cookie; the old cookie then returns 401.
- CSRF: Server Actions with Origin check, or a double-submit token on route handlers.
- Passwords: bcrypt cost 12, minimum 10 characters, common-password check. Generic login error ("Invalid email or password").
- RBAC: central `authorize(user, action, resource)` policy layer, deny by default, enforced server-side on every action and route. Prevent IDOR (always filter by ownership or role). Role never comes from client input. Only an admin endpoint changes roles.
- Injection/XSS: Prisma only (raw SQL only inside the migration file). Zod validation on every input (reject unknown fields, enforce lengths). Allow only http/https for URLs (blocks `javascript:`). Never use dangerouslySetInnerHTML.
- Headers: strict CSP, X-Content-Type-Options, frame-ancestors none, Referrer-Policy, HSTS in prod.
- Rate limits: login/signup 5 per 15 min per IP and per account (429 + Retry-After). Message posting 10 per minute per user. General API limits.
- Uploads (rulebook PDF): allow only PDF, max 5 MB, verify magic bytes `%PDF-`, random filename, scan adapter, store outside web root.
- Secrets only from env. Never log passwords, tokens or session IDs. `.env` is gitignored.

## 2. DATABASE SCHEMA
Timestamps use DEFAULT now(). All PKs are `cuid`/UUID strings.

**universities**: id, code UNIQUE (DU, DIU, BUET, NSU, ...), name UNIQUE.
**departments**: id, code UNIQUE, name UNIQUE. GLOBAL (not per university), so students from different universities in the same department share one channel.

**users**
- id, email (UNIQUE, stored lowercase), passwordHash, name
- role DEFAULT 'STUDENT' CHECK IN (STUDENT, ORGANIZER, ADMIN)
- universityId FK -> universities (RESTRICT), NOT NULL
- degreeLevel CHECK IN (BACHELORS, MASTERS), NOT NULL
- departmentId FK -> departments (RESTRICT), NOT NULL
- status DEFAULT 'ACTIVE' CHECK IN (ACTIVE, SUSPENDED)
- isDemo DEFAULT false, createdAt, updatedAt
- Indexes: universityId, departmentId, (role)

**sessions**: id, tokenHash UNIQUE, userId FK (CASCADE), createdAt, lastActiveAt, expiresAt. Index: expiresAt, userId.

**events**
- id, organizerId FK -> users (RESTRICT)
- departmentId FK -> departments (RESTRICT)
- hostUniversityId FK -> universities (RESTRICT)   // makes "filter by university" possible
- title (1-120), description (1-5000), guidelines (1-5000), eligibility (1-500)
- eventType CHECK IN (COMPETITION, SEMINAR, WORKSHOP, HACKATHON)
- mode CHECK IN (ONLINE, OFFLINE); venue NULL; onlineLink NULL
  - CHECK: (mode='OFFLINE' AND venue IS NOT NULL) OR (mode='ONLINE' AND onlineLink IS NOT NULL)
- registrationFee INT NOT NULL DEFAULT 0 CHECK >= 0 (BDT, 0 = free)
- prizePool INT NOT NULL DEFAULT 0 CHECK >= 0
- capacity INT NULL CHECK (capacity IS NULL OR capacity > 0)
- registrationUrl NULL (fallback external link)
- rulebookUrl NULL; rulebookFileId NULL (FK -> files, SET NULL)
- registrationDeadline, eventStart, eventEnd
  - CHECK registrationDeadline <= eventStart AND eventEnd >= eventStart
- status DEFAULT 'DRAFT' CHECK IN (DRAFT, PENDING_APPROVAL, REJECTED, PUBLISHED, CANCELLED)
- rejectionReason NULL, reviewedById FK -> users NULL (SET NULL), reviewedAt NULL, submittedAt NULL
- createdAt, updatedAt
- Indexes: (status, eventStart), departmentId, hostUniversityId, eventType, organizerId, registrationDeadline
- Search: LIKE on title/description for SQLite (FTS5 optional); document trigram/full-text index for PostgreSQL.

**files**: id, ownerId FK, storageKey UNIQUE, originalName, mimeType, sizeBytes, createdAt.
**registrations**: id, eventId FK (CASCADE), userId FK (CASCADE), createdAt, UNIQUE(eventId,userId), indexes on userId and eventId. Registration runs in a transaction that checks capacity, status = PUBLISHED, and the deadline.

**department_messages** (threads and replies in one table)
- id, departmentId FK -> departments (RESTRICT), authorId FK -> users (RESTRICT)
- parentId FK -> department_messages NULL (CASCADE). NULL = thread starter.
- title NULL (required by Zod when parentId is NULL, max 120), body (1-2000)
- status DEFAULT 'VISIBLE' CHECK IN (VISIBLE, HIDDEN, DELETED)
- hiddenById FK NULL, hiddenReason NULL, createdAt, updatedAt
- Indexes: (departmentId, createdAt), parentId, authorId
- Author badge = author's university.code + department.code, read via JOIN. Never copied into the row.

**message_reports**: id, messageId FK (CASCADE), reporterId FK (CASCADE), reason (1-300), createdAt, UNIQUE(messageId, reporterId).
**audit_logs**: id, actorId FK NULL, action, entityType, entityId, metadata (JSON string), createdAt. Index (entityType, entityId), createdAt.

## 3. FUNCTIONAL SPECS

### 3.1 Profile
- Signup and profile edit collect: name, university, degree level, department. Always creates STUDENT.
- Profile page shows a badge like "DIU - CSE - Bachelor's".

### 3.2 Event discovery (public, only PUBLISHED and CANCELLED)
- Filters (URL query params, shareable): keyword, university, department, eventType, mode, fee (free/paid), date range, "deadline within 7 days", minimum prize.
- Sort: soonest start, deadline soon, prize high to low. Paginated (max 50).
- Cards show type, mode, fee ("Free" or "BDT 500"), prize, deadline countdown, host university and department badges.
- Detail page shows description, guidelines, eligibility, mode with venue or online link, rulebook (link or download), fallback registration URL, Register/Unregister button. CANCELLED events show a banner and block registration.

### 3.3 Moderation workflow (state machine in ONE function `transitionEvent()`, nowhere else)
- Organizer creates -> DRAFT (editable).
- Organizer "Submit for approval": DRAFT or REJECTED -> PENDING_APPROVAL. The event is locked from editing and invisible publicly.
- Admin Approve: PENDING_APPROVAL -> PUBLISHED. Admin Reject (reason REQUIRED): -> REJECTED. The organizer sees the reason and can edit and resubmit.
- Organizer cancels own PUBLISHED event -> CANCELLED. Admin can cancel any event.
- Editing a PUBLISHED event's dates, fee, mode, link or venue sends it back to PENDING_APPROVAL (document this).
- Admin manual injection: admin-created events go straight to PUBLISHED.
- All other transitions are rejected (400). Every transition writes an audit log.
- Admin queue page: pending events oldest first, with Approve/Reject, plus counts.

### 3.4 Event form (organizer/admin)
All fields from the schema, with client AND server validation: type, mode (venue field appears for OFFLINE, link field for ONLINE), fee, prize, eligibility, rulebook (paste URL OR upload PDF), fallback registration URL, dates, capacity. Show field-level error messages.

### 3.5 Admin console
Moderation queue, user management (suspend/unsuspend, change role), all events (cancel/delete), manual event creation, message moderation (reported and hidden messages), audit log view.

### 3.6 Department Hub
- `/departments` lists channels. `/departments/[code]` lists threads, newest activity first. A thread page shows replies.
- Everyone logged in can READ all channels. Students and organizers can POST only in their OWN department channel. Admins can post anywhere.
- Each message shows the author name plus university and department badges, and an "Admin" badge for admins.
- Users can report a message once. Admins can hide (reason required) or delete. Hidden messages show "Removed by moderator" and no body to non-admins.
- Plain text only, 2000 char limit, posting rate limit, suspended users cannot post.

## 4. FRONTEND
Mobile-first (320px up, no horizontal scroll, 44px touch targets). WCAG 2.1 AA in BOTH themes (4.5:1 text contrast, visible focus, keyboard navigation, labelled inputs, aria-live for errors, respect prefers-reduced-motion). `prefers-color-scheme` with CSS variables, a persistent toggle and no flash on load. Loading, empty and error states on every data view. Never show stack traces.

### 4.2 Design tokens — "Earthy Campus" palette
Define as CSS variables on `:root` (light) and under both `@media (prefers-color-scheme: dark)` and `[data-theme="dark"]`.

LIGHT
- `--bg`: `#F5F1E0` (cream page background)
- `--surface`: `#FBF8EC` (cards, panels, inputs)
- `--text`: `#2B3426` (forest-dark body text)
- `--muted`: `#613A2E` (brown, secondary text)
- `--primary`: `#333D2D` (forest: navbar, standard buttons)
- `--on-primary`: `#F5F1E0`
- `--cta`: `#A3320B` (rust: ONLY the Register button and primary calls to action)
- `--on-cta`: `#FBF8EC`
- `--link`: `#8F2C09`
- `--gold`: `#A98544` (DECORATIVE ONLY: borders, icons, large prize numbers. Never small text)
- `--gold-text`: `#7A5A1E` (gold-toned text, allowed for small text)
- `--border`: `#8C7B5E`
- `--danger`: `#B42318`, `--success`: `#166534`, `--warning`: `#8A5A00`

DARK
- `--bg`: `#1E2619`, `--surface`: `#2A3425`, `--text`: `#F5F1E0`, `--muted`: `#D2CBB2`
- `--primary`: `#F5F1E0`, `--on-primary`: `#1E2619`
- `--cta`: `#C2491F`, `--on-cta`: `#FFFFFF` (dark-mode CTA also gets a 1px `--gold` border so its edge is visible)
- `--link`: `#E8A07A`, `--gold`: `#C9A45C`, `--border`: `#7C8A72`
- `--danger`: `#FCA5A5`, `--success`: `#86EFAC`, `--warning`: `#FCD34D`

RULES
- Rust (`--cta`) is used for Register/primary CTA only. Reject/Delete/Error use `--danger` with an icon and text. Never use rust for errors.
- Status colors are never used alone: always icon + text (Draft = muted, Pending = warning, Rejected = danger, Published = success, Cancelled = muted + strikethrough title).
- Event-type badges (Competition, Seminar, Workshop, Hackathon): tinted background derived from palette colors, dark text, a distinct icon each. Every badge pair must pass the contrast test.
- The automated contrast test must check every text/background token pair in both themes (>= 4.5:1 text, >= 3:1 large text, borders and UI components). Fail the build on any miss. If a value must change, change it minimally and note it in README.
- Fonts: Inter + Noto Sans Bengali via `next/font`. Body 16px min, line-height 1.5. Spacing multiples of 4px. Radius 8px (controls) / 12px (cards).

## 5. SEED SCRIPT (`npm run seed`, idempotent)
- Refuses to run when NODE_ENV=production unless ALLOW_DEMO_SEED=true. Demo users have isDemo=true.
- Universities: DU, DIU, BUET, NSU, BRACU, SUST. Departments: CSE, EEE, BBA, English, Law, Pharmacy.
- Accounts (passwords from env, hashed; sessions created only via normal login): student1 (DIU, CSE, Bachelor's), student2 (DU, CSE, Master's), student3 (NSU, BBA, Bachelor's), organizer1, admin1. Document all in README "Demo Accounts".
- Events (at least 18, realistic BDT amounts, full fields, valid rulebook URLs):
  - 12 PUBLISHED across at least 5 departments and 4 universities, mixing all 4 types and both modes, free and paid, some with deadline within 7 days, 2 already past.
  - 3 PENDING_APPROVAL (so the admin queue is not empty), 1 REJECTED with a clear reason, 1 DRAFT, 1 CANCELLED.
- Department messages: at least 4 threads with 12+ replies across CSE, BBA, EEE. CSE must have a cross-university conversation (DIU, DU, NSU students). Include 1 HIDDEN message with reason and 1 reported message.
- Registrations: a few for student1 so "My registrations" is not empty.

## 6. AUTOMATED VERIFICATION (`npm run verify` = lint + typecheck + tests + npm audit + checklist)
- RBAC matrix per role for every endpoint (401/403). IDOR: organizer cannot edit or submit another organizer's event.
- Workflow: valid transitions pass, invalid ones fail. Reject without reason fails. Organizer cannot self-approve. PENDING events are invisible to public queries.
- Event constraints: OFFLINE without venue, ONLINE without link, negative fee, bad dates, duplicate registration, and capacity overflow under concurrent requests are all rejected.
- Profile: signup cannot set role. Event filters by university and department return the right rows.
- Hub: student cannot post in another department. Hidden message body is not returned to students. Duplicate report is rejected. Admin hide requires reason.
- Sessions: after logout the old cookie gets 401. Rate limit: the 6th login attempt gets 429. XSS: `<script>` in event title or message renders as text.
- Upload: a fake PDF (wrong magic bytes) is rejected, an oversized file is rejected.
- Seed test: all 5 accounts log in, and every view renders its seeded data.
- Final printed checklist with PASS/FAIL per item.

## 7. DELIVERABLES
Working app, migrations (including the CHECK-constraint SQL), seed script, tests, README (setup, env variables, demo accounts, architecture, security decisions, adapters, deployment with a live URL, and an honest list of complete vs incomplete features).