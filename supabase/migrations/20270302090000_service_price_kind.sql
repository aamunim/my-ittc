-- MY ITTC: an approval kind for taking less than a service's set price at the counter (see the next
-- migration). On its own, because a new enum value can be used only once the transaction that adds
-- it is committed.
alter type public.approval_kind add value if not exists 'service_price';
