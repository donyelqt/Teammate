"""Round-robin HTTP proxy for load-testing multiple app instances.

Bypasses the Windows uvicorn `--workers` limitation (which fails to share a
listening socket across processes with WinError 10022). Instead this starts N
single-worker processes on consecutive ports and fans incoming requests across
them round-robin, so k6 sees one endpoint while the work is spread over N
workers.

Stdlib only (http.server + urllib). Run via harness.py, not directly.
"""

from __future__ import annotations

import asyncio
import sys


async def pipe(reader: asyncio.StreamReader, writer: asyncio.StreamWriter) -> None:
    try:
        while data := await reader.read(65536):
            writer.write(data)
            await writer.drain()
    except (ConnectionResetError, BrokenPipeError):
        pass
    finally:
        writer.close()


async def handle(
    reader: asyncio.StreamReader,
    writer: asyncio.StreamWriter,
    upstreams: list[str],
    counter: list[int],
) -> None:
    try:
        head = await reader.readuntil(b"\r\n\r\n")
    except (asyncio.IncompleteReadError, ConnectionResetError):
        writer.close()
        return

    # Round-robin pick (asyncio single loop; the increment is atomic enough).
    idx = counter[0] % len(upstreams)
    counter[0] += 1
    upstream = upstreams[idx]

    # Forward the client's request head verbatim: the client speaks origin-form
    # (/path), which the upstream understands, and re-serializing headers risked
    # a malformed block. Round-robin only chooses the upstream.
    try:
        host, _, port = upstream.rpartition(":")
        ureader, uwriter = await asyncio.open_connection(host, int(port))
        uwriter.write(head)

        # Piping request body after headers: read remaining client bytes.
        async def forward_rest() -> None:
            try:
                while data := await reader.read(65536):
                    uwriter.write(data)
                    await uwriter.drain()
            except (ConnectionResetError, BrokenPipeError):
                pass

        rest = asyncio.create_task(forward_rest())
        await pipe(ureader, writer)
        rest.cancel()
        uwriter.close()
    except (OSError, ConnectionError):
        # Upstream down: return a 502 rather than hang the client.
        writer.write(b"HTTP/1.1 502 Bad Gateway\r\nContent-Length: 0\r\n\r\n")
        writer.close()


async def main() -> None:
    if len(sys.argv) < 3:
        print(
            "usage: proxy.py <listen_port> <upstream:port> [<upstream:port> ...]",
            file=sys.stderr,
        )
        sys.exit(2)
    listen_port = int(sys.argv[1])
    upstreams = sys.argv[2:]
    counter = [0]
    server = await asyncio.start_server(
        lambda r, w: handle(r, w, upstreams, counter),
        "127.0.0.1",
        listen_port,
    )
    print(f"round-robin proxy on :{listen_port} -> {upstreams}", flush=True)
    async with server:
        await server.serve_forever()


if __name__ == "__main__":
    asyncio.run(main())
