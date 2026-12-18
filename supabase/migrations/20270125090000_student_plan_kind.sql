-- MY ITTC: an approval kind for a student's own fee plan (see the next migration). On its own,
-- because a new enum value can be used only once the transaction that adds it is committed.
alter type public.approval_kind add value if not exists 'student_plan';
