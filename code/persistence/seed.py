#!/usr/bin/env python3
"""PRO-7 v2 seed library: the seed rule of the Push 0 manifest, section 9.1 (O18, O19, R2-8).

Standard library only. One source of the seeded orders for every PRO-7 session.

- seed_string(name)      -> "PRO-7 v2 Push 0 | <name>" (rule 1).
- key(*fields)           -> the canonical item key: fields joined by "|" with no space (section 9.1 field rules).
                            The caller writes each field in its canonical text: base58 for an address, decimal
                            digits for a slot, YYYY-MM-DD for a day, and so on. This function only joins.
- item_hash(name, key)   -> SHA-256 hex (lower case) of "<seed string>|<key>", UTF-8, no line end (rule 3).
- order(name, keys)      -> keys in ascending (hash, key) order (rule 4).
- sample(name, keys, n)  -> the first n of the order (rule 5).
- sample_share(name, keys, a, b) -> the first ceil(a/b * M) of the order (rule 6). The share is a ratio of integers.
- threshold(a, b)        -> floor(a * 2^256 / b) as an integer (rule 8).
- in_share(name, key, a, b) -> the stream rule 8: the hash as an integer is below threshold(a, b).
- MISS_THRESHOLD         -> threshold(77, 10000), the landing-miss line of O13.
- seed64(name, obj)      -> the 64-bit seed of a random number stream: the first 16 hex characters of the
                            SHA-256 of "<seed string>|<object id>" (O19), as an integer.
- list_sha256(keys)      -> SHA-256 of an ordered list, for Push 1 and the freeze (section 9.3, X2). Form chosen
                            here (the manifest does not fix it): each key, then one "\\n", UTF-8, in list order.

Run as a script for a quick look: python3 code/persistence/seed.py <seed name> <key> [<key> ...]
"""
import hashlib
import sys

PREFIX = "PRO-7 v2 Push 0 | "
VERSION = "seed.py 1 (manifest 9.1)"


def seed_string(name):
    if not name or "|" in name:
        raise ValueError(f"bad seed name {name!r}")
    return PREFIX + name


def key(*fields):
    out = []
    for f in fields:
        if isinstance(f, bool) or not isinstance(f, (str, int)):
            raise ValueError(f"a key field is str or int, not {type(f).__name__}")
        if isinstance(f, int):
            if f < 0:
                raise ValueError("a count or slot is not negative")
            f = str(f)
        if "|" in f or f == "":
            raise ValueError(f"bad key field {f!r}")
        out.append(f)
    return "|".join(out)


def item_hash(name, k):
    return hashlib.sha256((seed_string(name) + "|" + k).encode("utf-8")).hexdigest()


def sort_key(name, k):
    return (item_hash(name, k), k)


def order(name, keys):
    s = seed_string(name)
    return sorted(keys, key=lambda k: (hashlib.sha256((s + "|" + k).encode("utf-8")).hexdigest(), k))


def sample(name, keys, n):
    return order(name, keys)[:n]


def _ratio(a, b):
    if isinstance(a, bool) or isinstance(b, bool) or not isinstance(a, int) or not isinstance(b, int):
        raise ValueError("a share is a ratio of two integers a / b")
    if b <= 0 or a < 0 or a > b:
        raise ValueError(f"bad share {a}/{b}")


def sample_share(name, keys, a, b):
    _ratio(a, b)
    keys = list(keys)
    n = -(-a * len(keys) // b)  # ceil(a/b * M) in integers
    return order(name, keys)[:n]


def threshold(a, b):
    _ratio(a, b)
    return (a * (1 << 256)) // b


MISS_THRESHOLD = threshold(77, 10000)


def in_share(name, k, a, b):
    return int(item_hash(name, k), 16) < threshold(a, b)


def seed64(name, obj):
    return int(hashlib.sha256((seed_string(name) + "|" + obj).encode("utf-8")).hexdigest()[:16], 16)


def list_sha256(keys):
    h = hashlib.sha256()
    for k in keys:
        h.update(k.encode("utf-8"))
        h.update(b"\n")
    return h.hexdigest()


if __name__ == "__main__":
    if len(sys.argv) < 3:
        print(__doc__)
        sys.exit(2)
    for k in order(sys.argv[1], sys.argv[2:]):
        print(item_hash(sys.argv[1], k), k)
