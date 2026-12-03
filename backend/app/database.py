import os
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker, DeclarativeBase
from dotenv import load_dotenv

load_dotenv()

# Get the URL from the environment
DATABASE_URL = os.getenv("DATABASE_URL")

# FAIL-SAFE: If the URL is missing or malformed, use SQLite
if not DATABASE_URL or not str(DATABASE_URL).strip() or not str(DATABASE_URL).startswith(("postgresql", "sqlite", "mysql")):
    DATABASE_URL = "sqlite:///./test.db"

# Create the engine
connect_args = {"check_same_thread": False} if DATABASE_URL.startswith("sqlite") else {}
engine = create_engine(DATABASE_URL, pool_pre_ping=True, connect_args=connect_args)

SessionLocal = sessionmaker(bind=engine, autoflush=False, autocommit=False)

class Base(DeclarativeBase):
    pass