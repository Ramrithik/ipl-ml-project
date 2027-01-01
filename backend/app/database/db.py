"""SQLAlchemy database engine and session management."""
import sqlite3
from pathlib import Path
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker, DeclarativeBase

from app.config import settings


connect_args = {"check_same_thread": False} if settings.DATABASE_URL.startswith("sqlite") else {}
engine = create_engine(settings.DATABASE_URL, connect_args=connect_args, future=True)
SessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine, future=True)


class Base(DeclarativeBase):
    pass


def get_db():
    """FastAPI dependency returning an operational DB session."""
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()


def get_analytics_conn() -> sqlite3.Connection:
    """Open a read-only style connection to the indexed historical analytics SQLite DB."""
    path = Path(settings.ANALYTICS_DB_PATH)
    conn = sqlite3.connect(str(path), check_same_thread=False)
    conn.row_factory = sqlite3.Row
    return conn


def init_db():
    """Create operational database tables if they do not exist."""
    from app.database import models  # noqa: F401
    Base.metadata.create_all(bind=engine)
