"""Intelligence API routes: Analytics, Studios, ML Predictions, Playing XI Lab, Simulator, Explorer."""
from __future__ import annotations

from typing import Optional
from fastapi import APIRouter, Query

from app.analytics.engine import (
    explore_matches,
    get_batsman_studio,
    get_bowler_studio,
    get_chasing_intelligence,
    get_command_centre,
    get_dataset_summary,
    get_filter_options,
    get_match_breakdown,
    search_players,
)
from app.ml.predictor import predictor
from app.schemas.schemas import SimulationRequest, WinProbRequest, XICompareRequest
from app.simulation.simulator import run_simulation

router = APIRouter(prefix="/api", tags=["intelligence"])


@router.get("/datasets/summary")
def datasets_summary():
    return get_dataset_summary()


@router.get("/command-centre")
def command_centre(dataset_group: Optional[str] = Query(default=None)):
    return get_command_centre(dataset_group=dataset_group)


@router.get("/analytics/players/search")
def analytics_search_players(q: str = "", role: str = "batter", limit: int = 25):
    return search_players(query=q, role=role, limit=limit)


@router.get("/analytics/batsman/{batter}")
def analytics_batsman(batter: str, dataset_group: Optional[str] = Query(default=None)):
    return get_batsman_studio(batter=batter, dataset_group=dataset_group)


@router.get("/analytics/bowler/{bowler}")
def analytics_bowler(bowler: str, dataset_group: Optional[str] = Query(default=None)):
    return get_bowler_studio(bowler=bowler, dataset_group=dataset_group)


@router.get("/analytics/match/{match_id}")
def analytics_match(match_id: str):
    return get_match_breakdown(match_id=match_id)


@router.get("/analytics/chasing")
def analytics_chasing(
    team: str = "",
    opponent: str = "",
    venue: str = "",
    target: int = 180,
):
    return get_chasing_intelligence(team=team, opponent=opponent, venue=venue, target=target)


@router.get("/analytics/compare")
def analytics_compare(
    player1: str,
    player2: str,
    mode: str = "batting",
    dataset_group: Optional[str] = None,
):
    if mode == "bowling":
        return {
            "mode": "bowling",
            "player1": get_bowler_studio(player1, dataset_group),
            "player2": get_bowler_studio(player2, dataset_group),
        }
    return {
        "mode": "batting",
        "player1": get_batsman_studio(player1, dataset_group),
        "player2": get_batsman_studio(player2, dataset_group),
    }


@router.get("/explorer/filters")
def explorer_filters():
    return get_filter_options()


@router.get("/explorer/matches")
def explorer_matches(
    dataset_group: Optional[str] = None,
    match_type: Optional[str] = None,
    team: Optional[str] = None,
    venue: Optional[str] = None,
    season: Optional[str] = None,
    limit: int = 50,
):
    return explore_matches(
        dataset_group=dataset_group,
        match_type=match_type,
        team=team,
        venue=venue,
        season=season,
        limit=limit,
    )


@router.get("/ml/info")
def ml_info():
    return predictor.get_model_info()


@router.get("/ml/teams")
def ml_teams():
    return {"teams": predictor.artifacts.get("teams", []), "venues": predictor.artifacts.get("venues", [])}


@router.get("/ml/squad/{team}")
def ml_squad(team: str):
    return {"team": team, "players": predictor.get_team_squad(team)}


@router.post("/ml/predict-win")
def ml_predict_win(payload: WinProbRequest):
    return predictor.predict_win_probability(**payload.model_dump())


@router.post("/ml/xi-compare")
def ml_xi_compare(payload: XICompareRequest):
    pred = predictor.predict_win_probability(
        team1=payload.team1,
        team2=payload.team2,
        venue=payload.venue,
        toss_winner=payload.team1,
        toss_decision=payload.toss_decision,
        t1_xi=payload.team1_xi,
        t2_xi=payload.team2_xi,
    )
    return {
        "team1": payload.team1,
        "team2": payload.team2,
        "venue": payload.venue,
        "team1_xi_count": len(payload.team1_xi),
        "team2_xi_count": len(payload.team2_xi),
        "prediction": pred,
    }


@router.post("/simulate")
def simulate_match(payload: SimulationRequest):
    return run_simulation(
        innings_type=payload.innings_type,
        current_score=payload.current_score,
        wickets_lost=payload.wickets_lost,
        overs_completed=payload.overs_completed,
        overs_limit=payload.overs_limit,
        target_score=payload.target_score,
        num_simulations=payload.num_simulations,
    )
