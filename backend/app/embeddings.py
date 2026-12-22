from functools import lru_cache

# The database column is Vector(384), which is what this model produces.
# Everything that writes or searches embeddings must go through this file.
MODEL_NAME = "sentence-transformers/all-MiniLM-L6-v2"


@lru_cache(maxsize=1)
def get_embedder():
    from fastembed import TextEmbedding
    return TextEmbedding(model_name=MODEL_NAME)


def embed_texts(texts: list[str]) -> list[list[float]]:
    return [e.tolist() for e in get_embedder().embed(texts)]
