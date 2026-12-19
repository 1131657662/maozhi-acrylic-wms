"""Set an isolated LibreOffice profile to force recalculation after OOXML load.

Usage: python configure-lo-profile.py <.local/.../lo-profile-strict>
Refuses any profile outside gitignored .local; never modifies the normal user profile.
"""
from pathlib import Path
import sys

profile = Path(sys.argv[1]).resolve()
here = Path(__file__).resolve().parent
root = here.parents[2]
local = (root / ".local").resolve()
if local not in profile.parents:
    raise SystemExit("profile must be under gitignored .local")
registry = profile / "user" / "registrymodifications.xcu"
if not registry.is_file():
    raise SystemExit(f"profile not initialized: {registry}; run one headless conversion with this -env:UserInstallation first")
raw = registry.read_text(encoding="utf-8")
if "OOXMLRecalcMode" not in raw:
    items = (
        '<item oor:path="/org.openoffice.Office.Calc/Formula/Load"><prop oor:name="OOXMLRecalcMode" oor:op="fuse"><value>0</value></prop></item>\n'
        '<item oor:path="/org.openoffice.Office.Calc/Formula/Load"><prop oor:name="ODFRecalcMode" oor:op="fuse"><value>0</value></prop></item>\n'
    )
    index = raw.rfind("</oor:items>")
    if index < 0:
        raise SystemExit("unexpected registrymodifications.xcu")
    registry.write_text(raw[:index] + items + raw[index:], encoding="utf-8")
print("isolated-profile=strict OOXMLRecalcMode=0 ODFRecalcMode=0")
