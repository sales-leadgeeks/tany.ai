#!/usr/bin/env python3
"""Fail when a Go package under internal/ has less test coverage than the limit.

Usage: check-coverage.py coverage.out [limit]

The profile comes from `go test ./... -coverpkg=./internal/... -coverprofile=...`.
With -coverpkg a line counts when any test reaches it, so a handler may be covered
by a test of the server. Each package is held to the limit on its own: an average
would let a new package without tests hide behind the others.
"""
import sys
from collections import defaultdict

profile, limit = sys.argv[1], float(sys.argv[2]) if len(sys.argv) > 2 else 80.0

# Every test binary reports every block, so the same one appears many times.
blocks: dict[str, tuple[int, bool]] = {}
with open(profile, encoding="utf-8") as lines:
    next(lines)  # mode
    for line in lines:
        block, statements, count = line.rsplit(" ", 2)
        reached = int(count) > 0 or blocks.get(block, (0, False))[1]
        blocks[block] = (int(statements), reached)

packages: dict[str, list[int]] = defaultdict(lambda: [0, 0])
for block, (statements, reached) in blocks.items():
    package = block.split(":")[0].rsplit("/", 1)[0].split("/internal/", 1)[-1]
    packages[package][0] += statements
    packages[package][1] += statements if reached else 0

failed = False
for package, (total, covered) in sorted(packages.items(), key=lambda entry: entry[1][1] / entry[1][0]):
    share = 100 * covered / total
    if share < limit:
        failed = True
        print(f"{share:5.1f}%  {package} (needs {limit:.0f}%)", file=sys.stderr)
total = sum(total for total, _ in packages.values())
covered = sum(covered for _, covered in packages.values())
print(f"{100 * covered / total:.1f}% of the statements in {len(packages)} packages are tested")
sys.exit(failed)
