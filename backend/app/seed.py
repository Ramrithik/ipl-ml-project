"""Seed initial teams, players, tournament, and a sample live match if the ops DB is empty."""
from sqlalchemy.orm import Session
from app.database.models import Delivery, Innings, Match, MatchOfficial, Player, PlayingXI, Team, Tournament
from app.scoring.engine import DeliveryEvent


def seed_initial_data(db: Session) -> None:
    if db.query(Team).count() > 0:
        return

    teams_data = [
        ("Chennai Super Kings", "CSK", "#FDB913", "#0081E9", "MA Chidambaram Stadium, Chepauk"),
        ("Mumbai Indians", "MI", "#004BA0", "#D1AB3E", "Wankhede Stadium, Mumbai"),
        ("Royal Challengers Bengaluru", "RCB", "#EC1C24", "#2B2A29", "M Chinnaswamy Stadium, Bengaluru"),
        ("Kolkata Knight Riders", "KKR", "#3A225D", "#F2C029", "Eden Gardens, Kolkata"),
        ("India", "IND", "#0A84FF", "#FF9933", "Narendra Modi Stadium, Ahmedabad"),
        ("Australia", "AUS", "#FFCD00", "#00843D", "Melbourne Cricket Ground"),
    ]
    teams = {}
    for name, short, c1, c2, venue in teams_data:
        t = Team(name=name, short_name=short, primary_color=c1, secondary_color=c2, home_venue=venue)
        db.add(t)
        db.flush()
        teams[short] = t

    players_data = [
        ("MS Dhoni", "India", "Right-hand bat", "Right-arm medium", "pace", "Wicketkeeper", True, 7),
        ("Ruturaj Gaikwad", "India", "Right-hand bat", "Right-arm offbreak", "spin", "Batter", False, 31),
        ("Ravindra Jadeja", "India", "Left-hand bat", "Slow left-arm orthodox", "spin", "All-rounder", False, 8),
        ("Matheesha Pathirana", "Sri Lanka", "Right-hand bat", "Right-arm fast", "pace", "Bowler", False, 81),
        ("Rohit Sharma", "India", "Right-hand bat", "Right-arm offbreak", "spin", "Batter", False, 45),
        ("Suryakumar Yadav", "India", "Right-hand bat", "Right-arm medium", "pace", "Batter", False, 63),
        ("Hardik Pandya", "India", "Right-hand bat", "Right-arm fast-medium", "pace", "All-rounder", False, 33),
        ("Jasprit Bumrah", "India", "Right-hand bat", "Right-arm fast", "pace", "Bowler", False, 93),
        ("Virat Kohli", "India", "Right-hand bat", "Right-arm medium", "pace", "Batter", False, 18),
        ("Pat Cummins", "Australia", "Right-hand bat", "Right-arm fast", "pace", "Bowler", False, 30),
    ]
    for name, country, bat_s, bowl_s, bowl_t, role, wk, jersey in players_data:
        db.add(Player(
            full_name=name, country=country, batting_style=bat_s, bowling_style=bowl_s,
            bowling_type=bowl_t, playing_role=role, is_wicketkeeper=wk, jersey_number=jersey,
        ))

    tourney = Tournament(name="IPL Vision Champions League 2025", format="T20", overs_per_innings=20, season="2025")
    db.add(tourney)
    db.flush()

    match = Match(
        title="CSK vs MI — IPL Vision Live Demo",
        tournament_id=tourney.id,
        match_format="T20",
        overs_limit=20,
        venue="MA Chidambaram Stadium, Chepauk",
        city="Chennai",
        team1_id=teams["CSK"].id,
        team2_id=teams["MI"].id,
        toss_winner_id=teams["CSK"].id,
        toss_decision="bat",
        status="live",
        current_innings=1,
    )
    db.add(match)
    db.flush()

    csk_xi = ["Ruturaj Gaikwad", "Devon Conway", "Ravindra Jadeja", "MS Dhoni", "Shivam Dube", "Matheesha Pathirana"]
    mi_xi = ["Rohit Sharma", "Suryakumar Yadav", "Hardik Pandya", "Tilak Varma", "Jasprit Bumrah", "Trent Boult"]
    for i, n in enumerate(csk_xi, 1):
        db.add(PlayingXI(match_id=match.id, team_id=teams["CSK"].id, player_name=n, batting_order=i))
    for i, n in enumerate(mi_xi, 1):
        db.add(PlayingXI(match_id=match.id, team_id=teams["MI"].id, player_name=n, batting_order=i))

    db.add(MatchOfficial(match_id=match.id, name="Nitin Menon", role="main_umpire"))
    db.add(MatchOfficial(match_id=match.id, name="Rod Tucker", role="square_leg_umpire"))
    db.add(MatchOfficial(match_id=match.id, name="IPL Vision Scorer", role="scorer"))

    inn1 = Innings(match_id=match.id, innings_number=1, batting_team_id=teams["CSK"].id, bowling_team_id=teams["MI"].id)
    db.add(inn1)
    db.flush()

    sample_balls = [
        ("Ruturaj Gaikwad", "Devon Conway", "Trent Boult", 4, 0, None, None, "cover", "full", "off"),
        ("Ruturaj Gaikwad", "Devon Conway", "Trent Boult", 0, 0, None, None, "mid-off", "good", "off"),
        ("Ruturaj Gaikwad", "Devon Conway", "Trent Boult", 1, 0, None, None, "mid-wicket", "good", "middle"),
        ("Devon Conway", "Ruturaj Gaikwad", "Trent Boult", 0, 1, "wide", None, None, "short", "wide-off"),
        ("Devon Conway", "Ruturaj Gaikwad", "Trent Boult", 6, 0, None, None, "long-on", "full", "middle"),
        ("Devon Conway", "Ruturaj Gaikwad", "Trent Boult", 2, 0, None, None, "deep-square", "short", "leg"),
        ("Devon Conway", "Ruturaj Gaikwad", "Trent Boult", 0, 0, None, "caught", "mid-off", "good", "off"),
    ]
    legal = 0
    for seq, (bat, ns, bw, br, er, ext, wt, zone, length, line) in enumerate(sample_balls, 1):
        ev = DeliveryEvent(batter=bat, non_striker=ns, bowler=bw, batter_runs=br, extra_runs=er, extras_type=ext, wicket_type=wt)
        if ev.is_legal:
            legal += 1
        db.add(Delivery(
            match_id=match.id,
            innings_id=inn1.id,
            sequence_number=seq,
            over_number=((max(legal - 1, 0)) // 6) + 1,
            delivery_number=((max(legal - 1, 0)) % 6) + 1,
            batter=bat,
            non_striker=ns,
            bowler=bw,
            batter_runs=br,
            extra_runs=er,
            total_runs=ev.total_runs,
            extras_type=ev.normalized_extras,
            is_legal_delivery=ev.is_legal,
            wicket_type=wt,
            dismissed_player=bat if wt else None,
            fielder="Hardik Pandya" if wt else None,
            shot_zone=zone,
            pitch_length=length,
            pitch_line=line,
        ))
    db.commit()
