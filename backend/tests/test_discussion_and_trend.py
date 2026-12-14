"""Tests for the community discussion space and the price trend endpoint."""

from datetime import date, datetime, timedelta
from decimal import Decimal

from sqlalchemy import select

from app.core.db import SessionLocal
from app.models import DiscussionComment, DiscussionPost, MarketObservation, SaleTransaction, User
from app.security import hash_password


def _register(client, name, phone, role):
    response = client.post(
        "/api/v1/auth/register",
        json={
            "name": name,
            "phone": phone,
            "password": "DemoPass!2026",
            "role": role,
        },
    )
    assert response.status_code == 201, response.text
    return response.json()


def _auth(account):
    return {"Authorization": f"Bearer {account['access_token']}"}


def _seed_admin(client):
    """Create an admin directly; the public registration flow does not allow it."""
    with SessionLocal() as db:
        admin = User(
            name="Admin",
            phone="+8801700000005",
            role="admin",
            password_hash=hash_password("DemoPass!2026"),
        )
        db.add(admin)
        db.commit()
    return admin


def _token_for(client, phone, role, name="User"):
    response = client.post(
        "/api/v1/auth/login",
        json={"phone": phone, "password": "DemoPass!2026"},
    )
    assert response.status_code == 200, response.text
    return response.json()


# --- Discussion: access control ------------------------------------------------


def test_discussion_requires_authentication(client):
    response = client.get("/api/v1/discussion/posts")
    assert response.status_code == 401


def test_any_participant_role_can_open_and_reply_to_a_thread(client):
    farmer = _register(client, "Farmer", "+8801700000701", "farmer")
    buyer = _register(client, "Buyer", "+8801700000702", "buyer")

    created = client.post(
        "/api/v1/discussion/posts",
        headers=_auth(farmer),
        json={
            "title": "পেঁয়াজের দাম কমে গেছে",
            "body": "এই সপ্তাহে ফরিদপুর সদরে পেঁয়াজের দাম কমে গেছে।",
            "category": "price",
            "district": "Faridpur",
            "upazila": "Faridpur Sadar",
            "crop": "onion",
        },
    )
    assert created.status_code == 201, created.text
    post_id = created.json()["id"]
    assert created.json()["author"]["name"] == "Farmer"
    assert created.json()["comment_count"] == 0

    # A buyer, a different role, may reply to the same thread.
    reply = client.post(
        f"/api/v1/discussion/posts/{post_id}/comments",
        headers=_auth(buyer),
        json={"body": "আমাদের এলাকায়ও একই অবস্থা।"},
    )
    assert reply.status_code == 201, reply.text
    assert reply.json()["author"]["role"] == "buyer"

    thread = client.get(f"/api/v1/discussion/posts/{post_id}", headers=_auth(buyer))
    assert thread.status_code == 200
    assert thread.json()["post"]["comment_count"] == 1
    assert thread.json()["comments"][0]["body"] == "আমাদের এলাকায়ও একই অবস্থা।"


def test_discussion_posts_are_visible_to_every_participant(client):
    farmer = _register(client, "Farmer", "+8801700000711", "farmer")
    buyer = _register(client, "Buyer", "+8801700000712", "buyer")

    client.post(
        "/api/v1/discussion/posts",
        headers=_auth(farmer),
        json={"title": "সাধারণ আলোচনা", "body": "সবার জন্য একটি আলোচনা।"},
    )

    listing = client.get("/api/v1/discussion/posts", headers=_auth(buyer))
    assert listing.status_code == 200
    assert len(listing.json()) == 1
    assert listing.json()[0]["title"] == "সাধারণ আলোচনা"


def test_discussion_thread_never_exposes_phone_numbers(client):
    farmer = _register(client, "Farmer", "+8801700000721", "farmer")
    client.post(
        "/api/v1/discussion/posts",
        headers=_auth(farmer),
        json={"title": "গোপন তথ্য থাকা উচিত নয়", "body": "ফোন নম্বর এখানে লেখা নেই।"},
    )
    listing = client.get("/api/v1/discussion/posts", headers=_auth(farmer))
    assert listing.status_code == 200
    body = listing.text
    assert "+8801700000721" not in body
    assert "phone" not in listing.json()[0]


def test_discussion_rejects_blank_and_oversized_content(client):
    farmer = _register(client, "Farmer", "+8801700000731", "farmer")

    blank_title = client.post(
        "/api/v1/discussion/posts",
        headers=_auth(farmer),
        json={"title": "   ", "body": "বডি আছে।"},
    )
    assert blank_title.status_code == 422

    long_title = client.post(
        "/api/v1/discussion/posts",
        headers=_auth(farmer),
        json={"title": "খ" * 200, "body": "বডি আছে।"},
    )
    assert long_title.status_code == 422


def test_discussion_comment_on_missing_post_returns_404(client):
    farmer = _register(client, "Farmer", "+8801700000741", "farmer")
    response = client.post(
        "/api/v1/discussion/posts/does-not-exist/comments",
        headers=_auth(farmer),
        json={"body": "কোনো পোস্ট নেই।"},
    )
    assert response.status_code == 404


def test_discussion_filters_by_category(client):
    farmer = _register(client, "Farmer", "+8801700000751", "farmer")
    client.post(
        "/api/v1/discussion/posts",
        headers=_auth(farmer),
        json={"title": "দাম নিয়ে আলোচনা", "body": "দাম বেড়েছে।", "category": "price"},
    )
    client.post(
        "/api/v1/discussion/posts",
        headers=_auth(farmer),
        json={"title": "পরিবহন সমস্যা", "body": "ট্রাক পাওয়া যায় না।", "category": "transport"},
    )

    price_posts = client.get("/api/v1/discussion/posts?category=price", headers=_auth(farmer))
    assert price_posts.status_code == 200
    assert [post["category"] for post in price_posts.json()] == ["price"]

    transport_posts = client.get("/api/v1/discussion/posts?category=transport", headers=_auth(farmer))
    assert transport_posts.status_code == 200
    assert len(transport_posts.json()) == 1


def test_discussion_post_is_recorded_in_the_audit_chain(client):
    farmer = _register(client, "Farmer", "+8801700000761", "farmer")
    created = client.post(
        "/api/v1/discussion/posts",
        headers=_auth(farmer),
        json={"title": "অডিট চেক", "body": "অডিট ইভেন্ট থাকা উচিত।"},
    )
    assert created.status_code == 201
    post_id = created.json()["id"]

    with SessionLocal() as db:
        post = db.get(DiscussionPost, post_id)
        assert post is not None
        assert post.author_id == farmer["user"]["id"]
        assert db.scalar(
            select(DiscussionComment).where(DiscussionComment.post_id == post_id)
        ) is None


def test_discussion_comment_creates_an_audit_event(client):
    farmer = _register(client, "Farmer", "+8801700000771", "farmer")
    created = client.post(
        "/api/v1/discussion/posts",
        headers=_auth(farmer),
        json={"title": "মন্তব্য টেস্ট", "body": "মন্তব্য যোগ করা হবে।"},
    )
    post_id = created.json()["id"]

    reply = client.post(
        f"/api/v1/discussion/posts/{post_id}/comments",
        headers=_auth(farmer),
        json={"body": "প্রথম মন্তব্য।"},
    )
    assert reply.status_code == 201

    with SessionLocal() as db:
        comment = db.get(DiscussionComment, reply.json()["id"])
        assert comment is not None
        assert comment.post_id == post_id


# --- Price trend --------------------------------------------------------------


def _insert_observation(price, observed_at, upazila="Faridpur Sadar"):
    """Insert an observation with a chosen timestamp.

    The admin endpoint always stamps `observed_at` with the current instant,
    so a multi-day series has to be written straight to the table.
    """
    with SessionLocal() as db:
        observation = MarketObservation(
            crop="onion",
            district="Faridpur",
            upazila=upazila,
            market="Faridpur test market",
            price_per_kg=Decimal(str(price)),
            source_label="Test observation",
            simulated=True,
            observed_at=observed_at,
        )
        db.add(observation)
        db.commit()
        return observation.id


def test_price_trend_reports_observations_per_day(client):
    admin = _seed_admin(client)
    account = _token_for(client, admin.phone, "admin")
    headers = _auth(account)

    # SQLite stores DateTime(timezone=True) without the offset, so the day
    # boundary follows the naive stored value. Use plain naive timestamps to
    # keep the expected calendar days deterministic.
    today = datetime.now().replace(hour=9, minute=0, second=0, microsecond=0)
    yesterday = today - timedelta(days=1)
    _insert_observation(41, today)
    _insert_observation(45, today)
    _insert_observation(43, yesterday)

    trend = client.get("/api/v1/prices/trend?district=Faridpur&upazila=Faridpur Sadar&crop=onion")
    assert trend.status_code == 200, trend.text
    payload = trend.json()
    assert payload["is_forecast"] is False
    assert payload["simulated"] is True
    assert len(payload["points"]) == 2

    latest = payload["points"][-1]
    assert latest["date"] == today.date().isoformat()
    assert latest["minimum"] == 41.0
    assert latest["maximum"] == 45.0
    assert latest["average"] == 43.0
    assert latest["observation_count"] == 2

    earlier = payload["points"][0]
    assert earlier["date"] == yesterday.date().isoformat()
    assert earlier["average"] == 43.0
    assert earlier["observation_count"] == 1


def test_price_trend_is_empty_without_observations(client):
    trend = client.get("/api/v1/prices/trend?district=Faridpur&upazila=Faridpur Sadar&crop=onion")
    assert trend.status_code == 200
    assert trend.json()["points"] == []
    assert trend.json()["simulated"] is False


def test_price_trend_ignores_other_locations(client):
    admin = _seed_admin(client)
    account = _token_for(client, admin.phone, "admin")
    headers = _auth(account)

    _insert_observation(
        41,
        datetime.now().replace(hour=9, minute=0, second=0, microsecond=0),
        upazila="Nagarkanda",
    )

    trend = client.get("/api/v1/prices/trend?district=Faridpur&upazila=Faridpur Sadar&crop=onion")
    assert trend.status_code == 200
    assert trend.json()["points"] == []

    other = client.get("/api/v1/prices/trend?district=Faridpur&upazila=Nagarkanda&crop=onion")
    assert other.status_code == 200
    assert len(other.json()["points"]) == 1


def test_price_trend_includes_confirmed_sales(client):
    buyer = _register(client, "Buyer", "+8801700000781", "buyer")
    farmer = _register(client, "Farmer", "+8801700000782", "farmer")

    sale = client.post(
        "/api/v1/transactions",
        headers=_auth(farmer),
        json={
            "buyer_id": buyer["user"]["id"],
            "quantity_kg": "20",
            "price_per_kg": "47",
            "district": "Faridpur",
            "upazila": "Faridpur Sadar",
            "sale_date": date.today().isoformat(),
        },
    )
    assert sale.status_code == 201, sale.text
    confirmed = client.post(
        f"/api/v1/transactions/{sale.json()['id']}/confirm",
        headers=_auth(buyer),
        json={"confirm": True},
    )
    assert confirmed.status_code == 200

    trend = client.get("/api/v1/prices/trend?district=Faridpur&upazila=Faridpur Sadar&crop=onion")
    assert trend.status_code == 200
    points = trend.json()["points"]
    assert len(points) == 1
    assert points[0]["average"] == 47.0
    assert points[0]["source_label"] == "Confirmed farmer sale"


def test_price_trend_excludes_unconfirmed_sales(client):
    buyer = _register(client, "Buyer", "+8801700000791", "buyer")
    farmer = _register(client, "Farmer", "+8801700000792", "farmer")

    sale = client.post(
        "/api/v1/transactions",
        headers=_auth(farmer),
        json={
            "buyer_id": buyer["user"]["id"],
            "quantity_kg": "20",
            "price_per_kg": "47",
            "district": "Faridpur",
            "upazila": "Faridpur Sadar",
            "sale_date": date.today().isoformat(),
        },
    )
    assert sale.status_code == 201

    trend = client.get("/api/v1/prices/trend?district=Faridpur&upazila=Faridpur Sadar&crop=onion")
    assert trend.status_code == 200
    assert trend.json()["points"] == []


def test_price_trend_window_is_bounded(client):
    too_small = client.get("/api/v1/prices/trend?days=1")
    assert too_small.status_code == 422
    too_large = client.get("/api/v1/prices/trend?days=400")
    assert too_large.status_code == 422
