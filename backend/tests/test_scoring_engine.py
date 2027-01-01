"""Automated unit tests for the IPL Vision ball-by-ball cricket scoring engine."""
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from app.scoring.engine import (
    DeliveryEvent,
    compute_innings_state,
    format_overs,
    suggest_awards,
)


def test_format_overs():
    assert format_overs(0) == "0.0"
    assert format_overs(5) == "0.5"
    assert format_overs(6) == "1.0"
    assert format_overs(14) == "2.2"
    assert format_overs(120) == "20.0"


def test_runs_extras_and_legal_deliveries():
    events = [
        DeliveryEvent(batter="Kohli", non_striker="Gill", bowler="Bumrah", batter_runs=4),
        DeliveryEvent(batter="Kohli", non_striker="Gill", bowler="Bumrah", extra_runs=1, extras_type="wide"),
        DeliveryEvent(batter="Kohli", non_striker="Gill", bowler="Bumrah", batter_runs=2, extra_runs=1, extras_type="noball"),
        DeliveryEvent(batter="Kohli", non_striker="Gill", bowler="Bumrah", extra_runs=1, extras_type="bye"),
        DeliveryEvent(batter="Gill", non_striker="Kohli", bowler="Bumrah", extra_runs=2, extras_type="legbye"),
        DeliveryEvent(batter="Gill", non_striker="Kohli", bowler="Bumrah", batter_runs=0),
        DeliveryEvent(batter="Gill", non_striker="Kohli", bowler="Bumrah", batter_runs=6),
        DeliveryEvent(batter="Gill", non_striker="Kohli", bowler="Bumrah", batter_runs=1),
    ]
    state = compute_innings_state(events, overs_limit=20)
    assert state["total_runs"] == 18
    assert state["legal_balls"] == 6
    assert state["overs"] == "1.0"
    assert state["extras"]["wide"] == 1
    assert state["extras"]["noball"] == 1
    assert state["extras"]["bye"] == 1
    assert state["extras"]["legbye"] == 2
    assert state["extras_total"] == 5

    # Bowler only charged batter runs + wides + noballs = 4+1+3+0+6+1 = 15 (not byes/legbyes)
    bw = state["bowling_card"][0]
    assert bw["runs_conceded"] == 15
    assert bw["wides"] == 1
    assert bw["noballs"] == 1
    assert bw["overs"] == "1.0"

    # Kohli faced 3 balls (wide ignored): 4 + 2 + 0(bye) = 6
    kohli = next(b for b in state["batting_card"] if b["player"] == "Kohli")
    assert kohli["runs"] == 6
    assert kohli["balls"] == 3


def test_maiden_over_and_wicket_attribution():
    events = [
        DeliveryEvent(batter="A", non_striker="B", bowler="Bowler1", batter_runs=0),
        DeliveryEvent(batter="A", non_striker="B", bowler="Bowler1", batter_runs=0),
        DeliveryEvent(batter="A", non_striker="B", bowler="Bowler1", batter_runs=0, wicket_type="bowled", dismissed_player="A"),
        DeliveryEvent(batter="C", non_striker="B", bowler="Bowler1", batter_runs=0),
        DeliveryEvent(batter="C", non_striker="B", bowler="Bowler1", batter_runs=0, wicket_type="run out", dismissed_player="B", fielder="Keeper"),
        DeliveryEvent(batter="C", non_striker="D", bowler="Bowler1", batter_runs=0),
    ]
    state = compute_innings_state(events, overs_limit=20)
    assert state["total_wickets"] == 2
    assert state["total_runs"] == 0
    bw = state["bowling_card"][0]
    assert bw["maidens"] == 1
    assert bw["wickets"] == 1  # bowled credited; run out NOT credited
    assert len(state["fall_of_wickets"]) == 2


def test_chase_target_and_completion():
    events = [
        DeliveryEvent(batter="Rohit", non_striker="Ishan", bowler="Starc", batter_runs=6),
        DeliveryEvent(batter="Rohit", non_striker="Ishan", bowler="Starc", batter_runs=6),
    ]
    state = compute_innings_state(events, overs_limit=20, target_runs=12)
    assert state["is_complete"] is True
    assert state["runs_required"] == 0
    assert state["total_runs"] == 12


def test_strike_rotation_and_end_of_over_swap():
    events = [
        DeliveryEvent(batter="A", non_striker="B", bowler="Z", batter_runs=1),
        DeliveryEvent(batter="B", non_striker="A", bowler="Z", batter_runs=0),
        DeliveryEvent(batter="B", non_striker="A", bowler="Z", batter_runs=0),
        DeliveryEvent(batter="B", non_striker="A", bowler="Z", batter_runs=0),
        DeliveryEvent(batter="B", non_striker="A", bowler="Z", batter_runs=0),
        DeliveryEvent(batter="B", non_striker="A", bowler="Z", batter_runs=1),
    ]
    state = compute_innings_state(events, overs_limit=20)
    # Last ball: B hits 1 (crosses to A on strike), then end-of-over swaps back to B
    assert state["next_striker"] == "B"
    assert state["next_non_striker"] == "A"


def test_award_suggestions():
    events = [
        DeliveryEvent(batter="SKY", non_striker="Tilak", bowler="Rashid", batter_runs=6),
        DeliveryEvent(batter="SKY", non_striker="Tilak", bowler="Rashid", batter_runs=4),
        DeliveryEvent(batter="SKY", non_striker="Tilak", bowler="Rashid", batter_runs=6, wicket_type="caught", dismissed_player="Tilak"),
    ]
    state = compute_innings_state(events, overs_limit=20)
    awards = suggest_awards([state])
    types = {a["award_type"] for a in awards}
    assert "Player of the Match" in types
    assert "Best Batter" in types
    assert "Best Bowler" in types
