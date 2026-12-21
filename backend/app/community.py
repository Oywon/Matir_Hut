"""Pseudonymous experience sharing. Items have no connection to market signals."""

import os
import re
from datetime import timedelta
from html import escape
from io import BytesIO
from typing import Literal

from fastapi import (
    APIRouter,
    Depends,
    File,
    HTTPException,
    Query,
    Request,
    Response,
    UploadFile,
)
from fastapi.responses import HTMLResponse, JSONResponse
from PIL import Image, ImageOps
from pydantic import BaseModel, ConfigDict, Field
from sqlalchemy import delete, func, select, update
from sqlalchemy.orm import Session

from app.core.db import get_db
from app.identity import now, utc
from app.models import CommunityAction as Action
from app.models import CommunityEntry as Entry
from app.models import CommunityPhoto as Photo
from app.models import ProductionCost, User, new_id
from app.safety import scan_text
from app.security import current_user, require_roles
from app.services.audit import record_event
from app.services.band import band
from app.services.flags import get_flags
from app.services.idempotency import finish, request_key, reserve


def enabled(db: Session = Depends(get_db)):
    if not get_flags(db)["COMMUNITY_ENABLED"]:
        raise HTTPException(404)


router = APIRouter(dependencies=[Depends(enabled)])
staff = require_roles("moderator", "admin")
Category = Literal["farming", "storage", "market_day", "weather", "questions", "tips"]


class Input(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)


class Post(Input):
    title: str = Field(min_length=3, max_length=140)
    body: str = Field(min_length=2, max_length=5000)
    category: Category
    photos: list[str] = Field(default_factory=list, max_length=4)
    district_id: Literal["Faridpur"] | None = None
    include_price: bool = False


class Comment(Input):
    body: str = Field(min_length=2, max_length=1200)
    parent: str | None = None


class Report(Input):
    id: str
    reason: Literal["spam", "privacy", "harm", "misleading", "community_concern"]


class Decision(Input):
    action: Literal["approve", "remove", "request_edit"]
    reason: Literal["policy", "privacy", "spam", "harm", "cleared"]


def lock_author(db, user):
    db.execute(update(User).where(User.id == user.id).values(id=user.id))
    db.refresh(user)
    if not user.phone_verified or user.deleted_at:
        raise HTTPException(403)


def count(db, model, *criteria):
    return db.scalar(select(func.count()).select_from(model).where(*criteria))


def get(db, key, public=True, lock=False):
    if lock:
        db.execute(update(Entry).where(Entry.id == key).values(id=Entry.id))
    e = db.get(Entry, key)
    if not e or e.state == "deleted" or (public and e.state != "published"):
        raise HTTPException(404)
    return e


def top(db, key, lock=False):
    e = get(db, key, lock=lock)
    if e.post:
        raise HTTPException(404)
    return e


def audit(db, e, user, event, **data):
    record_event(
        db, entity_type="community", entity_id=e.id, actor_id=user.id, event_type=event, payload=data
    )


def issues(e, user):
    text = e.title + " " + e.body
    found = {m["category"] for m in scan_text(text)}
    if (len(user.name.strip()) >= 3 and user.name.casefold() in text.casefold()) or re.search(
        r"(?:\d[ .-]*){7}|\w+\.(?:com|org|bd|net)\b", text, re.I
    ):
        found.add("personal_data")
    return sorted(found)


def apply(db, e, data, user, new):
    e.body = data.body
    if isinstance(data, Post):
        e.category, e.title, e.district = data.category, data.title, data.district_id
        e.chip = None
        if data.include_price:
            cost = db.scalar(
                select(ProductionCost).where(
                    ProductionCost.district == data.district_id,
                    ProductionCost.upazila == "Faridpur Sadar",
                    ProductionCost.crop == "onion",
                )
            )
            if not cost:
                raise HTTPException(422)
            lo, hi = band(cost)
            e.chip = dict(
                low=str(lo), high=str(hi), simulated=cost.simulated, place=cost.upazila, at=now().isoformat()
            )
        ids = set(data.photos)
        if len(ids) != len(data.photos):
            raise HTTPException(422)
        for pid in ids:
            photo = db.get(Photo, pid, with_for_update=True)
            if not photo or photo.owner != user.id or photo.post not in (None, e.id):
                raise HTTPException(422)
            photo.post = e.id
        db.execute(delete(Photo).where(Photo.post == e.id, Photo.id.not_in(ids)))
    reasons = issues(e, user)
    if not e.post and count(db, Entry, Entry.author == user.id, Entry.post.is_(None), Entry.id != e.id) < 2:
        reasons.append("new_author")
    if not new or (isinstance(data, Post) and data.photos):
        reasons.append("review")
    e.state = "held" if reasons else "published"
    e.reason = ",".join(reasons)
    db.flush()
    audit(db, e, user, "submitted" if new else "edited", state=e.state)
    return {"id": e.id, "state": e.state}


def serialize(db, e, private=False):
    u = db.get(User, e.author)
    result = dict(
        id=e.id,
        title=e.title,
        body=e.body,
        category=e.category,
        district=e.district,
        chip=e.chip,
        created=utc(e.created),
        handle=u.handle or "member",
        role=u.role if u.show_role else None,
        parent=e.parent,
        post=e.post,
        photos=list(db.scalars(select(Photo.id).where(Photo.post == e.id))) if not e.post else [],
        likes=count(db, Action, Action.entry == e.id, Action.kind == "like", Action.active.is_(True)),
    )
    if private:
        result.update(
            state=e.state,
            reason=e.reason,
            appealed=e.appealed,
            reports=list(
                db.scalars(
                    select(Action.reason).where(
                        Action.entry == e.id, Action.kind == "report", Action.active.is_(True)
                    )
                )
            ),
        )
    return result


@router.post("/media/photos", status_code=201)
def upload(
    file: UploadFile = File(..., json_schema_extra={"format": "binary"}),
    db: Session = Depends(get_db),
    user: User = Depends(current_user),
):
    raw = file.file.read(5242881)
    if len(raw) > 5242880:
        raise HTTPException(413)
    try:
        with Image.open(BytesIO(raw), formats=["JPEG", "PNG", "WEBP"]) as im:
            if im.width * im.height > 16000000:
                raise HTTPException(413)
            if getattr(im, "is_animated", False):
                raise HTTPException(415)
            pixels = ImageOps.exif_transpose(im).convert("RGB")
            pixels.info.clear()

            def encode(size):
                pixels.thumbnail((size, size))
                buf = BytesIO()
                pixels.save(buf, format="WEBP", quality=80)
                return buf.getvalue()

            row = Photo(id=new_id(), owner=user.id, content=encode(1600), thumb=encode(400))
    except (OSError, ValueError, SyntaxError, Image.DecompressionBombError):
        raise HTTPException(415) from None
    lock_author(db, user)
    if count(db, Photo, Photo.owner == user.id, Photo.created >= now() - timedelta(days=1)) >= 24:
        raise HTTPException(429)
    db.add(row)
    db.commit()
    return {"id": row.id}


@router.get("/media/photos/{pid}")
def photo(pid: str, thumb: bool = False, db: Session = Depends(get_db)):
    row = db.get(Photo, pid)
    if not row or not row.post:
        raise HTTPException(404)
    top(db, row.post)
    return Response(
        row.thumb if thumb else row.content, media_type="image/webp", headers={"Cache-Control": "no-store"}
    )


@router.get("/moderation/community/photos/{pid}")
def review_photo(pid: str, user: User = Depends(staff), db: Session = Depends(get_db)):
    row = db.get(Photo, pid)
    if not row or not row.post:
        raise HTTPException(404)
    return Response(row.content, media_type="image/webp")


@router.post("/posts", status_code=201)
def submit(
    data: Post, key=Depends(request_key), user: User = Depends(current_user), db: Session = Depends(get_db)
):
    lock_author(db, user)
    record = reserve(db, user.id, key, "post", data)
    if isinstance(record, JSONResponse):
        return record
    if (
        count(
            db,
            Entry,
            Entry.author == user.id,
            Entry.post.is_(None),
            Entry.created >= now() - timedelta(days=1),
        )
        >= 5
    ):
        raise HTTPException(429)
    e = Entry(id=new_id(), author=user.id, body="", state="held")
    db.add(e)
    db.flush()
    return finish(db, record, apply(db, e, data, user, True), 201)


@router.get("/posts")
def feed(
    category: Category | None = None,
    district_id: str | None = None,
    cursor: str | None = None,
    limit: int = Query(12, ge=1, le=30),
    db: Session = Depends(get_db),
):
    q = select(Entry).where(Entry.post.is_(None), Entry.state == "published")
    if category:
        q = q.where(Entry.category == category)
    if district_id:
        q = q.where(Entry.district == district_id)
    if cursor:
        c = top(db, cursor)
        q = q.where((Entry.created < c.created) | ((Entry.created == c.created) & (Entry.id < c.id)))
    rows = db.scalars(q.order_by(Entry.created.desc(), Entry.id.desc()).limit(limit + 1)).all()
    return {
        "items": [serialize(db, e) for e in rows[:limit]],
        "next": rows[limit - 1].id if len(rows) > limit else None,
    }


@router.get("/posts/{pid}")
def detail(pid: str, db: Session = Depends(get_db)):
    return serialize(db, top(db, pid))


@router.get("/me/posts")
def mine(user: User = Depends(current_user), db: Session = Depends(get_db)):
    return [
        serialize(db, e, True)
        for e in db.scalars(
            select(Entry)
            .where(Entry.author == user.id, Entry.state != "deleted")
            .order_by(Entry.created.desc())
            .limit(100)
        )
    ]


@router.patch("/posts/{pid}")
def edit(pid: str, data: Post, user: User = Depends(current_user), db: Session = Depends(get_db)):
    lock_author(db, user)
    e = get(db, pid, False, True)
    if e.author != user.id or e.post or e.state in {"removed", "appealed"}:
        raise HTTPException(403)
    result = apply(db, e, data, user, False)
    db.commit()
    return result


@router.delete("/posts/{pid}", status_code=204)
def remove(pid: str, user: User = Depends(current_user), db: Session = Depends(get_db)):
    e = get(db, pid, False, True)
    if e.author != user.id and user.role not in {"moderator", "admin"}:
        raise HTTPException(403)
    e.state = "deleted"
    e.title = e.body = ""
    e.chip = e.district = None
    db.execute(delete(Photo).where(Photo.post == pid))
    audit(db, e, user, "deleted")
    db.commit()


@router.get("/posts/{pid}/comments")
def comments(pid: str, db: Session = Depends(get_db)):
    top(db, pid)
    rows = db.scalars(
        select(Entry).where(Entry.post == pid, Entry.state == "published").order_by(Entry.created).limit(200)
    ).all()
    ids = {e.id for e in rows}
    return [serialize(db, e) for e in rows if not e.parent or e.parent in ids]


@router.post("/posts/{pid}/comments", status_code=201)
def comment(
    pid: str,
    data: Comment,
    key=Depends(request_key),
    user: User = Depends(current_user),
    db: Session = Depends(get_db),
):
    lock_author(db, user)
    post = top(db, pid, True)
    record = reserve(db, user.id, key, "comment", CommentKey(**data.model_dump(), post_id=pid))
    if isinstance(record, JSONResponse):
        return record
    if (
        db.get(User, post.author).verified_replies
        and user.role == "buyer"
        and user.buyer_status != "approved"
    ):
        raise HTTPException(403)
    if data.parent:
        parent = get(db, data.parent)
        if parent.post != pid or parent.parent:
            raise HTTPException(422)
    if (
        count(
            db,
            Entry,
            Entry.author == user.id,
            Entry.post.is_not(None),
            Entry.created >= now() - timedelta(days=1),
        )
        >= 30
    ):
        raise HTTPException(429)
    e = Entry(id=new_id(), author=user.id, title="", post=pid, parent=data.parent)
    db.add(e)
    return finish(db, record, apply(db, e, data, user, True), 201)


class CommentKey(Comment):
    post_id: str


@router.put("/posts/{pid}/like")
@router.delete("/posts/{pid}/like")
def like(pid: str, request: Request, user: User = Depends(current_user), db: Session = Depends(get_db)):
    lock_author(db, user)
    e = top(db, pid, True)
    row = db.get(Action, (pid, user.id, "like"))
    active = request.method == "PUT"
    if not row and active:
        if (
            count(
                db,
                Action,
                Action.actor == user.id,
                Action.kind == "like",
                Action.created >= now() - timedelta(hours=1),
            )
            >= 60
        ):
            raise HTTPException(429)
        db.add(Action(entry=pid, actor=user.id, kind="like"))
    elif row:
        row.active = active
    db.commit()
    return {"liked": active, "likes": serialize(db, e)["likes"]}


@router.get("/me/likes")
def liked(user: User = Depends(current_user), db: Session = Depends(get_db)):
    return list(
        db.scalars(
            select(Action.entry).where(
                Action.actor == user.id, Action.kind == "like", Action.active.is_(True)
            )
        )
    )


@router.post("/reports")
def report(data: Report, user: User = Depends(current_user), db: Session = Depends(get_db)):
    lock_author(db, user)
    e = get(db, data.id, False, True)
    if e.author == user.id:
        raise HTTPException(403)
    if db.get(Action, (e.id, user.id, "report")):
        return {"reported": True}
    if e.state != "published":
        raise HTTPException(404)
    if (
        count(
            db,
            Action,
            Action.actor == user.id,
            Action.kind == "report",
            Action.created >= now() - timedelta(days=1),
        )
        >= 10
    ):
        raise HTTPException(429)
    db.add(Action(entry=e.id, actor=user.id, kind="report", reason=data.reason))
    db.flush()
    if count(db, Action, Action.entry == e.id, Action.kind == "report", Action.active.is_(True)) >= 3:
        e.state = "held"
        e.reason = "reports"
    audit(db, e, user, "reported", reason=data.reason)
    db.commit()
    return {"reported": True}


@router.post("/posts/{pid}/notify-moderator")
def concern(pid: str, user: User = Depends(current_user), db: Session = Depends(get_db)):
    return report(Report(id=pid, reason="community_concern"), user, db)


@router.post("/posts/{pid}/appeal")
def appeal(pid: str, user: User = Depends(current_user), db: Session = Depends(get_db)):
    e = get(db, pid, False, True)
    if e.author != user.id:
        raise HTTPException(403)
    if e.state != "removed" or e.appealed:
        raise HTTPException(409)
    e.appealed = True
    e.state = "appealed"
    audit(db, e, user, "appealed")
    db.commit()
    return {"state": e.state}


@router.get("/moderation/community")
def queue(user: User = Depends(staff), db: Session = Depends(get_db)):
    reported = select(Action.entry).where(Action.kind == "report", Action.active.is_(True))
    rows = db.scalars(
        select(Entry)
        .where(
            (Entry.state.in_(["held", "appealed"])) | ((Entry.state == "published") & Entry.id.in_(reported))
        )
        .order_by(Entry.created)
        .limit(100)
    )
    return [{**serialize(db, e, True), "matches": issues(e, db.get(User, e.author))} for e in rows]


@router.post("/moderation/community/{pid}/decision")
def decide(pid: str, data: Decision, user: User = Depends(staff), db: Session = Depends(get_db)):
    e = get(db, pid, False, True)
    if e.author == user.id:
        raise HTTPException(403)
    if e.state not in {"held", "appealed", "published"}:
        raise HTTPException(409)
    if data.action == "approve" and issues(e, db.get(User, e.author)):
        raise HTTPException(422, "Ask for edits to remove sensitive text")
    e.state = {"approve": "published", "remove": "removed", "request_edit": "edit_requested"}[data.action]
    e.reason = data.reason
    db.execute(update(Action).where(Action.entry == pid, Action.kind == "report").values(active=False))
    audit(db, e, user, data.action, reason=data.reason)
    db.commit()
    return {"state": e.state}


@router.get("/share/blog/{pid}", response_class=HTMLResponse)
def share(pid: str, db: Session = Depends(get_db)):
    e = top(db, pid)
    base = os.getenv("PUBLIC_BASE_URL", "").rstrip("/")
    url = escape(base + "/community?post=" + e.id)
    title = escape(e.title)
    desc = escape(e.body[:180])
    image = db.scalar(select(Photo.id).where(Photo.post == pid))
    tag = f'<meta property="og:image" content="{escape(base)}/api/v1/media/photos/{image}">' if image else ""
    return f"""<!doctype html><html lang="bn"><head><meta charset="utf-8"><title>{title}</title>
    <meta property="og:title" content="{title}"><meta property="og:description" content="{desc}">
    <meta property="og:type" content="article"><meta property="og:url" content="{url}">{tag}</head>
    <body><h1>{title}</h1><p>{desc}</p><p>ব্যক্তিগত অভিজ্ঞতা। প্রমাণ নয়।</p><a href="{url}">সম্পূর্ণ লেখা পড়ুন</a></body></html>"""
