"""Row coercion must handle uuid[] columns, not just top-level UUIDs."""

from __future__ import annotations

import uuid

from server.core.serialize import stringify

USER = uuid.UUID("531eadaa-47b5-4b1e-9d77-30568165b879")


def test_top_level_uuid_becomes_str() -> None:
    assert stringify({"id": USER}) == {"id": str(USER)}


def test_uuid_array_becomes_list_of_str() -> None:
    result = stringify({"assignee_ids": [USER]})

    assert result == {"assignee_ids": [str(USER)]}
    assert isinstance(result["assignee_ids"][0], str)
