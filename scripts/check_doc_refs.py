"""Fail when a Markdown file references a repo path that does not exist.

Extracts path-shaped tokens from backticks and verifies each one against the
filesystem, so documentation drift is caught by CI instead of by a deploy.
Tokens pointing outside the repository are skipped.
"""

from __future__ import annotations

import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent

DOC_GLOBS = ("README.md", "docs/**/*.md", "apps/**/*.md", "packages/**/*.md")

VENDORED = ("node_modules/", ".venv/", "site-packages/", ".agents/")

INLINE_CODE = re.compile(r"`([^`\n]+)`")

KNOWN_EXTENSIONS = {
    ".ts",
    ".tsx",
    ".js",
    ".jsx",
    ".mjs",
    ".cjs",
    ".json",
    ".jsonc",
    ".py",
    ".sql",
    ".toml",
    ".yml",
    ".yaml",
    ".tf",
    ".sh",
    ".md",
}


def looks_like_repo_path(token: str) -> bool:
    if any(c in token for c in ("\n", " ", "=", "(", ")", "<", ">", "|", "*", "$")):
        return False
    if token.startswith(("http://", "https://", "/", "~")):
        return False
    suffix = Path(token).suffix
    if suffix not in KNOWN_EXTENSIONS:
        return False
    return "/" in token or suffix in {".md", ".sql", ".tf", ".toml"}


def check_file(path: Path) -> list[str]:
    problems: list[str] = []
    seen: set[str] = set()
    for lineno, line in enumerate(path.read_text(encoding="utf-8").splitlines(), 1):
        for token in INLINE_CODE.findall(line):
            if not looks_like_repo_path(token) or token in seen:
                continue
            seen.add(token)
            if exists_somewhere(token):
                continue
            problems.append(f"{path.relative_to(ROOT)}:{lineno}: {token}")
    return problems


DOC_ROOTS = (
    "",
    "apps/api/",
    "apps/web/",
    "packages/shared/",
    "supabase/",
    "supabase/migrations/",
)


def exists_somewhere(token: str) -> bool:
    """A path reference is valid as written or under any documentable root."""
    return any((ROOT / root / token).exists() for root in DOC_ROOTS)


def main() -> int:
    docs: set[Path] = set()
    for pattern in DOC_GLOBS:
        docs.update(ROOT.glob(pattern))
    docs = {d for d in docs if not any(v in d.as_posix() for v in VENDORED)}

    all_problems: list[str] = []
    for doc in sorted(docs):
        all_problems.extend(check_file(doc))

    if all_problems:
        print("Documentation references paths that do not exist:")
        for problem in all_problems:
            print(f"  {problem}")
        return 1

    print(f"Checked {len(docs)} Markdown files, all referenced paths exist.")
    return 0


if __name__ == "__main__":
    sys.exit(main())
