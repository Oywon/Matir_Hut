import asyncio
import json

from app.services import llm


class _FakeResponse:
    def __init__(self, content: str):
        self.content = content

    def raise_for_status(self):
        return None

    def json(self):
        return {"message": {"content": self.content}}


class _FakeAsyncClient:
    content = ""

    def __init__(self, **_kwargs):
        pass

    async def __aenter__(self):
        return self

    async def __aexit__(self, *_args):
        return None

    async def post(self, _url, json):
        assert json["stream"] is False
        assert "untrusted_source_excerpt" in json["messages"][1]["content"]
        return _FakeResponse(self.content)


def test_local_generation_must_cite_only_retrieved_sources(monkeypatch):
    monkeypatch.setenv("OLLAMA_BASE_URL", "http://127.0.0.1:11434")
    monkeypatch.setenv("OLLAMA_MODEL", "local-demo-model")
    llm._local_model_settings.cache_clear()
    citations = [{"title": "Storage guidance", "source_label": "Reviewed source",
                  "source_uri": "https://example.org/source", "passage": "Store onions dry."}]
    _FakeAsyncClient.content = json.dumps({
        "answer": "Store onions dry according to the source [S1].", "source_ids": ["S1"],
    })
    monkeypatch.setattr(llm.httpx, "AsyncClient", _FakeAsyncClient)
    answer = asyncio.run(llm.generate_grounded_answer("How store onions?", citations))
    assert answer["mode"] == "model_generated_from_retrieved_sources"
    assert answer["citations"] == citations

    _FakeAsyncClient.content = json.dumps({
        "answer": "Store onions in any way [S2].", "source_ids": ["S2"],
    })
    unsupported = asyncio.run(llm.generate_grounded_answer("How store onions?", citations))
    assert unsupported is None

    _FakeAsyncClient.content = json.dumps({
        "answer": "Store onions dry [S1]. Keep them outside in rain.", "source_ids": ["S1"],
    })
    uncited_sentence = asyncio.run(llm.generate_grounded_answer("How store onions?", citations))
    assert uncited_sentence is None


def test_local_generation_stays_off_without_provider_configuration(monkeypatch):
    monkeypatch.setenv("OLLAMA_BASE_URL", "")
    monkeypatch.setenv("OLLAMA_MODEL", "")
    llm._local_model_settings.cache_clear()
    result = asyncio.run(llm.generate_grounded_answer("Question", [{"passage": "Evidence"}]))
    assert result is None
