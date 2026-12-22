import { useState, useEffect, useRef, type FormEvent } from 'react';
import { Plus, Trash2, ArrowRight, ArrowLeft, Wifi, WifiOff, Kanban } from 'lucide-react';

type TaskStatus = 'todo' | 'in_progress' | 'done';

interface BoardTask {
  id: number;
  title: string;
  description: string | null;
  status: TaskStatus;
  position: number;
  created_at: string;
}

const COLUMNS: { id: TaskStatus; title: string; accent: string }[] = [
  { id: 'todo', title: 'К выполнению', accent: 'border-slate-700 text-slate-300' },
  { id: 'in_progress', title: 'В работе', accent: 'border-amber-500/40 text-amber-400' },
  { id: 'done', title: 'Готово', accent: 'border-emerald-500/40 text-emerald-400' },
];

export function BoardTab() {
  const [tasks, setTasks] = useState<BoardTask[]>([]);
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [connected, setConnected] = useState(false);
  const [loading, setLoading] = useState(false);
  const wsRef = useRef<WebSocket | null>(null);

  const fetchTasks = async () => {
    try {
      const res = await fetch('/api/board/tasks');
      if (res.ok) {
        const data = await res.json();
        setTasks(data);
      }
    } catch (e) {
      console.error('Ошибка загрузки задач:', e);
    }
  };

  useEffect(() => {
    fetchTasks();

    const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const wsUrl = `${protocol}//${window.location.host}/api/board/ws`;
    let reconnectTimer: number | undefined;
    let isUnmounted = false;

    const connectWs = () => {
      if (isUnmounted) return;
      const ws = new WebSocket(wsUrl);
      wsRef.current = ws;

      ws.onopen = () => setConnected(true);
      ws.onclose = () => {
        setConnected(false);
        if (!isUnmounted) {
          reconnectTimer = window.setTimeout(connectWs, 3000);
        }
      };
      ws.onmessage = () => {
        fetchTasks();
      };
    };

    connectWs();

    return () => {
      isUnmounted = true;
      if (reconnectTimer) clearTimeout(reconnectTimer);
      wsRef.current?.close();
    };
  }, []);

  const handleCreate = async (e: FormEvent) => {
    e.preventDefault();
    if (!title.trim()) return;
    setLoading(true);
    try {
      const res = await fetch('/api/board/tasks', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          title: title.trim(),
          description: description.trim() || null,
          status: 'todo',
        }),
      });
      if (res.ok) {
        setTitle('');
        setDescription('');
        await fetchTasks();
      }
    } finally {
      setLoading(false);
    }
  };

  const handleMove = async (task: BoardTask, newStatus: TaskStatus) => {
    try {
      const res = await fetch(`/api/board/tasks/${task.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status: newStatus }),
      });
      if (res.ok) {
        await fetchTasks();
      }
    } catch (e) {
      console.error('Ошибка перемещения карточки:', e);
    }
  };

  const handleDelete = async (taskId: number) => {
    try {
      const res = await fetch(`/api/board/tasks/${taskId}`, {
        method: 'DELETE',
      });
      if (res.ok) {
        await fetchTasks();
      }
    } catch (e) {
      console.error('Ошибка удаления карточки:', e);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <h2 className="text-xl font-bold flex items-center gap-2">
          <Kanban className="w-5 h-5 text-indigo-400" />
          <span>Модуль 3: Realtime Kanban-доска</span>
          <span className="text-xs font-normal bg-indigo-500/15 text-indigo-400 border border-indigo-500/30 px-2 py-0.5 rounded-full">
            WebSockets + Redis Pub/Sub
          </span>
        </h2>

        <div
          className={`flex items-center gap-1.5 text-xs px-2.5 py-1 rounded-full border ${
            connected
              ? 'bg-emerald-500/10 text-emerald-400 border-emerald-500/30'
              : 'bg-rose-500/10 text-rose-400 border-rose-500/30'
          }`}
        >
          {connected ? <Wifi className="w-3.5 h-3.5" /> : <WifiOff className="w-3.5 h-3.5" />}
          <span>{connected ? 'WS подключен' : 'WS отключен'}</span>
        </div>
      </div>

      <form onSubmit={handleCreate} className="bg-slate-900 border border-slate-800 p-4 rounded-xl flex flex-col sm:flex-row gap-3">
        <input
          type="text"
          placeholder="Название задачи..."
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          className="flex-1 bg-slate-950 border border-slate-800 rounded-lg px-3 py-2 text-sm"
          required
        />
        <input
          type="text"
          placeholder="Описание (необязательно)"
          value={description}
          onChange={(e) => setDescription(e.target.value)}
          className="flex-1 bg-slate-950 border border-slate-800 rounded-lg px-3 py-2 text-sm"
        />
        <button
          type="submit"
          disabled={loading}
          className="bg-indigo-600 hover:bg-indigo-500 text-white font-medium rounded-lg px-5 py-2 text-sm flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
        >
          <Plus className="w-4 h-4" /> Добавить
        </button>
      </form>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        {COLUMNS.map((col) => {
          const colTasks = tasks.filter((t) => t.status === col.id);
          return (
            <div key={col.id} className="bg-slate-900/70 border border-slate-800 rounded-xl p-4 flex flex-col gap-3 min-h-80">
              <div className={`flex items-center justify-between pb-2 border-b ${col.accent}`}>
                <span className="font-semibold text-sm">{col.title}</span>
                <span className="text-xs font-mono bg-slate-800 px-2 py-0.5 rounded-full text-slate-300">
                  {colTasks.length}
                </span>
              </div>

              <div className="space-y-2.5 flex-1">
                {colTasks.length === 0 ? (
                  <div className="text-xs text-slate-500 text-center py-8 border border-dashed border-slate-800 rounded-lg">
                    Пусто
                  </div>
                ) : (
                  colTasks.map((task) => (
                    <div
                      key={task.id}
                      className="bg-slate-950 border border-slate-800 hover:border-slate-700 rounded-lg p-3 space-y-2.5 transition-colors"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="font-medium text-sm text-slate-100">{task.title}</div>
                        <button
                          onClick={() => handleDelete(task.id)}
                          className="text-slate-500 hover:text-rose-400 p-1 rounded cursor-pointer"
                          title="Удалить"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>

                      {task.description && (
                        <p className="text-xs text-slate-400 leading-relaxed">{task.description}</p>
                      )}

                      <div className="flex items-center justify-between pt-1 border-t border-slate-900">
                        {col.id !== 'todo' ? (
                          <button
                            onClick={() => handleMove(task, col.id === 'done' ? 'in_progress' : 'todo')}
                            className="text-xs text-slate-400 hover:text-white flex items-center gap-1 cursor-pointer"
                          >
                            <ArrowLeft className="w-3 h-3" /> Назад
                          </button>
                        ) : (
                          <span />
                        )}

                        {col.id !== 'done' && (
                          <button
                            onClick={() => handleMove(task, col.id === 'todo' ? 'in_progress' : 'done')}
                            className="text-xs text-indigo-400 hover:text-indigo-300 flex items-center gap-1 cursor-pointer ml-auto"
                          >
                            Дальше <ArrowRight className="w-3 h-3" />
                          </button>
                        )}
                      </div>
                    </div>
                  ))
                )}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
