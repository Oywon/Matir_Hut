## What this changes

Introduces the versioned prompt registry required by the masterplan (Section 7.3, `ai/prompts-registry`).

All language-model prompts move out of Python source into `prompts/<name>_v<N>.md` and are resolved through one loader. Every model call now logs the prompt name and version, so any generated answer can be traced back to the exact prompt that produced it.

## Why

The masterplan requires "no inline prompts anywhere in code" and a loader that logs the prompt version with every LLM call. Today the grounding prompt is a hard-coded string inside `backend/app/services/llm.py`, which means it cannot be versioned, reviewed, or reproduced.

**Masterplan row:** Section 7.3 — `ai/prompts-registry`, "Done when: No inline prompts anywhere in code".

## How it was verified

```
python -m pytest backend/tests -q
```

Result on this branch:

```
72 passed, 5 skipped, 249 warnings in 41.51s
```

The 5 skips are the pre-existing PostgreSQL-only concurrency tests that run in CI. Before this PR the suite was `59 passed, 5 skipped`; this PR adds 13 registry tests.

Targeted run for the new code:

```
python -m pytest backend/tests/test_prompt_registry.py backend/tests/test_local_llm.py backend/tests/test_rag_integrity.py -q
17 passed, 2 warnings in 0.78s
```

## What is in the PR

| Path | Purpose |
|---|---|
| `prompts/grounded_answer_v1.md` | Source-grounded answering prompt, moved out of `services/llm.py` |
| `prompts/advisor_answer_v1.md` | Bangla farmer advisor prompt (used by a later task in this series) |
| `prompts/reviewer_assistant_v1.md` | Neutral evidence-pack draft prompt (used by a later task in this series) |
| `prompts/price_bulletin_extraction_v1.md` | Extraction prompt, marked `draft` until the stretch endpoint exists |
| `prompts/CHANGELOG.md` | Version-bump rule and the reason for every version |
| `backend/app/services/prompt_registry.py` | Loader: resolves the highest version, parses the header, exposes a stable reference |
| `backend/tests/test_prompt_registry.py` | 13 tests covering resolution, versioning, rendering and logging |

## Design notes

- **Version resolution.** `get_prompt("name")` loads the highest version present on disk; `get_prompt("name", 2)` loads that exact version. An unknown name or version raises `PromptNotFoundError` rather than silently falling back, so a typo fails loudly.
- **Rendering.** `Prompt.render(**variables)` substitutes `{placeholder}` values and leaves unknown placeholders untouched, so a typo can never silently drop a section of a prompt.
- **Traceability.** The grounding response now carries `"prompt": "grounded_answer_v1"` alongside the answer, and `log_prompt_usage` writes `prompt=<name> version=<n> caller=<caller>` to the log.
- **No behaviour change to answers.** The extracted prompt body keeps the original wording, so the existing grounding checks in `test_local_llm.py` still pass unchanged.

## Contract impact

- [x] No API / schema change
- [ ] API or schema change — needs approval from everyone affected

The only externally visible change is one extra field (`prompt`) on the generated-answer response. `GET /api/v1/assistant/answer` is additive and does not remove or alter any existing field.

## Checklist

- [x] Tests added for new behaviour
- [x] Full test suite passes
- [x] No secrets, `.env`, or real personal data committed
- [x] Simulated data is labelled as simulated — no new data added
- [x] No accusatory wording — the prompt keeps the neutral "unusual pattern, please review" rule
- [x] Public-facing output shows aggregates only, never names

## Review notes

Two things worth a second look:

1. **`prompts/` at the repository root** rather than inside `backend/`. The masterplan Section 3 assigns `prompts/` to me (Kabir) as a top-level folder, so the loader reaches up to the repo root. `REPO_ROOT` is computed as `parents[3]` from `backend/app/services/prompt_registry.py`. Please confirm this matches the folder layout we agreed in Section 3, because it is the one thing here that reaches outside `backend/`.
2. **Prompts for later tasks are included now** (`advisor_answer`, `reviewer_assistant`, `price_bulletin_extraction`). They are not yet wired to an endpoint. I included them so the registry and the changelog describe the whole prompt set in one place. If the team prefers each prompt to land with its own feature PR, I will move the three unused files into their respective PRs — they are independent files and split cleanly.

One extra file outside the strict scope of this task: `.github/pull_request_template.md`. The masterplan Section 4 lists a PR template as part of the Day 1 setup, and there was none in the repo. I added it so this and the following PRs in this series follow one format. Happy to move it to a separate `chore/repo-pr-template` branch if the team would rather it land independently.

**Note on the base branch:** the repo had no `develop` branch, only `main`. The masterplan Section 4 requires feature branches to be created from `develop`, so I created `develop` from `origin/main` and based this PR on it. `develop` is pushed and ready for the other members.
