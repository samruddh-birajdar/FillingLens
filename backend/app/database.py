import os
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker, DeclarativeBase
from dotenv import load_dotenv

load_dotenv()

# Get the URL, but use a safe fallback if it's missing
DATABASE_URL = os.getenv("DATABASE_URL")
if not DATABASE_URL or not str(DATABASE_URL).strip():
    DATABASE_URL = "sqlite:///./test.db"

connect_args = {"check_same_thread": False} if DATABASE_URL.startswith("sqlite") else {}
engine = create_engine(DATABASE_URL, pool_pre_ping=True, connect_args=connect_args)

SessionLocal = sessionmaker(bind=engine, autoflush=False, autocommit=False)

class Base(DeclarativeBase):
    pass