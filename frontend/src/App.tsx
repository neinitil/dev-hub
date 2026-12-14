import { useState, useEffect, type FormEvent } from 'react';
import { Activity, TrendingDown, Link2, Kanban, Plus, RefreshCw, Trash2, Server, CheckCircle2, XCircle } from 'lucide-react';

type Tab = 'hub' | 'tracker' | 'shortener' | 'board';

interface TrackedItem {
  id: number;
  title: string;
  url: string;
  target_price: number;
  current_price: number | null;
  last_checked_at: string | null;
}

export default function App() {
  const [activeTab, setActiveTab] = useState<Tab>('hub');
  const [health, setHealth] = useState<Record<string, boolean>>({
    tracker: false,
    shortener: false,
    board: false,
  });

  // Состояние для Модуля 1 (Price Tracker)
  const [items, setItems] = useState<TrackedItem[]>([]);
  const [title, setTitle] = useState('');
  const [url, setUrl] = useState('');
  const [targetPrice, setTargetPrice] = useState('');
  const [loading, setLoading] = useState(false);
  const [checkingId, setCheckingId] = useState<number | null>(null);

  const checkServicesHealth = async () => {
    const endpoints: Record<string, string> = {
      tracker: '/api/tracker/health',
      shortener: '/api/shortener/health',
      board: '/api/board/health',
    };
    const nextHealth: Record<string, boolean> = {};
    for (const [key, ep] of Object.entries(endpoints)) {
      try {
        const res = await fetch(ep);
        nextHealth[key] = res.ok;
      } catch {
        nextHealth[key] = false;
      }
    }
    setHealth(nextHealth);
  };

  const fetchItems = async () => {
    try {
      const res = await fetch('/api/tracker/items');
      if (res.ok) {
        const data = await res.json();
        setItems(data);
      }
    } catch (e) {
      console.error('Ошибка загрузки товаров:', e);
    }
  };

  useEffect(() => {
    checkServicesHealth();
    const interval = setInterval(checkServicesHealth, 10000);
    return () => clearInterval(interval);
  }, []);

  useEffect(() => {
    if (activeTab === 'tracker') fetchItems();
  }, [activeTab]);

  const handleAddItem = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title || !url || !targetPrice) return;
    setLoading(true);
    try {
      const res = await fetch('/api/tracker/items', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          title,
          url,
          target_price: Number(targetPrice),
        }),
      });
      if (res.ok) {
        setTitle('');
        setUrl('');
        setTargetPrice('');
        await fetchItems();
      }
    } finally {
      setLoading(false);
    }
  };

  const handleManualCheck = async (id: number) => {
    setCheckingId(id);
    try {
      await fetch(`/api/tracker/items/${id}/check`, { method: 'POST' });
      setTimeout(fetchItems, 1000);
    } finally {
      setCheckingId(null);
    }
  };

  const handleDeleteItem = async (id: number) => {
    await fetch(`/api/tracker/items/${id}`, { method: 'DELETE' });
    await fetchItems();
  };

  return (
    <div className="min-h-screen flex flex-col">
      {/* Навигация */}
      <header className="border-b border-slate-800 bg-slate-900/80 backdrop-blur sticky top-0 z-10">
        <div className="max-w-6xl mx-auto px-4 h-16 flex items-center justify-between">
          <button onClick={() => setActiveTab('hub')} className="flex items-center gap-2 font-bold text-lg text-emerald-400">
            <Server className="w-6 h-6" />
            <span>DEV-HUB</span>
          </button>
          <nav className="flex gap-2">
            {[
              { id: 'hub', label: 'Архитектура', icon: Activity },
              { id: 'tracker', label: '1. Парсер цен', icon: TrendingDown },
              { id: 'shortener', label: '2. Сокращатель', icon: Link2 },
              { id: 'board', label: '3. Канбан WS', icon: Kanban },
            ].map((tab) => {
              const Icon = tab.icon;
              return (
                <button
                  key={tab.id}
                  onClick={() => setActiveTab(tab.id as Tab)}
                  className={`flex items-center gap-2 px-3 py-2 rounded-lg text-sm font-medium transition ${
                    activeTab === tab.id
                      ? 'bg-emerald-500/15 text-emerald-400 border border-emerald-500/30'
                      : 'text-slate-400 hover:text-slate-200 hover:bg-slate-800'
                  }`}
                >
                  <Icon className="w-4 h-4" />
                  <span className="hidden sm:inline">{tab.label}</span>
                </button>
              );
            })}
          </nav>
        </div>
      </header>

      {/* Контент */}
      <main className="flex-1 max-w-6xl w-full mx-auto px-4 py-8">
        {activeTab === 'hub' && (
          <div className="space-y-8">
            <div className="bg-slate-900 border border-slate-800 rounded-2xl p-6">
              <h1 className="text-2xl font-bold mb-2">Микросервисная лаборатория бэкенда</h1>
              <p className="text-slate-400">
                Единая точка входа через Nginx Reverse Proxy. Все сервисы изолированы в Docker-сети и используют отдельные базы PostgreSQL и общий Redis.
              </p>
            </div>

            <div className="grid md:grid-cols-3 gap-6">
              {[
                {
                  key: 'tracker',
                  tab: 'tracker' as Tab,
                  title: 'Модуль 1: Price Tracker',
                  desc: 'Асинхронный парсинг через httpx + tenacity (retries), фоновые очереди задач и планировщик.',
                  stack: ['FastAPI', 'httpx', 'Taskiq/Celery', 'Redis'],
                },
                {
                  key: 'shortener',
                  tab: 'shortener' as Tab,
                  title: 'Модуль 2: Link Shortener',
                  desc: 'Редиректы за 2 мс из кеша Redis, батчинг кликов, индексы и оптимизация SQL через EXPLAIN ANALYZE.',
                  stack: ['FastAPI', 'Redis INCR', 'PostgreSQL Indexes'],
                },
                {
                  key: 'board',
                  tab: 'board' as Tab,
                  title: 'Модуль 3: Realtime Board',
                  desc: 'Канбан-доска с мгновенной синхронизацией между вкладками через WebSockets и Redis Pub/Sub.',
                  stack: ['WebSockets', 'Redis Pub/Sub', 'GitHub Actions'],
                },
              ].map((m) => (
                <div key={m.key} className="bg-slate-900 border border-slate-800 rounded-2xl p-6 flex flex-col justify-between">
                  <div>
                    <div className="flex items-center justify-between mb-4">
                      <span className="text-xs font-mono uppercase tracking-wider text-slate-400">Service</span>
                      {health[m.key] ? (
                        <span className="flex items-center gap-1 text-xs text-emerald-400 bg-emerald-500/10 px-2.5 py-1 rounded-full">
                          <CheckCircle2 className="w-3.5 h-3.5" /> Online
                        </span>
                      ) : (
                        <span className="flex items-center gap-1 text-xs text-rose-400 bg-rose-500/10 px-2.5 py-1 rounded-full">
                          <XCircle className="w-3.5 h-3.5" /> Offline
                        </span>
                      )}
                    </div>
                    <h2 className="text-lg font-bold mb-2">{m.title}</h2>
                    <p className="text-sm text-slate-400 mb-4">{m.desc}</p>
                  </div>
                  <div>
                    <div className="flex flex-wrap gap-1.5 mb-4">
                      {m.stack.map((s) => (
                        <span key={s} className="text-xs bg-slate-800 text-slate-300 px-2 py-0.5 rounded">
                          {s}
                        </span>
                      ))}
                    </div>
                    <button
                      onClick={() => setActiveTab(m.tab)}
                      className="w-full py-2 bg-slate-800 hover:bg-slate-700 rounded-lg text-sm font-medium transition"
                    >
                      Открыть модуль →
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {activeTab === 'tracker' && (
          <div className="space-y-6">
            <div className="flex items-center justify-between">
              <h2 className="text-xl font-bold">Модуль 1: Мониторинг цен и фоновые очереди</h2>
              <button onClick={fetchItems} className="flex items-center gap-1.5 text-sm text-slate-400 hover:text-white">
                <RefreshCw className="w-4 h-4" /> Обновить
              </button>
            </div>

            <form onSubmit={handleAddItem} className="bg-slate-900 border border-slate-800 p-4 rounded-xl grid sm:grid-cols-4 gap-3">
              <input
                type="text"
                placeholder="Название товара"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                className="bg-slate-950 border border-slate-800 rounded-lg px-3 py-2 text-sm"
                required
              />
              <input
                type="url"
                placeholder="https://example.com"
                value={url}
                onChange={(e) => setUrl(e.target.value)}
                className="bg-slate-950 border border-slate-800 rounded-lg px-3 py-2 text-sm"
                required
              />
              <input
                type="number"
                placeholder="Целевая цена (₽)"
                value={targetPrice}
                onChange={(e) => setTargetPrice(e.target.value)}
                className="bg-slate-950 border border-slate-800 rounded-lg px-3 py-2 text-sm"
                required
              />
              <button
                type="submit"
                disabled={loading}
 className="bg-emerald-600 hover:bg-emerald-500 text-white font-medium rounded-lg px-4 py-2 text-sm flex items-center justify-center gap-1.5"
              >
                <Plus className="w-4 h-4" /> Добавить
              </button>
            </form>

            {items.length === 0 ? (
              <div className="bg-slate-900 border border-slate-800 rounded-xl p-8 text-center text-slate-400">
                Список пуст. Подними бэкенд price_tracker и добавь первый товар!
              </div>
            ) : (
              <div className="bg-slate-900 border border-slate-800 rounded-xl overflow-hidden">
                <div className="divide-y divide-slate-800">
                  {items.map((item) => {
                    const isBelow = item.current_price !== null && item.current_price <= item.target_price;
                    return (
                      <div key={item.id} className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4 hover:bg-slate-800/40">
                        <div>
                          <div className="font-medium text-slate-100">{item.title}</div>
                          <a href={item.url} target="_blank" rel="noreferrer" className="text-xs text-slate-400 hover:text-emerald-400 break-all">
                            {item.url}
                          </a>
                        </div>
                        <div className="flex items-center gap-6">
                          <div className="text-right">
                            <div className="text-xs text-slate-400">Текущая / Цель</div>
                            <div className="text-sm font-semibold">
                              <span className={isBelow ? 'text-emerald-400' : 'text-slate-200'}>
                                {item.current_price !== null ? `${item.current_price} ₽` : 'Ожидает...'}
                              </span>
                              <span className="text-slate-500"> / {item.target_price} ₽</span>
                            </div>
                          </div>
                          <div className="flex items-center gap-2">
                            <button
                              onClick={() => handleManualCheck(item.id)}
                              disabled={checkingId === item.id}
                              title="Проверить цену сейчас"
                              className="p-2 bg-slate-800 hover:bg-slate-700 rounded-lg text-slate-300 transition"
                            >
                              <RefreshCw className={`w-4 h-4 ${checkingId === item.id ? 'animate-spin text-emerald-400' : ''}`} />
                            </button>
                            <button
                              onClick={() => handleDeleteItem(item.id)}
                              title="Удалить"
                              className="p-2 bg-slate-800 hover:bg-rose-500/20 hover:text-rose-400 rounded-lg text-slate-300 transition"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
        )}

        {(activeTab === 'shortener' || activeTab === 'board') && (
          <div className="bg-slate-900 border border-slate-800 rounded-2xl p-12 text-center">
            <h3 className="text-lg font-bold mb-2">Модуль в очереди на разработку</h3>
            <p className="text-slate-400 text-sm">
              Сначала запустим бэкенд Модуля 1 (Price Tracker), а затем подключим интерфейс сюда!
            </p>
          </div>
        )}
      </main>
    </div>
  );
}