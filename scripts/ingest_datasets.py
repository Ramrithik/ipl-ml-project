"""Ingest IPL and International Cricsheet JSON datasets into a fast SQLite analytics DB.

Scans both `ipl_matches/` and `international_matches/`, deduplicates overlapping match IDs,
and builds pre-aggregated tables for:
  - historical_matches
  - historical_innings
  - historical_batting
  - historical_bowling
  - historical_matchups
  - historical_over_summary
  - dataset_metadata

Usage:
    python scripts/ingest_datasets.py
    python scripts/ingest_datasets.py --max-intl 2500
"""
from __future__ import annotations

import argparse
import json
import sqlite3
import time
from collections import defaultdict
from pathlib import Path

ROOT_DIR = Path(__file__).resolve().parents[1]
IPL_DIR = ROOT_DIR / "ipl_matches"
INTL_DIR = ROOT_DIR / "international_matches"
OUT_DB = ROOT_DIR / "datasets" / "processed" / "ipl_vision_analytics.db"

NAME_MAP = {
    "Delhi Daredevils": "Delhi Capitals",
    "Kings XI Punjab": "Punjab Kings",
    "Deccan Chargers": "Sunrisers Hyderabad",
    "Rising Pune Supergiants": "Rising Pune Supergiant",
    "Pune Warriors": "Pune Warriors India",
    "Royal Challengers Bangalore": "Royal Challengers Bengaluru",
}

BOWLER_WICKETS = {"bowled", "caught", "caught and bowled", "lbw", "stumped", "hit wicket"}


def norm_team(name: str) -> str:
    return NAME_MAP.get(name, name)


def create_schema(conn: sqlite3.Connection) -> None:
    cur = conn.cursor()
    cur.executescript(
        """
        DROP TABLE IF EXISTS dataset_metadata;
        DROP TABLE IF EXISTS historical_over_summary;
        DROP TABLE IF EXISTS historical_matchups;
        DROP TABLE IF EXISTS historical_bowling;
        DROP TABLE IF EXISTS historical_batting;
        DROP TABLE IF EXISTS historical_innings;
        DROP TABLE IF EXISTS historical_matches;

        CREATE TABLE dataset_metadata (
            key TEXT PRIMARY KEY,
            value TEXT
        );

        CREATE TABLE historical_matches (
            match_id TEXT PRIMARY KEY,
            dataset_group TEXT,          -- 'IPL' or 'International'
            match_type TEXT,             -- T20, IT20, ODI, Test
            event_name TEXT,
            season TEXT,
            match_date TEXT,
            year INTEGER,
            venue TEXT,
            city TEXT,
            team1 TEXT,
            team2 TEXT,
            toss_winner TEXT,
            toss_decision TEXT,
            winner TEXT,
            result_type TEXT,
            win_by_runs INTEGER,
            win_by_wickets INTEGER,
            player_of_match TEXT,
            team1_score INTEGER DEFAULT 0,
            team1_wickets INTEGER DEFAULT 0,
            team2_score INTEGER DEFAULT 0,
            team2_wickets INTEGER DEFAULT 0,
            target_score INTEGER DEFAULT 0,
            chased_successfully INTEGER DEFAULT 0
        );

        CREATE TABLE historical_innings (
            match_id TEXT,
            innings_number INTEGER,
            batting_team TEXT,
            bowling_team TEXT,
            total_runs INTEGER,
            total_wickets INTEGER,
            legal_balls INTEGER,
            fours INTEGER,
            sixes INTEGER,
            extras INTEGER,
            PRIMARY KEY (match_id, innings_number)
        );

        CREATE TABLE historical_batting (
            match_id TEXT,
            dataset_group TEXT,
            match_type TEXT,
            season TEXT,
            year INTEGER,
            venue TEXT,
            innings_number INTEGER,
            batting_team TEXT,
            bowling_team TEXT,
            batter TEXT,
            runs INTEGER,
            balls INTEGER,
            fours INTEGER,
            sixes INTEGER,
            dots INTEGER,
            dismissed INTEGER,
            pp_runs INTEGER,
            pp_balls INTEGER,
            mid_runs INTEGER,
            mid_balls INTEGER,
            death_runs INTEGER,
            death_balls INTEGER
        );

        CREATE TABLE historical_bowling (
            match_id TEXT,
            dataset_group TEXT,
            match_type TEXT,
            season TEXT,
            year INTEGER,
            venue TEXT,
            innings_number INTEGER,
            bowling_team TEXT,
            batting_team TEXT,
            bowler TEXT,
            legal_balls INTEGER,
            runs_conceded INTEGER,
            wickets INTEGER,
            wides INTEGER,
            noballs INTEGER,
            dots INTEGER,
            fours INTEGER,
            sixes INTEGER,
            pp_runs INTEGER,
            pp_balls INTEGER,
            pp_wickets INTEGER,
            mid_runs INTEGER,
            mid_balls INTEGER,
            mid_wickets INTEGER,
            death_runs INTEGER,
            death_balls INTEGER,
            death_wickets INTEGER
        );

        CREATE TABLE historical_matchups (
            batter TEXT,
            bowler TEXT,
            dataset_group TEXT,
            runs INTEGER,
            balls INTEGER,
            fours INTEGER,
            sixes INTEGER,
            dots INTEGER,
            wickets INTEGER,
            PRIMARY KEY (batter, bowler, dataset_group)
        );

        CREATE TABLE historical_over_summary (
            match_id TEXT,
            innings_number INTEGER,
            over_number INTEGER,
            batting_team TEXT,
            runs INTEGER,
            wickets INTEGER,
            legal_balls INTEGER,
            cumulative_runs INTEGER,
            cumulative_wickets INTEGER,
            PRIMARY KEY (match_id, innings_number, over_number)
        );
        """
    )
    conn.commit()


def create_indexes(conn: sqlite3.Connection) -> None:
    conn.executescript(
        """
        CREATE INDEX idx_hm_group_year ON historical_matches(dataset_group, year);
        CREATE INDEX idx_hm_teams ON historical_matches(team1, team2);
        CREATE INDEX idx_hm_venue ON historical_matches(venue);
        CREATE INDEX idx_hm_winner ON historical_matches(winner);
        CREATE INDEX idx_hb_batter ON historical_batting(batter);
        CREATE INDEX idx_hb_match ON historical_batting(match_id);
        CREATE INDEX idx_hbw_bowler ON historical_bowling(bowler);
        CREATE INDEX idx_hbw_match ON historical_bowling(match_id);
        CREATE INDEX idx_hmu_batter ON historical_matchups(batter);
        CREATE INDEX idx_hmu_bowler ON historical_matchups(bowler);
        CREATE INDEX idx_hos_match ON historical_over_summary(match_id);
        """
    )
    conn.commit()


def classify_phase(over_num: int, match_type: str) -> str:
    if match_type in ("T20", "IT20"):
        if over_num < 6:
            return "pp"
        if over_num < 15:
            return "mid"
        return "death"
    if match_type in ("ODI", "ODM"):
        if over_num < 10:
            return "pp"
        if over_num < 40:
            return "mid"
        return "death"
    return "mid"


def ingest(max_intl: int = 2500) -> None:
    t0 = time.time()
    OUT_DB.parent.mkdir(parents=True, exist_ok=True)
    conn = sqlite3.connect(str(OUT_DB))
    conn.execute("PRAGMA journal_mode = WAL")
    conn.execute("PRAGMA synchronous = OFF")
    create_schema(conn)

    ipl_files = {p.stem: p for p in IPL_DIR.glob("*.json")} if IPL_DIR.exists() else {}
    intl_files = {p.stem: p for p in INTL_DIR.glob("*.json")} if INTL_DIR.exists() else {}

    # Deduplicate across both folders
    all_files = dict(ipl_files)
    for k, v in intl_files.items():
        if k not in all_files:
            all_files[k] = v

    print(
        f"Discovered {len(ipl_files)} files in ipl_matches/, "
        f"{len(intl_files)} in international_matches/ "
        f"({len(all_files)} unique match files)."
    )

    match_rows = []
    innings_rows = []
    batting_rows = []
    bowling_rows = []
    over_rows = []
    matchups: dict[tuple[str, str, str], list[int]] = defaultdict(lambda: [0, 0, 0, 0, 0, 0])

    ipl_count = 0
    intl_count = 0
    skipped = 0

    # Process highest numeric IDs first (most recent matches!)
    def sort_key(item: tuple[str, Path]):
        try:
            return int(item[0])
        except ValueError:
            return 0

    for match_id, path in sorted(all_files.items(), key=sort_key, reverse=True):
        try:
            with open(path, "r", encoding="utf-8") as f:
                data = json.load(f)
        except Exception:
            skipped += 1
            continue

        info = data.get("info", {})
        match_type = info.get("match_type", "Unknown")
        event_name = info.get("event", {}).get("name", "") if isinstance(info.get("event"), dict) else ""
        team_type = info.get("team_type", "")
        teams = info.get("teams", [])
        if len(teams) < 2:
            skipped += 1
            continue

        is_ipl = event_name == "Indian Premier League"
        is_intl = (team_type == "international" or match_type in ("IT20", "ODI", "Test")) and not is_ipl

        if not is_ipl and not is_intl:
            continue
        if is_intl and intl_count >= max_intl:
            continue

        dataset_group = "IPL" if is_ipl else "International"
        if is_ipl:
            ipl_count += 1
        else:
            intl_count += 1

        team1 = norm_team(teams[0])
        team2 = norm_team(teams[1])
        dates = info.get("dates", [])
        match_date = str(dates[0]) if dates else ""
        try:
            year = int(match_date[:4]) if match_date else 0
        except ValueError:
            year = 0
        season = str(info.get("season", year or ""))
        venue = info.get("venue", "Unknown Venue")
        city = info.get("city", "")

        toss = info.get("toss", {})
        toss_winner = norm_team(toss.get("winner", "")) if toss.get("winner") else ""
        toss_decision = toss.get("decision", "")

        outcome = info.get("outcome", {})
        winner = norm_team(outcome.get("winner", "")) if outcome.get("winner") else ""
        result_type = outcome.get("result", "")
        by = outcome.get("by", {})
        win_by_runs = int(by.get("runs", 0) or 0)
        win_by_wickets = int(by.get("wickets", 0) or 0)
        pom_list = info.get("player_of_match", [])
        player_of_match = pom_list[0] if pom_list else ""

        t1_score = t1_wkts = t2_score = t2_wkts = 0
        innings_list = data.get("innings", [])
        first_bat_team = team1

        for inn_idx, inn in enumerate(innings_list[:2], start=1):
            bat_team = norm_team(inn.get("team", team1))
            bowl_team = team2 if bat_team == team1 else team1
            if inn_idx == 1:
                first_bat_team = bat_team

            bat_acc: dict[str, list[int]] = defaultdict(lambda: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0])
            # [runs, balls, fours, sixes, dots, dismissed, pp_r, pp_b, mid_r, mid_b, dth_r, dth_b]
            bowl_acc: dict[str, list[int]] = defaultdict(lambda: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0])
            # [legal_balls, runs_conc, wkts, wides, nb, dots, 4s, 6s, pp_r, pp_b, pp_w, mid_r, mid_b, mid_w, dth_r, dth_b, dth_w]

            inn_runs = inn_wkts = inn_legal = inn_fours = inn_sixes = inn_extras = 0

            for over in inn.get("overs", []):
                over_num = int(over.get("over", 0))
                phase = classify_phase(over_num, match_type)
                ov_runs = ov_wkts = ov_legal = 0

                for d in over.get("deliveries", []):
                    batter = d.get("batter", "")
                    bowler = d.get("bowler", "")
                    runs = d.get("runs", {})
                    r_bat = int(runs.get("batter", 0) or 0)
                    r_ext = int(runs.get("extras", 0) or 0)
                    r_tot = int(runs.get("total", r_bat + r_ext) or 0)
                    extras = d.get("extras", {}) or {}

                    wides = int(extras.get("wides", 0) or 0)
                    noballs = int(extras.get("noballs", 0) or 0)
                    byes = int(extras.get("byes", 0) or 0)
                    legbyes = int(extras.get("legbyes", 0) or 0)
                    is_legal = (wides == 0 and noballs == 0)

                    inn_runs += r_tot
                    inn_extras += r_ext
                    ov_runs += r_tot
                    if is_legal:
                        inn_legal += 1
                        ov_legal += 1
                    if r_bat == 4:
                        inn_fours += 1
                    elif r_bat == 6:
                        inn_sixes += 1

                    # Batter
                    b_s = bat_acc[batter]
                    if wides == 0:
                        b_s[0] += r_bat
                        b_s[1] += 1
                        if r_bat == 4:
                            b_s[2] += 1
                        elif r_bat == 6:
                            b_s[3] += 1
                        elif r_bat == 0 and byes == 0 and legbyes == 0:
                            b_s[4] += 1
                        if phase == "pp":
                            b_s[6] += r_bat
                            b_s[7] += 1
                        elif phase == "mid":
                            b_s[8] += r_bat
                            b_s[9] += 1
                        else:
                            b_s[10] += r_bat
                            b_s[11] += 1

                    # Bowler
                    bw_s = bowl_acc[bowler]
                    bw_conc = r_bat + wides + noballs
                    bw_s[1] += bw_conc
                    bw_s[3] += wides
                    bw_s[4] += noballs
                    if r_bat == 4:
                        bw_s[6] += 1
                    elif r_bat == 6:
                        bw_s[7] += 1
                    if is_legal:
                        bw_s[0] += 1
                        if bw_conc == 0:
                            bw_s[5] += 1
                    if phase == "pp":
                        bw_s[8] += bw_conc
                        if is_legal:
                            bw_s[9] += 1
                    elif phase == "mid":
                        bw_s[11] += bw_conc
                        if is_legal:
                            bw_s[12] += 1
                    else:
                        bw_s[14] += bw_conc
                        if is_legal:
                            bw_s[15] += 1

                    # Matchup
                    mu = matchups[(batter, bowler, dataset_group)]
                    if wides == 0:
                        mu[0] += r_bat
                        mu[1] += 1
                        if r_bat == 4:
                            mu[2] += 1
                        elif r_bat == 6:
                            mu[3] += 1
                        elif r_bat == 0 and byes == 0 and legbyes == 0:
                            mu[4] += 1

                    # Wickets
                    for w in d.get("wickets", []) or []:
                        kind = str(w.get("kind", "")).lower()
                        if kind != "retired hurt":
                            inn_wkts += 1
                            ov_wkts += 1
                            player_out = w.get("player_out", batter)
                            bat_acc[player_out][5] = 1
                            if kind in BOWLER_WICKETS:
                                bw_s[2] += 1
                                mu[5] += 1
                                if phase == "pp":
                                    bw_s[10] += 1
                                elif phase == "mid":
                                    bw_s[13] += 1
                                else:
                                    bw_s[16] += 1

                over_rows.append((match_id, inn_idx, over_num + 1, bat_team, ov_runs, ov_wkts, ov_legal, inn_runs, inn_wkts))

            innings_rows.append((match_id, inn_idx, bat_team, bowl_team, inn_runs, inn_wkts, inn_legal, inn_fours, inn_sixes, inn_extras))
            if inn_idx == 1:
                t1_score, t1_wkts = inn_runs, inn_wkts
            else:
                t2_score, t2_wkts = inn_runs, inn_wkts

            for batter, s in bat_acc.items():
                batting_rows.append((match_id, dataset_group, match_type, season, year, venue, inn_idx, bat_team, bowl_team, batter, *s))
            for bowler, s in bowl_acc.items():
                bowling_rows.append((match_id, dataset_group, match_type, season, year, venue, inn_idx, bowl_team, bat_team, bowler, *s))

        target_score = t1_score + 1 if t1_score > 0 else 0
        chased_ok = 1 if (winner and winner != first_bat_team and len(innings_list) >= 2) else 0

        match_rows.append((
            match_id, dataset_group, match_type, event_name, season, match_date, year,
            venue, city, team1, team2, toss_winner, toss_decision, winner, result_type,
            win_by_runs, win_by_wickets, player_of_match, t1_score, t1_wkts, t2_score, t2_wkts,
            target_score, chased_ok,
        ))

    print(f"Parsed {ipl_count} IPL matches and {intl_count} International matches (skipped {skipped}). Writing SQLite...")

    conn.executemany(
        "INSERT OR REPLACE INTO historical_matches VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)",
        match_rows,
    )
    conn.executemany(
        "INSERT OR REPLACE INTO historical_innings VALUES (?,?,?,?,?,?,?,?,?,?)",
        innings_rows,
    )
    conn.executemany(
        "INSERT INTO historical_batting VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)",
        batting_rows,
    )
    conn.executemany(
        "INSERT INTO historical_bowling VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)",
        bowling_rows,
    )
    conn.executemany(
        "INSERT OR REPLACE INTO historical_over_summary VALUES (?,?,?,?,?,?,?,?,?)",
        over_rows,
    )
    conn.executemany(
        "INSERT OR REPLACE INTO historical_matchups VALUES (?,?,?,?,?,?,?,?,?)",
        [(k[0], k[1], k[2], *v) for k, v in matchups.items()],
    )

    meta = {
        "ipl_files_scanned": str(len(ipl_files)),
        "intl_files_scanned": str(len(intl_files)),
        "unique_files": str(len(all_files)),
        "ipl_matches_ingested": str(ipl_count),
        "intl_matches_ingested": str(intl_count),
        "total_matches_ingested": str(ipl_count + intl_count),
        "ingested_at": time.strftime("%Y-%m-%d %H:%M:%S"),
    }
    conn.executemany("INSERT OR REPLACE INTO dataset_metadata VALUES (?,?)", list(meta.items()))
    conn.commit()
    create_indexes(conn)
    conn.close()

    elapsed = time.time() - t0
    print(f"Done in {elapsed:.1f}s -> {OUT_DB} ({OUT_DB.stat().st_size / (1024*1024):.1f} MB)")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description="Ingest IPL & International datasets into IPL Vision analytics DB.")
    parser.add_argument("--max-intl", type=int, default=2000, help="Maximum recent international matches to ingest.")
    args = parser.parse_args()
    ingest(max_intl=args.max_intl)
