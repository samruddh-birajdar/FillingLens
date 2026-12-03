import os
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker, DeclarativeBase
from dotenv import load_dotenv

load_dotenv()

# THE FIX: Hardcode the fallback FIRST. Ignore getenv until it's safe.
DATABASE_URL = os.getenv("DATABASE_URL")

if not DATABASE_URL or DATABASE_URL.strip() == "" or DATABASE_URL == "None":
    DATABASE_URL = "postgresql://test:test@localhost:5432/testdb"

print(f"DEBUG: Attempting to connect to: {DATABASE_URL}") # This will show in CI logs

connect_args = {"check_same_thread": False} if DATABASE_URL.startswith("sqlite") else {}
engine = create_engine(DATABASE_URL, pool_pre_ping=True, connect_args=connect_args)

SessionLocal = sessionmaker(bind=engine, autoflush=False, autocommit=False)

class Base(DeclarativeBase):
    pass
