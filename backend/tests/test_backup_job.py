from pathlib import Path
from unittest.mock import Mock

import pytest

from deploy.backup import backup


def test_backup_refuses_partial_upload_and_shared_bucket():
    env = dict(
        ENV="staging",
        BACKUP_BUCKET="snapshots",
        S3_BUCKET_PRIVATE="media",
        BACKUP_AGE_RECIPIENT="age1fixture",
        PGSERVICE="fixture",
    )
    client = Mock()

    def encrypted(path, recipient):
        assert recipient == "age1fixture"
        path.write_bytes(b"fixture")

    client.head_object.return_value = {"ContentLength": 0}
    with pytest.raises(RuntimeError):
        backup(env, lambda: client, encrypted)
    client.put_object.assert_not_called()
    client.head_object.return_value = {"ContentLength": 7}
    key = backup(env, lambda: client, encrypted)
    assert key.startswith("staging/") and key.endswith(".dump.age")
    assert client.put_object.call_args.kwargs["Key"] == key + ".sha256"
    assert not Path(client.upload_file.call_args.args[0]).exists()
    with pytest.raises(ValueError):
        backup(dict(env, BACKUP_BUCKET="media"), lambda: client, encrypted)
    with pytest.raises(KeyError):
        backup({}, lambda: client, encrypted)
    assert client.upload_file.call_count == 2
