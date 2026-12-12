-- MY ITTC: receipt templates (versioned) and Tracker import batches.

-- ---------------------------------------------------------------------------
-- Receipt templates. Every save is a new version and versions never change, so an
-- old receipt can always be drawn again exactly as it was issued.
-- ---------------------------------------------------------------------------
create table public.receipt_templates (
  id uuid primary key default gen_random_uuid(),
  name text not null unique check (btrim(name) <> ''),
  campus_id uuid references public.campuses (id), -- null: every campus
  course_id uuid references public.courses (id), -- null: every course
  paper text not null default 'a5' check (paper in ('a4', 'a5', 'thermal80')),
  is_default boolean not null default false,
  active boolean not null default true,
  created_at timestamptz not null default now(),
  created_by uuid default auth.uid()
);

create trigger receipt_templates_created_by
  before insert or update on public.receipt_templates
  for each row execute function public.stamp_created_by();

create unique index receipt_templates_one_default on public.receipt_templates (is_default) where is_default;

create table public.receipt_template_versions (
  id uuid primary key default gen_random_uuid(),
  template_id uuid not null references public.receipt_templates (id),
  version integer not null check (version >= 1),
  config jsonb not null check (jsonb_typeof(config) = 'object'),
  created_at timestamptz not null default now(),
  created_by uuid default auth.uid(),
  unique (template_id, version)
);

create trigger receipt_template_versions_created_by
  before insert or update on public.receipt_template_versions
  for each row execute function public.stamp_created_by();

create trigger receipt_template_versions_no_change
  before update or delete on public.receipt_template_versions
  for each row execute function public.forbid_change();

alter table public.receipts
  add constraint receipts_template_version_id_fkey
  foreign key (template_version_id) references public.receipt_template_versions (id);

create trigger receipt_templates_audit
  after insert or update or delete on public.receipt_templates
  for each row execute function public.audit_trigger();

-- ---------------------------------------------------------------------------
-- Imports from ITTC Tracker. Each upload is one batch; its rows keep what each student
-- looked like before, so a whole batch can be undone.
-- ---------------------------------------------------------------------------
create table public.import_batches (
  id uuid primary key default gen_random_uuid(),
  file_name text not null check (btrim(file_name) <> ''),
  source text not null default 'tracker' check (source in ('tracker', 'other')),
  status text not null default 'applied' check (status in ('applied', 'undone')),
  counts jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  created_by uuid default auth.uid(),
  undone_at timestamptz,
  undone_by uuid,
  check ((status = 'undone') = (undone_at is not null))
);

create trigger import_batches_created_by
  before insert or update on public.import_batches
  for each row execute function public.stamp_created_by();

create table public.import_rows (
  id bigint generated always as identity primary key,
  batch_id uuid not null references public.import_batches (id),
  row_no integer not null check (row_no >= 1),
  student_id uuid references public.students (id),
  action text not null check (action in ('created', 'updated', 'unchanged', 'skipped')),
  before_data jsonb,
  after_data jsonb,
  problem text,
  unique (batch_id, row_no)
);

create index import_rows_student_idx on public.import_rows (student_id);

alter table public.students
  add constraint students_import_batch_id_fkey foreign key (import_batch_id) references public.import_batches (id);
alter table public.receipts
  add constraint receipts_import_batch_id_fkey foreign key (import_batch_id) references public.import_batches (id);
alter table public.ledger_entries
  add constraint ledger_entries_import_batch_id_fkey foreign key (import_batch_id) references public.import_batches (id);

create trigger import_batches_audit
  after insert or update on public.import_batches
  for each row execute function public.audit_trigger();
