#!/usr/bin/env python3
import argparse
import ast
import io
import json
import os
import re
import subprocess
import sys
import tokenize

C_LIKE = {".kt", ".kts", ".java", ".gradle", ".js", ".mjs", ".cjs", ".ts", ".tsx", ".jsx", ".groovy", ".rs", ".cs"}
HASH = {".py", ".sh", ".bash", ".ps1", ".psm1", ".yml", ".yaml"}
CHECKED = C_LIKE | HASH


def c_like_comment_lines(text):
    lines = set()
    i, n, line = 0, len(text), 1
    while i < n:
        ch = text[i]
        if ch == "\n":
            line += 1
            i += 1
        elif text.startswith('"""', i):
            end = text.find('"""', i + 3)
            end = n if end < 0 else end + 3
            line += text.count("\n", i, end)
            i = end
        elif ch in "\"'`":
            j = i + 1
            while j < n and text[j] != ch and text[j] != "\n":
                j += 2 if text[j] == "\\" else 1
            i = j + 1
        elif text.startswith("//", i):
            lines.add(line)
            end = text.find("\n", i)
            i = n if end < 0 else end
        elif text.startswith("/*", i):
            end = text.find("*/", i + 2)
            end = n if end < 0 else end + 2
            for k in range(line, line + text.count("\n", i, end) + 1):
                lines.add(k)
            line += text.count("\n", i, end)
            i = end
        else:
            i += 1
    return lines


def python_comment_lines(text):
    lines = set()
    try:
        for tok in tokenize.generate_tokens(io.StringIO(text).readline):
            if tok.type == tokenize.COMMENT and not (tok.start[0] == 1 and tok.string.startswith("#!")):
                lines.add(tok.start[0])
    except (tokenize.TokenError, IndentationError, SyntaxError):
        return hash_comment_lines(text, ".py")
    try:
        tree = ast.parse(text)
    except SyntaxError:
        return lines
    for node in ast.walk(tree):
        body = getattr(node, "body", None)
        if isinstance(body, list):
            for stmt in body:
                if isinstance(stmt, ast.Expr) and isinstance(stmt.value, ast.Constant) and isinstance(stmt.value.value, str):
                    lines.update(range(stmt.lineno, (stmt.end_lineno or stmt.lineno) + 1))
    return lines


def hash_comment_lines(text, ext):
    lines = set()
    in_block = False
    for no, raw in enumerate(text.split("\n"), 1):
        if in_block:
            lines.add(no)
            if "#>" in raw:
                in_block = False
            continue
        quote = None
        k = 0
        while k < len(raw):
            ch = raw[k]
            if quote:
                if ch == "\\" and ext != ".ps1":
                    k += 1
                elif ch == "`" and ext == ".ps1":
                    k += 1
                elif ch == quote:
                    quote = None
            elif ch in "\"'":
                quote = ch
            elif ext in (".ps1", ".psm1") and raw.startswith("<#", k):
                lines.add(no)
                in_block = "#>" not in raw[k + 2:]
                break
            elif ch == "#" and (k == 0 or raw[k - 1] in " \t;(") and not (ext in (".sh", ".bash") and raw[k - 1:k] == "$"):
                if not (no == 1 and raw.startswith("#!")):
                    lines.add(no)
                break
            k += 1
    return lines


def comment_lines(path, text):
    ext = os.path.splitext(path)[1].lower()
    if ext == ".py":
        return python_comment_lines(text)
    if ext in C_LIKE:
        return c_like_comment_lines(text)
    if ext in HASH:
        return hash_comment_lines(text, ext)
    return set()


def git(*args, cwd=None):
    return subprocess.run(["git", *args], cwd=cwd, capture_output=True, text=True)


def added_lines(path, base):
    root = git("rev-parse", "--show-toplevel", cwd=os.path.dirname(os.path.abspath(path)) or ".").stdout.strip()
    if not root:
        return None
    rel = os.path.relpath(os.path.abspath(path), root)
    if git("ls-files", "--error-unmatch", rel, cwd=root).returncode != 0:
        return None
    diff = git("diff", "-U0", base, "--", rel, cwd=root).stdout
    added = set()
    for m in re.finditer(r"^@@ -\S+ \+(\d+)(?:,(\d+))? @@", diff, re.M):
        start, count = int(m.group(1)), int(m.group(2) or 1)
        added.update(range(start, start + count))
    return added


def violations(path, base, whole):
    if os.path.splitext(path)[1].lower() not in CHECKED or not os.path.isfile(path):
        return []
    with open(path, encoding="utf-8", errors="replace") as f:
        text = f.read()
    found = comment_lines(path, text)
    if not whole:
        scope = added_lines(path, base)
        if scope is not None:
            found &= scope
    src = text.split("\n")
    return [(no, src[no - 1].strip()) for no in sorted(found) if no <= len(src)]


def report(path, bad):
    return "\n".join(f"{path}:{no}: {line[:120]}" for no, line in bad)


def run_hook():
    try:
        data = json.load(sys.stdin)
    except ValueError:
        return 0
    path = (data.get("tool_input") or {}).get("file_path") or ""
    bad = violations(path, "HEAD", False) if path else []
    if not bad:
        return 0
    print("Ley del proyecto: el codigo nunca lleva comentarios. Quita estas lineas (el porque va en el PR o el ticket):\n" + report(path, bad), file=sys.stderr)
    return 2


def self_test():
    kt = 'val a = "http://x" // c\n/* b\n b */ val s = """ // no\n"""\nval c = \'/\'\n'
    assert c_like_comment_lines(kt) == {1, 2, 3}, c_like_comment_lines(kt)
    py = '#!/usr/bin/env python3\n"""doc"""\nx = "#no"  # yes\n'
    assert python_comment_lines(py) == {2, 3}, python_comment_lines(py)
    sh = '#!/bin/bash\necho "$#" # c\nn=${#arr}\n'
    assert hash_comment_lines(sh, ".sh") == {2}, hash_comment_lines(sh, ".sh")
    ps = '<#\nhelp\n#>\n$a = "#x" # c\n'
    assert hash_comment_lines(ps, ".ps1") == {1, 2, 3, 4}, hash_comment_lines(ps, ".ps1")
    print("self-test ok")
    return 0


def main():
    p = argparse.ArgumentParser()
    p.add_argument("files", nargs="*")
    p.add_argument("--base", default="HEAD")
    p.add_argument("--all", action="store_true")
    p.add_argument("--hook", action="store_true")
    p.add_argument("--self-test", action="store_true")
    a = p.parse_args()
    if a.self_test:
        return self_test()
    if a.hook:
        return run_hook()
    files = a.files
    if not files:
        cmd = ["ls-files"] if a.all else ["diff", "--name-only", "--diff-filter=AM", a.base]
        files = [f for f in git(*cmd).stdout.split("\n") if f]
    total = 0
    for f in files:
        bad = violations(f, a.base, a.all)
        if bad:
            total += len(bad)
            print(report(f, bad))
    if total:
        print(f"{total} lineas de comentario", file=sys.stderr)
    return 1 if total else 0


if __name__ == "__main__":
    sys.exit(main())
