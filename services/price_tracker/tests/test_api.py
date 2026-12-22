from httpx import AsyncClient


async def test_health(client: AsyncClient):
    res = await client.get("/health")
    assert res.status_code == 200
    assert res.json() == {"status": "ok"}


async def test_create_and_list_items(client: AsyncClient):
    payload = {
        "title": "Test GPU",
        "url": "https://example.com",
        "target_price": 45000.0,
    }
    create_res = await client.post("/items", json=payload)
    assert create_res.status_code == 201
    data = create_res.json()
    assert data["title"] == "Test GPU"
    assert data["target_price"] == 45000.0

    list_res = await client.get("/items")
    assert list_res.status_code == 200
    assert len(list_res.json()) == 1


async def test_delete_item(client: AsyncClient):
    create_res = await client.post(
        "/items",
        json={"title": "To Delete", "url": "https://example.com", "target_price": 100.0},
    )
    item_id = create_res.json()["id"]

    del_res = await client.delete(f"/items/{item_id}")
    assert del_res.status_code == 204

    second_del = await client.delete(f"/items/{item_id}")
    assert second_del.status_code == 404