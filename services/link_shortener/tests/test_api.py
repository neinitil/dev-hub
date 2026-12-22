from httpx import AsyncClient


async def test_health(client: AsyncClient):
    res = await client.get("/health")
    assert res.status_code == 200
    assert res.json() == {"status": "ok"}


async def test_create_redirect_and_stats(client: AsyncClient):
    create_res = await client.post("/links", json={"original_url": "https://github.com"})
    assert create_res.status_code == 201
    link = create_res.json()
    code = link["short_code"]
    assert len(code) == 6
    assert link["clicks_count"] == 0

    # Проверяем 302 редирект без автоматического перехода по внешней ссылке
    redirect_res = await client.get(f"/s/{code}", follow_redirects=False)
    assert redirect_res.status_code == 302
    assert redirect_res.headers["location"] == "https://github.com/"

    # Проверяем, что счётчик кликов вырос до 1
    list_res = await client.get("/links")
    assert list_res.json()[0]["clicks_count"] == 1


async def test_delete_link(client: AsyncClient):
    create_res = await client.post("/links", json={"original_url": "https://example.com"})
    link_id = create_res.json()["id"]

    del_res = await client.delete(f"/links/{link_id}")
    assert del_res.status_code == 204
