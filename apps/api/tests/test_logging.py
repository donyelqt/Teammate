"""Request-id propagation into root-handler log records.

Regression: the formatter referenced %(request_id)s but no record ever had
that attribute, so every record through the root handler was dropped with a
logging error. The filter below must attach and set the attribute.
"""

import logging

from server.core import logging as core_logging


def test_setup_logging_attaches_request_id_filter() -> None:
    core_logging.setup_logging("INFO")
    handlers = logging.getLogger().handlers
    assert any(
        isinstance(f, core_logging.RequestIDFilter) for h in handlers for f in h.filters
    )


def test_root_handler_output_contains_request_id(capsys) -> None:
    core_logging.setup_logging("INFO")
    logging.getLogger("probe").info("hello")
    text = capsys.readouterr().err
    assert "hello" in text
    assert "rid=" in text
    rid = text.split("rid=")[1].split()[0]
    assert len(rid) == 32 and all(c in "0123456789abcdef" for c in rid)
