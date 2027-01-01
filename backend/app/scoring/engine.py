"""Pure, event-sourced cricket ball-by-ball scoring engine.

Every statistic (batting scorecard, bowling scorecard, fall of wickets,
partnerships, phase splits, over summaries, and match awards) is deterministically
recomputed from the ordered sequence of delivery events.
"""
from __future__ import annotations

from dataclasses import dataclass, field
from typing import Any, Optional


NON_LEGAL_EXTRAS = {"wide", "noball"}
BOWLER_CREDITED_WICKETS = {"bowled", "caught", "caught and bowled", "lbw", "stumped", "hit wicket"}
NON_BATTER_RUN_EXTRAS = {"wide", "bye", "legbye", "penalty"}


def format_overs(legal_balls: int) -> str:
    """Format legal balls count as cricket overs string (e.g. 14 -> '2.2')."""
    overs = legal_balls // 6
    balls = legal_balls % 6
    return f"{overs}.{balls}"


def overs_to_float(legal_balls: int) -> float:
    """Exact overs as a decimal for run rate / economy calculations."""
    return legal_balls / 6.0 if legal_balls > 0 else 0.0


def get_phase(over_number: int, overs_limit: int = 20) -> str:
    """Classify an over (0-indexed) into Powerplay, Middle, or Death."""
    if overs_limit <= 20:
        if over_number < 6:
            return "powerplay"
        if over_number < 15:
            return "middle"
        return "death"
    if overs_limit <= 50:
        if over_number < 10:
            return "powerplay"
        if over_number < 40:
            return "middle"
        return "death"
    return "middle"


@dataclass
class DeliveryEvent:
    batter: str
    non_striker: str
    bowler: str
    batter_runs: int = 0
    extra_runs: int = 0
    extras_type: Optional[str] = None  # wide, noball, bye, legbye, penalty, None
    wicket_type: Optional[str] = None
    dismissed_player: Optional[str] = None
    fielder: Optional[str] = None
    shot_zone: Optional[str] = None
    pitch_line: Optional[str] = None
    pitch_length: Optional[str] = None
    commentary: Optional[str] = None
    sequence_number: int = 0
    over_number: int = 0
    delivery_number: int = 0
    delivery_id: Optional[str] = None

    @property
    def normalized_extras(self) -> Optional[str]:
        if not self.extras_type:
            return None
        val = self.extras_type.strip().lower().replace("-", "").replace("_", "")
        if val in ("wd", "wide", "wides"):
            return "wide"
        if val in ("nb", "noball", "noballs"):
            return "noball"
        if val in ("b", "bye", "byes"):
            return "bye"
        if val in ("lb", "legbye", "legbyes"):
            return "legbye"
        if val in ("pen", "penalty"):
            return "penalty"
        return val

    @property
    def is_legal(self) -> bool:
        return self.normalized_extras not in NON_LEGAL_EXTRAS

    @property
    def total_runs(self) -> int:
        return max(0, int(self.batter_runs)) + max(0, int(self.extra_runs))


def validate_delivery(ev: DeliveryEvent) -> None:
    """Validate cricket rules for a single delivery event."""
    if ev.batter_runs < 0 or ev.batter_runs > 7:
        raise ValueError(f"batter_runs must be between 0 and 7, got {ev.batter_runs}")
    if ev.extra_runs < 0 or ev.extra_runs > 20:
        raise ValueError(f"extra_runs must be between 0 and 20, got {ev.extra_runs}")
    ext = ev.normalized_extras
    if ext in ("wide", "noball") and ev.extra_runs < 1:
        ev.extra_runs = 1
    if ext == "wide" and ev.batter_runs > 0:
        raise ValueError("A wide delivery cannot credit batter_runs; add extra_runs instead.")
    if ev.wicket_type and not ev.dismissed_player:
        ev.dismissed_player = ev.batter


def format_dismissal_text(wicket_type: Optional[str], bowler: str, fielder: Optional[str]) -> str:
    if not wicket_type:
        return "not out"
    wt = wicket_type.strip().lower()
    if wt == "bowled":
        return f"b {bowler}"
    if wt == "caught":
        return f"c {fielder} b {bowler}" if fielder else f"c & b {bowler}"
    if wt == "caught and bowled":
        return f"c & b {bowler}"
    if wt == "lbw":
        return f"lbw b {bowler}"
    if wt == "stumped":
        return f"st {fielder} b {bowler}" if fielder else f"st b {bowler}"
    if wt == "run out":
        return f"run out ({fielder})" if fielder else "run out"
    if wt == "hit wicket":
        return f"hit wicket b {bowler}"
    return f"{wicket_type}"


def compute_next_strike(
    striker: str,
    non_striker: str,
    batter_runs: int,
    extra_runs: int,
    extras_type: Optional[str],
    legal_balls_after: int,
    dismissed_player: Optional[str] = None,
) -> tuple[str, str]:
    """Compute striker and non-striker after a delivery completes."""
    ext = extras_type.strip().lower() if extras_type else None
    runs_for_cross = 0
    if ext in ("bye", "legbye"):
        runs_for_cross = extra_runs
    elif ext == "wide":
        runs_for_cross = max(0, extra_runs - 1)
    elif ext == "noball":
        runs_for_cross = batter_runs + max(0, extra_runs - 1)
    else:
        runs_for_cross = batter_runs

    cur_striker, cur_non_striker = striker, non_striker
    if runs_for_cross % 2 == 1:
        cur_striker, cur_non_striker = cur_non_striker, cur_striker

    # End of over swap (only on legal delivery completing an over)
    if ext not in NON_LEGAL_EXTRAS and legal_balls_after > 0 and legal_balls_after % 6 == 0:
        cur_striker, cur_non_striker = cur_non_striker, cur_striker

    if dismissed_player:
        if cur_striker == dismissed_player:
            cur_striker = ""
        elif cur_non_striker == dismissed_player:
            cur_non_striker = ""
    return cur_striker, cur_non_striker


def compute_innings_state(
    deliveries: list[DeliveryEvent],
    overs_limit: int = 20,
    target_runs: Optional[int] = None,
) -> dict[str, Any]:
    """Replay an ordered list of deliveries and derive the complete innings scorecard & analytics."""
    total_runs = 0
    total_wickets = 0
    legal_balls = 0
    extras_breakdown = {"wide": 0, "noball": 0, "bye": 0, "legbye": 0, "penalty": 0}
    phases = {
        "powerplay": {"runs": 0, "wickets": 0, "balls": 0, "fours": 0, "sixes": 0, "dots": 0},
        "middle": {"runs": 0, "wickets": 0, "balls": 0, "fours": 0, "sixes": 0, "dots": 0},
        "death": {"runs": 0, "wickets": 0, "balls": 0, "fours": 0, "sixes": 0, "dots": 0},
    }

    batters: dict[str, dict[str, Any]] = {}
    bowlers: dict[str, dict[str, Any]] = {}
    over_buckets: dict[int, dict[str, Any]] = {}
    fall_of_wickets: list[dict[str, Any]] = []
    partnerships: list[dict[str, Any]] = []
    timeline: list[dict[str, Any]] = []

    current_partnership = {
        "wicket_number": 1,
        "batters": [],
        "runs": 0,
        "balls": 0,
        "contributions": {},
    }

    last_striker = ""
    last_non_striker = ""
    last_bowler = ""
    next_striker = ""
    next_non_striker = ""

    def ensure_batter(name: str) -> dict[str, Any]:
        if name not in batters:
            batters[name] = {
                "player": name,
                "runs": 0,
                "balls": 0,
                "fours": 0,
                "sixes": 0,
                "dots": 0,
                "strike_rate": 0.0,
                "boundary_pct": 0.0,
                "dot_pct": 0.0,
                "dismissal": "not out",
                "is_out": False,
                "vs_bowlers": {},
                "shot_zones": {},
            }
        return batters[name]

    def ensure_bowler(name: str) -> dict[str, Any]:
        if name not in bowlers:
            bowlers[name] = {
                "player": name,
                "legal_balls": 0,
                "overs": "0.0",
                "maidens": 0,
                "runs_conceded": 0,
                "wickets": 0,
                "economy": 0.0,
                "wides": 0,
                "noballs": 0,
                "dots": 0,
                "fours_conceded": 0,
                "sixes_conceded": 0,
                "over_runs": {},
                "over_legal_balls": {},
            }
        return bowlers[name]

    for idx, ev in enumerate(deliveries, start=1):
        ext = ev.normalized_extras
        is_legal = ext not in NON_LEGAL_EXTRAS
        over_idx = legal_balls // 6
        ball_in_over = (legal_balls % 6) + 1 if is_legal else (legal_balls % 6)
        phase = get_phase(over_idx, overs_limit)

        b_entry = ensure_batter(ev.batter)
        ensure_batter(ev.non_striker)
        bw_entry = ensure_bowler(ev.bowler)

        total_ev_runs = ev.total_runs
        total_runs += total_ev_runs
        phases[phase]["runs"] += total_ev_runs

        # Extras breakdown
        if ext in extras_breakdown:
            extras_breakdown[ext] += ev.extra_runs

        # Batter stats (wide does not count as ball faced)
        if ext != "wide":
            b_entry["balls"] += 1
            b_entry["runs"] += ev.batter_runs
            if ev.batter_runs == 4:
                b_entry["fours"] += 1
                phases[phase]["fours"] += 1
            elif ev.batter_runs == 6:
                b_entry["sixes"] += 1
                phases[phase]["sixes"] += 1
            elif ev.batter_runs == 0 and ext not in ("bye", "legbye"):
                b_entry["dots"] += 1

            vs_b = b_entry["vs_bowlers"].setdefault(ev.bowler, {"runs": 0, "balls": 0, "fours": 0, "sixes": 0, "wickets": 0})
            vs_b["runs"] += ev.batter_runs
            vs_b["balls"] += 1
            if ev.batter_runs == 4:
                vs_b["fours"] += 1
            elif ev.batter_runs == 6:
                vs_b["sixes"] += 1

            if ev.shot_zone:
                b_entry["shot_zones"][ev.shot_zone] = b_entry["shot_zones"].get(ev.shot_zone, 0) + ev.batter_runs

        # Bowler stats (byes, legbyes, penalty are NOT charged to bowler)
        bowler_charged = ev.batter_runs + (ev.extra_runs if ext in ("wide", "noball") else 0)
        bw_entry["runs_conceded"] += bowler_charged
        bw_entry["over_runs"][over_idx] = bw_entry["over_runs"].get(over_idx, 0) + bowler_charged
        if ext == "wide":
            bw_entry["wides"] += ev.extra_runs
        elif ext == "noball":
            bw_entry["noballs"] += 1
        if ev.batter_runs == 4:
            bw_entry["fours_conceded"] += 1
        elif ev.batter_runs == 6:
            bw_entry["sixes_conceded"] += 1
        if is_legal:
            bw_entry["legal_balls"] += 1
            bw_entry["over_legal_balls"][over_idx] = bw_entry["over_legal_balls"].get(over_idx, 0) + 1
            if bowler_charged == 0:
                bw_entry["dots"] += 1
                phases[phase]["dots"] += 1

        # Over summary bucket
        ob = over_buckets.setdefault(
            over_idx,
            {
                "over": over_idx + 1,
                "runs": 0,
                "wickets": 0,
                "legal_balls": 0,
                "cumulative_runs": 0,
                "cumulative_wickets": 0,
                "bowler": ev.bowler,
                "deliveries": [],
            },
        )
        ob["runs"] += total_ev_runs

        # Legal ball progression
        if is_legal:
            legal_balls += 1
            ob["legal_balls"] += 1
            phases[phase]["balls"] += 1

        # Partnership tracking
        pair = sorted({ev.batter, ev.non_striker})
        if not current_partnership["batters"]:
            current_partnership["batters"] = pair
        current_partnership["runs"] += total_ev_runs
        if is_legal:
            current_partnership["balls"] += 1
        current_partnership["contributions"][ev.batter] = current_partnership["contributions"].get(ev.batter, 0) + ev.batter_runs

        # Wicket handling
        is_wicket = bool(ev.wicket_type)
        dismissed_name = None
        if is_wicket:
            wt_norm = ev.wicket_type.strip().lower()
            dismissed_name = ev.dismissed_player or ev.batter
            if wt_norm != "retired hurt":
                total_wickets += 1
                phases[phase]["wickets"] += 1
                ob["wickets"] += 1
                d_entry = ensure_batter(dismissed_name)
                d_entry["is_out"] = True
                d_entry["dismissal"] = format_dismissal_text(ev.wicket_type, ev.bowler, ev.fielder)
                if wt_norm in BOWLER_CREDITED_WICKETS:
                    bw_entry["wickets"] += 1
                    vs_b = b_entry["vs_bowlers"].setdefault(ev.bowler, {"runs": 0, "balls": 0, "fours": 0, "sixes": 0, "wickets": 0})
                    vs_b["wickets"] += 1

                fall_of_wickets.append({
                    "wicket_number": total_wickets,
                    "score": total_runs,
                    "overs": format_overs(legal_balls),
                    "batter": dismissed_name,
                    "dismissal": d_entry["dismissal"],
                    "bowler": ev.bowler,
                })
                partnerships.append({
                    **current_partnership,
                    "batters": list(current_partnership["batters"]),
                    "contributions": dict(current_partnership["contributions"]),
                    "ended_at_score": total_runs,
                    "is_active": False,
                })
                current_partnership = {
                    "wicket_number": total_wickets + 1,
                    "batters": [],
                    "runs": 0,
                    "balls": 0,
                    "contributions": {},
                }

        ob["cumulative_runs"] = total_runs
        ob["cumulative_wickets"] = total_wickets

        # Symbol for ball-by-ball timeline
        if is_wicket:
            symbol = "W"
        elif ext == "wide":
            symbol = f"{ev.extra_runs}wd" if ev.extra_runs > 1 else "wd"
        elif ext == "noball":
            symbol = f"{total_ev_runs}nb"
        elif ext == "bye":
            symbol = f"{ev.extra_runs}b"
        elif ext == "legbye":
            symbol = f"{ev.extra_runs}lb"
        elif ext == "penalty":
            symbol = f"{ev.extra_runs}p"
        else:
            symbol = str(ev.batter_runs)

        ob["deliveries"].append(symbol)
        timeline.append({
            "delivery_id": ev.delivery_id,
            "sequence": idx,
            "over_label": f"{over_idx}.{ball_in_over}",
            "over": over_idx + 1,
            "batter": ev.batter,
            "non_striker": ev.non_striker,
            "bowler": ev.bowler,
            "batter_runs": ev.batter_runs,
            "extra_runs": ev.extra_runs,
            "total_runs": total_ev_runs,
            "extras_type": ext,
            "is_legal": is_legal,
            "wicket_type": ev.wicket_type,
            "dismissed_player": dismissed_name,
            "fielder": ev.fielder,
            "symbol": symbol,
            "score_after": f"{total_runs}/{total_wickets}",
            "shot_zone": ev.shot_zone,
            "pitch_line": ev.pitch_line,
            "pitch_length": ev.pitch_length,
            "commentary": ev.commentary,
        })

        last_striker = ev.batter
        last_non_striker = ev.non_striker
        last_bowler = ev.bowler
        next_striker, next_non_striker = compute_next_strike(
            ev.batter, ev.non_striker, ev.batter_runs, ev.extra_runs, ext, legal_balls, dismissed_name
        )

    if current_partnership["runs"] > 0 or current_partnership["balls"] > 0 or current_partnership["batters"]:
        partnerships.append({
            **current_partnership,
            "batters": list(current_partnership["batters"]),
            "contributions": dict(current_partnership["contributions"]),
            "ended_at_score": total_runs,
            "is_active": True,
        })

    # Finalize batter derived metrics
    batting_card = []
    for b in batters.values():
        balls = b["balls"]
        b["strike_rate"] = round((b["runs"] / balls) * 100.0, 2) if balls > 0 else 0.0
        b["boundary_pct"] = round(((b["fours"] + b["sixes"]) / balls) * 100.0, 2) if balls > 0 else 0.0
        b["dot_pct"] = round((b["dots"] / balls) * 100.0, 2) if balls > 0 else 0.0
        batting_card.append(b)

    # Finalize bowler derived metrics (including maidens)
    bowling_card = []
    for bw in bowlers.values():
        maidens = sum(
            1
            for ov_i, ov_balls in bw["over_legal_balls"].items()
            if ov_balls >= 6 and bw["over_runs"].get(ov_i, 0) == 0
        )
        bw["maidens"] = maidens
        bw["overs"] = format_overs(bw["legal_balls"])
        ov_dec = overs_to_float(bw["legal_balls"])
        bw["economy"] = round(bw["runs_conceded"] / ov_dec, 2) if ov_dec > 0 else 0.0
        bw.pop("over_runs", None)
        bw.pop("over_legal_balls", None)
        bowling_card.append(bw)

    overs_dec = overs_to_float(legal_balls)
    crr = round(total_runs / overs_dec, 2) if overs_dec > 0 else 0.0
    max_legal_balls = overs_limit * 6
    balls_remaining = max(0, max_legal_balls - legal_balls)

    runs_required = None
    rrr = None
    if target_runs is not None:
        runs_required = max(0, target_runs - total_runs)
        if balls_remaining > 0:
            rrr = round(runs_required / (balls_remaining / 6.0), 2)
        else:
            rrr = 0.0

    projected_score = int(round(crr * overs_limit)) if overs_dec > 0 else 0
    is_innings_complete = (
        total_wickets >= 10
        or legal_balls >= max_legal_balls
        or (target_runs is not None and total_runs >= target_runs)
    )

    return {
        "total_runs": total_runs,
        "total_wickets": total_wickets,
        "legal_balls": legal_balls,
        "overs": format_overs(legal_balls),
        "overs_limit": overs_limit,
        "balls_remaining": balls_remaining,
        "extras": extras_breakdown,
        "extras_total": sum(extras_breakdown.values()),
        "current_run_rate": crr,
        "target_runs": target_runs,
        "runs_required": runs_required,
        "required_run_rate": rrr,
        "projected_score": projected_score,
        "is_complete": is_innings_complete,
        "phases": phases,
        "batting_card": batting_card,
        "bowling_card": bowling_card,
        "fall_of_wickets": fall_of_wickets,
        "partnerships": partnerships,
        "over_summary": [over_buckets[k] for k in sorted(over_buckets.keys())],
        "timeline": timeline,
        "last_striker": last_striker,
        "last_non_striker": last_non_striker,
        "last_bowler": last_bowler,
        "next_striker": next_striker,
        "next_non_striker": next_non_striker,
    }


def suggest_awards(innings_states: list[dict[str, Any]]) -> list[dict[str, Any]]:
    """Suggest match awards from derived innings states using composite impact scoring."""
    batter_totals: dict[str, dict[str, Any]] = {}
    bowler_totals: dict[str, dict[str, Any]] = {}
    best_partnership = None

    for inn in innings_states:
        for b in inn.get("batting_card", []):
            p = batter_totals.setdefault(b["player"], {"runs": 0, "balls": 0, "fours": 0, "sixes": 0})
            p["runs"] += b["runs"]
            p["balls"] += b["balls"]
            p["fours"] += b["fours"]
            p["sixes"] += b["sixes"]

        for bw in inn.get("bowling_card", []):
            p = bowler_totals.setdefault(bw["player"], {"wickets": 0, "runs": 0, "legal_balls": 0, "dots": 0})
            p["wickets"] += bw["wickets"]
            p["runs"] += bw["runs_conceded"]
            p["legal_balls"] += bw["legal_balls"]
            p["dots"] += bw["dots"]

        for part in inn.get("partnerships", []):
            if best_partnership is None or part["runs"] > best_partnership["runs"]:
                best_partnership = part

    impact_scores: dict[str, float] = {}
    for name, b in batter_totals.items():
        sr = (b["runs"] / b["balls"] * 100.0) if b["balls"] > 0 else 0.0
        bonus = 10.0 if b["runs"] >= 50 else (25.0 if b["runs"] >= 100 else 0.0)
        impact_scores[name] = impact_scores.get(name, 0.0) + b["runs"] * 1.1 + b["sixes"] * 2.0 + b["fours"] * 1.0 + (sr - 120.0) * 0.05 + bonus

    for name, bw in bowler_totals.items():
        ov = bw["legal_balls"] / 6.0 if bw["legal_balls"] > 0 else 0.0
        econ = (bw["runs"] / ov) if ov > 0 else 9.0
        econ_bonus = max(-5.0, (8.5 - econ) * 3.0) if ov >= 1 else 0.0
        impact_scores[name] = impact_scores.get(name, 0.0) + bw["wickets"] * 22.0 + bw["dots"] * 1.2 + econ_bonus

    awards: list[dict[str, Any]] = []
    if impact_scores:
        potm_name, potm_score = max(impact_scores.items(), key=lambda x: x[1])
        awards.append({
            "award_type": "Player of the Match",
            "player_name": potm_name,
            "score": round(potm_score, 2),
            "reason": "Highest combined batting and bowling match impact score.",
        })

    if batter_totals:
        bb_name, bb = max(batter_totals.items(), key=lambda x: (x[1]["runs"], -x[1]["balls"]))
        awards.append({
            "award_type": "Best Batter",
            "player_name": bb_name,
            "score": float(bb["runs"]),
            "reason": f"{bb['runs']} runs ({bb['balls']} balls, {bb['fours']} fours, {bb['sixes']} sixes).",
        })

    if bowler_totals:
        bw_name, bw = max(bowler_totals.items(), key=lambda x: (x[1]["wickets"], -x[1]["runs"]))
        awards.append({
            "award_type": "Best Bowler",
            "player_name": bw_name,
            "score": float(bw["wickets"]),
            "reason": f"{bw['wickets']}/{bw['runs']} in {format_overs(bw['legal_balls'])} overs.",
        })

    allrounders = set(batter_totals.keys()) & set(bowler_totals.keys())
    if allrounders:
        ar_name = max(allrounders, key=lambda n: impact_scores.get(n, 0.0))
        awards.append({
            "award_type": "Best All-rounder",
            "player_name": ar_name,
            "score": round(impact_scores[ar_name], 2),
            "reason": "Top impact among players who both batted and bowled.",
        })

    if best_partnership and best_partnership["runs"] > 0:
        awards.append({
            "award_type": "Best Partnership",
            "player_name": " & ".join(best_partnership["batters"]),
            "score": float(best_partnership["runs"]),
            "reason": f"{best_partnership['runs']} runs off {best_partnership['balls']} balls.",
        })

    return awards
