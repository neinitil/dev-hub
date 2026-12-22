from contextlib import asynccontextmanager

from fastapi import Depends, FastAPI, HTTPException, status
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.database import get_db
from app.models import TrackedItem
from app.schemas import ItemCreate, ItemRead
from app.tasks import broker, check_item_price_task


@asynccontextmanager
async def lifespan(app: FastAPI):

    if not broker.is_worker_process:
        await broker.startup()
    yield
    if not broker.is_worker_process:
        await broker.shutdown()

app = FastAPI(title="Price Tracker Service", lifespan=lifespan)

@app.get("/health")
async def health():
    return {"status": "ok"}

@app.get("/items", response_model=list[ItemRead])
async def list_items(db: AsyncSession = Depends(get_db)):
    result = await db.execute(select(TrackedItem).order_by(TrackedItem.id.desc()))
    return result.scalars().all()

@app.post("/items", response_model=ItemRead, status_code=status.HTTP_201_CREATED)
async def create_item(payload: ItemCreate, db: AsyncSession = Depends(get_db)):
    item = TrackedItem(
        title=payload.title,
        url=str(payload.url),
        target_price=payload.target_price,
    )
    db.add(item)
    await db.commit()
    await db.refresh(item)

    await check_item_price_task.kiq(item.id)
    return item

@app.post("/items/{item_id}/check", status_code=status.HTTP_202_ACCEPTED)
async def trigger_check(item_id: int, db: AsyncSession = Depends(get_db)):
    result = await db.execute(select(TrackedItem).where(TrackedItem.id == item_id))
    if not result.scalar_one_or_none():
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Item not found")

    await check_item_price_task.kiq(item_id)
    return {"status": "queued"}

@app.delete("/items/{item_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_item(item_id: int, db: AsyncSession = Depends(get_db)):
    result = await db.execute(select(TrackedItem).where(TrackedItem.id == item_id))
    item = result.scalar_one_or_none()
    if not item:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Item not found")

    await db.delete(item)
    await db.commit()