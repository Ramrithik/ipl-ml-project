"""ML prediction engine reusing the trained models in models/ with graceful fallback."""
from __future__ import annotations

import json
import math
import pickle
from pathlib import Path
from typing import Any, Optional

import pandas as pd

from app.config import settings

FORM_WINDOW = 5


class CricketPredictor:
    def __init__(self, model_dir: str | Path | None = None):
        self.model_dir = Path(model_dir or settings.MODEL_PATH)
        self.loaded = False
        self.load_errors: dict[str, str] = {}
        self.artifacts: dict[str, Any] = {}
        self._load()

    def _load_pkl(self, name: str):
        path = self.model_dir / name
        if not path.exists():
            return None
        try:
            with open(path, "rb") as f:
                return pickle.load(f)
        except Exception as exc:
            self.load_errors[name] = str(exc)
            return None

    def _fallback_teams_and_venues(self) -> tuple[list[str], list[str]]:
        db_path = Path(settings.ANALYTICS_DB_PATH)
        if not db_path.exists():
            return [], []
        import sqlite3
        conn = sqlite3.connect(str(db_path))
        try:
            teams = [
                r[0]
                for r in conn.execute(
                    "SELECT DISTINCT team1 FROM historical_matches WHERE dataset_group='IPL' "
                    "UNION SELECT DISTINCT team2 FROM historical_matches WHERE dataset_group='IPL' "
                    "ORDER BY 1"
                ).fetchall()
            ]
            venues = [
                r[0]
                for r in conn.execute(
                    "SELECT venue, COUNT(*) as c FROM historical_matches WHERE dataset_group='IPL' "
                    "GROUP BY venue ORDER BY c DESC LIMIT 40"
                ).fetchall()
            ]
            return teams, venues
        finally:
            conn.close()

    def _load(self) -> None:
        self.artifacts["prematch_model"] = self._load_pkl("prematch_model.pkl")
        self.artifacts["prematch_features"] = self._load_pkl("prematch_features.pkl")
        self.artifacts["inplay_model"] = self._load_pkl("inplay_model.pkl")
        self.artifacts["inplay_features"] = self._load_pkl("inplay_features.pkl")
        self.artifacts["teams"] = self._load_pkl("teams_list.pkl") or []
        self.artifacts["venues"] = self._load_pkl("venues_list.pkl") or []
        self.artifacts["history"] = self._load_pkl("match_history.pkl")
        self.artifacts["batting_stats"] = self._load_pkl("batting_stats.pkl")
        self.artifacts["home_venues"] = self._load_pkl("home_venues.pkl") or {}
        self.artifacts["elo"] = self._load_pkl("elo_ratings.pkl") or {}
        self.artifacts["latest_bat"] = self._load_pkl("latest_bat_stats.pkl")
        self.artifacts["latest_bowl"] = self._load_pkl("latest_bowl_stats.pkl")
        self.artifacts["squad_bat"] = self._load_pkl("team_squad_bat.pkl") or {}
        self.artifacts["squad_bowl"] = self._load_pkl("team_squad_bowl.pkl") or {}

        # Always guarantee populated IPL teams & venues from the indexed analytics DB
        if not self.artifacts["teams"] or not self.artifacts["venues"]:
            fb_teams, fb_venues = self._fallback_teams_and_venues()
            if not self.artifacts["teams"]:
                self.artifacts["teams"] = fb_teams
            if not self.artifacts["venues"]:
                self.artifacts["venues"] = fb_venues

        bp_path = self.model_dir / "best_params.json"
        if bp_path.exists():
            try:
                with open(bp_path, "r", encoding="utf-8") as f:
                    self.artifacts["best_params"] = json.load(f)
            except Exception as exc:
                self.load_errors["best_params.json"] = str(exc)

        self.loaded = self.artifacts.get("prematch_model") is not None

    def get_model_info(self) -> dict[str, Any]:
        return {
            "loaded": self.loaded,
            "model_dir": str(self.model_dir),
            "teams_count": len(self.artifacts.get("teams", [])),
            "venues_count": len(self.artifacts.get("venues", [])),
            "prematch_features": self.artifacts.get("prematch_features") or [],
            "inplay_features": self.artifacts.get("inplay_features") or [],
            "best_params": self.artifacts.get("best_params"),
            "load_errors": self.load_errors,
            "top_elo": sorted(
                [{"team": k, "elo": round(float(v), 1)} for k, v in (self.artifacts.get("elo") or {}).items()],
                key=lambda x: x["elo"],
                reverse=True,
            )[:12],
        }

    def get_team_squad(self, team: str) -> list[str]:
        bat = list(self.artifacts.get("squad_bat", {}).get(team, []))
        bowl = list(self.artifacts.get("squad_bowl", {}).get(team, []))
        combined = sorted(set(bat + bowl))
        if combined:
            return combined

        # Fallback: derive real squad from indexed SQLite analytics DB (recent seasons first)
        db_path = Path(settings.ANALYTICS_DB_PATH)
        if not db_path.exists():
            return []
        import sqlite3
        conn = sqlite3.connect(str(db_path))
        try:
            bat_rows = conn.execute(
                """
                SELECT batter, SUM(runs) as r, MAX(year) as yr
                FROM historical_batting
                WHERE batting_team = ?
                GROUP BY batter
                ORDER BY yr DESC, r DESC
                LIMIT 28
                """,
                (team,),
            ).fetchall()
            bowl_rows = conn.execute(
                """
                SELECT bowler, SUM(wickets) as w, MAX(year) as yr
                FROM historical_bowling
                WHERE bowling_team = ?
                GROUP BY bowler
                ORDER BY yr DESC, w DESC
                LIMIT 18
                """,
                (team,),
            ).fetchall()
            return sorted(set([r[0] for r in bat_rows] + [r[0] for r in bowl_rows]))
        finally:
            conn.close()

    def _xi_strength(self, xi_list: list[str]) -> dict[str, float]:
        ba, bs, bw, be = 24.0, 128.0, 0.9, 8.2
        used_db = False

        # Compute TRUE cricket averages directly from the verified SQLite analytics DB
        db_path = Path(settings.ANALYTICS_DB_PATH)
        if db_path.exists() and xi_list:
            import sqlite3
            conn = sqlite3.connect(str(db_path))
            try:
                ph = ",".join("?" for _ in xi_list)
                b_row = conn.execute(
                    f"""
                    SELECT
                        SUM(runs) * 1.0 / MAX(SUM(dismissed), 1),
                        SUM(runs) * 100.0 / MAX(SUM(balls), 1)
                    FROM historical_batting
                    WHERE dataset_group = 'IPL' AND batter IN ({ph})
                    """,
                    xi_list,
                ).fetchone()
                if b_row and b_row[0] is not None and b_row[0] > 0:
                    ba = float(b_row[0])
                    bs = float(b_row[1] or 128.0)
                    used_db = True

                bw_row = conn.execute(
                    f"""
                    SELECT
                        SUM(wickets) * 1.0 / MAX(COUNT(*), 1),
                        SUM(runs_conceded) * 6.0 / MAX(SUM(legal_balls), 1)
                    FROM historical_bowling
                    WHERE dataset_group = 'IPL' AND bowler IN ({ph})
                    """,
                    xi_list,
                ).fetchone()
                if bw_row and bw_row[0] is not None and bw_row[1] is not None and bw_row[1] > 0:
                    bw = float(bw_row[0])
                    be = float(bw_row[1])
                    used_db = True
            finally:
                conn.close()

        if not used_db and xi_list:
            lb = self.artifacts.get("latest_bat")
            lbw = self.artifacts.get("latest_bowl")
            if lb is not None:
                sub = lb[lb["batter"].isin(xi_list)]
                if len(sub):
                    ba = min(60.0, float(sub["rolling_avg_runs"].dropna().mean() or 24.0))
                    bs = float(sub["rolling_avg_sr"].dropna().mean() or 128.0)
            if lbw is not None:
                sub = lbw[lbw["bowler"].isin(xi_list)]
                if len(sub):
                    bw = float(sub["rolling_avg_wkt"].dropna().mean() or 0.9)
                    be = float(sub["rolling_avg_econ"].dropna().mean() or 8.2)

        bat_depth = max(0.0, min(100.0, (ba / 40.0) * 55.0 + ((bs - 90.0) / 80.0) * 45.0))
        bowl_strength = max(0.0, min(100.0, (bw / 1.8) * 50.0 + ((10.5 - be) / 4.0) * 50.0))

        return {
            "bat_avg": round(ba, 2),
            "bat_sr": round(bs, 2),
            "bowl_wkt": round(bw, 2),
            "bowl_econ": round(be, 2),
            "batting_depth_score": round(bat_depth, 1),
            "bowling_strength_score": round(bowl_strength, 1),
        }

    def predict_win_probability(
        self,
        team1: str,
        team2: str,
        venue: str,
        toss_winner: Optional[str] = None,
        toss_decision: str = "bat",
        t1_xi: Optional[list[str]] = None,
        t2_xi: Optional[list[str]] = None,
        target_score: Optional[int] = None,
        target_wickets: int = 0,
        current_score: Optional[int] = None,
        current_wickets: int = 0,
        overs_completed: Optional[float] = None,
        overs_limit: int = 20,
    ) -> dict[str, Any]:
        t1_xi = t1_xi or []
        t2_xi = t2_xi or []
        elo = self.artifacts.get("elo") or {}
        t1_elo = float(elo.get(team1, 1500.0))
        t2_elo = float(elo.get(team2, 1500.0))
        elo_diff = t1_elo - t2_elo
        t1_str = self._xi_strength(t1_xi)
        t2_str = self._xi_strength(t2_xi)

        model_used = "heuristic-fallback"
        t1_prob = 1.0 / (1.0 + math.exp(-elo_diff / 180.0))
        venue_avg_score = 165.0
        v_bat_wr = 0.5

        if self.loaded:
            hist = self.artifacts.get("history")
            bat_stats = self.artifacts.get("batting_stats")
            home_venues = self.artifacts.get("home_venues") or {}

            t1_wr = t2_wr = t1_venue_wr = t1_form = t2_form = 0.5
            if hist is not None and len(hist):
                t1a = hist[(hist["team1"] == team1) | (hist["team2"] == team1)]
                t2a = hist[(hist["team1"] == team2) | (hist["team2"] == team2)]
                t1_wr = float((t1a["winner"] == team1).mean()) if len(t1a) else 0.5
                t2_wr = float((t2a["winner"] == team2).mean()) if len(t2a) else 0.5
                t1v = t1a[t1a["venue"] == venue]
                t1_venue_wr = float((t1v["winner"] == team1).mean()) if len(t1v) else t1_wr
                t1_form = float((t1a.tail(FORM_WINDOW)["winner"] == team1).mean()) if len(t1a) else 0.5
                t2_form = float((t2a.tail(FORM_WINDOW)["winner"] == team2).mean()) if len(t2a) else 0.5

                vp = hist[hist["venue"] == venue]
                if len(vp):
                    v_bat = vp[vp["toss_decision"] == "bat"]
                    v_bat_wr = float((v_bat["winner"] == v_bat["toss_winner"]).mean()) if len(v_bat) else 0.5
                    if bat_stats is not None:
                        v_ids = set(vp["id"])
                        vb = bat_stats[bat_stats["id"].isin(v_ids)]
                        if len(vb):
                            venue_avg_score = float(vb["runs_scored"].mean())

            is_home_t1 = 1 if home_venues.get(team1) == venue else 0
            vals = {
                "elo_diff": elo_diff,
                "team1_overall_wr": t1_wr,
                "team2_overall_wr": t2_wr,
                "team1_venue_wr": t1_venue_wr,
                "team1_form": t1_form,
                "team2_form": t2_form,
                "is_home_team1": is_home_t1,
                "venue_bat_wr": v_bat_wr,
                "venue_avg_score": venue_avg_score,
                "t1_xi_bat_avg": t1_str["bat_avg"],
                "t1_xi_bat_sr": t1_str["bat_sr"],
                "t1_xi_bowl_wkt": t1_str["bowl_wkt"],
                "t1_xi_bowl_econ": t1_str["bowl_econ"],
                "t2_xi_bat_avg": t2_str["bat_avg"],
                "t2_xi_bat_sr": t2_str["bat_sr"],
                "t2_xi_bowl_wkt": t2_str["bowl_wkt"],
                "t2_xi_bowl_econ": t2_str["bowl_econ"],
            }

            try:
                if target_score is not None and self.artifacts.get("inplay_model") is not None:
                    feats = self.artifacts["inplay_features"]
                    vals["target_score"] = target_score
                    vals["target_wickets"] = target_wickets
                    vals["target_vs_venue_avg"] = target_score - venue_avg_score
                    sample = pd.DataFrame([[vals.get(f, 0.0) for f in feats]], columns=feats)
                    t1_prob = float(self.artifacts["inplay_model"].predict_proba(sample)[0, 1])
                    model_used = "inplay_model.pkl (XGBoost Ensemble)"
                else:
                    feats = self.artifacts["prematch_features"]
                    td_bat = 1 if toss_decision == "bat" else 0
                    vals["toss_winner_is_team1"] = 1 if toss_winner == team1 else 0
                    vals["toss_decision_bat"] = td_bat
                    vals["is_optimal_toss"] = 1 if (v_bat_wr > 0.55 and td_bat) or (v_bat_wr < 0.45 and not td_bat) else 0
                    sample = pd.DataFrame([[vals.get(f, 0.0) for f in feats]], columns=feats)
                    t1_prob = float(self.artifacts["prematch_model"].predict_proba(sample)[0, 1])
                    model_used = "prematch_model.pkl (Stacked Ensemble)"
            except Exception:
                pass

        # Live chase pressure adjustment when ball-by-ball state is supplied
        if target_score is not None and current_score is not None and overs_completed is not None:
            runs_left = max(0, target_score - current_score)
            balls_left = max(0, int(round((overs_limit - overs_completed) * 6)))
            wickets_left = max(0, 10 - current_wickets)
            if runs_left == 0:
                chase_prob = 0.99
            elif balls_left == 0 or wickets_left == 0:
                chase_prob = 0.01
            else:
                rrr = runs_left / (balls_left / 6.0)
                par_rrr = 8.4 + (wickets_left - 5) * 0.65
                chase_prob = 1.0 / (1.0 + math.exp((rrr - par_rrr) * 0.45))
            t1_prob = 0.45 * t1_prob + 0.55 * chase_prob
            model_used += " + Live Chase Logistic"

        t1_prob = min(0.99, max(0.01, t1_prob))
        t2_prob = 1.0 - t1_prob

        factors = [
            {"feature": "ELO Rating Gap", "value": f"{elo_diff:+.1f}", "impact": "team1" if elo_diff >= 0 else "team2"},
            {"feature": "Venue Avg 1st Innings", "value": f"{venue_avg_score:.1f}", "impact": "neutral"},
            {"feature": "Venue Toss Bat Win %", "value": f"{v_bat_wr * 100:.1f}%", "impact": "neutral"},
            {
                "feature": "Batting Depth Delta",
                "value": f"{t1_str['batting_depth_score'] - t2_str['batting_depth_score']:+.1f}",
                "impact": "team1" if t1_str["batting_depth_score"] >= t2_str["batting_depth_score"] else "team2",
            },
            {
                "feature": "Bowling Strength Delta",
                "value": f"{t1_str['bowling_strength_score'] - t2_str['bowling_strength_score']:+.1f}",
                "impact": "team1" if t1_str["bowling_strength_score"] >= t2_str["bowling_strength_score"] else "team2",
            },
        ]

        return {
            "team1": team1,
            "team2": team2,
            "venue": venue,
            "team1_win_prob": round(t1_prob * 100.0, 1),
            "team2_win_prob": round(t2_prob * 100.0, 1),
            "model_used": model_used,
            "team1_elo": round(t1_elo, 1),
            "team2_elo": round(t2_elo, 1),
            "venue_avg_score": round(venue_avg_score, 1),
            "team1_strength": t1_str,
            "team2_strength": t2_str,
            "factors": factors,
        }


predictor = CricketPredictor()
