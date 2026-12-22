import asyncio
import random
import time
from datetime import UTC, datetime, timedelta

from app.database import async_session_maker
from app.models import ClickEvent, ShortLink
from sqlalchemy import insert, select, update


async def seed() -> None:
    start_time = time.perf_counter()

    async with async_session_maker() as db:
        result = await db.execute(
            select(ShortLink).order_by(ShortLink.id.asc())
        )
        links = list(result.scalars().all())

        if not links:
            target = ShortLink(short_code="seed00", original_url="https://github.com")
            db.add(target)
            await db.commit()
            await db.refresh(target)
            links = [target]

        target_link = links[0]

        if len(links) < 10:
            extra_links = [
                ShortLink(short_code=f"bg_{i:03d}",
                original_url=f"https://example.com{i}"
                )
                for i in range(10 - len(links))
            ]
            db.add_all(extra_links)
            await db.commit()
            result = await db.execute(select(ShortLink).order_by(ShortLink.id.asc()))
            links = list(result.scalars().all())

        other_ids = [link.id for link in links if link.id != target_link.id]
        now = datetime.now(UTC)
        total_rows = 300_000
        batch_size = 10_000

        print(f"Генерируем {total_rows} кликов (основная ссылка: {target_link.short_code}, id={target_link.id})...")

        for offset in range(0, total_rows, batch_size):
            batch = []
            for i in range(offset, min(offset + batch_size, total_rows)):
                # Первые 100 000 кликов — на целевую ссылку, остальные — случайный шум
                link_id = target_link.id if i < 100_000 else random.choice(other_ids)
                clicked_at = now - timedelta(seconds=random.randint(0, 30 * 86400))
                batch.append(
                    {
                        "link_id": link_id,
                        "user_agent": "Mozilla/5.0 (Seed Script)",
                        "ip_address": "127.0.0.1",
                        "clicked_at": clicked_at,
                    }
                )

            await db.execute(insert(ClickEvent), batch)
            print(f"Вставлено {min(offset + batch_size, total_rows)} / {total_rows}...")

        # Обновим общий счётчик у основной ссылки, чтобы на фронте отображалось красиво
        await db.execute(
            update(ShortLink)
            .where(ShortLink.id == target_link.id)
            .values(clicks_count=ShortLink.clicks_count + 100_000)
        )
        await db.commit()

    elapsed = time.perf_counter() - start_time
    print(f"Готово! 300 000 записей загружены за {elapsed:.2f} сек.")


if __name__ == "__main__":
    asyncio.run(seed())