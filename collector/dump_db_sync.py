#!/usr/bin/env python3
"""Stream a consistent SQLite backup of kulkeeko.db to stdout (for restricted SSH failover sync)."""
import os
import sqlite3
import sys
import tempfile

SRC = os.environ.get("KULKEEKO_DB", "/var/lib/kulkeeko/kulkeeko.db")

def main() -> int:
    if not os.path.exists(SRC):
        sys.stderr.write(f"DB not found: {SRC}\n")
        return 1
    fd, tmp_path = tempfile.mkstemp(prefix="kulkeeko_sync_", suffix=".db")
    os.close(fd)
    try:
        src_conn = sqlite3.connect(f"file:{SRC}?mode=ro", uri=True, timeout=15)
        dst_conn = sqlite3.connect(tmp_path)
        with dst_conn:
            src_conn.backup(dst_conn)
        dst_conn.close()
        src_conn.close()
        with open(tmp_path, "rb") as f:
            while True:
                chunk = f.read(65536)
                if not chunk:
                    break
                sys.stdout.buffer.write(chunk)
        sys.stdout.buffer.flush()
        return 0
    finally:
        try:
            os.unlink(tmp_path)
        except OSError:
            pass

if __name__ == "__main__":
    sys.exit(main())
