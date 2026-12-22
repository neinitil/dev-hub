# Dev-Hub — Microservices Engineering Portal

Единый веб-портал и полигон микросервисной архитектуры с общим входным шлюзом **Nginx Reverse Proxy**, объединяющий три независимых асинхронных сервиса на **Python 3.12 + FastAPI** и единый SPA-интерфейс на **React + TypeScript + Tailwind CSS**.

## Демонстрация работы

![Dev-Hub Demo](./assets/demo.gif)
---
## Архитектура системы

Весь входящий трафик проходит через единую точку входа (`gateway` на базе Nginx), который маршрутизирует REST-запросы, короткие HTTP-редиректы и WebSocket-соединения по внутренним контейнерам Docker-сети с использованием встроенного динамического DNS (`resolver 127.0.0.11`).

```text
                        ┌─────────────────────────────┐
                        │   Client (Browser / API)    │
                        └──────────────┬──────────────┘
                                       │ :80
                        ┌──────────────▼──────────────┐
                        │    Nginx Reverse Proxy      │
                        │  (Dynamic Docker DNS)       │
                        └──┬─────┬──────────┬──────┬──┘
                           │     │          │      │
          /                │     │ /api/    │ /s/  │ /api/board/ (WS)
  ┌────────────────────────▼─┐   │ tracker/ │      │
  │   Frontend (React/Vite)  │   │          │      │
  └──────────────────────────┘   │          │      │
                 ┌───────────────▼──┐  ┌────▼──────▼───┐  ┌──────────────────┐
                 │  price_tracker   │  │ link_shortener│  │  realtime_board  │
                 │  (FastAPI API)   │  │ (FastAPI API) │  │ (FastAPI + WS)   │
                 └────────┬─────────┘  └───────┬───────┘  └────────┬─────────┘
                          │                    │                   │
                 ┌────────▼─────────┐          │                   │
                 │ Taskiq Worker &  │          │                   │
                 │  Cron Scheduler  │          │                   │
                 └────────┬─────────┘          │                   │
                          │                    │                   │
         ┌────────────────▼────────────────────▼───────────────────▼────────────────┐
         │  PostgreSQL 16 (tracker_db | shortener_db | board_db)                    │
         │  Redis 7       (db/0: Taskiq | db/1: Link Cache | db/2: Pub/Sub)         │
         └──────────────────────────────────────────────────────────────────────────┘
```

---

## Модули проекта

### 1. Price Tracker (`services/price_tracker`)
Асинхронный сервис мониторинга цен с фоновой очередью задач и планировщиком.
* **Стек:** FastAPI, SQLAlchemy 2.0 (async), asyncpg, Alembic, Taskiq (`ListQueueBroker` + `RedisScheduleSource`), `httpx`, `tenacity`, `BeautifulSoup4`.
* **Инженерные решения:**
  * Фоновый воркер и cron-планировщик (`* * * * *`) для периодической проверки цен без блокировки основного API.
  * Умные повторы запросов (`tenacity`: 3 попытки с экспоненциальной задержкой при сетевых сбоях и кодах `429`/`5xx`) и graceful fallback при антибот-блокировках (`403`/`498`).

### 2. Link Shortener & Analytics (`services/link_shortener`)
Высокоскоростной сокращатель ссылок с кешированием в памяти и аналитикой переходов по дням.
* **Стек:** FastAPI, SQLAlchemy 2.0 (async), Alembic, PostgreSQL 16, Redis 7.
* **Инженерные решения:**
  * Кеширование связки `id|original_url` в Redis (`db/1`) с TTL 24 часа и инвалидацией при удалении — редирект `302 Found` отрабатывает без `SELECT` в PostgreSQL.
  * Использование статуса **302** вместо **301**, чтобы браузеры не кешировали редирект локально и не ломали сбор аналитики кликов.
  * **Оптимизация SQL через `EXPLAIN ANALYZE`:** на синтетическом датасете в **300 000 записей** (`click_events`) добавление составного B-Tree индекса `(link_id, clicked_at)` устранило полное сканирование таблицы и ускорило агрегацию статистики за 7 дней в **~2.5 раза**:
    * *До индекса:* `Parallel Seq Scan` (отброшено ~277 000 строк) — **24.09 ms** (`cost=9242.93`).
    * *После индекса:* `Bitmap Index Scan` на `ix_click_events_link_id_clicked_at` — **9.75 ms** (`cost=4752.99`).

### 3. Realtime Kanban Board (`services/realtime_board`)
Интерактивная доска задач с мгновенной синхронизацией между всеми открытыми вкладками браузера.
* **Стек:** FastAPI WebSockets, Redis Pub/Sub (`db/2`), SQLAlchemy 2.0 (async), Alembic, PostgreSQL 16.
* **Инженерные решения:**
  * Развязка хранения состояния (PostgreSQL) и доставки событий (Redis Pub/Sub), что позволяет горизонтально масштабировать инстансы сервиса без потери синхронизации между клиентами.
  * Фоновый асинхронный слушатель канала `board_events` в `lifespan` приложения с автоматической очисткой оборванных WebSocket-сессий.

---

## Быстрый запуск

1. Клонируйте репозиторий и создайте файл `.env` в корне проекта:
   ```bash
   git clone https://github.com/neinitil/dev-hub                  
   cd dev-hub
   ```
   Пример содержимого `.env`:
   ```env
   POSTGRES_USER=postgres
   POSTGRES_PASSWORD=postgres
   ```

2. Соберите и запустите все контейнеры:
   ```bash
   docker compose up -d --build
   ```

3. Примените миграции Alembic для каждого сервиса:
   ```bash
   docker compose exec price_tracker alembic upgrade head
   docker compose exec link_shortener alembic upgrade head
   docker compose exec realtime_board alembic upgrade head
   ```

4. Откройте портал в браузере: **`http://localhost`**

---

## Тестирование и CI/CD

Каждый микросервис покрыт асинхронными интеграционными тестами (`pytest` + `pytest-asyncio` + `httpx.AsyncClient` с `ASGITransport`). При каждом `push` и `pull_request` в ветку `main` запускается пайплайн **GitHub Actions** (`.github/workflows/ci.yml`):
* Проверка стиля и качества кода линтером **Ruff**.
* Прогон **Pytest** для всех трёх сервисов.
* Контрольная сборка всех образов **Docker Compose**.
