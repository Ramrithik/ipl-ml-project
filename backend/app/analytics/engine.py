"""Historical cricket analytics engine backed by the ingested SQLite dataset."""
from __future__ import annotations

from pathlib import Path
from typing import Any, Optional

from app.config import settings
from app.database.db import get_analytics_conn


def is_analytics_ready() -> bool:
    return Path(settings.ANALYTICS_DB_PATH).exists()


def get_dataset_summary() -> dict[str, Any]:
    if not is_analytics_ready():
        return {"ready": False, "metadata": {}, "by_group": [], "by_type": [], "seasons": []}

    conn = get_analytics_conn()
    try:
        meta = {r["key"]: r["value"] for r in conn.execute("SELECT key, value FROM dataset_metadata").fetchall()}
        by_group = [
            dict(r)
            for r in conn.execute(
                "SELECT dataset_group, COUNT(*) as matches, MIN(year) as min_year, MAX(year) as max_year "
                "FROM historical_matches GROUP BY dataset_group"
            ).fetchall()
        ]
        by_type = [
            dict(r)
            for r in conn.execute(
                "SELECT match_type, dataset_group, COUNT(*) as matches "
                "FROM historical_matches GROUP BY match_type, dataset_group ORDER BY matches DESC"
            ).fetchall()
        ]
        seasons = [
            r["season"]
            for r in conn.execute(
                "SELECT DISTINCT season FROM historical_matches WHERE season != '' ORDER BY season DESC LIMIT 25"
            ).fetchall()
        ]
        total_bat_rows = conn.execute("SELECT COUNT(*) as c FROM historical_batting").fetchone()["c"]
        total_bowl_rows = conn.execute("SELECT COUNT(*) as c FROM historical_bowling").fetchone()["c"]
        total_matchups = conn.execute("SELECT COUNT(*) as c FROM historical_matchups").fetchone()["c"]
        return {
            "ready": True,
            "metadata": meta,
            "by_group": by_group,
            "by_type": by_type,
            "seasons": seasons,
            "total_batting_records": total_bat_rows,
            "total_bowling_records": total_bowl_rows,
            "total_matchups": total_matchups,
        }
    finally:
        conn.close()


def get_command_centre(dataset_group: Optional[str] = None) -> dict[str, Any]:
    if not is_analytics_ready():
        return {"ready": False, "recent_matches": [], "top_batters": [], "top_bowlers": [], "standings": []}

    conn = get_analytics_conn()
    try:
        where = "WHERE dataset_group = ?" if dataset_group in ("IPL", "International") else ""
        params = (dataset_group,) if where else ()

        kpis = dict(
            conn.execute(
                f"""
                SELECT
                    COUNT(*) as total_matches,
                    COUNT(DISTINCT venue) as total_venues,
                    COUNT(DISTINCT team1) as total_teams,
                    ROUND(AVG(CASE WHEN team1_score > 0 THEN team1_score END), 1) as avg_first_innings,
                    ROUND(AVG(CASE WHEN target_score > 0 THEN chased_successfully * 100.0 END), 1) as chase_win_pct
                FROM historical_matches {where}
                """,
                params,
            ).fetchone()
        )

        recent_matches = [
            dict(r)
            for r in conn.execute(
                f"""
                SELECT match_id, dataset_group, match_type, event_name, season, match_date, venue,
                       team1, team2, winner, win_by_runs, win_by_wickets, result_type,
                       team1_score, team1_wickets, team2_score, team2_wickets, player_of_match
                FROM historical_matches {where}
                ORDER BY match_date DESC, match_id DESC
                LIMIT 10
                """,
                params,
            ).fetchall()
        ]

        top_batters = [
            dict(r)
            for r in conn.execute(
                f"""
                SELECT batter,
                       COUNT(DISTINCT match_id) as matches,
                       SUM(runs) as runs,
                       SUM(balls) as balls,
                       SUM(fours) as fours,
                       SUM(sixes) as sixes,
                       ROUND(CASE WHEN SUM(balls) > 0 THEN SUM(runs) * 100.0 / SUM(balls) ELSE 0 END, 2) as strike_rate,
                       ROUND(CASE WHEN SUM(dismissed) > 0 THEN SUM(runs) * 1.0 / SUM(dismissed) ELSE SUM(runs) END, 2) as average
                FROM historical_batting {where}
                GROUP BY batter
                HAVING SUM(runs) >= 200
                ORDER BY runs DESC
                LIMIT 10
                """,
                params,
            ).fetchall()
        ]

        top_bowlers = [
            dict(r)
            for r in conn.execute(
                f"""
                SELECT bowler,
                       COUNT(DISTINCT match_id) as matches,
                       SUM(wickets) as wickets,
                       SUM(runs_conceded) as runs,
                       SUM(legal_balls) as legal_balls,
                       ROUND(CASE WHEN SUM(legal_balls) > 0 THEN SUM(runs_conceded) * 6.0 / SUM(legal_balls) ELSE 0 END, 2) as economy,
                       ROUND(CASE WHEN SUM(wickets) > 0 THEN SUM(runs_conceded) * 1.0 / SUM(wickets) ELSE 0 END, 2) as average
                FROM historical_bowling {where}
                GROUP BY bowler
                HAVING SUM(wickets) >= 10
                ORDER BY wickets DESC
                LIMIT 10
                """,
                params,
            ).fetchall()
        ]

        # Team standings table from historical matches
        standings_rows = conn.execute(
            f"""
            SELECT team,
                   SUM(played) as played,
                   SUM(won) as won,
                   SUM(lost) as lost,
                   ROUND(SUM(won) * 100.0 / MAX(SUM(played), 1), 1) as win_pct
            FROM (
                SELECT team1 as team, 1 as played,
                       CASE WHEN winner = team1 THEN 1 ELSE 0 END as won,
                       CASE WHEN winner != '' AND winner != team1 THEN 1 ELSE 0 END as lost
                FROM historical_matches {where}
                UNION ALL
                SELECT team2 as team, 1 as played,
                       CASE WHEN winner = team2 THEN 1 ELSE 0 END as won,
                       CASE WHEN winner != '' AND winner != team2 THEN 1 ELSE 0 END as lost
                FROM historical_matches {where}
            )
            GROUP BY team
            HAVING played >= 5
            ORDER BY won DESC, win_pct DESC
            LIMIT 12
            """,
            params + params,
        ).fetchall()

        return {
            "ready": True,
            "dataset_group": dataset_group or "ALL",
            "kpis": kpis,
            "recent_matches": recent_matches,
            "top_batters": top_batters,
            "top_bowlers": top_bowlers,
            "standings": [dict(r) for r in standings_rows],
        }
    finally:
        conn.close()


def search_players(query: str = "", role: str = "all", limit: int = 30) -> list[dict[str, Any]]:
    if not is_analytics_ready():
        return []
    conn = get_analytics_conn()
    try:
        like = f"%{query.strip()}%"
        if role == "bowler":
            rows = conn.execute(
                """
                SELECT bowler as name, SUM(wickets) as metric, COUNT(DISTINCT match_id) as matches
                FROM historical_bowling
                WHERE bowler LIKE ?
                GROUP BY bowler
                ORDER BY metric DESC
                LIMIT ?
                """,
                (like, limit),
            ).fetchall()
        else:
            rows = conn.execute(
                """
                SELECT batter as name, SUM(runs) as metric, COUNT(DISTINCT match_id) as matches
                FROM historical_batting
                WHERE batter LIKE ?
                GROUP BY batter
                ORDER BY metric DESC
                LIMIT ?
                """,
                (like, limit),
            ).fetchall()
        return [dict(r) for r in rows]
    finally:
        conn.close()


def get_batsman_studio(batter: str, dataset_group: Optional[str] = None) -> dict[str, Any]:
    if not is_analytics_ready():
        return {"found": False, "batter": batter}
    conn = get_analytics_conn()
    try:
        where = "WHERE batter = ?"
        params: list[Any] = [batter]
        if dataset_group in ("IPL", "International"):
            where += " AND dataset_group = ?"
            params.append(dataset_group)

        summary = conn.execute(
            f"""
            SELECT
                COUNT(DISTINCT match_id) as matches,
                SUM(runs) as runs,
                SUM(balls) as balls,
                SUM(fours) as fours,
                SUM(sixes) as sixes,
                SUM(dots) as dots,
                SUM(dismissed) as dismissals,
                MAX(runs) as high_score,
                SUM(CASE WHEN runs >= 50 AND runs < 100 THEN 1 ELSE 0 END) as fifties,
                SUM(CASE WHEN runs >= 100 THEN 1 ELSE 0 END) as hundreds,
                SUM(pp_runs) as pp_runs, SUM(pp_balls) as pp_balls,
                SUM(mid_runs) as mid_runs, SUM(mid_balls) as mid_balls,
                SUM(death_runs) as death_runs, SUM(death_balls) as death_balls
            FROM historical_batting {where}
            """,
            params,
        ).fetchone()

        if not summary or not summary["matches"]:
            return {"found": False, "batter": batter}

        s = dict(summary)
        balls = s["balls"] or 0
        runs = s["runs"] or 0
        s["strike_rate"] = round(runs * 100.0 / balls, 2) if balls > 0 else 0.0
        s["average"] = round(runs / s["dismissals"], 2) if s["dismissals"] else float(runs)
        s["boundary_pct"] = round((s["fours"] + s["sixes"]) * 100.0 / balls, 2) if balls > 0 else 0.0
        s["dot_pct"] = round(s["dots"] * 100.0 / balls, 2) if balls > 0 else 0.0

        phases = [
            {
                "phase": "Powerplay",
                "runs": s["pp_runs"] or 0,
                "balls": s["pp_balls"] or 0,
                "strike_rate": round((s["pp_runs"] or 0) * 100.0 / s["pp_balls"], 2) if s["pp_balls"] else 0.0,
            },
            {
                "phase": "Middle",
                "runs": s["mid_runs"] or 0,
                "balls": s["mid_balls"] or 0,
                "strike_rate": round((s["mid_runs"] or 0) * 100.0 / s["mid_balls"], 2) if s["mid_balls"] else 0.0,
            },
            {
                "phase": "Death",
                "runs": s["death_runs"] or 0,
                "balls": s["death_balls"] or 0,
                "strike_rate": round((s["death_runs"] or 0) * 100.0 / s["death_balls"], 2) if s["death_balls"] else 0.0,
            },
        ]

        yearly = [
            dict(r)
            for r in conn.execute(
                f"""
                SELECT year,
                       SUM(runs) as runs,
                       SUM(balls) as balls,
                       ROUND(CASE WHEN SUM(balls) > 0 THEN SUM(runs) * 100.0 / SUM(balls) ELSE 0 END, 2) as strike_rate,
                       COUNT(DISTINCT match_id) as matches
                FROM historical_batting {where} AND year > 0
                GROUP BY year
                ORDER BY year
                """,
                params,
            ).fetchall()
        ]

        mu_where = "WHERE batter = ?"
        mu_params: list[Any] = [batter]
        if dataset_group in ("IPL", "International"):
            mu_where += " AND dataset_group = ?"
            mu_params.append(dataset_group)

        matchups = [
            dict(r)
            for r in conn.execute(
                f"""
                SELECT bowler,
                       SUM(runs) as runs,
                       SUM(balls) as balls,
                       SUM(fours) as fours,
                       SUM(sixes) as sixes,
                       SUM(wickets) as dismissals,
                       ROUND(CASE WHEN SUM(balls) > 0 THEN SUM(runs) * 100.0 / SUM(balls) ELSE 0 END, 2) as strike_rate
                FROM historical_matchups {mu_where}
                GROUP BY bowler
                HAVING SUM(balls) >= 12
                ORDER BY runs DESC
                LIMIT 15
                """,
                mu_params,
            ).fetchall()
        ]

        return {
            "found": True,
            "batter": batter,
            "dataset_group": dataset_group or "ALL",
            "summary": s,
            "phases": phases,
            "yearly_trend": yearly,
            "vs_bowlers": matchups,
        }
    finally:
        conn.close()


def get_bowler_studio(bowler: str, dataset_group: Optional[str] = None) -> dict[str, Any]:
    if not is_analytics_ready():
        return {"found": False, "bowler": bowler}
    conn = get_analytics_conn()
    try:
        where = "WHERE bowler = ?"
        params: list[Any] = [bowler]
        if dataset_group in ("IPL", "International"):
            where += " AND dataset_group = ?"
            params.append(dataset_group)

        summary = conn.execute(
            f"""
            SELECT
                COUNT(DISTINCT match_id) as matches,
                SUM(legal_balls) as legal_balls,
                SUM(runs_conceded) as runs_conceded,
                SUM(wickets) as wickets,
                SUM(wides) as wides,
                SUM(noballs) as noballs,
                SUM(dots) as dots,
                SUM(fours) as fours_conceded,
                SUM(sixes) as sixes_conceded,
                SUM(pp_runs) as pp_runs, SUM(pp_balls) as pp_balls, SUM(pp_wickets) as pp_wickets,
                SUM(mid_runs) as mid_runs, SUM(mid_balls) as mid_balls, SUM(mid_wickets) as mid_wickets,
                SUM(death_runs) as death_runs, SUM(death_balls) as death_balls, SUM(death_wickets) as death_wickets
            FROM historical_bowling {where}
            """,
            params,
        ).fetchone()

        if not summary or not summary["matches"]:
            return {"found": False, "bowler": bowler}

        s = dict(summary)
        lb = s["legal_balls"] or 0
        rc = s["runs_conceded"] or 0
        wk = s["wickets"] or 0
        s["overs"] = f"{lb // 6}.{lb % 6}"
        s["economy"] = round(rc * 6.0 / lb, 2) if lb > 0 else 0.0
        s["average"] = round(rc / wk, 2) if wk > 0 else 0.0
        s["strike_rate"] = round(lb / wk, 2) if wk > 0 else 0.0
        s["dot_pct"] = round((s["dots"] or 0) * 100.0 / lb, 2) if lb > 0 else 0.0

        phases = [
            {
                "phase": "Powerplay",
                "runs": s["pp_runs"] or 0,
                "balls": s["pp_balls"] or 0,
                "wickets": s["pp_wickets"] or 0,
                "economy": round((s["pp_runs"] or 0) * 6.0 / s["pp_balls"], 2) if s["pp_balls"] else 0.0,
            },
            {
                "phase": "Middle",
                "runs": s["mid_runs"] or 0,
                "balls": s["mid_balls"] or 0,
                "wickets": s["mid_wickets"] or 0,
                "economy": round((s["mid_runs"] or 0) * 6.0 / s["mid_balls"], 2) if s["mid_balls"] else 0.0,
            },
            {
                "phase": "Death",
                "runs": s["death_runs"] or 0,
                "balls": s["death_balls"] or 0,
                "wickets": s["death_wickets"] or 0,
                "economy": round((s["death_runs"] or 0) * 6.0 / s["death_balls"], 2) if s["death_balls"] else 0.0,
            },
        ]

        yearly = [
            dict(r)
            for r in conn.execute(
                f"""
                SELECT year,
                       SUM(wickets) as wickets,
                       SUM(runs_conceded) as runs,
                       SUM(legal_balls) as legal_balls,
                       ROUND(CASE WHEN SUM(legal_balls) > 0 THEN SUM(runs_conceded) * 6.0 / SUM(legal_balls) ELSE 0 END, 2) as economy
                FROM historical_bowling {where} AND year > 0
                GROUP BY year
                ORDER BY year
                """,
                params,
            ).fetchall()
        ]

        mu_where = "WHERE bowler = ?"
        mu_params: list[Any] = [bowler]
        if dataset_group in ("IPL", "International"):
            mu_where += " AND dataset_group = ?"
            mu_params.append(dataset_group)

        matchups = [
            dict(r)
            for r in conn.execute(
                f"""
                SELECT batter,
                       SUM(runs) as runs,
                       SUM(balls) as balls,
                       SUM(wickets) as wickets,
                       ROUND(CASE WHEN SUM(balls) > 0 THEN SUM(runs) * 6.0 / SUM(balls) ELSE 0 END, 2) as economy
                FROM historical_matchups {mu_where}
                GROUP BY batter
                HAVING SUM(balls) >= 12
                ORDER BY wickets DESC, economy ASC
                LIMIT 15
                """,
                mu_params,
            ).fetchall()
        ]

        return {
            "found": True,
            "bowler": bowler,
            "dataset_group": dataset_group or "ALL",
            "summary": s,
            "phases": phases,
            "yearly_trend": yearly,
            "vs_batters": matchups,
        }
    finally:
        conn.close()


def get_match_breakdown(match_id: str) -> dict[str, Any]:
    if not is_analytics_ready():
        return {"found": False}
    conn = get_analytics_conn()
    try:
        m = conn.execute("SELECT * FROM historical_matches WHERE match_id = ?", (match_id,)).fetchone()
        if not m:
            return {"found": False}
        overs = [
            dict(r)
            for r in conn.execute(
                "SELECT * FROM historical_over_summary WHERE match_id = ? ORDER BY innings_number, over_number",
                (match_id,),
            ).fetchall()
        ]
        batting = [
            dict(r)
            for r in conn.execute(
                "SELECT * FROM historical_batting WHERE match_id = ? ORDER BY innings_number, runs DESC",
                (match_id,),
            ).fetchall()
        ]
        bowling = [
            dict(r)
            for r in conn.execute(
                "SELECT * FROM historical_bowling WHERE match_id = ? ORDER BY innings_number, wickets DESC, runs_conceded ASC",
                (match_id,),
            ).fetchall()
        ]
        innings = [
            dict(r)
            for r in conn.execute(
                "SELECT * FROM historical_innings WHERE match_id = ? ORDER BY innings_number",
                (match_id,),
            ).fetchall()
        ]

        # Build worm & manhattan arrays merged by over
        over_map: dict[int, dict[str, Any]] = {}
        for o in overs:
            ov = o["over_number"]
            entry = over_map.setdefault(ov, {"over": ov, "inn1_runs": 0, "inn2_runs": 0, "inn1_cum": None, "inn2_cum": None, "inn1_wkts": 0, "inn2_wkts": 0})
            if o["innings_number"] == 1:
                entry["inn1_runs"] = o["runs"]
                entry["inn1_cum"] = o["cumulative_runs"]
                entry["inn1_wkts"] = o["wickets"]
            else:
                entry["inn2_runs"] = o["runs"]
                entry["inn2_cum"] = o["cumulative_runs"]
                entry["inn2_wkts"] = o["wickets"]

        return {
            "found": True,
            "match": dict(m),
            "innings": innings,
            "over_chart": [over_map[k] for k in sorted(over_map.keys())],
            "batting": batting,
            "bowling": bowling,
        }
    finally:
        conn.close()


def get_chasing_intelligence(
    team: str = "",
    opponent: str = "",
    venue: str = "",
    target: int = 180,
) -> dict[str, Any]:
    if not is_analytics_ready():
        return {"ready": False}
    conn = get_analytics_conn()
    try:
        venue_stats = None
        if venue:
            venue_stats = dict(
                conn.execute(
                    """
                    SELECT COUNT(*) as matches,
                           SUM(chased_successfully) as chase_wins,
                           SUM(CASE WHEN winner != '' AND chased_successfully = 0 THEN 1 ELSE 0 END) as bat_first_wins,
                           ROUND(AVG(CASE WHEN team1_score > 0 THEN team1_score END), 1) as avg_first_innings,
                           MAX(CASE WHEN chased_successfully = 1 THEN target_score ELSE 0 END) as highest_chase
                    FROM historical_matches
                    WHERE venue LIKE ? AND target_score > 0
                    """,
                    (f"%{venue}%",),
                ).fetchone()
            )

        team_chase = None
        if team:
            team_chase = dict(
                conn.execute(
                    """
                    SELECT COUNT(*) as chases,
                           SUM(chased_successfully) as successful,
                           MAX(CASE WHEN chased_successfully = 1 THEN target_score ELSE 0 END) as highest_successful,
                           MIN(CASE WHEN chased_successfully = 1 AND target_score > 0 THEN target_score END) as lowest_successful,
                           ROUND(AVG(CASE WHEN chased_successfully = 1 THEN target_score END), 1) as avg_successful
                    FROM historical_matches m
                    JOIN historical_innings i ON m.match_id = i.match_id AND i.innings_number = 2
                    WHERE i.batting_team LIKE ? AND m.target_score > 0
                    """,
                    (f"%{team}%",),
                ).fetchone()
            )

        similar_targets = dict(
            conn.execute(
                """
                SELECT COUNT(*) as sample_size,
                       SUM(chased_successfully) as successful,
                       ROUND(AVG(chased_successfully) * 100.0, 1) as chase_win_pct
                FROM historical_matches
                WHERE target_score BETWEEN ? AND ? AND target_score > 0
                """,
                (target - 15, target + 15),
            ).fetchone()
        )

        h2h = None
        if team and opponent:
            h2h = dict(
                conn.execute(
                    """
                    SELECT COUNT(*) as matches,
                           SUM(CASE WHEN winner = ? THEN 1 ELSE 0 END) as team_wins,
                           SUM(CASE WHEN winner = ? THEN 1 ELSE 0 END) as opponent_wins,
                           SUM(chased_successfully) as chase_wins
                    FROM historical_matches
                    WHERE (team1 = ? AND team2 = ?) OR (team1 = ? AND team2 = ?)
                    """,
                    (team, opponent, team, opponent, opponent, team),
                ).fetchone()
            )

        return {
            "ready": True,
            "filters": {"team": team, "opponent": opponent, "venue": venue, "target": target},
            "venue_records": venue_stats,
            "team_chase_records": team_chase,
            "head_to_head": h2h,
            "similar_target_range": {
                "range": f"{target - 15}–{target + 15}",
                **(similar_targets or {}),
            },
        }
    finally:
        conn.close()


def explore_matches(
    dataset_group: Optional[str] = None,
    match_type: Optional[str] = None,
    team: Optional[str] = None,
    venue: Optional[str] = None,
    season: Optional[str] = None,
    limit: int = 50,
) -> dict[str, Any]:
    if not is_analytics_ready():
        return {"total": 0, "matches": []}
    conn = get_analytics_conn()
    try:
        clauses = []
        params: list[Any] = []
        if dataset_group in ("IPL", "International"):
            clauses.append("dataset_group = ?")
            params.append(dataset_group)
        if match_type and match_type != "ALL":
            clauses.append("match_type = ?")
            params.append(match_type)
        if team:
            clauses.append("(team1 LIKE ? OR team2 LIKE ?)")
            params.extend([f"%{team}%", f"%{team}%"])
        if venue:
            clauses.append("venue LIKE ?")
            params.append(f"%{venue}%")
        if season and season != "ALL":
            clauses.append("season = ?")
            params.append(season)

        where = ("WHERE " + " AND ".join(clauses)) if clauses else ""
        total = conn.execute(f"SELECT COUNT(*) as c FROM historical_matches {where}", params).fetchone()["c"]
        rows = conn.execute(
            f"""
            SELECT match_id, dataset_group, match_type, event_name, season, match_date, venue,
                   team1, team2, winner, win_by_runs, win_by_wickets, result_type,
                   team1_score, team1_wickets, team2_score, team2_wickets, player_of_match
            FROM historical_matches {where}
            ORDER BY match_date DESC, match_id DESC
            LIMIT ?
            """,
            params + [limit],
        ).fetchall()
        return {"total": total, "matches": [dict(r) for r in rows]}
    finally:
        conn.close()


def get_filter_options() -> dict[str, Any]:
    if not is_analytics_ready():
        return {"teams": [], "venues": [], "seasons": [], "match_types": []}
    conn = get_analytics_conn()
    try:
        teams = [
            r["t"]
            for r in conn.execute(
                "SELECT DISTINCT team1 as t FROM historical_matches UNION SELECT DISTINCT team2 as t FROM historical_matches ORDER BY t"
            ).fetchall()
        ]
        venues = [
            r["venue"]
            for r in conn.execute(
                "SELECT venue, COUNT(*) as c FROM historical_matches GROUP BY venue ORDER BY c DESC LIMIT 120"
            ).fetchall()
        ]
        seasons = [
            r["season"]
            for r in conn.execute(
                "SELECT DISTINCT season FROM historical_matches WHERE season != '' ORDER BY season DESC"
            ).fetchall()
        ]
        match_types = [
            r["match_type"]
            for r in conn.execute("SELECT DISTINCT match_type FROM historical_matches ORDER BY match_type").fetchall()
        ]
        return {"teams": teams, "venues": venues, "seasons": seasons, "match_types": match_types}
    finally:
        conn.close()
