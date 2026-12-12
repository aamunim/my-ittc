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
  `receipts` or `approvals`. Each RPC locks the student first, so two counters can never take
  the same due twice; `record_payment` with the same `p_client_request_id` twice returns the
  first receipt.
- **Maker-checker.** Discounts above `app_settings.discount_approval_threshold` (৳2,000), every
  refund, every receipt cancellation, and charge reversals above the threshold wait in
  `approvals` for a second person (accounts or super admin). Nobody approves their own request.
  On approval the action is checked again against the ledger as it is then.
- **Staff need 2FA.** While `app_settings.require_staff_mfa` is on, a staff member has their
  role only on an `aal2` session.
- **Students** sign in with phone OTP and see only the students whose `phone` or
  `guardian_phone` is their verified phone. They never see approvals, fee plans or the audit log.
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
`receipt_not_found`, `receipt_already_cancelled`, `receipt_has_refunds`,
`receipt_not_refundable`, `entry_not_found`, `entry_not_reversible`, `entry_already_reversed`,
`charge_already_settled`, `approval_not_found`, `approval_not_pending`,
`cannot_approve_own_request`, `decision_required`.

## Running the tests

The tests build a fresh database from the migrations on a plain Postgres (15 or newer), with a
small stand-in for Supabase's `auth` schema and roles (`tests/supabase_shim.sql`), then run
`tests/01_fees.sql`:

```sh
# with PGHOST / PGUSER / PGPASSWORD pointing at a server where you may create databases
supabase/tests/run.sh
```

CI runs the same script on every push and pull request (`.github/workflows/database.yml`).

## Applying to the Supabase project

With the Supabase CLI linked to the project: `supabase db push`. Never apply
`tests/supabase_shim.sql` to a real project.

The first super admin is added once by hand, in the SQL editor, after they have signed up:

```sql
insert into public.staff (user_id, full_name, role)
values ('<their auth user id>', '<name>', 'super_admin');
```

They then set up 2FA in the admin panel before they can do anything.

## Adding a migration

- Name it `supabase/migrations/YYYYMMDDHHMMSS_name.sql`. Never edit one that has been applied.
- Functions: `set search_path = ''` and schema-qualified names.
- New tables: enable row level security, and grant only what is needed. The access migration
  removed Supabase's default grants to `anon` and `authenticated`, so nothing is reachable
  until a migration grants it.
- Add tests to `tests/` for anything that touches money or access.
