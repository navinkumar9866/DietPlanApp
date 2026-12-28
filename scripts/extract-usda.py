"""Pull the USDA records named in kb/ingredients.yaml into kb/usda.json.

Usage: python3 scripts/extract-usda.py FoodData_Central_sr_legacy_food_json_2018-04.json
Download: https://fdc.nal.usda.gov/download-datasets (SR Legacy, JSON). Public domain (CC0).
"""
import json, re, sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
IDS = {1008: "kcal", 1003: "protein", 1004: "fat", 1005: "carbs", 1079: "fibre", 1093: "sodium", 1089: "iron", 1087: "calcium"}
want = {int(x) for x in re.findall(r"fdc: (\d+)", (ROOT / "kb/ingredients.yaml").read_text())}
data = json.load(open(sys.argv[1]))
out = {}
for food in data[next(iter(data))]:
    if food["fdcId"] in want:
        n = {IDS[x["nutrient"]["id"]]: x["amount"] for x in food["foodNutrients"] if x["nutrient"]["id"] in IDS and "amount" in x}
        out[str(food["fdcId"])] = {"description": food["description"], **n}
        missing = set(IDS.values()) - set(n)
        if missing:
            print("no value for", sorted(missing), "in", food["description"])
if want - set(map(int, out)):
    sys.exit(f"ids not found: {want - set(map(int, out))}")
(ROOT / "kb/usda.json").write_text(json.dumps(dict(sorted(out.items())), indent=1) + "\n")
print(len(out), "records")
