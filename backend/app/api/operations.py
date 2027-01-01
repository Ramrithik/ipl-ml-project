"""Operational API routes: players, teams, tournaments, matches, live scoring, audit log & awards."""
from __future__ import annotations

from typing import Any
from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session

from app.database.db import get_db
from app.database.models import (
    Delivery,
    Innings,
    Match,
    MatchAward,
    MatchOfficial,
    Player,
    PlayingXI,
    ScoringAuditLog,
    Team,
    TeamMembership,
    Tournament,
    TournamentTeam,
)
from app.live.ws_manager import ws_manager
from app.schemas.schemas import (
    DeliveryCorrection,
    DeliveryCreate,
    MatchCreate,
    MatchStatusUpdate,
    PlayerCreate,
    SquadAddPlayer,
    TeamCreate,
    TournamentAddTeam,
    TournamentCreate,
)
from app.scoring.engine import (
    DeliveryEvent,
    compute_innings_state,
    suggest_awards,
    validate_delivery,
)

router = APIRouter(prefix="/api", tags=["operations"])


def _build_match_state(db: Session, match: Match) -> dict[str, Any]:
    team1 = db.get(Team, match.team1_id)
    team2 = db.get(Team, match.team2_id)
    teams_map = {
        match.team1_id: {"id": team1.id, "name": team1.name, "short_name": team1.short_name, "primary_color": team1.primary_color} if team1 else {"id": match.team1_id, "name": "Team 1", "short_name": "T1"},
        match.team2_id: {"id": team2.id, "name": team2.name, "short_name": team2.short_name, "primary_color": team2.primary_color} if team2 else {"id": match.team2_id, "name": "Team 2", "short_name": "T2"},
    }

    innings_objs = (
        db.query(Innings)
        .filter(Innings.match_id == match.id)
        .order_by(Innings.innings_number.asc())
        .all()
    )

    innings_states = []
    for inn in innings_objs:
        deliveries = (
            db.query(Delivery)
            .filter(Delivery.innings_id == inn.id, Delivery.is_deleted == False)  # noqa: E712
            .order_by(Delivery.sequence_number.asc())
            .all()
        )
        events = [
            DeliveryEvent(
                delivery_id=d.id,
                batter=d.batter,
                non_striker=d.non_striker,
                bowler=d.bowler,
                batter_runs=d.batter_runs,
                extra_runs=d.extra_runs,
                extras_type=d.extras_type,
                wicket_type=d.wicket_type,
                dismissed_player=d.dismissed_player,
                fielder=d.fielder,
                shot_zone=d.shot_zone,
                pitch_line=d.pitch_line,
                pitch_length=d.pitch_length,
                commentary=d.commentary,
                sequence_number=d.sequence_number,
                over_number=d.over_number,
                delivery_number=d.delivery_number,
            )
            for d in deliveries
        ]
        target = match.revised_target if (inn.innings_number == 2 and match.revised_target) else inn.target_runs
        state = compute_innings_state(events, overs_limit=match.overs_limit, target_runs=target)
        # Keep cached summary in sync
        inn.total_runs = state["total_runs"]
        inn.total_wickets = state["total_wickets"]
        inn.legal_balls = state["legal_balls"]
        inn.is_completed = state["is_complete"]
        bat_name = teams_map.get(inn.batting_team_id, {}).get("name", "")
        bowl_name = teams_map.get(inn.bowling_team_id, {}).get("name", "")
        state.update({
            "id": inn.id,
            "innings_number": inn.innings_number,
            "batting_team_id": inn.batting_team_id,
            "bowling_team_id": inn.bowling_team_id,
            "batting_team": bat_name,
            "batting_short": teams_map.get(inn.batting_team_id, {}).get("short_name", ""),
            "bowling_team": bowl_name,
        })
        innings_states.append(state)

        # Auto-complete match when 2nd innings finishes (chase achieved, all out, or overs finished)
        if inn.innings_number == 2:
            if state["is_complete"]:
                match.status = "completed"
                if target is not None and state["total_runs"] >= target:
                    match.winner_team_id = inn.batting_team_id
                    wkts_left = max(0, 10 - state["total_wickets"])
                    match.result_summary = f"{bat_name} won by {wkts_left} wicket{'s' if wkts_left != 1 else ''}"
                elif target is not None and state["total_runs"] == target - 1:
                    match.winner_team_id = None
                    match.result_summary = "Match Tied"
                elif target is not None:
                    match.winner_team_id = inn.bowling_team_id
                    runs_margin = (target - 1) - state["total_runs"]
                    match.result_summary = f"{bowl_name} won by {runs_margin} run{'s' if runs_margin != 1 else ''}"
            elif match.status == "completed" and match.result_summary:
                # Re-open if a delivery was undone so chase is active again
                match.status = "live"
                match.winner_team_id = None
                match.result_summary = None

    db.commit()

    officials = db.query(MatchOfficial).filter(MatchOfficial.match_id == match.id).all()
    xi = db.query(PlayingXI).filter(PlayingXI.match_id == match.id).order_by(PlayingXI.batting_order).all()
    audit_logs = (
        db.query(ScoringAuditLog)
        .filter(ScoringAuditLog.match_id == match.id)
        .order_by(ScoringAuditLog.created_at.desc())
        .limit(40)
        .all()
    )
    suggested = suggest_awards(innings_states) if innings_states else []
    saved_awards = db.query(MatchAward).filter(MatchAward.match_id == match.id).all()

    return {
        "match": {
            "id": match.id,
            "title": match.title,
            "match_format": match.match_format,
            "overs_limit": match.overs_limit,
            "venue": match.venue,
            "city": match.city,
            "status": match.status,
            "current_innings": match.current_innings,
            "toss_winner_id": match.toss_winner_id,
            "toss_decision": match.toss_decision,
            "revised_target": match.revised_target,
            "result_summary": match.result_summary,
            "player_of_match": match.player_of_match,
            "team1": teams_map[match.team1_id],
            "team2": teams_map[match.team2_id],
        },
        "innings": innings_states,
        "officials": [{"id": o.id, "name": o.name, "role": o.role} for o in officials],
        "playing_xi": {
            "team1": [x.player_name for x in xi if x.team_id == match.team1_id],
            "team2": [x.player_name for x in xi if x.team_id == match.team2_id],
        },
        "suggested_awards": suggested,
        "saved_awards": [
            {"id": a.id, "award_type": a.award_type, "player_name": a.player_name, "reason": a.reason, "is_approved": a.is_approved}
            for a in saved_awards
        ],
        "audit_log": [
            {
                "id": l.id,
                "delivery_id": l.delivery_id,
                "action": l.action,
                "changed_by": l.changed_by,
                "reason": l.reason,
                "previous_value": l.previous_value,
                "updated_value": l.updated_value,
                "created_at": l.created_at.isoformat() if l.created_at else None,
            }
            for l in audit_logs
        ],
    }


# ---------- Players ----------
@router.get("/players")
def list_players(db: Session = Depends(get_db)):
    rows = db.query(Player).order_by(Player.full_name).all()
    return [
        {
            "id": p.id,
            "full_name": p.full_name,
            "country": p.country,
            "batting_style": p.batting_style,
            "bowling_style": p.bowling_style,
            "bowling_type": p.bowling_type,
            "playing_role": p.playing_role,
            "is_wicketkeeper": p.is_wicketkeeper,
            "jersey_number": p.jersey_number,
        }
        for p in rows
    ]


@router.post("/players")
def create_player(payload: PlayerCreate, db: Session = Depends(get_db)):
    if db.query(Player).filter(Player.full_name == payload.full_name).first():
        raise HTTPException(status_code=400, detail="Player with this name already exists.")
    player = Player(**payload.model_dump())
    db.add(player)
    db.commit()
    db.refresh(player)
    return {"id": player.id, "full_name": player.full_name}


# ---------- Teams ----------
@router.get("/teams")
def list_teams(db: Session = Depends(get_db)):
    rows = db.query(Team).order_by(Team.name).all()
    return [
        {
            "id": t.id,
            "name": t.name,
            "short_name": t.short_name,
            "primary_color": t.primary_color,
            "secondary_color": t.secondary_color,
            "home_venue": t.home_venue,
        }
        for t in rows
    ]


@router.post("/teams")
def create_team(payload: TeamCreate, db: Session = Depends(get_db)):
    if db.query(Team).filter(Team.name == payload.name).first():
        raise HTTPException(status_code=400, detail="Team with this name already exists.")
    team = Team(**payload.model_dump())
    db.add(team)
    db.commit()
    db.refresh(team)
    return {"id": team.id, "name": team.name, "short_name": team.short_name}


def _get_team_squad(db: Session, team_id: str) -> list[dict[str, Any]]:
    rows = (
        db.query(Player, TeamMembership)
        .join(TeamMembership, TeamMembership.player_id == Player.id)
        .filter(TeamMembership.team_id == team_id, TeamMembership.is_active == True)  # noqa: E712
        .order_by(Player.full_name)
        .all()
    )
    return [
        {
            "id": p.id,
            "full_name": p.full_name,
            "playing_role": p.playing_role,
            "country": p.country,
            "jersey_number": p.jersey_number,
            "season": m.season,
        }
        for p, m in rows
    ]


@router.get("/teams/{team_id}/squad")
def get_team_squad(team_id: str, db: Session = Depends(get_db)):
    team = db.get(Team, team_id)
    if not team:
        raise HTTPException(status_code=404, detail="Team not found")
    return {"team_id": team_id, "team_name": team.name, "players": _get_team_squad(db, team_id)}


@router.post("/teams/{team_id}/squad")
def add_player_to_squad(team_id: str, payload: SquadAddPlayer, db: Session = Depends(get_db)):
    team = db.get(Team, team_id)
    player = db.get(Player, payload.player_id)
    if not team or not player:
        raise HTTPException(status_code=404, detail="Team or Player not found")
    existing = (
        db.query(TeamMembership)
        .filter(TeamMembership.team_id == team_id, TeamMembership.player_id == payload.player_id)
        .first()
    )
    if existing:
        existing.is_active = True
        existing.left_at = None
        existing.season = payload.season
    else:
        db.add(TeamMembership(team_id=team_id, player_id=payload.player_id, season=payload.season, is_active=True))
    db.commit()
    return {"team_id": team_id, "players": _get_team_squad(db, team_id)}


@router.delete("/teams/{team_id}/squad/{player_id}")
def remove_player_from_squad(team_id: str, player_id: str, db: Session = Depends(get_db)):
    existing = (
        db.query(TeamMembership)
        .filter(TeamMembership.team_id == team_id, TeamMembership.player_id == player_id)
        .first()
    )
    if existing:
        existing.is_active = False
        db.commit()
    return {"team_id": team_id, "players": _get_team_squad(db, team_id)}


# ---------- Tournaments ----------
@router.get("/tournaments")
def list_tournaments(db: Session = Depends(get_db)):
    rows = db.query(Tournament).order_by(Tournament.created_at.desc()).all()
    out = []
    for t in rows:
        team_count = db.query(TournamentTeam).filter(TournamentTeam.tournament_id == t.id).count()
        out.append({
            "id": t.id,
            "name": t.name,
            "format": t.format,
            "overs_per_innings": t.overs_per_innings,
            "season": t.season,
            "status": t.status,
            "team_count": team_count,
        })
    return out


@router.get("/tournaments/{tournament_id}")
def get_tournament_detail(tournament_id: str, db: Session = Depends(get_db)):
    t = db.get(Tournament, tournament_id)
    if not t:
        raise HTTPException(status_code=404, detail="Tournament not found")
    links = db.query(TournamentTeam).filter(TournamentTeam.tournament_id == tournament_id).all()
    teams_out = []
    for lk in links:
        team = db.get(Team, lk.team_id)
        if not team:
            continue
        teams_out.append({
            "id": team.id,
            "name": team.name,
            "short_name": team.short_name,
            "home_venue": team.home_venue,
            "group_name": lk.group_name,
            "squad": _get_team_squad(db, team.id),
        })
    return {
        "tournament": {
            "id": t.id,
            "name": t.name,
            "format": t.format,
            "overs_per_innings": t.overs_per_innings,
            "season": t.season,
            "status": t.status,
        },
        "teams": teams_out,
    }


@router.post("/tournaments/{tournament_id}/teams")
def add_team_to_tournament(tournament_id: str, payload: TournamentAddTeam, db: Session = Depends(get_db)):
    t = db.get(Tournament, tournament_id)
    if not t:
        raise HTTPException(status_code=404, detail="Tournament not found")

    if payload.team_id:
        team = db.get(Team, payload.team_id)
        if not team:
            raise HTTPException(status_code=404, detail="Team not found")
    elif payload.name and payload.short_name:
        team = db.query(Team).filter(Team.name == payload.name.strip()).first()
        if not team:
            team = Team(
                name=payload.name.strip(),
                short_name=payload.short_name.strip().upper(),
                home_venue=payload.home_venue.strip(),
            )
            db.add(team)
            db.flush()
    else:
        raise HTTPException(status_code=400, detail="Provide either team_id or name + short_name.")

    existing = (
        db.query(TournamentTeam)
        .filter(TournamentTeam.tournament_id == tournament_id, TournamentTeam.team_id == team.id)
        .first()
    )
    if not existing:
        db.add(TournamentTeam(tournament_id=tournament_id, team_id=team.id, group_name=payload.group_name))
    db.commit()
    return get_tournament_detail(tournament_id, db)


@router.delete("/tournaments/{tournament_id}/teams/{team_id}")
def remove_team_from_tournament(tournament_id: str, team_id: str, db: Session = Depends(get_db)):
    lk = (
        db.query(TournamentTeam)
        .filter(TournamentTeam.tournament_id == tournament_id, TournamentTeam.team_id == team_id)
        .first()
    )
    if lk:
        db.delete(lk)
        db.commit()
    return get_tournament_detail(tournament_id, db)


@router.get("/tournaments/{tournament_id}/standings")
def get_tournament_standings(tournament_id: str, db: Session = Depends(get_db)):
    """Compute real tournament Points Table and official Net Run Rate (NRR) from completed matches."""
    t = db.get(Tournament, tournament_id)
    if not t:
        raise HTTPException(status_code=404, detail="Tournament not found")

    links = db.query(TournamentTeam).filter(TournamentTeam.tournament_id == tournament_id).all()
    table: dict[str, dict[str, Any]] = {}
    for lk in links:
        team = db.get(Team, lk.team_id)
        if not team:
            continue
        table[team.id] = {
            "team_id": team.id,
            "team": team.name,
            "short_name": team.short_name,
            "group_name": lk.group_name,
            "played": 0,
            "won": 0,
            "lost": 0,
            "tied": 0,
            "points": 0,
            "runs_for": 0,
            "balls_for": 0,
            "runs_against": 0,
            "balls_against": 0,
            "nrr": 0.0,
        }

    matches = (
        db.query(Match)
        .filter(Match.tournament_id == tournament_id, Match.status == "completed")
        .all()
    )
    for m in matches:
        for tid in (m.team1_id, m.team2_id):
            if tid not in table:
                tm = db.get(Team, tid)
                if not tm:
                    continue
                table[tid] = {
                    "team_id": tm.id,
                    "team": tm.name,
                    "short_name": tm.short_name,
                    "group_name": "—",
                    "played": 0, "won": 0, "lost": 0, "tied": 0, "points": 0,
                    "runs_for": 0, "balls_for": 0, "runs_against": 0, "balls_against": 0, "nrr": 0.0,
                }
        t1_row, t2_row = table[m.team1_id], table[m.team2_id]
        t1_row["played"] += 1
        t2_row["played"] += 1
        if m.winner_team_id == m.team1_id:
            t1_row["won"] += 1
            t1_row["points"] += 2
            t2_row["lost"] += 1
        elif m.winner_team_id == m.team2_id:
            t2_row["won"] += 1
            t2_row["points"] += 2
            t1_row["lost"] += 1
        else:
            t1_row["tied"] += 1
            t2_row["tied"] += 1
            t1_row["points"] += 1
            t2_row["points"] += 1

        inns = db.query(Innings).filter(Innings.match_id == m.id).all()
        for inn in inns:
            bat_r = table.get(inn.batting_team_id)
            bowl_r = table.get(inn.bowling_team_id)
            # ICC NRR rule: if all out, full quota of overs counts as balls faced
            eff_balls = m.overs_limit * 6 if inn.total_wickets >= 10 else max(inn.legal_balls, 0)
            if bat_r:
                bat_r["runs_for"] += inn.total_runs
                bat_r["balls_for"] += eff_balls
            if bowl_r:
                bowl_r["runs_against"] += inn.total_runs
                bowl_r["balls_against"] += eff_balls

    standings = []
    for row in table.values():
        rr_for = (row["runs_for"] / (row["balls_for"] / 6.0)) if row["balls_for"] > 0 else 0.0
        rr_against = (row["runs_against"] / (row["balls_against"] / 6.0)) if row["balls_against"] > 0 else 0.0
        row["nrr"] = round(rr_for - rr_against, 3)
        standings.append(row)

    standings.sort(key=lambda r: (r["points"], r["won"], r["nrr"]), reverse=True)
    return {"tournament_id": tournament_id, "tournament_name": t.name, "standings": standings}


@router.post("/tournaments")
def create_tournament(payload: TournamentCreate, db: Session = Depends(get_db)):
    t = Tournament(**payload.model_dump())
    db.add(t)
    db.commit()
    db.refresh(t)
    return {"id": t.id, "name": t.name}


# ---------- Matches ----------
@router.get("/matches")
def list_matches(db: Session = Depends(get_db)):
    matches = db.query(Match).order_by(Match.created_at.desc()).all()
    out = []
    for m in matches:
        t1 = db.get(Team, m.team1_id)
        t2 = db.get(Team, m.team2_id)
        inns = db.query(Innings).filter(Innings.match_id == m.id).order_by(Innings.innings_number).all()
        out.append({
            "id": m.id,
            "title": m.title,
            "match_format": m.match_format,
            "overs_limit": m.overs_limit,
            "venue": m.venue,
            "status": m.status,
            "team1": t1.name if t1 else "Team 1",
            "team1_short": t1.short_name if t1 else "T1",
            "team2": t2.name if t2 else "Team 2",
            "team2_short": t2.short_name if t2 else "T2",
            "scores": [
                {
                    "innings_number": i.innings_number,
                    "runs": i.total_runs,
                    "wickets": i.total_wickets,
                    "overs": f"{i.legal_balls // 6}.{i.legal_balls % 6}",
                }
                for i in inns
            ],
            "result_summary": m.result_summary,
        })
    return out


@router.post("/matches")
def create_match(payload: MatchCreate, db: Session = Depends(get_db)):
    t1 = db.get(Team, payload.team1_id)
    t2 = db.get(Team, payload.team2_id)
    if not t1 or not t2:
        raise HTTPException(status_code=400, detail="Invalid team1_id or team2_id")

    toss_winner_id = payload.toss_winner_id or t1.id
    toss_decision = (payload.toss_decision or "bat").lower()
    if toss_decision == "bat":
        bat_first, bowl_first = (t1.id, t2.id) if toss_winner_id == t1.id else (t2.id, t1.id)
    else:
        bowl_first, bat_first = (t1.id, t2.id) if toss_winner_id == t1.id else (t2.id, t1.id)

    match = Match(
        title=payload.title,
        match_format=payload.match_format,
        overs_limit=payload.overs_limit,
        venue=payload.venue,
        city=payload.city,
        team1_id=t1.id,
        team2_id=t2.id,
        tournament_id=payload.tournament_id,
        toss_winner_id=toss_winner_id,
        toss_decision=toss_decision,
        status="live",
        current_innings=1,
        scheduled_at=payload.scheduled_at,
    )
    db.add(match)
    db.flush()

    db.add(Innings(match_id=match.id, innings_number=1, batting_team_id=bat_first, bowling_team_id=bowl_first))
    for o in payload.officials:
        db.add(MatchOfficial(match_id=match.id, name=o.name, role=o.role))
    for idx, name in enumerate(payload.team1_xi, start=1):
        db.add(PlayingXI(match_id=match.id, team_id=t1.id, player_name=name, batting_order=idx))
    for idx, name in enumerate(payload.team2_xi, start=1):
        db.add(PlayingXI(match_id=match.id, team_id=t2.id, player_name=name, batting_order=idx))

    db.commit()
    db.refresh(match)
    return _build_match_state(db, match)


@router.get("/matches/{match_id}")
def get_match_state(match_id: str, db: Session = Depends(get_db)):
    match = db.get(Match, match_id)
    if not match:
        raise HTTPException(status_code=404, detail="Match not found")
    return _build_match_state(db, match)


@router.post("/matches/{match_id}/status")
async def update_match_status(match_id: str, payload: MatchStatusUpdate, db: Session = Depends(get_db)):
    match = db.get(Match, match_id)
    if not match:
        raise HTTPException(status_code=404, detail="Match not found")
    match.status = payload.status
    if payload.revised_target is not None:
        match.revised_target = payload.revised_target
    if payload.overs_limit is not None:
        match.overs_limit = payload.overs_limit
    if payload.result_summary is not None:
        match.result_summary = payload.result_summary
    db.commit()
    state = _build_match_state(db, match)
    await ws_manager.broadcast(match_id, {"type": "status_update", "state": state})
    return state


@router.post("/matches/{match_id}/start-second-innings")
async def start_second_innings(match_id: str, db: Session = Depends(get_db)):
    match = db.get(Match, match_id)
    if not match:
        raise HTTPException(status_code=404, detail="Match not found")
    inn1 = db.query(Innings).filter(Innings.match_id == match_id, Innings.innings_number == 1).first()
    if not inn1:
        raise HTTPException(status_code=400, detail="First innings missing")
    inn2 = db.query(Innings).filter(Innings.match_id == match_id, Innings.innings_number == 2).first()
    if not inn2:
        inn1.is_completed = True
        inn2 = Innings(
            match_id=match_id,
            innings_number=2,
            batting_team_id=inn1.bowling_team_id,
            bowling_team_id=inn1.batting_team_id,
            target_runs=inn1.total_runs + 1,
        )
        db.add(inn2)
        match.current_innings = 2
        match.status = "live"
        db.commit()
    state = _build_match_state(db, match)
    await ws_manager.broadcast(match_id, {"type": "innings_change", "state": state})
    return state


# ---------- Live Ball-by-Ball Scoring ----------
@router.post("/matches/{match_id}/deliveries")
async def record_delivery(match_id: str, payload: DeliveryCreate, db: Session = Depends(get_db)):
    match = db.get(Match, match_id)
    if not match:
        raise HTTPException(status_code=404, detail="Match not found")

    inn_num = payload.innings_number or match.current_innings
    inn = db.query(Innings).filter(Innings.match_id == match_id, Innings.innings_number == inn_num).first()
    if not inn:
        raise HTTPException(status_code=400, detail=f"Innings {inn_num} not started yet.")

    if match.status == "completed":
        raise HTTPException(status_code=400, detail="Match is already completed. Undo the last delivery to continue scoring.")
    if inn.is_completed:
        raise HTTPException(status_code=400, detail=f"Innings {inn_num} is already complete.")

    ev = DeliveryEvent(
        batter=payload.batter.strip(),
        non_striker=payload.non_striker.strip(),
        bowler=payload.bowler.strip(),
        batter_runs=payload.batter_runs,
        extra_runs=payload.extra_runs,
        extras_type=payload.extras_type,
        wicket_type=payload.wicket_type,
        dismissed_player=payload.dismissed_player,
        fielder=payload.fielder,
        shot_zone=payload.shot_zone,
        pitch_line=payload.pitch_line,
        pitch_length=payload.pitch_length,
        commentary=payload.commentary,
    )
    try:
        validate_delivery(ev)
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e))

    existing_count = db.query(Delivery).filter(Delivery.innings_id == inn.id).count()
    legal_before = (
        db.query(Delivery)
        .filter(Delivery.innings_id == inn.id, Delivery.is_deleted == False, Delivery.is_legal_delivery == True)  # noqa: E712
        .count()
    )

    if legal_before > 0 and legal_before % 6 == 0:
        last_delivery = (
            db.query(Delivery)
            .filter(Delivery.innings_id == inn.id, Delivery.is_deleted == False, Delivery.is_legal_delivery == True)  # noqa: E712
            .order_by(Delivery.sequence_number.desc())
            .first()
        )
        if last_delivery and last_delivery.bowler == ev.bowler:
            raise HTTPException(
                status_code=400,
                detail=f"{ev.bowler} just bowled the previous over and cannot bowl successive overs. Please select a different bowler.",
            )

    delivery = Delivery(
        match_id=match_id,
        innings_id=inn.id,
        sequence_number=existing_count + 1,
        over_number=(legal_before // 6) + 1,
        delivery_number=(legal_before % 6) + (1 if ev.is_legal else 0),
        batter=ev.batter,
        non_striker=ev.non_striker,
        bowler=ev.bowler,
        batter_runs=ev.batter_runs,
        extra_runs=ev.extra_runs,
        total_runs=ev.total_runs,
        extras_type=ev.normalized_extras,
        is_legal_delivery=ev.is_legal,
        wicket_type=ev.wicket_type,
        dismissed_player=ev.dismissed_player,
        fielder=ev.fielder,
        shot_zone=ev.shot_zone,
        pitch_line=ev.pitch_line,
        pitch_length=ev.pitch_length,
        commentary=ev.commentary,
        recorded_by=payload.recorded_by,
    )
    db.add(delivery)
    db.flush()

    db.add(ScoringAuditLog(
        match_id=match_id,
        delivery_id=delivery.id,
        action="create",
        changed_by=payload.recorded_by,
        reason="Delivery recorded",
        updated_value={
            "batter": delivery.batter,
            "bowler": delivery.bowler,
            "batter_runs": delivery.batter_runs,
            "extra_runs": delivery.extra_runs,
            "extras_type": delivery.extras_type,
            "wicket_type": delivery.wicket_type,
        },
    ))
    if match.status != "completed":
        match.status = "live"
    db.commit()

    state = _build_match_state(db, match)
    await ws_manager.broadcast(match_id, {"type": "delivery", "state": state})
    return state


@router.put("/matches/{match_id}/deliveries/{delivery_id}")
async def correct_delivery(
    match_id: str,
    delivery_id: str,
    payload: DeliveryCorrection,
    db: Session = Depends(get_db),
):
    delivery = db.query(Delivery).filter(Delivery.id == delivery_id, Delivery.match_id == match_id).first()
    if not delivery:
        raise HTTPException(status_code=404, detail="Delivery not found")

    prev = {
        "batter_runs": delivery.batter_runs,
        "extra_runs": delivery.extra_runs,
        "extras_type": delivery.extras_type,
        "wicket_type": delivery.wicket_type,
        "dismissed_player": delivery.dismissed_player,
        "fielder": delivery.fielder,
    }
    if payload.batter_runs is not None:
        delivery.batter_runs = payload.batter_runs
    if payload.extra_runs is not None:
        delivery.extra_runs = payload.extra_runs
    if payload.extras_type is not None:
        delivery.extras_type = payload.extras_type or None
    if payload.wicket_type is not None:
        delivery.wicket_type = payload.wicket_type or None
    if payload.dismissed_player is not None:
        delivery.dismissed_player = payload.dismissed_player or None
    if payload.fielder is not None:
        delivery.fielder = payload.fielder or None
    if payload.commentary is not None:
        delivery.commentary = payload.commentary

    delivery.is_legal_delivery = delivery.extras_type not in ("wide", "noball")
    delivery.total_runs = delivery.batter_runs + delivery.extra_runs
    delivery.revision += 1

    db.add(ScoringAuditLog(
        match_id=match_id,
        delivery_id=delivery.id,
        action="correct",
        changed_by=payload.changed_by,
        reason=payload.reason,
        previous_value=prev,
        updated_value={
            "batter_runs": delivery.batter_runs,
            "extra_runs": delivery.extra_runs,
            "extras_type": delivery.extras_type,
            "wicket_type": delivery.wicket_type,
            "dismissed_player": delivery.dismissed_player,
            "fielder": delivery.fielder,
        },
    ))
    db.commit()

    match = db.get(Match, match_id)
    state = _build_match_state(db, match)
    await ws_manager.broadcast(match_id, {"type": "correction", "state": state})
    return state


@router.delete("/matches/{match_id}/deliveries/{delivery_id}")
async def undo_delivery(match_id: str, delivery_id: str, reason: str = "Undo last delivery", db: Session = Depends(get_db)):
    delivery = db.query(Delivery).filter(Delivery.id == delivery_id, Delivery.match_id == match_id).first()
    if not delivery:
        raise HTTPException(status_code=404, detail="Delivery not found")
    delivery.is_deleted = True
    db.add(ScoringAuditLog(
        match_id=match_id,
        delivery_id=delivery.id,
        action="delete",
        changed_by="scorer",
        reason=reason,
        previous_value={
            "batter": delivery.batter,
            "bowler": delivery.bowler,
            "total_runs": delivery.total_runs,
            "wicket_type": delivery.wicket_type,
        },
    ))
    db.commit()
    match = db.get(Match, match_id)
    state = _build_match_state(db, match)
    await ws_manager.broadcast(match_id, {"type": "undo", "state": state})
    return state
