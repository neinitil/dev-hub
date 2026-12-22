from datetime import UTC, datetime

from sqlalchemy import select
from taskiq import TaskiqScheduler
from taskiq_redis import ListQueueBroker, RedisScheduleSource

from app.config import settings
from app.database import async_session_maker
from app.models import TrackedItem
from app.parser import fetch_price

broker = ListQueueBroker(url=settings.REDIS_URL)
schedule_source = RedisScheduleSource(url=settings.REDIS_URL)
scheduler = TaskiqScheduler(broker=broker, sources=[schedule_source])

@broker.task
async def check_item_price_task(item_id: int):
    async with async_session_maker() as session:
        result = await session.execute(select(TrackedItem).where(TrackedItem.id == item_id))
        item = result.scalar_one_or_none()

        if not item:
            return

        new_price = await fetch_price(item.url, item.target_price)
        item.current_price = new_price
        item.last_checked_at = datetime.now(UTC)

        await session.commit()

@broker.task(schedule=[{"cron": "* * * *"}])
async def check_all_prices_periodic() -> None:
    async with async_session_maker() as session:
        result = await session.execute(select(TrackedItem.id))
        items_ids = result.scalars().all()

    for item_id in items_ids:
        await check_item_price_task.kiq(item_id)