import secrets
import string
from contextlib import asynccontextmanager
from datetime import UTC, datetime, timedelta

from fastapi import Depends, FastAPI, HTTPException, Request, status
from fastapi.responses import RedirectResponse
from redis.asyncio import Redis
from sqlalchemy import func, select, update
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from app.config import settings
from app.database import get_db
from app.models import ClickEvent, ShortLink
from app.schemas import DailyStats, LinkCreate, LinkRead

redis_client = Redis.from_url(settings.REDIS_URL, decode_responses=True)


@asynccontextmanager
async def lifespan(app: FastAPI):
    yield
    await redis_client.aclose()


app = FastAPI(title="Link Shortener Service", lifespan=lifespan)


@app.get("/health")
async def health():
    return {"status": "ok"}

def generate_short_code(length: int = 6) -> str:
    alphabet = string.ascii_letters + string.digits
    return "".join(secrets.choice(alphabet) for _ in range(length))

@app.post("/links", response_model=LinkRead, status_code=status.HTTP_201_CREATED)
async def create_link(payload: LinkCreate, db: AsyncSession = Depends(get_db)):
    original_url = str(payload.original_url)

    for _ in range(5):
        code = generate_short_code()
        link = ShortLink(short_code=code, original_url=original_url)
        db.add(link)
        try:
            await db.commit()
            await db.refresh(link)
            await redis_client.set(f"link:{code}", f"{link.id}|{original_url}", ex=86400)
            return link
        except IntegrityError:
            db.rollback()
    raise HTTPException(
        status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
        detail="Could not generate unique short code",
    )

@app.get("/links", response_model=list[LinkRead])
async def list_links(db: AsyncSession = Depends(get_db)):
    result = await db.execute(select(ShortLink).order_by(ShortLink.id.desc()))
    return result.scalars().all()

@app.get("/s/{short_code}")
async def redirect_to_original(
    short_code: str,
    request: Request,
    db: AsyncSession = Depends(get_db),
):
    cached = await redis_client.get(f"link:{short_code}")
    if cached:
        link_id_str, original_url = cached.split("|", 1)
        link_id = int(link_id_str)
    else:
        result = await db.execute(
            select(ShortLink).where(ShortLink.short_code == short_code)
        )
        link = result.scalar_one_or_none()
        if not link:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="Short link not found",
            )
        link_id = link.id
        original_url = link.original_url
        await redis_client.set(
            f"link:{short_code}", f"{link_id}|{original_url}", ex=86400
        )

    await db.execute(
        update(ShortLink)
        .where(ShortLink.id == link_id)
        .values(clicks_count=ShortLink.clicks_count + 1)
    )

    click = ClickEvent(
        link_id=link_id,
        user_agent=request.headers.get("user-agent"),
        ip_address=request.client.host if request.client else None,
    )
    db.add(click)
    await db.commit()

    return RedirectResponse(url=original_url, status_code=status.HTTP_302_FOUND)

@app.get("/links/{short_code}/stats", response_model=list[DailyStats])
async def get_link_stats(short_code: str, db: AsyncSession = Depends(get_db)):
    result = await db.execute(
        select(ShortLink).where(ShortLink.short_code == short_code)
    )
    link = result.scalar_one_or_none()
    if not link:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Short link not found",
        )

    today = datetime.now(UTC).date()
    start_date = today - timedelta(days=6)
    start_dt = datetime.combine(start_date, datetime.min.time(), tzinfo=UTC)

    day_expr = func.date(func.timezone("UTC", ClickEvent.clicked_at))
    stats_stmt = (
        select(day_expr.label("day"), func.count(ClickEvent.id).label("clicks"))
        .where(
            ClickEvent.link_id == link.id,
            ClickEvent.clicked_at >= start_dt,
        )
        .group_by(day_expr)
    )
    rows = (await db.execute(stats_stmt)).all()
    clicks_by_day = {row.day: row.clicks for row in rows}

    return [
        DailyStats(
            date=(start_date + timedelta(days=offset)).isoformat(),
            clicks=clicks_by_day.get(start_date + timedelta(days=offset), 0),
        )
        for offset in range(7)
    ]

@app.delete("/links/{link_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_link(link_id: int, db: AsyncSession = Depends(get_db)):
    result = await db.execute(select(ShortLink).where(ShortLink.id == link_id))
    link = result.scalar_one_or_none()
    if not link:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Short link not found",
        )

    short_code = link.short_code
    await db.delete(link)
    await db.commit()
    await redis_client.delete(f"link:{short_code}")