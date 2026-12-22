import { useState, useEffect, type FormEvent } from 'react';
import { Link2, Copy, Check, ExternalLink, BarChart3, RefreshCw, Zap, Trash2 } from 'lucide-react';

interface ShortLink {
  id: number;
  short_code: string;
  original_url: string;
  clicks_count: number;
  created_at: string;
}

interface DailyStat {
  date: string;
  clicks: number;
}

export function ShortenerTab() {
  const [links, setLinks] = useState<ShortLink[]>([]);
  const [originalUrl, setOriginalUrl] = useState('');
  const [loading, setLoading] = useState(false);
  const [copiedCode, setCopiedCode] = useState<string | null>(null);
  const [selectedCode, setSelectedCode] = useState<string | null>(null);
  const [stats, setStats] = useState<DailyStat[]>([]);

  const fetchLinks = async () => {
    try {
      const res = await fetch('/api/shortener/links');
      if (res.ok) {
        const data = await res.json();
        setLinks(data);
      }
    } catch (e) {
      console.error('Ошибка загрузки ссылок:', e);
    }
  };

  const fetchStats = async (code: string) => {
    setSelectedCode(code);
    try {
      const res = await fetch(`/api/shortener/links/${code}/stats`);
      if (res.ok) {
        const data = await res.json();
        setStats(data);
      }
    } catch (e) {
      console.error('Ошибка загрузки статистики:', e);
    }
  };

  useEffect(() => {
    fetchLinks();
  }, []);

  const handleCreate = async (e: FormEvent) => {
    e.preventDefault();
    if (!originalUrl) return;
    setLoading(true);
    try {
      const res = await fetch('/api/shortener/links', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ original_url: originalUrl }),
      });
      if (res.ok) {
        setOriginalUrl('');
        await fetchLinks();
      }
    } finally {
      setLoading(false);
    }
  };

  const handleDelete = async (link: ShortLink) => {
    try {
      const res = await fetch(`/api/shortener/links/${link.id}`, {
        method: 'DELETE',
      });
      if (res.ok) {
        if (selectedCode === link.short_code) {
          setSelectedCode(null);
          setStats([]);
        }
        await fetchLinks();
      }
    } catch (e) {
      console.error('Ошибка удаления ссылки:', e);
    }
  };

  const handleCopy = (code: string) => {
    const fullShortUrl = `${window.location.origin}/s/${code}`;
    navigator.clipboard.writeText(fullShortUrl);
    setCopiedCode(code);
    setTimeout(() => setCopiedCode(null), 2000);
  };

  const maxClicks = Math.max(...stats.map((s) => s.clicks), 1);

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-xl font-bold flex items-center gap-2">
            <span>Модуль 2: Сокращатель ссылок и аналитика</span>
            <span className="text-xs font-normal bg-amber-500/15 text-amber-400 border border-amber-500/30 px-2 py-0.5 rounded-full flex items-center gap-1">
              <Zap className="w-3 h-3" /> Redis Cache + 302 Redirect
            </span>
          </h2>
        </div>
        <button
          onClick={fetchLinks}
          className="flex items-center gap-1.5 text-sm text-slate-400 hover:text-white cursor-pointer"
        >
          <RefreshCw className="w-4 h-4" /> Обновить
        </button>
      </div>

      <form onSubmit={handleCreate} className="bg-slate-900 border border-slate-800 p-4 rounded-xl flex flex-col sm:flex-row gap-3">
        <input
          type="url"
          placeholder="Вставьте длинную ссылку (например, https://github.com)"
          value={originalUrl}
          onChange={(e) => setOriginalUrl(e.target.value)}
          className="flex-1 bg-slate-950 border border-slate-800 rounded-lg px-3 py-2 text-sm"
          required
        />
        <button
          type="submit"
          disabled={loading}
          className="bg-emerald-600 hover:bg-emerald-500 text-white font-medium rounded-lg px-5 py-2 text-sm flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
        >
          <Link2 className="w-4 h-4" /> Сократить
        </button>
      </form>

      {selectedCode && (
        <div className="bg-slate-900 border border-slate-800 rounded-xl p-5 space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-semibold text-slate-200 flex items-center gap-2">
              <BarChart3 className="w-4 h-4 text-emerald-400" />
              <span>Динамика переходов за 7 дней для /s/{selectedCode}</span>
            </h3>
            <button onClick={() => setSelectedCode(null)} className="text-xs text-slate-400 hover:text-white cursor-pointer">
              Закрыть
            </button>
          </div>
          {stats.length === 0 ? (
            <p className="text-xs text-slate-400">Пока нет данных о переходах по дням. Кликните по короткой ссылке!</p>
          ) : (
            <div className="grid grid-cols-7 gap-2 items-end h-32 pt-4">
              {stats.map((s) => (
                <div key={s.date} className="flex flex-col items-center gap-1 h-full justify-end">
                  <span className="text-xs font-mono text-emerald-400">{s.clicks}</span>
                  <div
                    style={{ height: `${Math.max((s.clicks / maxClicks) * 100, 8)}%` }}
                    className="w-full max-w-10 bg-emerald-500/30 border border-emerald-500/50 rounded-t transition-all"
                  />
                  <span className="text-[10px] text-slate-500">{s.date.slice(5)}</span>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {links.length === 0 ? (
        <div className="bg-slate-900/50 border border-slate-800 border-dashed rounded-xl p-12 text-center text-slate-400 text-sm">
          Ссылок пока нет. Подними бэкенд <code className="text-emerald-400">link_shortener</code> и сократи первую ссылку!
        </div>
      ) : (
        <div className="bg-slate-900 border border-slate-800 rounded-xl divide-y divide-slate-800">
          {links.map((link) => (
            <div key={link.id} className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4 hover:bg-slate-800/30">
              <div className="space-y-1 min-w-0 flex-1">
                <div className="flex items-center gap-2">
                  <a
                    href={`/s/${link.short_code}`}
                    target="_blank"
                    rel="noreferrer"
                    onClick={() => setTimeout(fetchLinks, 500)}
                    className="font-mono font-bold text-emerald-400 hover:underline flex items-center gap-1"
                  >
                    <span>{window.location.host}/s/{link.short_code}</span>
                    <ExternalLink className="w-3.5 h-3.5" />
                  </a>
                  <button
                    onClick={() => handleCopy(link.short_code)}
                    className="p-1.5 bg-slate-800 hover:bg-slate-700 rounded text-slate-300 cursor-pointer"
                    title="Скопировать"
                  >
                    {copiedCode === link.short_code ? (
                      <Check className="w-3.5 h-3.5 text-emerald-400" />
                    ) : (
                      <Copy className="w-3.5 h-3.5" />
                    )}
                  </button>
                </div>
                <div className="text-xs text-slate-400 truncate">{link.original_url}</div>
              </div>

              <div className="flex items-center gap-3">
                <div className="text-right mr-1">
                  <div className="text-xs text-slate-400">Переходов</div>
                  <div className="text-base font-bold font-mono text-slate-100">{link.clicks_count}</div>
                </div>
                <button
                  onClick={() => fetchStats(link.short_code)}
                  className="px-3 py-1.5 bg-slate-800 hover:bg-slate-700 rounded-lg text-xs text-slate-200 flex items-center gap-1.5 cursor-pointer"
                >
                  <BarChart3 className="w-3.5 h-3.5 text-emerald-400" /> Статистика
                </button>
                <button
                  onClick={() => handleDelete(link)}
                  className="p-1.5 bg-slate-800 hover:bg-rose-500/20 text-slate-400 hover:text-rose-400 rounded-lg transition-colors cursor-pointer"
                  title="Удалить ссылку"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
