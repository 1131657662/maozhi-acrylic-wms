"""Download the pinned official LibreOffice 26.8.3.1 MSI into a local tools path.

Usage: python download-libreoffice.py <output.msi>
Only use inside gitignored .local/evidence/billing-excel-r2/tools for this reference.
"""
from concurrent.futures import ThreadPoolExecutor, as_completed
from pathlib import Path
import hashlib
import json
import subprocess
import sys
import time

URL = "https://mirrors.tuna.tsinghua.edu.cn/libreoffice/libreoffice/stable/26.8.3/win/x86_64/LibreOffice_26.8.3_Win_x86-64.msi"
TOTAL = 376311808
EXPECTED = "0e6918c273eabbdbbd800ee0dacbbf130a14c13c2e4cec861b06dd59e015bf94"
OUT = Path(sys.argv[1])
PARTS = OUT.parent / "parts"

def fetch(idx, start, end):
    target = PARTS / f"part-{idx:02d}"
    want = end - start + 1
    if target.exists() and target.stat().st_size == want:
        return idx, want
    for _ in range(3):
        cp = subprocess.run(["curl.exe", "-sS", "-L", "--fail", "--connect-timeout", "15", "--max-time", "600", "-r", f"{start}-{end}", "-o", str(target), URL], capture_output=True, text=True, timeout=660)
        if cp.returncode == 0 and target.exists() and target.stat().st_size == want:
            return idx, want
    raise RuntimeError(f"part {idx} failed")

def main():
    PARTS.mkdir(parents=True, exist_ok=True)
    n = 8
    size = (TOTAL + n - 1) // n
    jobs = [(i, i * size, min(TOTAL - 1, (i + 1) * size - 1)) for i in range(n)]
    started = time.time()
    with ThreadPoolExecutor(max_workers=n) as ex:
        for fut in as_completed([ex.submit(fetch, i, s, e) for i, s, e in jobs]):
            fut.result()
    with open(OUT, "wb") as out:
        for i in range(n):
            with open(PARTS / f"part-{i:02d}", "rb") as src:
                out.write(src.read())
    digest = hashlib.sha256(OUT.read_bytes()).hexdigest()
    result = {"url": URL, "bytes": OUT.stat().st_size, "actualSha256": digest, "expectedSha256": EXPECTED, "match": digest == EXPECTED, "elapsedSeconds": round(time.time() - started, 1)}
    print(json.dumps(result, indent=2))
    if not result["match"] or result["bytes"] != TOTAL:
        sys.exit(2)

if __name__ == "__main__":
    main()
