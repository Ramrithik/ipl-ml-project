"""Relational database models for IPL Vision operational platform."""
import uuid
from datetime import datetime, timezone
from sqlalchemy import (
    String,
    Integer,
    Float,
    Boolean,
    DateTime,
    Text,
    ForeignKey,
    JSON,
)
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.database.db import Base


def _uid() -> str:
    return str(uuid.uuid4())


def _utcnow() -> datetime:
    return datetime.now(timezone.utc)


class User(Base):
    __tablename__ = "users"

    id: Mapped[str] = mapped_column(String(64), primary_key=True, default=_uid)
    username: Mapped[str] = mapped_column(String(80), unique=True, index=True)
    full_name: Mapped[str] = mapped_column(String(120))
    role: Mapped[str] = mapped_column(String(40), default="analyst")  # admin, scorer, umpire, analyst, viewer
    created_at: Mapped[datetime] = mapped_column(DateTime, default=_utcnow)


class Player(Base):
    __tablename__ = "players"

    id: Mapped[str] = mapped_column(String(64), primary_key=True, default=_uid)
    full_name: Mapped[str] = mapped_column(String(120), unique=True, index=True)
    country: Mapped[str] = mapped_column(String(80), default="Unknown")
    batting_style: Mapped[str] = mapped_column(String(40), default="Right-hand bat")
    bowling_style: Mapped[str] = mapped_column(String(60), default="Right-arm medium")
    bowling_type: Mapped[str] = mapped_column(String(20), default="pace")  # pace, spin, none
    playing_role: Mapped[str] = mapped_column(String(40), default="All-rounder")
    is_wicketkeeper: Mapped[bool] = mapped_column(Boolean, default=False)
    jersey_number: Mapped[int | None] = mapped_column(Integer, nullable=True)
    date_of_birth: Mapped[str | None] = mapped_column(String(20), nullable=True)
    profile_image: Mapped[str | None] = mapped_column(String(255), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime, default=_utcnow)


class Team(Base):
    __tablename__ = "teams"

    id: Mapped[str] = mapped_column(String(64), primary_key=True, default=_uid)
    name: Mapped[str] = mapped_column(String(120), unique=True, index=True)
    short_name: Mapped[str] = mapped_column(String(12))
    primary_color: Mapped[str] = mapped_column(String(20), default="#0A84FF")
    secondary_color: Mapped[str] = mapped_column(String(20), default="#00C853")
    home_venue: Mapped[str] = mapped_column(String(150), default="")
    captain_id: Mapped[str | None] = mapped_column(String(64), ForeignKey("players.id"), nullable=True)
    wicketkeeper_id: Mapped[str | None] = mapped_column(String(64), ForeignKey("players.id"), nullable=True)
    logo_url: Mapped[str | None] = mapped_column(String(255), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime, default=_utcnow)


class TeamMembership(Base):
    __tablename__ = "team_memberships"

    id: Mapped[str] = mapped_column(String(64), primary_key=True, default=_uid)
    team_id: Mapped[str] = mapped_column(String(64), ForeignKey("teams.id"), index=True)
    player_id: Mapped[str] = mapped_column(String(64), ForeignKey("players.id"), index=True)
    season: Mapped[str] = mapped_column(String(20), default="2025")
    is_active: Mapped[bool] = mapped_column(Boolean, default=True)
    joined_at: Mapped[datetime] = mapped_column(DateTime, default=_utcnow)
    left_at: Mapped[datetime | None] = mapped_column(DateTime, nullable=True)


class Tournament(Base):
    __tablename__ = "tournaments"

    id: Mapped[str] = mapped_column(String(64), primary_key=True, default=_uid)
    name: Mapped[str] = mapped_column(String(150), unique=True)
    format: Mapped[str] = mapped_column(String(20), default="T20")  # T20, ODI, Test, Custom
    overs_per_innings: Mapped[int] = mapped_column(Integer, default=20)
    season: Mapped[str] = mapped_column(String(20), default="2025")
    status: Mapped[str] = mapped_column(String(30), default="active")
    created_at: Mapped[datetime] = mapped_column(DateTime, default=_utcnow)


class TournamentTeam(Base):
    __tablename__ = "tournament_teams"

    id: Mapped[str] = mapped_column(String(64), primary_key=True, default=_uid)
    tournament_id: Mapped[str] = mapped_column(String(64), ForeignKey("tournaments.id"), index=True)
    team_id: Mapped[str] = mapped_column(String(64), ForeignKey("teams.id"), index=True)
    group_name: Mapped[str] = mapped_column(String(40), default="Group A")


class Match(Base):
    __tablename__ = "matches"

    id: Mapped[str] = mapped_column(String(64), primary_key=True, default=_uid)
    title: Mapped[str] = mapped_column(String(200))
    tournament_id: Mapped[str | None] = mapped_column(String(64), ForeignKey("tournaments.id"), nullable=True)
    match_format: Mapped[str] = mapped_column(String(20), default="T20")
    overs_limit: Mapped[int] = mapped_column(Integer, default=20)
    venue: Mapped[str] = mapped_column(String(180))
    city: Mapped[str] = mapped_column(String(100), default="")
    team1_id: Mapped[str] = mapped_column(String(64), ForeignKey("teams.id"))
    team2_id: Mapped[str] = mapped_column(String(64), ForeignKey("teams.id"))
    toss_winner_id: Mapped[str | None] = mapped_column(String(64), ForeignKey("teams.id"), nullable=True)
    toss_decision: Mapped[str | None] = mapped_column(String(10), nullable=True)  # bat / field
    status: Mapped[str] = mapped_column(String(30), default="scheduled")  # scheduled, live, innings_break, rain_delay, completed
    current_innings: Mapped[int] = mapped_column(Integer, default=1)
    revised_target: Mapped[int | None] = mapped_column(Integer, nullable=True)
    scheduled_at: Mapped[str | None] = mapped_column(String(40), nullable=True)
    winner_team_id: Mapped[str | None] = mapped_column(String(64), nullable=True)
    result_summary: Mapped[str | None] = mapped_column(String(255), nullable=True)
    player_of_match: Mapped[str | None] = mapped_column(String(120), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime, default=_utcnow)

    innings: Mapped[list["Innings"]] = relationship("Innings", back_populates="match", cascade="all, delete-orphan")


class MatchOfficial(Base):
    __tablename__ = "match_officials"

    id: Mapped[str] = mapped_column(String(64), primary_key=True, default=_uid)
    match_id: Mapped[str] = mapped_column(String(64), ForeignKey("matches.id"), index=True)
    name: Mapped[str] = mapped_column(String(120))
    role: Mapped[str] = mapped_column(String(50))  # main_umpire, square_leg_umpire, third_umpire, match_referee, scorer, commentator


class PlayingXI(Base):
    __tablename__ = "playing_xi"

    id: Mapped[str] = mapped_column(String(64), primary_key=True, default=_uid)
    match_id: Mapped[str] = mapped_column(String(64), ForeignKey("matches.id"), index=True)
    team_id: Mapped[str] = mapped_column(String(64), ForeignKey("teams.id"), index=True)
    player_name: Mapped[str] = mapped_column(String(120))
    player_id: Mapped[str | None] = mapped_column(String(64), nullable=True)
    batting_order: Mapped[int] = mapped_column(Integer, default=1)
    role: Mapped[str] = mapped_column(String(40), default="Batter")
    is_captain: Mapped[bool] = mapped_column(Boolean, default=False)
    is_wicketkeeper: Mapped[bool] = mapped_column(Boolean, default=False)


class Innings(Base):
    __tablename__ = "innings"

    id: Mapped[str] = mapped_column(String(64), primary_key=True, default=_uid)
    match_id: Mapped[str] = mapped_column(String(64), ForeignKey("matches.id"), index=True)
    innings_number: Mapped[int] = mapped_column(Integer)
    batting_team_id: Mapped[str] = mapped_column(String(64), ForeignKey("teams.id"))
    bowling_team_id: Mapped[str] = mapped_column(String(64), ForeignKey("teams.id"))
    target_runs: Mapped[int | None] = mapped_column(Integer, nullable=True)
    is_completed: Mapped[bool] = mapped_column(Boolean, default=False)
    total_runs: Mapped[int] = mapped_column(Integer, default=0)
    total_wickets: Mapped[int] = mapped_column(Integer, default=0)
    legal_balls: Mapped[int] = mapped_column(Integer, default=0)

    match: Mapped["Match"] = relationship("Match", back_populates="innings")
    deliveries: Mapped[list["Delivery"]] = relationship("Delivery", back_populates="innings", cascade="all, delete-orphan")


class Delivery(Base):
    __tablename__ = "deliveries"

    id: Mapped[str] = mapped_column(String(64), primary_key=True, default=_uid)
    match_id: Mapped[str] = mapped_column(String(64), ForeignKey("matches.id"), index=True)
    innings_id: Mapped[str] = mapped_column(String(64), ForeignKey("innings.id"), index=True)
    sequence_number: Mapped[int] = mapped_column(Integer, index=True)
    over_number: Mapped[int] = mapped_column(Integer)
    delivery_number: Mapped[int] = mapped_column(Integer)

    batter: Mapped[str] = mapped_column(String(120))
    non_striker: Mapped[str] = mapped_column(String(120))
    bowler: Mapped[str] = mapped_column(String(120))

    batter_runs: Mapped[int] = mapped_column(Integer, default=0)
    extra_runs: Mapped[int] = mapped_column(Integer, default=0)
    total_runs: Mapped[int] = mapped_column(Integer, default=0)
    extras_type: Mapped[str | None] = mapped_column(String(20), nullable=True)  # wide, noball, bye, legbye, penalty
    is_legal_delivery: Mapped[bool] = mapped_column(Boolean, default=True)

    wicket_type: Mapped[str | None] = mapped_column(String(40), nullable=True)
    dismissed_player: Mapped[str | None] = mapped_column(String(120), nullable=True)
    fielder: Mapped[str | None] = mapped_column(String(120), nullable=True)

    shot_zone: Mapped[str | None] = mapped_column(String(40), nullable=True)
    pitch_line: Mapped[str | None] = mapped_column(String(30), nullable=True)
    pitch_length: Mapped[str | None] = mapped_column(String(30), nullable=True)
    commentary: Mapped[str | None] = mapped_column(Text, nullable=True)

    is_deleted: Mapped[bool] = mapped_column(Boolean, default=False)
    revision: Mapped[int] = mapped_column(Integer, default=1)
    recorded_by: Mapped[str] = mapped_column(String(80), default="scorer")
    recorded_at: Mapped[datetime] = mapped_column(DateTime, default=_utcnow)

    innings: Mapped["Innings"] = relationship("Innings", back_populates="deliveries")


class ScoringAuditLog(Base):
    __tablename__ = "scoring_audit_log"

    id: Mapped[str] = mapped_column(String(64), primary_key=True, default=_uid)
    match_id: Mapped[str] = mapped_column(String(64), ForeignKey("matches.id"), index=True)
    delivery_id: Mapped[str] = mapped_column(String(64), index=True)
    action: Mapped[str] = mapped_column(String(30))  # create, correct, delete
    changed_by: Mapped[str] = mapped_column(String(80), default="scorer")
    reason: Mapped[str] = mapped_column(Text, default="")
    previous_value: Mapped[dict | None] = mapped_column(JSON, nullable=True)
    updated_value: Mapped[dict | None] = mapped_column(JSON, nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime, default=_utcnow)


class MatchAward(Base):
    __tablename__ = "match_awards"

    id: Mapped[str] = mapped_column(String(64), primary_key=True, default=_uid)
    match_id: Mapped[str] = mapped_column(String(64), ForeignKey("matches.id"), index=True)
    award_type: Mapped[str] = mapped_column(String(60))
    player_name: Mapped[str] = mapped_column(String(120))
    reason: Mapped[str] = mapped_column(Text, default="")
    score: Mapped[float] = mapped_column(Float, default=0.0)
    is_approved: Mapped[bool] = mapped_column(Boolean, default=False)
    created_at: Mapped[datetime] = mapped_column(DateTime, default=_utcnow)
