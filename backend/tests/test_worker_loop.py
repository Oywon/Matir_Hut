from threading import Event

from app import worker


def test_worker_heartbeat_after_dispatch(client, monkeypatch, tmp_path):
    stop = Event()
    heartbeat = tmp_path / "heartbeat"
    monkeypatch.setattr(worker, "pending_count", lambda: 0)
    monkeypatch.setattr(worker, "dispatch_pending_notifications", stop.set)
    worker.watch(stop, heartbeat)
    assert heartbeat.is_file()
