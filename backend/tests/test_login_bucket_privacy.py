from app.api import _login_buckets


def test_login_throttle_buckets_are_stable_hmacs_without_raw_phone_or_ip():
    phone = "+8801700000998"
    client_ip = "203.0.113.45"
    hashes = _login_buckets(phone, client_ip)

    assert hashes == _login_buckets(phone, client_ip)
    assert all(phone not in digest and client_ip not in digest for digest in hashes)
    assert hashes != _login_buckets(phone, "203.0.113.46")
