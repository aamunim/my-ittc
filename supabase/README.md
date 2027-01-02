# MY ITTC database (Supabase)

MY ITTC has its own Supabase project, separate from ITTC Tracker. This folder holds its
migrations and the tests that check them.

## What is in it

| Migration | Contents |
|---|---|
| `20261212180000_foundation` | Types, helpers, campuses, settings, staff roles, audit log |
| `20261212180100_students` | Courses, academic sessions, batches, students |
| `20261212180200_fees` | Fee heads, fee plans, student installments, receipts, the ledger, approvals, balance views |
| `20261212180300_fee_functions` | The RPCs that move money (payments, discounts, refunds, cancellations, reversals, approvals) and the public receipt check |
| `20261212180400_templates_import` | Versioned receipt templates, Tracker import batches |
| `20261212180500_access` | Row level security and grants |
| `20261213090000_staff_dashboard` | `staff_dashboard()` and `staff_batch_dues()`: the admin panel's dashboard numbers (today's and this month's collection, dues, overdue, pending approvals; dues per batch), for any staff role |
| `20261213120000_fee_setup` | Fee set-up for the admin panel: `save_fee_plan()` (create or edit a plan with its installments in one go), `assign_fee_plan_batch()` (a plan for every active student of a batch, one request, skipping anyone who already has it), the `fee_plan_summary` view (totals and how many students have each plan), a fee head's code can no longer change, and plans are written only through `save_fee_plan` (staff keep switching a plan on or off) |
| `20261216090000_import_students` | `import_students()`: students from Tracker in one go, all or nothing. Finds students by ID (case ignored), creates new ones, fills in only the cells given for known ones, puts each student's old balance on a "পূর্বের হিসাব" installment (fee head `OPENING`, due on the import day) once per student, and logs every row (skipped ones with their problem) in `import_rows`. Super admin and accounts |
| `20261216120000_reports` | `report_collection(from, to)` (money received by method, by staff member with the cash each should hold, by day, and every receipt) and `report_dues(course, batch, overdue_only)` (who owes, most overdue first, with totals). Counted exactly as `staff_dashboard()`. Also fixes `staff_batch_dues()`, which counted a student with nothing overdue as wholly overdue |
| `20261216150000_institution` | The institute's name (Bangla, English), address, phone, website, logo and receipt footer on `app_settings` (super admin edits them on the Settings page), and `institution_profile()`, which anyone, signed in or not, may call: receipts and the public receipt check show it |
| `20261217090000_online_payments` | Online payments through SSLCommerz. `pay_links` (one link per student, sent by staff; `staff_pay_link(student, renew)`, cashier and up) and `online_payments` (every attempt). Public: `pay_link_info(token)` (masked name, what is owed) and `pay_link_result(token, tran_id)`. Service role only, for the edge functions: `online_payment_start()` and `online_payment_finish()`, which issues the receipt once (method online), after the edge function has checked the payment with SSLCommerz. Money that is no longer owed when it arrives stays as an advance |
| `20261217120000_gateway_settings` | SSLCommerz settings from the panel: `save_gateway_settings()` and `gateway_settings_status()` (super admin; the store ID and password go to Supabase Vault and are never read back), `gateway_config()` for the edge functions only, and the on/off switch (`online_payment_enabled`), which stops new payments only |
| `20261217150000_audit_entries` | `audit_entries`: the audit log for the panel's audit page, without the logo (only `logo_changed`). Read with the caller's rights, so super admin and accounts only, as `audit_log` |
| `20261218090000_late_fees` | Late fees: `apply_late_fees()` (service role; pg_cron runs it every night at 01:00 Dhaka) charges `late_fee_amount` (fee head `LATE_FEE`) once on each installment still owing `late_fee_grace_days` after its due date. Only active students, only installments due on or after the day late fees were switched on (`late_fee_since`, set by a trigger), never on an old-balance-only installment, never twice even after a waiver. `late_fee_charges` records each one |
| `20261218120000_receipt_designer` | Receipt designer: `save_receipt_template()` (super admin, accounts) saves a template's settings (paper A4/A5/80 mm thermal, title, colour, which parts show) as a new numbered version; the first template becomes the default, and one active template may be tied to each course. A trigger stamps every new receipt with the version in force (the course's template, else the default), so a later edit never changes an old receipt. Receipts saved before this keep the built-in design |
| `20261219090000_student_photos` | Student photos: private Storage bucket `student-photos` (JPEG only, at most 200 KB). Files live at `<student id>/<uuid>.jpg` and `students.photo_path` must point inside the student's own folder. Staff, and the student themselves, can read; super admins and accounts add and remove |
| `20261219120000_id_cards` | ID card design: a single-row `id_card_design` table (`config` jsonb holds the choices; `signature` is a small image data: URL). Staff read it; super admins and accounts change it. Changes are audited. `audit_entries` now leaves out the signature image too, adding a `signature_changed` flag |
| `20261219150000_gateway_charge` | Gateway charge paid by the student: `app_settings.gateway_charge_percent` (0–5). With `gateway_charge_payer = 'student'`, `online_payment_start` adds `charge = ceil(amount × p / (100 − p))` (kept in `online_payments.charge`) and returns `total`, which pay-start sends to SSLCommerz. `online_payment_finish` checks the total, but the receipt and ledger record only the amount; the receipt's note mentions the charge |
| `20261219160000_blood_group` | `students.blood_group` (optional; one of the eight groups). Shown on the student page and, if the design says so, on ID cards |
| `20261220090000_daily_collections` | `staff_daily_collections(days)`: money in per Dhaka day for the last N days (online part too), for the dashboard chart and the sidebar till |
| `20261221090000_cash_closings` | Day-end cash count: `cash_closings` (one per person per Dhaka day, replaced if closed again; audited), `my_cash_today()` and `close_cash(opening, notes, note)`. Accounts and super admin see everyone's |
| `20261222090000_student_list` | `student_list` view: each student with balance, fee, paid and an overdue flag, so the students page can filter and sort on money across pages |
| `20261223090000_bulk_students` | Bulk edits for students picked on the students page (up to 500, all or nothing, request id, skipped students listed): `bulk_set_batch`, `bulk_set_status`, `bulk_add_charge`, `bulk_assign_fee_plan` |
| `20261224090000_staff_security_log` | `log_staff_security`: an audit line (action `SECURITY` on the staff row) when a super admin sets a staff member's password, sends a reset link or email, or resets their 2FA from the staff page |
| `20261225090000_approval_followups` | Approvals: approve a discount or refund for less (`approved_amount`), questions to the requester and their answers (`approval_messages`, `ask_approval`, `answer_approval`, `question_open`); `decide_approval` gains `p_amount` |
| `20261226090000_fee_overview` | Read-only views for the fee set-up overview: `fee_plan_stats` (per plan: students, billed, paid, balance, overdue), `fee_head_usage` (per head: switched-on plans using it, total charged) and `fee_plan_gaps` (active students with no plan, or a plan of another course) |
| `20261227090000_fee_plan_drafts_versions` | Fee plan drafts and versions: `fee_plans.activated_at` (null = a draft never switched on; switched-off plans cannot be assigned), table `fee_plan_versions` (a copy of the plan at every save, never changed), and `save_fee_plan(..., p_draft)` wrapping the old save (renamed `_save_fee_plan`, not callable) to save new plans as drafts and record versions; existing plans become version 1 |
| `20261228090000_fee_heads_assign` | `fee_heads.default_amount` (filled in on the charge forms), `reorder_fee_heads()` (the heads' order as one list; OPENING stays first) and the `student_fee_plans` view (which plans each student has, for the fee set-up's assign tab, which gives plans through `bulk_assign_fee_plan`) |
| `20261229090000_discount_rules` | `discount_rules` (named discounts: a percent or fixed amount, on one head or all, optionally always sent for approval), `discount_rule_uses`, the `discount_rule_stats` view and `give_rule_discount()` (a discount under a rule, through `give_discount` or straight to approval) |
| `20261230090000_late_fee_module` | Late fees in the fee set-up: an optional second step (`late_fee_tier2_amount`, `late_fee_tier2_days`; `late_fee_charges.tier`), `late_fee_exemptions` (a student, plan, course or discount rule), `late_fee_preview()` (tonight's run, same rules as `apply_late_fees()` through `_late_fee_candidates`), the `late_fee_recent` view, and `bulk_give_rule_discount()` (a discount rule for the students just given a plan) |
| `20261231090000_plan_update` | Bringing students already on a plan up to its latest version: `plan_updates`, `student_plan_versions`, `ledger_entries.plan_update_id` (not counted as a direct reduction), `plan_update_preview()` and `apply_plan_update()` (by installment position; only future installments, untouched ones unless mode `partial`; dates only where the plan's date changed) |
| `20270101090000_scanner` | What the 2D scanner reads: `student_cards` (random QR token per ID card, one live card per student, serial numbers; `ensure_student_cards()` on print, `revoke_student_card()`), public `verify_card()` for `/c/<token>`, `receipt_paper_checks` with `check_receipt_paper()` / `uncheck_receipt_paper()` for the day-end office-copy check, and `cash_closings.papers_total` / `papers_checked` filled by `close_cash()` |
| `20270102090000_report_insights` | `report_insights(from, to)` for the reports page: the period just before (for comparison), by course (fee, paid, owed, overdue, collected in range), overdue money by age (≤30, 31–60, 60+ days), discounts written and their rules, refunds and cancellations, and per staff member receipts, cancellations, paper checks and cash-closing days |
| `20270103090000_course_overview` | `course_overview()` for the courses page: one row per course and batch with students (all and active), fee, paid, owed, overdue (capped at what is owed) and money collected this month, leaving out archived students |
| `20270104090000_bank_deposits` | Bank deposits and the office cash book: `bank_accounts` (super admin and accounts keep the list; never deleted, only switched off), `bank_deposits` (one row per slip, written only through `record_bank_deposit()` (cashier and up, request id, up to 31 days back); never changed or deleted, only cancelled with a reason through `cancel_bank_deposit()` by accounts or super admin, not one's own unless super admin), `cash_book(from, to)` (per Dhaka day: cash taken, cash refunded, deposited, cash in hand at day end; and the cash in hand now) and `set_cash_book_start()` (super admin: `app_settings.cash_book_from` and the cash in hand that morning, `cash_book_opening`) |
| `20270105090000_campuses_sessions` | Campuses and sessions from the panel: `campuses.address`, `phone`, `active` (super admin adds and edits; codes never change; the first campus cannot be switched off; a closed campus takes no new course); a student's campus now follows their course (trigger), and moving a course moves its students. `academic_sessions.is_current` (at most one; marking one unmarks the rest) and a new batch with no session gets the current one. Staff are not yet limited to a campus |
| `20270106090000_sms` | Dues SMS: provider settings in `app_settings` (`sms_*`; the API key in Vault as `sms_api_key`, written by `save_sms_settings()`, read only by `sms_config()` for the service role), `sms_messages` (one row per message: queued, sending, sent or failed; read by super admin and accounts), `queue_due_reminders()` (super admin and accounts; up to 500 students; skips archived students, nothing owed, no phone, reminded in the last 20 hours; the guardian's phone first), `queue_test_sms()`, `sms_retry()`, `sms_batch_left()`, and `sms_claim()`/`sms_mark()` for the `sms-send` edge function |
| `20270107090000_email_setup` | `app_settings.smtp_confirmed_at`/`smtp_confirmed_by` and `set_smtp_confirmed()` (super admin): the panel's checklist knows the institute's own SMTP is set in Supabase |
| `20270108090000_security` | Sign-in and session safety. `current_staff_role()` now also refuses a session older than `app_settings.max_session_hours` (12), one begun before `staff.signed_out_at` (set by `sign_out_staff()` and when access is switched off), and one locked for idleness (`staff_sessions`, kept by `staff_session_check()`; `idle_lock_cashier_min` 15, `idle_lock_other_min` 30; unlocked by `unlock_my_session()` only right after a fresh authenticator code). Step-up: requesting or approving a refund or receipt cancel, approving a reversal, changing staff roles or access, and any settings change need a code from the last five minutes (from the token's `amr`; `step_up_enabled`). `auth_events` (sign-ins, failures, lock-outs, blocked visits; written by the panel's server with the service role through `record_auth_event()`, read by super admins; `auth_lockout()`: 5 wrong passwords or codes in 15 minutes), `ip_allowlist` with `add_allowed_ip()`, `remove_allowed_ip()`, `set_ip_lock()` (cannot lock out the super admin doing it) and `ip_gate()` for the panel's proxy, `save_security_settings()`, `security_overview()` |
| `20270109090000_money_safety` | Money safety. With the IP list on, `current_staff_role()` also needs the session approved by the panel's server (`staff_sessions.ip_approved_at`, set by `approve_session()` with the service role, which checks the address against the list again; `staff_session_check()` returns `ip_ok`), so a session signed in straight against Supabase from elsewhere gets no data. Approving the refund or cancel of a receipt one took oneself is refused (`cannot_approve_own_receipt`); `daily_refund_approve_limit` and `daily_cancel_approve_limit` cap what one non-super-admin approves in a Dhaka day (`daily_limit`); set with `large_discount_alert` and office hours (`office_start`, `office_end`) by `save_money_limits()`. `suspicious_activity()` (super admin, accounts): the last seven days' counter receipts outside office hours, more than three cancel requests by one person in an hour, discounts above the alert, a failed nightly check. `integrity_checks` and `run_integrity_check()` (nightly at 02:00 Dhaka with pg_cron; `check_integrity_now()` for super admins, once a minute): receipts against their ledger rows, reversals against their originals, last week's day-end cash counts, and that the triggers guarding the books are on. If the IP list ever locks everyone out (for example the service role key was removed), run `update public.app_settings set ip_lock_enabled = false;` in the Supabase SQL editor. |
| `20270110090000_super_admin_cancel` | `cancel_receipt_now()`: a super admin cancels a receipt at once, without a second person's approval (reason required, fresh authenticator code, not a receipt they took themselves). Waiting cancel and refund requests on that receipt are closed. Accounts still ask for approval. |
| `20270111090000_receipt_series` | Receipt number series. `receipt_series` (one open at a time; closed ones are kept, never deleted) with `receipt_series_counters`; `next_receipt_no()` takes the next number of the open series (`PREFIX-YEAR-000123` when it restarts each year, else `PREFIX-50001`, or bare numbers without a prefix), and the `receipts_number` trigger records each receipt's `series_id`, `serial_year` and `serial_no` (a receipt can only have a number given this way). `start_receipt_series()` (super admin, fresh code, a reason) starts a new series; its start must be above every number of the same shape already given (`series_start_too_low`). The old prefix and counters became closed series; `app_settings.receipt_prefix` is no longer changed. `receipt_series_overview()` and `receipt_gaps()` feed the register; the nightly check also reports missing numbers (`gaps`). `reissue_receipt()` corrects a wrong payment receipt: a super admin cancels and reissues in one step, or anyone who takes payments reissues one already cancelled; the new receipt's `replaces_id` points to the wrong one. |
| `20270112090000_receipt_design` | Receipt designs may use paper `a4l` (A4 landscape, office and student copies side by side); `save_receipt_template()` accepts it. `receipt_prints` logs each print of a receipt (append-only); `log_receipt_print()` (any staff) adds one, skipping a repeat by the same person within 5 seconds, and returns the count, so the first print is the original and later ones are marked as duplicates. |
| `20270113090000_moneybag` | Moneybag as a second online gateway. `app_settings.online_gateway` (`sslcommerz` or `moneybag`) chooses which takes new payments, `moneybag_live` its mode. `save_payment_gateway()` (super admin) saves the choice and both gateways' settings; the Moneybag API key and webhook secret go to Vault and are never read back (`gateway_settings_status()` shows the key's last characters). `gateway_config()` now gives the edge functions both gateways' settings. `online_payments` keeps its `gateway`, Moneybag's `gateway_session_id` and `gateway_txn_id` (`online_payment_opened()`, `online_payment_seen()`, `online_payment_gateway_ids()`: service role only). `online_payment_start()` records the gateway and enforces Moneybag's 10 to 5,00,000 taka; `online_payment_finish()` names the gateway on the receipt. `online_payment_recheck_allowed()` lets cashier and up ask Moneybag again. |
| `20270114090000_app_api` | The student app's API, part one: signing in. `app_otp_requests` (service only) counts code asks, SMS and tries. `app_otp_check()`, `app_otp_verify_check()` and `app_otp_sms_allowed()` (service role) give codes only to numbers on file, and not too often. `app_me()` returns the signed-in person's students (self or as guardian, from `my_student_ids()`). `app_config()` returns the oldest app version still served (`app_settings.app_min_version`) and which modules are on. |
| `20270115090000_app_fees` | The student app's API, part two: fees and payments. `app_fees()`, `app_receipts()`, `app_payments()` and `app_payment()` show a student's money only to the student or their guardian (`_app_student()`: not_found for anyone else). `app_pay_token()` gives app-api the student's pay link token (made if missing). `online_payment_start()` takes `p_source` ('link' or 'app'); `pay_link_result()` returns it, so the pay page can offer the way back into the app. |
| `20270116090000_app_students_only` | The student app is for students only. `_phone_known()` and `my_student_ids()` match a student's own `phone`, no longer `guardian_phone`: a guardian's number gets no sign-in code and sees no student. `app_me()` drops `relation`. |
| `20270117090000_app_password_login` | Roll number and password sign-in for the app. `app_settings.app_password_login` (off by default) and `app_otp_with_password` (the SMS code as a second way while it is on). `app_student_logins` (service only) links a student to the Supabase Auth user that holds their password, with `must_change`, the wrong-try count and the lock. `app_password_begin()` / `app_password_result()` (service role) guard each try: 30 failed an hour per IP, five wrong in a row lock the roll number for 15 minutes. `app_login_state()` for the signed-in student; `app_password_changed()` (service role) once `app-api` has set their own password. `my_student_ids()` now also follows the link, and each way in counts only while it is switched on; `app_config()` returns `login`. |
| `20270118090000_app_login_panel` | The panel's side of the app's password sign-in. `staff_app_login()` (any staff) shows one student's state; `staff_app_login_target()` and `staff_app_login_saved()` (super admin, accounts) let the panel's server link the Auth account it made or updated with the service key: only a `@students.invalid` account that is no staff member's and no other student's. Setting a password ends the account's sessions (`auth.sessions`) and links first, so a half-done reset still asks for a new password; a student whose Auth account was deleted gets a new one. `staff_app_login_enable()` and `staff_app_login_unlock()` stop a sign-in or open a lock. `staff_batch_app_logins()` lists a batch; `app_login_overview()` counts for the settings page. Every change is in `audit_log` as action `APP_LOGIN` on the student, never with the password. |
| `20270201090000_online_payment_checks` | Online payments the office has to look at. `online_payment_mismatch()` (service role) keeps on the attempt what came in when the amount or currency is not the one asked for (`mismatch_*`; no receipt is made); `resolve_online_mismatch()` (super admin, accounts) closes it with a note. `online_payment_recheck_gateway()` lets staff who take payments ask SSLCommerz again. `online_payments_overview()` gives the totals of the panel's Online payments page. |
| `20270202090000_app_update_ip_website` | `app_settings.app_min_version` can be set from the panel (super admin; below 100000). `ip_lock_website` (off by default, `set_ip_lock_website()`, super admin): with the IP list on, `staff_session_check()` answers `ip_blocked` to the website's Staff only from an address that is not on the list. |
| `20270204090000_eps` | EPS as a third online gateway (`online_gateway` = `eps`, `eps_live`). `save_eps_settings()` (super admin) keeps its five details in Vault; `gateway_config()` gives them to the edge functions. Each EPS attempt gets a 20-digit number. `online_payment_checks_due()` (service role) names the open attempts to ask EPS about when the student is back, `pay_link_info()` says when there are some (`unconfirmed`), and `gateway_test_allowed()` guards the panel's connection test. |
| `20270206090000_staff_attendance` | Staff attendance from the face terminal, for the principal alone. `attendance_punches` keeps what the device sent (never a picture) and is never changed; `attendance_marks` holds the principal's corrections beside it, the latest counts. `attendance_hours` is by day, so new office time leaves the past alone. No table can be read directly: `attendance_*()` answer only the one person in `attendance_viewers`, not even a super admin. The panel makes that sign-in and the device's address (`staff_attendance_*()`, super admin with a fresh code). |
| `20270210090000_attendance_staff` | A sign-in of their own for the staff (`attendance_staff`: mobile number and a password), given and taken by the principal in the app; `app-api` makes the Auth account, `attendance_sign_in_saved()` links it. `attendance_my_*()` find the person by who is signed in (`_attendance_mine()`), so nobody can ask about another. `attendance_leave_asks`: leave asked for; it counts only once the principal allows it (`attendance_answer_leave()`). |
| `20270211090000_attendance_tasks` | Tasks the principal gives (`attendance_tasks`, a row for each person; `attendance_task_things`, `attendance_task_photos`). They tick, add photos and a comment, and send; the principal approves or sends back. A weekly one is made again by `_attendance_tasks_next()` when somebody looks. The bucket `task-photos` is private and has no policies: `app-api` reads and writes it after asking `attendance_photo()` or `attendance_my_photo()`. |
| `20270218090000_lms_trainees` | `lms_trainees()`: what the website's LMS holds of each student (roll, name, status, batch, overdue instalments) and the names of all batches, for active staff. The one thing a website session can read while the IP list is on, as the panel's server never approves it; with `ip_lock_website` its address must be listed. Null when the session does not count. |
| `20270219090000_attendance_look` | For the app's pictures: `attendance_month()` has each person's month as a line of letters, `attendance_day()` says when somebody who has not come usually does, `attendance_my_day()` has one's own times of today. |
| `20270220090000_sms_retry` | `sms_retry()` no longer sends a dues reminder that is out of date (the student has something new in the ledger, is archived or was reminded meanwhile, or the message is over two days old): it stays failed and says so, and the office writes a new one. `attendance_day()` works out when somebody usually comes from working days only |
| `20270304090000_app_hide_fees` | `app_settings.app_hide_fees` (super admin; on from the start): `app_fees()` and `app_statement()` say so as `hide_fees`, and `app-api` leaves the totals out for an app that covers the amounts (`coverFees`, `coverStatement`). Off: everything as before. |
| `20270303090000_import_paid_before` | `import_students()` also takes `paid_before` and `paid_on` (what a student had paid before MY ITTC: one receipt `PRE-<student ID>` of the import, off the earliest instalments, with no series number and outside every day's cash and collection, once per student) and `blood_group`. A correction of such a receipt stays outside too |

## Rules the schema keeps

- **The ledger is the only record of money.** `ledger_entries` rows are never updated or
  deleted, not even by the database owner; a mistake is undone by a reversing row. Balances
  (`student_balances`, `installment_balances`) are sums of the ledger.
- **Every ledger row names an installment and a fee head**, so a receipt can be split by head
  and installment balances always add up to the student's balance.
- **Receipts never change** after they are issued. Only the PDF path, its template version and
  a cancellation can be filled in later, once each. Receipt numbers are `PREFIX-YEAR-000001`,
  a new series each year (Asia/Dhaka).
- **Money moves only through RPCs.** Apps get no insert, update or delete on `ledger_entries`,
  `receipts` or `approvals`. Each RPC locks the student before it touches their money (an
  approval is locked before its student), so two counters can never take the same due twice; `record_payment` with the same `p_client_request_id` twice returns the
  first receipt (and says whether it has been cancelled since). Every other RPC that changes
  money or asks for approval takes an optional `p_client_request_id` too: send a fresh uuid per
  action and the same one on a retry, and the action happens once. Part payments are always
  allowed at the counter; online a student pays whole instalments or all dues, unless the office has
  allowed them another amount (`other_amounts`, `set_other_amount`; `app_settings.partial_payment_enabled`
  is no longer read).
- **Receipts outside the fee account.** `receipts.purpose` is `fee`, `service` or `old_due`, all in the
  same number series and the same day's cash. Only `fee` has ledger entries; the other two keep their
  lines in `receipt_items` and never move a student's dues. `take_service_payment` takes money for
  `services` (below the set price only on a `service_price` approval, usable once within 7 days, or by a
  super admin who notes why). Somebody who left before MY ITTC is a `students` row with `former` set and
  always archived (`save_former_student`, corrected with `correct_former_student`), their old dues are in `former_students` (`set_former_due`,
  `take_old_due`).
- **Nobody can end up overpaid.** Every step that lowers what a line owes (payment, discount,
  charge reversal, undoing a refund) is checked against what that line still owes.
- **Maker-checker.** Discounts and charge reversals wait in `approvals` for a second person
  (accounts or super admin) once they, together with what was already lowered for that student
  in the last 30 days without approval, pass `app_settings.discount_approval_threshold` (৳2,000), so a
  big discount cannot be split into small ones. Every refund and every receipt cancellation
  waits too. Nobody approves their own request. On approval the action is checked again against
  the ledger as it is then.
- **Staff need 2FA.** While `app_settings.require_staff_mfa` is on, a staff member has their
  role only on an `aal2` session.
- **Students** sign in with phone OTP and see only the students whose own `phone` is their
  phone (the app is for students; a guardian's phone sees nothing). The phone is read from `auth.users` (never from the token)
  and counts only once `phone_confirmed_at` is set; deleted, banned and anonymous users see
  nothing. They never see approvals, fee plans, staff or the audit log. Someone who signs up
  without being a student (or staff) sees nothing at all, not even course names.
- **Anyone** (no sign-in) can call `verify_receipt(token)` with the token from a receipt's QR;
  it shows the receipt number, amount, date, whether it was cancelled or refunded, and the
  student's first name with initials.

## Roles

| Role | Can |
|---|---|
| `super_admin` | Everything below, plus staff and settings (never their own staff row) |
| `accounts` | Students, courses, fee plans, charges, discounts, refund and cancel requests, approving others' requests, audit log |
| `cashier` | Take payments at the counter (`record_payment`) |
| `viewer` | Read only |

## Errors

RPCs raise a stable snake_case code as the error message, with numbers in `DETAIL`, so the
apps can show them in Bangla: `permission denied`, `invalid_amount`, `invalid_method`,
`reason_required`, `label_required`, `due_date_required`, `student_not_found`,
`student_archived`, `amount_exceeds_due`, `amount_exceeds_refundable`, `installment_not_due`,
`installment_not_found`, `request_id_reused`, `fee_plan_not_found`, `fee_plan_inactive`,
`fee_plan_course_mismatch`, `fee_plan_already_assigned`, `fee_plan_empty`, `fee_head_not_found`,
`fee_head_inactive`, `fee_head_repeated`, `fee_head_code_fixed`, `fee_plan_in_use`,
`fee_plan_installment_empty`, `fee_plan_name_taken`, `too_many_installments`, `invalid_due_offset`,
`invalid_due_on`, `name_required`,
`course_not_found`,
`receipt_not_found`, `receipt_already_cancelled`, `receipt_has_refunds`,
`receipt_not_refundable`, `refund_already_repaid`, `batch_not_found`, `entry_not_found`, `entry_not_reversible`, `entry_already_reversed`,
`charge_already_settled`, `approval_not_found`, `approval_not_pending`,
`cannot_approve_own_request`, `decision_required`.

## Running the tests

The tests build a fresh database from the migrations on a plain Postgres (15 or newer), with a
small stand-in for Supabase's `auth` schema and roles (`tests/supabase_shim.sql`), then run
every `tests/NN_*.sql` in order:

```sh
# with PGHOST / PGUSER / PGPASSWORD pointing at a server where you may create databases
supabase/tests/run.sh
```

CI runs the same script on every push and pull request (`.github/workflows/database.yml`), and
before every deploy.

## Known trade-offs

- Undoing a mistaken charge or discount also counts toward the 30-day approval total, so after
  a big correction small discounts for that student need approval for a while. Safe on purpose.
- A cashier can record a bank or bKash payment with any reference; office payments need the
  daily reconciliation (planned) to catch mistakes.
- Charges are in accounts' hands (plans, `add_charge`); charging less is not under maker-checker.
- A refund makes the amount due again. Closing a dropped-out student's account also needs a
  charge reversal or discount.
- Students can read their own ledger and receipts in full, including discount reasons and staff
  ids; the student app should show only what it needs.

## Supabase project settings this relies on

- **Auth → Phone:** "Confirm phone" on (SMS OTP). Students sign in by OTP only.
- **Anonymous sign-ins:** off.
- Never create users with an unconfirmed phone through the admin API.
- **Staff 2FA is set up in person:** a super admin adds someone to `staff` only after watching
  them enroll their own authenticator, so nobody else can enroll a factor on their account first.
  Staff changes are in the audit log; review new staff rows.
- `staff.campus_id` is not enforced yet (there is one campus). Enforce it before adding a second.
- Filling a receipt's `pdf_path` and `template_version_id` needs the service role (server side
  only); nobody else may update receipts.

## Online payments (SSLCommerz, Moneybag, EPS)

Two Edge Functions in `functions/` (deployed by the **Deploy database** workflow; `config.toml` turns off their JWT check, because the pay page and SSLCommerz call them without one):

- `pay-start`: the panel's pay page (`/pay/<token>`) asks it to open a payment. It calls `online_payment_start()` and SSLCommerz's session API, and returns the gateway page.
- `sslcommerz-callback`: SSLCommerz's IPN and the student's return from the gateway. A payment counts only after SSLCommerz's validation API confirms the `val_id` for that `tran_id`. Then `online_payment_finish()` issues the receipt (once) and the student is sent back to the pay page.

- The panel's **Online payments** page lists every attempt. Staff (cashier and up) can check an unconfirmed one with its gateway again. For SSLCommerz, `sslcommerz-callback` asks the transaction query API (`merchantTransIDvalidationAPI.php`) for every try under the `tran_id`, and each paid one still goes through the validation API. The function checks the staff token itself (`online_payment_recheck_gateway()`). In live mode SSLCommerz may answer the query only to registered IP addresses; if every check says it could not be reached, ask SSLCommerz about that.
- Money of another amount or currency makes no receipt. It is kept on the attempt, shown on the dashboard and that page, and closed by the office with a note.

Settings: a super admin enters the store ID and password, chooses sandbox or live, and switches payments on, on the panel's **Settings** page. Nothing needs to be set in Supabase.
- The store ID and password are kept encrypted in **Supabase Vault**.
- `save_gateway_settings()` writes them; nothing reads them back except `gateway_config()`, which only the service role (the edge functions) may call.
- The panel shows only whether they are set and the store ID's last characters.
- The panel's address (where students come back to) is saved with them, taken from the panel's `PUBLIC_SITE_URL`.

Switched off, no new payment starts, but payments already made are still confirmed. Test with a sandbox store first (developer.sslcommerz.com).
In the SSLCommerz merchant panel, set the IPN URL to `https://<project-ref>.supabase.co/functions/v1/sslcommerz-callback`. Each payment also sends it, so this is a fallback.

### Moneybag

A super admin can choose **Moneybag** instead of SSLCommerz on the same Settings page. Only one gateway takes new payments; each payment remembers its gateway, so payments started on the other are still confirmed.

- `pay-start` opens a Moneybag checkout (`POST /api/v2/payments/checkout`, header `X-Merchant-API-Key`; sandbox `sandbox.api.moneybag.com.bd`, live `api.moneybag.com.bd`) with our `tran_id` as `order_id` and keeps the checkout `session_id`. Moneybag takes 10 to 5,00,000 taka per payment (`amount_too_small`, `amount_too_large`).
- `moneybag-callback` handles the student's return, Moneybag's notification (`ipn_url`) and webhooks. Each only names a transaction; the function asks `GET /api/v2/payments/verify/{transaction_id}`, and only `verified` SUCCESS for this very order counts. Then `online_payment_finish()` checks the amount and issues the receipt once.
- Webhooks: with a webhook secret saved, a request with `X-Webhook-Signature` must match (HMAC-SHA256 of `<timestamp>.<body>`, at most 5 minutes old). Set the webhook URL in the Moneybag portal to `https://<project-ref>.supabase.co/functions/v1/moneybag-callback`.
- Staff (cashier and up) can ask Moneybag again about an unconfirmed payment from the Online payments page or the student's page, optionally with a transaction ID from the Moneybag portal. The function checks the staff token itself (`online_payment_recheck_allowed()`).
- Moneybag's public API has no refunds: refunds stay manual.

Sandbox test: save the sandbox API key on Settings, choose Moneybag and sandbox, switch payments on, open a student's pay link and pay on the Moneybag sandbox page. The receipt appears on the student's page.

### EPS

A super admin can choose **EPS** (Easy Payment System) on the same page, with the merchant ID, store ID, user name, password and hash key EPS gives. The sandbox and live have different ones.

- `pay-start` signs in (`Auth/GetToken`) and opens the payment (`EPSEngine/InitializeEPS`). Every call has an `x-hash` header: HMAC-SHA512 of the user name, or of the payment's number, with the hash key's own characters, in base64. Sandbox `sandboxpgapi.eps.com.bd`; live `pgapi.eps.com.bd`, which EPS's guide does not name: confirm it with EPS before going live.
- EPS takes a number of digits only, so each EPS attempt has one, kept in `gateway_session_id` and sent as `merchantTransactionId`; our `tran_id` goes along as `CustomerOrderId`.
- `eps-callback` handles the student's return (`/<token>/<tran_id>/<ok|fail|cancel>`). It asks `EPSEngine/CheckMerchantTransactionStatus`, and only `Success` for that number counts. Then `online_payment_finish()` checks the amount and issues the receipt once.
- EPS's guide has no notification (IPN); their site describes one, not built here yet. So when a student paid and closed the page, the open attempt is asked about when they next open the pay link or the app (`online_payment_checks_due()`: the last three days, once a minute). Staff can ask from the Online payments page.
- **Test the connection** on Settings signs in with what is saved. It does not check the merchant and store ID; the first payment does.

Sandbox test: save the sandbox details on Settings, choose EPS and sandbox, press Test the connection, switch payments on, and pay from a student's pay link.

Unit tests for the shared code: `deno test supabase/functions/_shared/`.

## Student app API

The app talks only to the `app-api` edge function (routes and rules: [docs/app-api.md](../docs/app-api.md)). It holds no database address or key. Students sign in with their own phone number and a code sent by SMS. A guardian's number gets no code. `app-api` asks Supabase Auth for the code and checks it; the database is asked with the student's own token, so the existing row security decides what they see.

- `app_otp_check()` (service role) gives a code only to a number on file. Unknown numbers get the same answer, so the app does not reveal whose number is on file. Limits:
  - one code a minute and five an hour per number
  - twenty asks an hour per IP (hashed)
- `app_otp_verify_check()` allows eight code tries per number in 15 minutes. Supabase Auth sees every app user as coming from the edge function, so its own per-IP limit cannot guard one number.
- `attendance-in` takes staff attendance from the face terminal (Hikvision, **HTTP Listening**): `POST /functions/v1/attendance-in/<secret>`. The address is made on the panel's **Settings → Staff attendance**; only its hash is kept. Heartbeats, strangers' faces and pictures are not kept.
  To wake the principal's phone at once it needs the edge function secret `FIREBASE_SERVICE_ACCOUNT`: the whole JSON file from Firebase → Project settings → Service accounts → Generate new private key, pasted in Supabase → Edge Functions → Secrets. Without it nothing is sent and the app asks every 15 minutes. The message carries no name and no time.
- What the principal says in the app is written down by ElevenLabs (`_shared/voice.ts`). It needs the edge function secret `ELEVENLABS_API_KEY`, set in Supabase → Edge Functions → Secrets; without it the app says that it is not set up yet and keeps the recording. The sound and the names on the staff list that are in Bangla letters go to ElevenLabs. The staff may answer a task by voice, which goes the same way. Recordings are in the private bucket `task-voices` for 30 days, or until the task they belong to is finished. `ELEVENLABS_MODEL` (default `scribe_v2`) needs no setting.
- Tasks are made out of those words by a language model of Anthropic's (`_shared/ai.ts`, `_shared/drafts.ts`). It needs two edge function secrets, set in the same place: `ANTHROPIC_API_KEY` and `ANTHROPIC_MODEL` (the ID of the model to ask); without them the app says so and tasks are written by hand. The words, the names and posts on the staff list and the closed days go to Anthropic; phone numbers, times of coming and leave do not. What it proposes is checked and kept (`attendance_voices.drafts`); nobody gets a task before the principal gives it.
- The principal may ask about the office (`_shared/asking.ts`), with the same two secrets. Anthropic then gets the question and the records of the staff: names, posts, attendance of this month and the last, days of leave left and tasks. Not phone numbers, reasons, or which leave is sick leave. The day in short needs no secret: the app makes it, and the phone reads it.
- `auth-sms-hook` is Supabase Auth's **Send SMS hook**. It sends the code through the SMS provider set on the panel (Settings → SMS, the same as dues SMS; the provider is used even while dues SMS is switched off). It checks the hook's signature and asks `app_otp_sms_allowed()`: numbers on file only, at most six SMS an hour each. Supabase's public key can ask Auth for a code without the app, so the hook checks this again.

Students can also sign in with their roll number and a password, once the office switches it on (Settings → App). The office sets each student's first password on the panel; that makes a Supabase Auth user with a random address nobody reads (`<random>@students.invalid`; random, so nobody can ask Auth directly and skip the limits) and links it in `app_student_logins`. The password lives only in Supabase Auth, hashed. `app-api` checks it with Auth's password sign-in, after `app_password_begin()` and before `app_password_result()`:
- at most 30 failed tries an hour per IP (hashed); right ones do not count
- five wrong passwords in a row lock that roll number for 15 minutes
- a wrong roll number and a wrong password get the same answer

On the panel: Settings → Students' app has the two switches (super admin). A student's page (Card tab → App login) and a batch's page (App passwords) make the office's passwords: random, 8 characters as XXXX-XXXX, shown once for a slip and kept nowhere. The panel's server makes the Auth account with `SUPABASE_SERVICE_ROLE_KEY` and links it as the signed-in staff member (super admin or accounts).

A student signed in with the office's password sees nothing until they choose their own (`my_student_ids()` skips the link while `must_change` is set). This uses Supabase Auth's email provider, which the panel's staff sign-in already needs; nothing else in Auth changes.

Paying from the app uses the same path as the pay link. `app-api` gets the student's pay link token with the student's own token (`app_pay_token()`), then opens the attempt as the service role (`online_payment_start(..., p_source => 'app')`) at the gateway chosen on the panel (`_shared/checkout.ts`, shared with `pay-start`). The gateway's callback confirms the payment and makes the receipt, as for the link. The pay page then offers a button back into the app.

**Deploy database** sets Supabase Auth up for this by itself, after deploying the functions (`.github/scripts/auth-setup.sh`, with the `SUPABASE_ACCESS_TOKEN` the workflow already has). It changes only these Auth settings and leaves the rest alone:
- Phone sign-in on, with the codes sent by the **Send SMS hook** at `https://<project-ref>.supabase.co/functions/v1/auth-sms-hook`.
- The hook's signing secret: made once by the workflow, put in Auth and in the edge function secret `SEND_SMS_HOOK_SECRET`, and never printed. It is made again only if either is missing. To replace it, delete `SEND_SMS_HOOK_SECRET` under **Edge Functions → Secrets** and run the deploy.
- SMS code expiry of 300 seconds; the code's SMS says five minutes.
- Rate limits raised to at least: SMS sent 200 an hour (whole project); sign-ins and code checks 600, token refreshes 1800, each per 5 minutes per IP. Every app user reaches Auth from the edge function, so its per-IP limits must be high; our own limits above apply per number. A higher value set in the dashboard is kept.

The access token stays a GitHub secret. The admin panel never gets it: it can change anything in the project.

By hand, only if wanted: for testing without SMS, **Authentication → Sign In / Providers → Phone → Test phone numbers and OTPs**, e.g. a test student's number with a fixed code. Only use numbers of test students.

## Dues SMS

The `sms-send` edge function (also deployed by **Deploy database**) sends queued messages through the provider set on the panel's **Settings → SMS**. The panel calls it with the staff member's own login; it sends only a batch that person queued (`sms_batch_allowed()`), at most 50 a call, and never the same message twice. The provider's URL is a template with `{api_key}`, `{to}`, `{message}`, `{sender}`; check it against the provider's own documentation before switching SMS on.

## Clearing the test data before going live

`scripts/clear-test-data.sql` deletes every student and everything about students (fees,
payments, receipts, approvals, exams, SMS, imports, cash closings, bank deposits, the audit log and
students' sign-ins) and starts receipt numbers again; it also deletes the courses,
batches, sessions, campuses, fee plans, added fee heads and discount rules (the first campus and
the built-in fee heads stay), and keeps the settings, the staff and all of staff attendance. `tests/99_clear_test_data.sql` runs it, and fails when a new table is missing
from it. Run it
once, by hand, in the dashboard's SQL Editor, only while nothing real is in. It is one
transaction: if a step fails, nothing is deleted. Photos in the `student-photos` bucket are
not touched: delete them in **Storage**.

## Applying to the Supabase project

The **Deploy database** workflow applies new migrations to production when run by
hand (see [docs/ci-cd.md](../docs/ci-cd.md)). By hand, with Supabase
CLI v3: `supabase db push --remote=<project ref> --password <db password>` (without `--remote`
it pushes to the local database). Never apply `tests/supabase_shim.sql` to a real project.

The first super admin is added once by hand, in the SQL editor, after they have signed up:

```sql
insert into public.staff (user_id, full_name, role)
values ('<their auth user id>', '<name>', 'super_admin');
```

They then set up 2FA in the admin panel before they can do anything. The admin panel's own
Supabase settings (redirect URLs, email templates) are in [admin/README.md](../admin/README.md).

## Adding a migration

- Name it `supabase/migrations/YYYYMMDDHHMMSS_name.sql`. Never edit one that has been applied.
- Functions: `set search_path = ''` and schema-qualified names.
- New tables and functions: enable row level security, and grant only what is needed. The
  access migration removed Supabase's default grants to `anon` and `authenticated` (and
  Postgres's own EXECUTE-to-PUBLIC on new functions), so nothing is reachable until a migration
  grants it. A test lists every function the apps can call; update it when you add an RPC.
- Tables with `created_by` get the `stamp_created_by` trigger (insert and update), so it always
  names the real creator.
- The default-privilege change applies to every function the `postgres` role creates later, in
  any schema (an auth hook, say): grant each one explicitly to whoever must call it.
- Add tests to `tests/` for anything that touches money or access.
