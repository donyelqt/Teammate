"""Row coercion for Pydantic responses.

asyncpg decodes `uuid` and `uuid[]` columns into Python objects. Response
models declare `str` / `list[str]`, so every row crosses this boundary
before it reaches Pydantic.
"""

from __future__ import annotations

import uuid


def coerce(value: object) -> object:
    """Coerce UUIDs to str, recursing into lists and tuples.

    A `uuid[]` column decodes to a list of `UUID`, so a check on the
    top-level value alone leaves those raw and Pydantic rejects them.
    """
    if isinstance(value, uuid.UUID):
        return str(value)
    if isinstance(value, (list, tuple)):
        return [coerce(v) for v in value]
    return value


def stringify(record: dict) -> dict:
    """Coerce every UUID value in a row to str, recursing into arrays."""
    return {k: coerce(v) for k, v in record.items()}
