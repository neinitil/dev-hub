from collections.abc import AsyncGenerator
from unittest.mock import AsyncMock

import pytest
from httpx import ASGITransport, AsyncClient
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker, create_async_engine

import app.main as main_module
from app.database import Base, get_db

TEST_DATABASE_URL = "sqlite+aiosqlite:///:memory:"


@pytest.fixture
async def client(monkeypatch) -> AsyncGenerator[AsyncClient, None]:
    engine = create_async_engine(TEST_DATABASE_URL, echo=False)
    session_maker = async_sessionmaker(engine, expire_on_commit=False)

    async with engine.begin() as conn:
        await conn.run_sync(Base.metadata.create_all)

    async def override_get_db() -> AsyncGenerator[AsyncSession, None]:
        async with session_maker() as session:
            yield session

    main_module.app.dependency_overrides[get_db] = override_get_db
    monkeypatch.setattr(main_module.redis_client, "get", AsyncMock(return_value=None))
    monkeypatch.setattr(main_module.redis_client, "set", AsyncMock())
    monkeypatch.setattr(main_module.redis_client, "delete", AsyncMock())

    async with AsyncClient(
        transport=ASGITransport(app=main_module.app), base_url="http://test"
    ) as ac:
        yield ac

    main_module.app.dependency_overrides.clear()
    await engine.dispose()
