from httpx import AsyncClient


async def test_health(client: AsyncClient):
    res = await client.get("/health")
    assert res.status_code == 200
    assert res.json() == {"status": "ok"}


async def test_task_lifecycle(client: AsyncClient):
    # 1. Создаём карточку
    create_res = await client.post(
        "/tasks",
        json={"title": "Настроить CI/CD", "description": "GitHub Actions"},
    )
    assert create_res.status_code == 201
    task = create_res.json()
    assert task["status"] == "todo"
    task_id = task["id"]

    # 2. Передвигаем в колонку "in_progress"
    patch_res = await client.patch(f"/tasks/{task_id}", json={"status": "in_progress"})
    assert patch_res.status_code == 200
    assert patch_res.json()["status"] == "in_progress"

    # 3. Удаляем карточку
    del_res = await client.delete(f"/tasks/{task_id}")
    assert del_res.status_code == 204
