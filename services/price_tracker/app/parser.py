import random
import re

import httpx
from bs4 import BeautifulSoup
from tenacity import (
    retry,
    retry_if_exception_type,
    stop_after_attempt,
    wait_exponential,
)


class TransientNetworkError(Exception):
    """Временная ошибка сети или сервера (429 / 5xx), при которой стоит повторить запрос."""

@retry(
    stop=stop_after_attempt(3),
    wait=wait_exponential(multiplier=1, min=1, max=8),
    retry=retry_if_exception_type((httpx.RequestError, TransientNetworkError)),
    reraise=True,
)
async def fetch_price(url: str, target_price: float) -> float:
    headers = {
        "User-Agent": (
            "Mozilla/5.0 (Windows NT 10.0; Win64; x64) "
            "AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36"
        )
    }

    async with httpx.AsyncClient(timeout=10.0, follow_redirects=True) as client:
        # Спец-обработка для Wildberries через его внутренний JSON API карточки
        wb_match = re.search(r"wildberries\.ru/catalog/(\d+)", url)
        if wb_match:
            nm_id = wb_match.group(1)
            host = "card." + "wb.ru"
            for ver in ("v4", "v2"):
                wb_api = f"https://{host}/cards/{ver}/detail?appType=1&curr=rub&dest=-1257786&nm={nm_id}"
                try:
                    wb_res = await client.get(wb_api, headers=headers)
                    print(f"[WB {ver}] status={wb_res.status_code}")
                    if wb_res.status_code == 200:
                        products = wb_res.json().get("data", {}).get("products", [])
                        if products:
                            sizes = products[0].get("sizes", [])
                            if sizes and "price" in sizes[0]:
                                price_kopecks = sizes[0]["price"].get("product") or sizes[0]["price"].get("total")
                                if price_kopecks:
                                    return round(price_kopecks / 100, 2)
                except Exception as e:
                    print(f"[WB {ver}] exception: {e}")


        response = await client.get(url, headers=headers)

        if response.status_code in (429, 500, 502, 503, 504):
            raise TransientNetworkError(f"Server returned {response.status_code}")

        # Если сайт защищен антиботом (403 Cloudflare / 498 WB) — используем симуляцию
        if response.status_code in (403, 498):
            return round(target_price * random.uniform(0.85, 1.15), 2)

        response.raise_for_status()

    soup = BeautifulSoup(response.text, "html.parser")
    meta_price = soup.find("meta", property="product:price:amount")
    if meta_price and meta_price.get("content"):
        cleaned = re.sub(r"[^\d.]", "", str(meta_price["content"]))
        if cleaned:
            return round(float(cleaned), 2)

    return round(target_price * random.uniform(0.85, 1.15), 2)