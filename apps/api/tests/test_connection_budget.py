"""The per-worker direct pool must leave room under Postgres max_connections.

Each worker owns its own pool (``_POOL_SIZE``), so a deployment running W
workers opens up to W * _POOL_SIZE connections. If that reaches
``max_connections`` the database starts refusing connections and latency
collapses. The default must stay safe for the documented optimum (4 workers,
see docs/DEPLOYMENT.md), and a future raise of the default must not silently
push a sane deployment over the budget.
"""

from __future__ import annotations

from server.core import db

# Supabase's default Postgres cap, used by the direct deployment in docs.
MAX_CONNECTIONS = 100
# Documented optimum in docs/DEPLOYMENT.md.
DOCUMENTED_WORKERS = 4


def test_default_pool_matches_documented_default() -> None:
    """The code default and the doc's stated default agree (24)."""
    assert db._POOL_SIZE == 24


def test_default_is_safe_for_documented_worker_count() -> None:
    """4 workers x default pool stays under max_connections (96 < 100)."""
    assert db._POOL_SIZE * DOCUMENTED_WORKERS < MAX_CONNECTIONS


def test_default_pool_leaves_no_headroom_for_many_workers() -> None:
    """The default is not safe for 5+ workers: the limit is real and enforced
    by the operator counting workers, which is why the doc says so."""
    assert db._POOL_SIZE * (DOCUMENTED_WORKERS + 1) >= MAX_CONNECTIONS


def test_documented_recommendation_is_within_budget() -> None:
    """The config the doc recommends (4 workers, default pool) is within budget
    and is the largest worker count that stays under the cap at this pool."""
    assert db._POOL_SIZE * DOCUMENTED_WORKERS < MAX_CONNECTIONS
    # One more worker would cross the cap, so 4 is the practical max here.
    assert db._POOL_SIZE * (DOCUMENTED_WORKERS + 1) > MAX_CONNECTIONS
