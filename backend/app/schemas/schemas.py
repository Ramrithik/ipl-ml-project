"""Pydantic request/response schemas for IPL Vision API."""
from typing import Optional
from pydantic import BaseModel, Field


class PlayerCreate(BaseModel):
    full_name: str
    country: str = "India"
    batting_style: str = "Right-hand bat"
    bowling_style: str = "Right-arm medium"
    bowling_type: str = "pace"
    playing_role: str = "Batter"
    is_wicketkeeper: bool = False
    jersey_number: Optional[int] = None


class TeamCreate(BaseModel):
    name: str
    short_name: str
    primary_color: str = "#0A84FF"
    secondary_color: str = "#00C853"
    home_venue: str = ""


class TournamentCreate(BaseModel):
    name: str
    format: str = "T20"
    overs_per_innings: int = 20
    season: str = "2025"


class TournamentAddTeam(BaseModel):
    team_id: Optional[str] = None
    name: Optional[str] = None
    short_name: Optional[str] = None
    home_venue: str = ""
    group_name: str = "Group A"


class SquadAddPlayer(BaseModel):
    player_id: str
    season: str = "2026"


class OfficialInput(BaseModel):
    name: str
    role: str = "main_umpire"


class MatchCreate(BaseModel):
    title: str
    match_format: str = "T20"
    overs_limit: int = 20
    venue: str
    city: str = ""
    team1_id: str
    team2_id: str
    tournament_id: Optional[str] = None
    toss_winner_id: Optional[str] = None
    toss_decision: Optional[str] = "bat"
    team1_xi: list[str] = Field(default_factory=list)
    team2_xi: list[str] = Field(default_factory=list)
    officials: list[OfficialInput] = Field(default_factory=list)
    scheduled_at: Optional[str] = None


class DeliveryCreate(BaseModel):
    innings_number: Optional[int] = None
    batter: str
    non_striker: str
    bowler: str
    batter_runs: int = 0
    extra_runs: int = 0
    extras_type: Optional[str] = None
    wicket_type: Optional[str] = None
    dismissed_player: Optional[str] = None
    fielder: Optional[str] = None
    shot_zone: Optional[str] = None
    pitch_line: Optional[str] = None
    pitch_length: Optional[str] = None
    commentary: Optional[str] = None
    recorded_by: str = "scorer"


class DeliveryCorrection(BaseModel):
    batter_runs: Optional[int] = None
    extra_runs: Optional[int] = None
    extras_type: Optional[str] = None
    wicket_type: Optional[str] = None
    dismissed_player: Optional[str] = None
    fielder: Optional[str] = None
    commentary: Optional[str] = None
    changed_by: str = "scorer"
    reason: str = "Scorer correction"


class MatchStatusUpdate(BaseModel):
    status: str  # live, innings_break, rain_delay, completed
    revised_target: Optional[int] = None
    overs_limit: Optional[int] = None
    result_summary: Optional[str] = None


class WinProbRequest(BaseModel):
    team1: str
    team2: str
    venue: str
    toss_winner: Optional[str] = None
    toss_decision: str = "bat"
    t1_xi: list[str] = Field(default_factory=list)
    t2_xi: list[str] = Field(default_factory=list)
    target_score: Optional[int] = None
    target_wickets: int = 0
    current_score: Optional[int] = None
    current_wickets: int = 0
    overs_completed: Optional[float] = None
    overs_limit: int = 20


class SimulationRequest(BaseModel):
    innings_type: str = "chase"  # chase or first
    current_score: int = 85
    wickets_lost: int = 3
    overs_completed: float = 10.0
    overs_limit: int = 20
    target_score: int = 180
    batting_team: str = ""
    bowling_team: str = ""
    venue: str = ""
    num_simulations: int = Field(default=1000, ge=100, le=5000)


class XICompareRequest(BaseModel):
    team1: str
    team2: str
    venue: str
    team1_xi: list[str]
    team2_xi: list[str]
    toss_decision: str = "bat"
