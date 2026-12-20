import re
from pathlib import Path
from unittest.mock import patch

import pytest

from deploy import smoke

ROOT = Path(__file__).resolve().parents[2]


def test_all_environment_matrix_keys_documented():
    matrix = (ROOT / "docs/agent/MASTER_PROMPT.md").read_text(encoding="utf8").split(
        "## Appendix A: Environment variable matrix")[1].split("## Appendix B")[0]
    sample = (ROOT / ".env.example").read_text(encoding="utf8")
    required = {key for line in matrix.splitlines() if line.startswith("| `")
                for key in re.findall(r"`([A-Z][A-Z0-9_]+)`", line.split("|")[1])}
    assert len(required) > 40
    assert not required - set(re.findall(r"^([A-Z0-9_]+)=", sample, re.MULTILINE))


@pytest.mark.parametrize("origin", ["http://site", "https://name@site", "https://site/a", "https://site?a"])
def test_smoke_rejects_unsafe_origins(origin):
    with pytest.raises(ValueError):
        smoke.probe(origin, "health", "alive")


def test_smoke_verifies_tls_and_rejects_login_or_liveness():
    with patch.object(smoke, "HTTPSConnection") as https:
        response = https.return_value.getresponse.return_value
        response.status = 302
        with pytest.raises(ValueError):
            smoke.probe("https://site", "ready", "ready")
        response.status = 200
        response.read.return_value = b'{"status":"alive"}'
        with pytest.raises(ValueError):
            smoke.probe("https://site", "ready", "ready")
        response.read.return_value = b'{"status":"ready"}'
        smoke.probe("https://site", "ready", "ready")
        assert https.call_args.kwargs["context"].check_hostname
