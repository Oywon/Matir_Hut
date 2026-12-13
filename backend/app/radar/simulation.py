import json
from pathlib import Path
from statistics import mean
from typing import Annotated

from fastapi import APIRouter, HTTPException, Query

router = APIRouter()
# The file uses the JSON subset of YAML to keep configuration dependency-free.
CONFIG = json.loads(Path(__file__).with_name("simulation.yaml").read_text(encoding="utf-8"))


def impact(district: str, day: int, parameters: dict) -> dict:
    config = CONFIG
    scenario = config["scenarios"].get(district)
    start = config["spike_start"]
    flag = start + parameters["radar_lag"]
    action = flag + parameters["response_days"]
    deter = parameters["deter_share"]
    end = start + config["spike_length"]
    points = []
    if scenario:
        for index in range(1, config["horizon_days"] + 1):
            ramp = min(1, max(0, (index - start + 1) / config["ramp_days"]))
            baseline = ramp * max(0, 1 - max(0, index - end) / config["decay_without_days"])
            intervention = baseline
            if index >= action and deter > 0:
                intervention = min(
                    baseline, ramp * (1 - deter) * max(0, 1 - (index - action) / config["decay_with_days"]),
                )
            points.append({
                "day": index,
                **{f"{market}_{mode}": round(base * (1 + config["spike_premium"] * effect), 2)
                   for market, base in (("farm_gate", scenario["farm_gate"]), ("retail", scenario["retail"]))
                   for mode, effect in (("without", baseline), ("with", intervention))},
            })
    visible = points[:day]
    threshold = scenario["retail"] * config["spike_threshold"] if scenario else 0
    saved = sum(point["retail_without"] > threshold for point in visible) - sum(
        point["retail_with"] > threshold for point in visible
    )
    month = visible[max(start - 1, day - config["monthly_days"]):]
    counters = {
        "spike_days_saved": saved,
        "farmer_gain_per_ton": round(scenario["farm_gate"] * 1000 * config["farmer_gain_rate"]
                                    * saved / config["monthly_days"], 2) if scenario else 0,
        "household_saving": round(mean(p["retail_without"] - p["retail_with"] for p in month)
                                 * parameters["household_kg"], 2) if month else 0,
        "lots_released_early": round(deter * scenario["lots_over_threshold"], 2) if scenario and day >= action else 0,
    }
    return {
        "district": district, "day": day, "scenario_available": scenario is not None,
        "simulated": True, "source": "rules", "formula_version": "v1",
        "flag_day": flag if scenario else None, "action_day": action if scenario else None,
        "points": points, "counters": counters, "parameters": parameters,
        "controls": config["controls"], "districts": list(config["scenarios"]),
        "assumptions": {key: value for key, value in config.items() if key not in {"controls", "scenarios"}},
        "scenario_inputs": scenario,
    }


@router.get("/simulation/impact")
def simulation_impact(
    district: Annotated[str, Query(min_length=2, max_length=80)] = "Faridpur",
    day: Annotated[int, Query(ge=1, le=CONFIG["horizon_days"])] = CONFIG["horizon_days"],
    deter_share: float | None = None,
    response_days: int | None = None,
    radar_lag: int | None = None,
    household_kg: float | None = None,
):
    supplied = {"deter_share": deter_share, "response_days": response_days,
                "radar_lag": radar_lag, "household_kg": household_kg}
    parameters = {}
    for key, spec in CONFIG["controls"].items():
        value = spec["default"] if supplied[key] is None else supplied[key]
        if not spec["min"] <= value <= spec["max"]:
            raise HTTPException(422, f"{key} must be between {spec['min']} and {spec['max']}")
        parameters[key] = value
    return impact(district, day, parameters)
