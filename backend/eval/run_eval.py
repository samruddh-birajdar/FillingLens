"""
Checks document Q&A against questions about Apple's 2023 10-K (data/aapl-2023-10k.htm).

Retrieval: does one of the top 5 chunks contain the evidence for the answer?
Answers:   does the AI's answer contain the expected keywords? Needs GROQ_API_KEY.

It uses the same chunking, embedding model, cosine ranking and prompt as the app,
but needs no database. Run from the backend folder: uv run python eval/run_eval.py
"""
import json
import os
import sys
import time
from pathlib import Path

BACKEND = Path(__file__).resolve().parent.parent
sys.path.append(str(BACKEND))

import numpy as np
from bs4 import BeautifulSoup
from dotenv import load_dotenv

from app.chat_logic import build_answer_prompt
from app.embeddings import embed_texts
from app.ingestion.chunking import split_text

DOCUMENT = BACKEND.parent / "data" / "aapl-2023-10k.htm"
TOP_K = 5


def load_golden_set() -> list[dict]:
    return json.loads((BACKEND / "eval" / "golden_set.json").read_text(encoding="utf-8"))


def load_chunks() -> list[str]:
    html = DOCUMENT.read_text(encoding="utf-8", errors="ignore")
    return split_text(BeautifulSoup(html, "html.parser").get_text(separator="\n"))


def has_evidence(chunk: str, evidence: list[str]) -> bool:
    text = " ".join(chunk.split())
    return all(item in text for item in evidence)


def run_retrieval(golden_set: list[dict], chunks: list[str]) -> list[dict]:
    def unit(rows):
        matrix = np.array(rows)
        return matrix / np.linalg.norm(matrix, axis=1, keepdims=True)

    scores = unit(embed_texts([item["question"] for item in golden_set])) @ unit(embed_texts(chunks)).T
    results = []
    for item, row in zip(golden_set, scores):
        top = [chunks[i] for i in np.argsort(-row)[:TOP_K]]
        results.append({**item, "top": top, "found": any(has_evidence(c, item["evidence"]) for c in top)})
    return results


def ask(client, prompt: str) -> str:
    for attempt in range(3):
        try:
            response = client.chat.completions.create(
                model="openai/gpt-oss-120b",
                messages=[{"role": "user", "content": prompt}],
                temperature=0.1,
            )
            return response.choices[0].message.content or ""
        except Exception as e:
            if attempt == 2:
                raise
            print(f"   Model error, retrying in 10s... ({e})")
            time.sleep(10)
    return ""


def main():
    load_dotenv()
    results = run_retrieval(load_golden_set(), load_chunks())
    total = len(results)
    for r in results:
        print(f"[{'PASS' if r['found'] else 'FAIL'}] {r['question']}")
    found = sum(r["found"] for r in results)
    print(f"\nRight source in the top {TOP_K}: {found}/{total} ({found / total:.0%})")

    if not os.getenv("GROQ_API_KEY"):
        print("GROQ_API_KEY is not set, so the answers were not checked.")
        return

    from openai import OpenAI
    client = OpenAI(base_url="https://api.groq.com/openai/v1", api_key=os.environ["GROQ_API_KEY"])
    correct = 0
    print()
    for r in results:
        answer = ask(client, build_answer_prompt("\n\n".join(r["top"]), r["question"]))
        ok = all(k.lower() in answer.lower() for k in r["expected_answer_keywords"])
        correct += ok
        print(f"[{'PASS' if ok else 'FAIL'}] {r['question']}")
    print(f"\nAnswers with the expected facts: {correct}/{total} ({correct / total:.0%})")


if __name__ == "__main__":
    main()
