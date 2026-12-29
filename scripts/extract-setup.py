"""Reads the private workbook and writes, inside /private/ only:

  my-setup.json       the file to import in the app
  privacy-terms.json  values the privacy scan searches for
  workbook.json       cached cells and drivers for the private tests

Usage: python3 scripts/extract-setup.py [path/to/workbook.xlsx]
"""
import json
import re
import sys
from pathlib import Path

import openpyxl

ROOT = Path(__file__).resolve().parent.parent
PRIVATE = ROOT / "private"


def main() -> None:
    if len(sys.argv) > 1:
        source = Path(sys.argv[1])
    else:
        found = sorted(PRIVATE.glob("*.xlsx"))
        if not found:
            sys.exit("Put the workbook in /private/ or pass its path.")
        source = found[-1]
    wb = openpyxl.load_workbook(source, data_only=True)
    port, targets, drivers, other, fair = (
        wb[n] for n in ("Portfolio projections", "Price Targets", "Assumptions", "Other Values", "Patreon Targets")
    )
    as_of = "2026-10-20"
    slug = lambda name: re.sub(r"[^a-z]+", "-", name.lower()).strip("-")

    # Each company block lists the same cases; match them by name, not by row order.
    def block(first, last):
        return {fair.cell(r, 1).value: r for r in range(first, last + 1)}

    space, tesla = block(6, 10), block(13, 17)
    years = [int(fair.cell(5, c).value) for c in (2, 3, 4)]
    scenarios = []
    for name in ("Weighted", "Base", "Bear (Mid)", "Bull", "Bear (Giga)"):
        s, t = space[name], tesla[name]
        notes = {k: fair.cell(r, 5).value for k, r in (("spacexBn", s), ("teslaBn", t)) if fair.cell(r, 5).value}
        scenarios.append({
            "kind": "fairValue", "id": slug("Patreon " + name), "name": f"Patreon: {name}", "origin": "imported",
            "anchorYears": years,
            "spacexBn": [fair.cell(s, c).value for c in (2, 3, 4)],
            "teslaBn": [fair.cell(t, c).value for c in (2, 3, 4)],
            **({"notes": notes} if notes else {}),
            **({"referenceOnly": True} if name == "Bear (Giga)" else {}),
        })

    def scenario_id(name):
        return slug(name)

    # The deal names come from the dropdown on M4: market ratio first, fixed split second.
    deals = next(v.formula1 for v in port.data_validations.dataValidation if "M4" in v.sqref)
    fixed_label = deals.strip('"').split(",")[1]
    setup = {
        "format": "trading-projections-setup", "version": 1,
        "holdings": {
            "TSLA": {"isa": other["D25"].value or 0, "invest": other["E25"].value or 0, "unassigned": 0},
            "SPCX": {"isa": other["D26"].value or 0, "invest": other["E26"].value or 0, "unassigned": 0},
        },
        "prices": {"TSLA": other["B4"].value, "SPCX": other["B5"].value, "GBPUSD": other["B6"].value, "date": as_of},
        "company": {
            "spacexSharesBn": other["B10"].value, "teslaSharesBn": other["B11"].value,
            "sharesPerTrancheBn": other["B12"].value / other["B13"].value, "asOf": as_of, "baseYear": 2026,
        },
        "merger": {"mergedSharesBn": other["B17"].value, "fixedShare": other["B18"].value, "fixedName": fixed_label},
        "plan": {
            "monthlyGbp": port["A4"].value, "splitSpacex": port["G4"].value,
            "scenarioTSLA": scenario_id(port["I4"].value), "scenarioSPCX": scenario_id(port["K4"].value),
            "terms": "fixed" if port["M4"].value == fixed_label else "market",
        },
        "monthsRemaining": other["B7"].value,
        "scenarios": scenarios,
    }
    for stock, cell in (("TSLA", "B25"), ("SPCX", "B26")):
        h = setup["holdings"][stock]
        # Any part of the total that has no account in the workbook stays unassigned.
        rest = other[cell].value - h["isa"] - h["invest"]
        # A rounding difference between the split and the total goes to the ISA, so the total stays exact.
        if h["isa"] and abs(rest) < 1e-6:
            h["isa"] = round(h["isa"] + rest, 10)
        else:
            h["unassigned"] = rest

    PRIVATE.mkdir(exist_ok=True)
    write = lambda name, data: (PRIVATE / name).write_text(json.dumps(data, indent=2, ensure_ascii=False) + "\n")
    write("my-setup.json", setup)

    cells = {f"{c.column_letter}{c.row}": c.value for row in port.iter_rows() for c in row if c.value is not None}
    names = {9: "claude-bear", 27: "claude-base", 45: "claude-full-execution"}
    claude = {}
    for top, sid in names.items():
        row = lambda k: [drivers.cell(top + k, c).value for c in (3, 4, 5, 6)]
        one = lambda k: drivers.cell(top + k, 3).value
        claude[sid] = {
            "anchorYears": [drivers.cell(5, c).value for c in (3, 4, 5, 6)],
            "spacex": {"revenueBn": row(1), "netMargin": row(2), "forwardPE": row(3), "dilutionEarly": one(4), "dilutionLate": one(5)},
            "tesla": {"revenueBn": row(6), "netMargin": row(7), "forwardPE": row(8), "dilution": one(9), "tranches": row(10)},
            "growthAfter": one(11), "earlyDilutionYears": drivers["C63"].value,
            "computed": {"spacexShares": row(12), "spacexPrice": row(13), "teslaShares": row(14), "teslaPrice": row(15), "tranches": row(16)},
        }
    write("workbook.json", {
        "portfolio": cells, "claude": claude,
        "priceTargets": [[c.value for c in row] for row in targets.iter_rows(min_row=1, max_row=58, max_col=15)],
        "prices": setup["prices"],
    })

    secret = [port["C4"].value, port["E4"].value, *(other[c].value for c in ("D25", "E25", "B10", "B11", "B17"))]
    values = [v for s in scenarios for k in ("spacexBn", "teslaBn") for v in s[k]]
    # Patreon figures that appear only inside notes and comments.
    text = " ".join(str(c.value) for ws in wb for row in ws.iter_rows() for c in row
                    if isinstance(c.value, str) and re.search("patreon|snapshot", c.value, re.I))
    full = openpyxl.load_workbook(source)
    text += " " + " ".join(c.comment.text for ws in full for row in ws.iter_rows() for c in row
                           if c.comment and re.search("patreon|snapshot", c.comment.text, re.I))
    quoted = [m.replace(",", "") for m in re.findall(r"\$([\d,]+(?:\.\d+)?)", text)]
    # Public analyst or market figures that share a sentence with a private one.
    public = {"1", "181", "470", "1000", "1.95", "148"}
    merged_m = str(round(other["B17"].value * 1000))
    terms = {str(abs(v)).removesuffix(".0") for v in secret + values} | (set(quoted) - public) | {merged_m}
    write("privacy-terms.json", {
        "terms": sorted(terms, key=lambda t: (-len(t), t)),
        "monthly": str(port["A4"].value).removesuffix(".0"),
        "deal": str(other["B18"].value),
    })
    print(f"Read {source.name}; wrote my-setup.json, workbook.json and privacy-terms.json to {PRIVATE}")


if __name__ == "__main__":
    main()
