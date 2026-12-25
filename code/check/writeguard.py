"""Write guard of the research tools that can write a golden, a fixture or evidence in the repo (finding X5-F01).

Rule: a tool writes into the repo tree only with --write. --out PATH writes PATH, and a PATH inside the repo also
needs --write. With no flag the tool gets no target: it prints to stdout or stops with a usage line.
The repo is the tree that holds this file, so in an export (git archive) the export is the repo.
"""
import os
import sys

ROOT = os.path.abspath(os.path.join(os.path.dirname(os.path.abspath(__file__)), "../.."))


def inside_repo(path):
    p = os.path.abspath(path)
    return p == ROOT or p.startswith(ROOT + os.sep)


def check(path, write):
    """Return the absolute path. Stop when the path is inside the repo and write is false."""
    if not write and inside_repo(path):
        sys.exit(f"refused: {path} is inside the repo. Add --write to change a committed file (X5-F01), "
                 "or give --out with a path outside the repo.")
    return os.path.abspath(path)


def pick(argv, default):
    """Take --write and --out PATH out of argv. Return (target or None, the other arguments).
    A tool with no committed default passes default None: then only --out gives a target."""
    rest, out, write, i = [], None, False, 0
    while i < len(argv):
        a = argv[i]
        if a == "--write":
            write = True
        elif a == "--out":
            if i + 1 >= len(argv):
                sys.exit("--out needs a path")
            out = argv[i + 1]
            i += 1
        else:
            rest.append(a)
        i += 1
    if out is not None:
        return check(out, write), rest
    return (os.path.abspath(default) if write and default else None), rest
