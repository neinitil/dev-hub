import asyncio
from contextlib import asynccontextmanager, suppress

from fastapi import (
    Depends,
    FastAPI,
    HTTPException,
    WebSocket,
    WebSocketDisconnect,
    status,
)
from redis.asyncio import Redis
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.config import settings
from app.database import get_db
from app.models import BoardTask
from app.schemas import TaskCreate, TaskRead, TaskUpdate

redis_client = Redis.from_url(settings.REDIS_URL, decode_responses=True)
active_connections: set[WebSocket] = set()
CHANNEL_NAME = "board_events"


async def broadcast_to_websockets(message: str) -> None:
    dead_connections: list[WebSocket] = []
    for connection in list(active_connections):
        try:
            await connection.send_text(message)
        except Exception:
            dead_connections.append(connection)

    for dead in dead_connections:
        active_connections.discard(dead)


async def redis_pubsub_listener() -> None:
    pubsub = redis_client.pubsub()
    await pubsub.subscribe(CHANNEL_NAME)
    try:
        async for message in pubsub.listen():
            if message["type"] == "message":
                await broadcast_to_websockets(str(message["data"]))
    finally:
        await pubsub.unsubscribe(CHANNEL_NAME)
        await pubsub.aclose()


@asynccontextmanager
async def lifespan(app: FastAPI):
    listener_task = asyncio.create_task(redis_pubsub_listener())
    yield
    listener_task.cancel()
    with suppress(asyncio.CancelledError):
        await listener_task
    await redis_client.aclose()


app = FastAPI(title="Realtime Board Service", lifespan=lifespan)


@app.get("/health")
async def health():
    return {"status": "ok"}


@app.websocket("/ws")
async def websocket_endpoint(websocket: WebSocket):
    await websocket.accept()
    active_connections.add(websocket)
    try:
        while True:
            await websocket.receive_text()
    except WebSocketDisconnect:
        active_connections.discard(websocket)


@app.get("/tasks", response_model=list[TaskRead])
async def list_tasks(db: AsyncSession = Depends(get_db)):
    result = await db.execute(
        select(BoardTask).order_by(BoardTask.position.asc(), BoardTask.id.asc())
    )
    return result.scalars().all()


@app.post("/tasks", response_model=TaskRead, status_code=status.HTTP_201_CREATED)
async def create_task(payload: TaskCreate, db: AsyncSession = Depends(get_db)):
    task = BoardTask(
        title=payload.title,
        description=payload.description,
        status=payload.status,
    )
    db.add(task)
    await db.commit()
    await db.refresh(task)

    await redis_client.publish(CHANNEL_NAME, "updated")
    return task


@app.patch("/tasks/{task_id}", response_model=TaskRead)
async def update_task(
    task_id: int,
    payload: TaskUpdate,
    db: AsyncSession = Depends(get_db),
):
    result = await db.execute(select(BoardTask).where(BoardTask.id == task_id))
    task = result.scalar_one_or_none()
    if not task:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Task not found",
        )

    update_data = payload.model_dump(exclude_unset=True)
    for field, value in update_data.items():
        setattr(task, field, value)

    await db.commit()
    await db.refresh(task)

    await redis_client.publish(CHANNEL_NAME, "updated")
    return task


@app.delete("/tasks/{task_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_task(task_id: int, db: AsyncSession = Depends(get_db)):
    result = await db.execute(select(BoardTask).where(BoardTask.id == task_id))
    task = result.scalar_one_or_none()
    if not task:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Task not found",
        )

    await db.delete(task)
    await db.commit()

    await redis_client.publish(CHANNEL_NAME, "updated")
