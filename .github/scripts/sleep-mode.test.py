#!/usr/bin/env python3
"""Tests of check-additive.py and sleep-mode.sh (with a pretend gh)."""
import datetime
import os
import pathlib
import runpy
import subprocess
import tempfile

here = pathlib.Path(__file__).parent
refused = runpy.run_path(str(here / "check-additive.py"))["refused"]

ADDS = [
    "create table a (b text check (b in ('x', 'y')), c int);",
    "alter table public.a add column b int default 0, add constraint c check (b > 0);",
    "alter table a enable row level security;",
    "insert into a values ('; drop table a') on conflict do nothing;",
    "create or replace function f() returns void language sql as $x$ delete from a $x$;",
    "drop policy if exists p on a; create policy p on a using (true);",
    "drop trigger t on a; create constraint trigger t after insert on a for each row execute function f();",
    "-- delete from a;\n/* drop table a; */ create index i on a (b);",
]
WAITS = [
    "delete from a;",
    "-- x\ntruncate a;",
    "update a set b = 1;",
    "do $$ begin delete from a; end $$;",
    "select f();",
    "with x as (delete from a returning 1) select 1;",
    "drop table a;",
    "drop view v;",
    "drop policy p on a; create policy p2 on a using (true);",
    "drop function f() cascade; create function f() returns int language sql as $$ select 1 $$;",
    "create table a (b text default '--'); drop table z;",
    "create table a as select f();",
    "alter table a add column b int, drop column c;",
    "alter table a alter column b type int;",
    "alter table a rename to b;",
    "alter table a disable trigger t;",
    "insert into a select 1 on conflict (b) do update set b = 1;",
    "/* a /* b */ drop table a; */",
    r"comment on table a is E'\'; drop table a; --';",
]


def waits(sql):
    try:
        return bool(list(refused(sql)))
    except ValueError:
        return True


for sql in ADDS:
    assert not waits(sql), f"should pass: {sql}"
for sql in WAITS:
    assert waits(sql), f"should wait: {sql}"


def ago(**time):
    return (datetime.datetime.now(datetime.timezone.utc) - datetime.timedelta(**time)).strftime("%Y-%m-%dT%H:%M:%SZ")


SWITCH = [
    (f"Sleep mode ON, 8 hours|success|{ago(hours=7)}|owner", True),
    (f"Sleep mode ON, 8 hours|success|{ago(hours=8, minutes=1)}|owner", False),
    (f"Sleep mode ON, 8 hours|running|{ago(minutes=1)}|owner", False),
    (f"Sleep mode ON, 8 hours|failure|{ago(minutes=1)}|owner", False),
    (f"Sleep mode ON, 8 hours|success|{ago(minutes=1)}|other", False),
    (f"Sleep mode OFF|running|{ago(minutes=1)}|owner", False),
    ("", False),
    (None, False),
]
with tempfile.TemporaryDirectory() as tmp:
    gh = pathlib.Path(tmp, "gh")
    for answer, on in SWITCH:
        gh.write_text("#!/bin/sh\nexit 1\n" if answer is None else f"#!/bin/sh\necho '{answer}'\n")
        gh.chmod(0o755)
        run = subprocess.run(["bash", here / "sleep-mode.sh", "owner/repo"], capture_output=True, text=True,
                             env={**os.environ, "PATH": f"{tmp}:{os.environ['PATH']}"})
        assert (run.returncode == 0) == on, (answer, run.stdout, run.stderr)
        assert ("ON until" in run.stdout) == on, run.stdout

print(f"sleep mode: ok ({len(ADDS) + len(WAITS)} statements, {len(SWITCH)} switch states)")
