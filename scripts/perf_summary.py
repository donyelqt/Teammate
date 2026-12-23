"""Render a harness JSON result as a markdown table for the CI step summary.

Usage: python3 scripts/perf_summary.py <harness.json>

Prints one row per worker count. On error rows it prints the error in the
fail_max column so a broken run is visible rather than silently absent.
"""

from __future__ import annotations

import json
import sys


def main() -> int:
    if len(sys.argv) != 2:
        print("usage: perf_summary.py <harness.json>", file=sys.stderr)
        return 2
    with open(sys.argv[1], encoding="utf-8") as f:
        data = json.load(f)
    for row in data["results"]:
        workers = row.get("workers", "?")
        if "error" in row:
            print(f"| {workers} | - | - | - | {row['error']} |")
        else:
            print(
                f"| {workers} | {row['rounds']} | {row['p95_median']:.0f} "
                f"| {row['reqs_total']} | {row['fail_max'] * 100:.2f}% |"
            )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
