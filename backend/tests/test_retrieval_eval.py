from eval.run_eval import has_evidence, load_chunks, load_golden_set, run_retrieval


def test_retrieval_on_the_golden_set():
    golden_set, chunks = load_golden_set(), load_chunks()
    for item in golden_set:
        assert any(has_evidence(c, item["evidence"]) for c in chunks), f"No chunk answers: {item['question']}"

    results = run_retrieval(golden_set, chunks)
    missed = [r["question"] for r in results if not r["found"]]
    print(f"\nRight source in the top 5: {len(results) - len(missed)}/{len(results)}. Missed: {missed}")
    # 16 of 20 when this was added. Fail if a change makes search worse.
    assert len(missed) <= 4
