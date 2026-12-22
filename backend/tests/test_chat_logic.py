from app.chat_logic import build_answer_prompt, history_key


def test_each_document_and_conversation_has_its_own_history():
    assert history_key(1, "a") == history_key(1, "a")
    assert len({history_key(1, "a"), history_key(1, "b"), history_key(2, "a")}) == 3


def test_missing_conversation_id_never_shares_history():
    assert history_key(1, None) != history_key(1, None)


def test_prompt_uses_the_question_it_is_given():
    prompt = build_answer_prompt("Net sales were 10.", "What were net sales in 2022?")
    assert "Question: What were net sales in 2022?" in prompt
    assert "Net sales were 10." in prompt
