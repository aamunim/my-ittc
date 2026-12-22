#!/usr/bin/env python3
"""Sleep mode: may these migrations run without anyone looking? check-additive.py <file.sql>...

Only statements known to add things pass; anything else waits for the owner. Function bodies are
not read, since creating a function does not run it.
"""
import re
import sys

NAME = r'(?:"[^"]+"|[\w$]+)(?:\.(?:"[^"]+"|[\w$]+))?'
ALLOWED = [
    r"create (?!(?:or replace )?rule\b|(?:unlogged |temp |temporary )?table [^(]* as |event trigger\b|(?:role|user|database|server|subscription|publication)\b)",
    r"alter table (?:if exists )?(?:only )?" + NAME + r" ",  # its actions are checked one by one
    r"insert into (?!.*\bdo update\b)",
    r"comment on ",
    r"grant ",
    r"revoke ",
    # Only when the same file makes it again: see refused().
    r"drop (?:function|policy|trigger|view) (?!.*\bcascade\b)",
]
ACTIONS = [
    r"add (?:column|constraint|check|unique|primary key|foreign key)\b",
    r"(?:enable|force) row level security$",
    r"validate constraint\b",
    r"alter (?:column )?" + NAME + r" (?:set default|drop default|drop not null)\b",
]
TOKEN = re.compile(
    r"""(?P<comment>--[^\n]*|/\*.*?\*/)
      | (?P<body>\$(?P<tag>\w*)\$.*?\$(?P=tag)\$)
      | (?P<text>(?:\b[eE])?'(?:[^']|'')*')
      | (?P<name>"(?:[^"]|"")*")
      | (?P<any>.)""",
    re.S | re.X,
)


def split(sql, mark):
    """The parts of sql between marks that are outside brackets, strings and names."""
    parts, depth = [""], 0
    for m in TOKEN.finditer(sql):
        piece = m.group()
        if m["any"]:
            depth += {"(": 1, ")": -1}.get(piece, 0)
            if piece == mark and depth == 0:
                parts.append("")
                continue
        parts[-1] += piece
    return [p.strip() for p in parts if p.strip()]


def plain(sql):
    """Without comments and with strings and bodies emptied, on one line in lower case."""
    if "/*" in sql and re.search(r"/\*(?:(?!\*/).)*/\*", sql, re.S):
        raise ValueError("a comment inside a comment")
    if re.search(r"\b[eE]'", sql):
        raise ValueError("an E'' string")

    def one(m):
        if m["comment"]:
            return " "
        return "''" if m["body"] or m["text"] else m.group()

    return re.sub(r"\s+", " ", TOKEN.sub(one, sql)).strip().lower()


def refused(sql):
    statements = split(plain(sql), ";")
    for i, statement in enumerate(statements):
        if not any(re.match(rule, statement) for rule in ALLOWED):
            yield statement
        elif m := re.match(ALLOWED[1], statement):
            for action in split(statement[m.end():], ","):
                if not any(re.match(rule, action) for rule in ACTIONS):
                    yield f"{m.group()}... {action}"
        elif m := re.match(r"drop (function|policy|trigger|view) (?:if exists )?(" + NAME + r")", statement):
            again = r"create (?:or replace )?(?:constraint )?" + m[1] + " " + re.escape(m[2]) + r"(?![\w$.])"
            if not any(re.match(again, later) for later in statements[i + 1:]):
                yield statement


def main(files):
    failed = False
    for file in files:
        try:
            with open(file, encoding="utf-8") as f:
                problems = list(refused(f.read()))
        except ValueError as e:
            problems = [f"cannot be read safely: {e}"]
        for problem in problems:
            failed = True
            print(f"::error file={file}::Waits for the owner, this may change or remove data: {problem[:160]}")
    if failed:
        return 1
    print(f"additive: ok ({len(files)} migrations)")
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
