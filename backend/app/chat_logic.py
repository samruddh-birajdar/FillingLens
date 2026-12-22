import uuid


def history_key(filing_id: int, conversation_id: str | None) -> str:
    """
    Identifies one conversation about one document, so chats never share memory.
    A request without a conversation id gets a new key, which means no memory.
    """
    return f"demo_user:{filing_id}:{conversation_id or uuid.uuid4().hex}"


def build_answer_prompt(context: str, question: str) -> str:
    return f"""You are a helpful financial assistant. Use the following context from a document to answer the user's question. 
If the answer is not in the context, say "I cannot find the answer in the provided document."

Context:
{context}

Question: {question}
Answer:"""
