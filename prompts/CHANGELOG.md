# Prompt changelog

Every prompt is a versioned file in this folder: `<name>_v<N>.md`. The loader in
`backend/app/services/prompt_registry.py` resolves the **highest** version for a
name and records the resolved version with every language-model call.

Rules for changing a prompt:

1. **Never edit a released version in place.** Add `<name>_v<N+1>.md`.
2. Bump the `version` field in the file header.
3. Add an entry to this changelog with the reason and the effect.
4. Record the version in the AI evaluation results before shipping a change.

## Versions

| Prompt | Version | Status | Changed by | Reason |
|---|---|---|---|---|
| `grounded_answer` | 1 | active | Md Kabir Hossain | Initial registry version. Replaces the inline system prompt in `backend/app/services/llm.py`. |
| `advisor_answer` | 1 | active | Md Kabir Hossain | Initial Bangla farmer advisor prompt. |
| `reviewer_assistant` | 1 | active | Md Kabir Hossain | Initial neutral evidence-pack draft prompt. |
| `price_bulletin_extraction` | 1 | draft | Md Kabir Hossain | Stretch extraction prompt. Not wired into a live endpoint yet. |

## Entries

### 2026-12-04 - registry created

- Added the `prompts/` folder and the versioned loader.
- Moved the inline grounding prompt out of `backend/app/services/llm.py` into
  `prompts/grounded_answer_v1.md`.
- Every call to a language model now logs the prompt name and version, so an
  answer can always be traced back to the exact prompt that produced it.
