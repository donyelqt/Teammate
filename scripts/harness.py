"""Harness: measure API throughput/latency with N single-worker uvicorn processes
behind a round-robin proxy, vs 1 worker.

Why: Windows uvicorn `--workers` fails to share a listening socket
(WinError 10022), so scaling is done with N independent single-worker
processes behind scripts/rr_proxy.py. This makes the "more workers" lever
testable on this host.

Usage:
    python scripts/harness.py --workers 1 2 4 --vus 60 --rounds 3

Each --workers value runs the full k6 load against that many workers and
prints a table. Requires the local API data to be seeded and a valid token
(--token or TOKEN env). k6 must be on PATH.

Measured on this host (60 VUs, 3 rounds, 0% failures, 1 ms DB queries):
  1 worker: p95 ~415 ms, ~13.3k reqs
  2 workers: p95 ~323 ms, ~21.1k reqs   <- the useful step (-22% p95, +59% throughput)
  4 workers: p95 ~386 ms, ~21.6k reqs   <- plateaus; the DB/shared resource, not the
                                          API worker, caps it beyond 2.
So 2 workers is the keep; 4 adds nothing. This tests the API only; the web is a
single Next server and is not fanned out here.

Windows note: uvicorn `--workers` fails to share a listening socket
(WinError 10022). This harness works around it with N single-worker processes
behind rr_proxy.py.
"""

from __future__ import annotations

import argparse
import asyncio
import json
import os
import shutil
import socket
import subprocess
import sys
import time
from pathlib import Path

REPO = Path(__file__).resolve().parent.parent
API_DIR = REPO / "apps" / "api"
K6_SCRIPT = Path(__file__).resolve().parent / "load_api.js"
PROXY = Path(__file__).resolve().parent / "rr_proxy.py"

def api_python() -> str:
    """Prefer the project API venv (has uvicorn/pydantic), else the running interpreter."""
    for cand in (
        API_DIR / ".apivenv" / "Scripts" / "python.exe",
        API_DIR / ".venv" / "Scripts" / "python.exe",
    ):
        if cand.exists():
            return str(cand)
    return sys.executable





def free_port() -> int:
    with socket.socket() as s:
        s.bind(("127.0.0.1", 0))
        return s.getsockname()[1]


def wait_healthy(url: str, timeout: float = 20.0) -> bool:
    import urllib.request

    deadline = time.time() + timeout
    while time.time() < deadline:
        try:
            with urllib.request.urlopen(url, timeout=1) as r:
                if r.status == 200:
                    return True
        except Exception:
            time.sleep(0.2)
    return False


def run_k6(base_url: str, token: str, vus: int, rounds: int, out: Path, script: Path = K6_SCRIPT, board: str = '') -> list[dict]:
    results = []
    for i in range(rounds):
        summary = out / f"round_{i}.json"
        summary.unlink(missing_ok=True)  # never read a stale summary
        proc = subprocess.run(
            [
                "k6",
                "run",
                "--quiet",
                f"--summary-export={summary}",
                "-e",
                f"BASE={base_url}",
                "-e",
                f"TOKEN={token}",
                "-e",
                f"VUS={vus}",
                "-e",
                f"BOARD={board}",
                str(K6_SCRIPT),
            ],
            capture_output=True,
            text=True,
        )
        if proc.returncode not in (0, 99) or not summary.exists():
            print(f"  k6 round {i} failed rc={proc.returncode}: {proc.stderr[-300:]}")
            continue
        m = json.loads(summary.read_text())["metrics"]
        fr = m.get("http_req_failed", {})
        rate = fr.get("rate") if isinstance(fr, dict) else (fr or 0)
        # Reject stale/empty summaries (p95 or reqs must be sane).
        p95 = m.get("http_req_duration", {}).get("p(95)", 0)
        reqs = m.get("http_reqs", {}).get("count", 0)
        if p95 <= 0 or reqs <= 0:
            print(f"  k6 round {i} produced empty/stale summary (p95={p95}, reqs={reqs}); skipping")
            continue
        results.append(
            {
                "p95": m["http_req_duration"]["p(95)"],
                "avg": m["http_req_duration"]["avg"],
                "reqs": m["http_reqs"]["count"],
                "fail": rate,
            }
        )
    return results


def aggregate(results: list[dict]) -> dict:
    if not results:
        return {}
    p95 = sorted(r["p95"] for r in results)
    fails = [r["fail"] for r in results if r["fail"] is not None]
    return {
        "rounds": len(results),
        "p95_median": p95[len(p95) // 2],
        "reqs_total": sum(r["reqs"] for r in results),
        "fail_max": max(fails) if fails else 0.0,
    }


async def main_async(args: argparse.Namespace) -> int:
    if not shutil.which("k6"):
        print("k6 not on PATH", file=sys.stderr)
        return 2
    token = (args.token or os.environ.get("TOKEN") or "").strip()
    if not token:
        print("no --token and no TOKEN env", file=sys.stderr)
        return 2

    tmp = Path(__file__).resolve().parent / ".tmp-harness"
    tmp.mkdir(parents=True, exist_ok=True)
    workers = args.workers
    procs: list[subprocess.Popen] = []
    proxy_proc: subprocess.Popen | None = None
    try:
        # Start N single-worker API instances on distinct ports.
        ports = [free_port() for _ in range(workers)]
        env = {**os.environ, **args.env}
        # Log worker/proxy output so a non-blocking job can be diagnosed when
        # the stack fails to come up (silently passing is worse than failing).
        log_path = tmp / "workers.log"
        log_file = open(log_path, "wb")
        for port in ports:
            procs.append(
                subprocess.Popen(
                    [
                        api_python(),
                        "-m",
                        "uvicorn",
                        "server.main:app",
                        "--host",
                        "127.0.0.1",
                        "--port",
                        str(port),
                        "--log-level",
                        "info",
                    ],
                    cwd=API_DIR,
                    env=env,
                    stdout=log_file,
                    stderr=subprocess.STDOUT,
                )
            )
        # Start the round-robin proxy on a fresh port in front of them.
        proxy_port = free_port()
        upstreams = [f"127.0.0.1:{p}" for p in ports]
        proxy_proc = subprocess.Popen(
            [api_python(), str(PROXY), str(proxy_port), *upstreams],
            stdout=log_file,
            stderr=subprocess.STDOUT,
        )
        base = f"http://127.0.0.1:{proxy_port}"
        if not wait_healthy(f"{base}/health"):
            log_file.close()
            print(f"workers/proxy did not become healthy; see {log_path}", file=sys.stderr)
            try:
                print(log_path.read_text()[-4000:], file=sys.stderr)
            except OSError:
                pass
            return {"workers": workers, "error": "workers/proxy not healthy"}

        print(
            f"\n=== workers={workers} (proxy :{proxy_port} -> {workers} instance(s)) ==="
        )
        results = run_k6(base, token, args.vus, args.rounds, tmp, args.script, args.board)
        agg = aggregate(results)
        if agg:
            print(
                f"  rounds={agg['rounds']} p95_median={agg['p95_median']:.0f}ms "
                f"reqs={agg['reqs_total']} fail_max={agg['fail_max'] * 100:.2f}%"
            )
            return {"workers": workers, **agg}
        return {"workers": workers, "error": "no k6 results"}
    finally:
        for p in procs:
            p.terminate()
        if proxy_proc:
            proxy_proc.terminate()
        for p in procs + ([proxy_proc] if proxy_proc else []):
            try:
                p.wait(timeout=5)
            except subprocess.TimeoutExpired:
                p.kill()
        shutil.rmtree(tmp, ignore_errors=True)


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--workers", type=int, nargs="+", default=[1, 2, 4])
    ap.add_argument("--vus", type=int, default=60)
    ap.add_argument("--rounds", type=int, default=3)
    ap.add_argument("--token", default=None)
    ap.add_argument("--script", type=Path, default=K6_SCRIPT, metavar="PATH")
    ap.add_argument("--board", default="", metavar="UUID")
    ap.add_argument("--json-out", type=Path, default=None, metavar="PATH")
    ap.add_argument("--env", action="append", default=[], metavar="K=V")
    args = ap.parse_args()
    args.env = dict(kv.split("=", 1) for kv in args.env)

    if not K6_SCRIPT.exists():
        print(f"missing k6 script: {K6_SCRIPT}", file=sys.stderr)
        return 2

    # Run each worker count sequentially, printing a table and collecting
    # machine-readable rows so the CI job can record a trend artifact.
    print(
        f"{'workers':>7} {'rounds':>6} {'p95_med(ms)':>12} {'reqs':>8} {'fail_max':>9}"
    )
    summary = []
    for w in args.workers:
        # Run each worker count in a fresh event loop.
        import argparse as _ap
        per_worker = _ap.Namespace(**{**vars(args), "workers": w})
        result = asyncio.run(main_async(per_worker))
        row = {"workers": w, **result}
        summary.append(row)
        if "error" in result:
            print(f"{w:>7}  ERROR: {result['error']}")
        else:
            print(
                f"{w:>7} {result['rounds']:>6} {result['p95_median']:>12.0f} "
                f"{result['reqs_total']:>8} {result['fail_max'] * 100:>8.2f}%"
            )
    if args.json_out is not None:
        args.json_out.write_text(
            json.dumps(
                {
                    "board": args.board,
                    "vus": args.vus,
                    "rounds_per_worker": args.rounds,
                    "results": summary,
                },
                indent=2,
            )
            + "\n",
            encoding="utf-8",
        )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
