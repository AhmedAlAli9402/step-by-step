import { useCallback, useEffect, useState } from "react";
import { createTodo, deleteTodo, fetchTodos, TaskPeriod, Todo, updateTodo } from "../api";
import { addDays, formatDate, generateWeeklyGroup, parseISODate, startOfWeek } from "../lib/dates";
import { getBaseTarget } from "../lib/scoring";

export type NewTask = { title: string; scoreMax: number; weeklyDays: number[] | null };

const message = (err: unknown, fallback: string) => (err instanceof Error ? err.message : fallback);

/** Tasks for one day, or goals for one month or year (`date` is then the period's first day). */
export function useTodos(date: string, period: TaskPeriod, ready: boolean, sessionKey: number, onChanged: () => void) {
  const [todos, setTodos] = useState<Todo[]>([]);
  const [drafts, setDrafts] = useState<Record<number, number>>({});
  const [loading, setLoading] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(
    async (opts: { spinner?: boolean } = {}) => {
      if (opts.spinner !== false) setLoading(true);
      try {
        setError(null);
        const data = await fetchTodos(date, period);
        setTodos(Array.isArray(data) ? data : []);
        setDrafts({});
      } catch (err) {
        setError(message(err, "Failed to load todos"));
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [date, period]
  );

  useEffect(() => {
    if (!ready) {
      setTodos([]);
      setDrafts({});
      return;
    }
    load();
  }, [ready, sessionKey, load]);

  const refresh = useCallback(() => {
    setRefreshing(true);
    load({ spinner: false });
  }, [load]);

  const add = useCallback(
    async (task: NewTask): Promise<boolean> => {
      try {
        setError(null);
        if (period === "day" && task.weeklyDays && task.weeklyDays.length > 0) {
          const selected = parseISODate(date);
          const weekStart = startOfWeek(selected);
          const groupId = generateWeeklyGroup();
          for (const dayIndex of [...task.weeklyDays].sort((a, b) => a - b)) {
            const target = formatDate(addDays(weekStart, dayIndex));
            if (parseISODate(target) < selected) continue;
            await createTodo(task.title, target, 0, task.scoreMax, groupId);
          }
          await load({ spinner: false });
        } else {
          const created = await createTodo(task.title, date, 0, task.scoreMax, undefined, period);
          setTodos((cur) => [created, ...cur]);
        }
        onChanged();
        return true;
      } catch (err) {
        setError(message(err, "Failed to create todo"));
        return false;
      }
    },
    [date, period, load, onChanged]
  );

  const toggle = useCallback(async (todo: Todo) => {
    try {
      const updated = await updateTodo(todo.id, { completed: !todo.completed });
      setTodos((cur) => cur.map((t) => (t.id === updated.id ? updated : t)));
    } catch (err) {
      setError(message(err, "Failed to update todo"));
    }
  }, []);

  const remove = useCallback(
    async (id: number) => {
      try {
        await deleteTodo(id);
        setTodos((cur) => cur.filter((t) => t.id !== id));
        onChanged();
      } catch (err) {
        setError(message(err, "Failed to delete todo"));
      }
    },
    [onChanged]
  );

  const removeFuture = useCallback(
    async (todo: Todo) => {
      try {
        await deleteTodo(todo.id, { future: true });
        await load({ spinner: false });
        onChanged();
      } catch (err) {
        setError(message(err, "Failed to delete weekly tasks going forward"));
      }
    },
    [load, onChanged]
  );

  const setDraft = useCallback((id: number, value: number) => {
    setDrafts((prev) => ({ ...prev, [id]: value }));
  }, []);

  const clearDraft = (id: number) =>
    setDrafts((prev) => {
      const next = { ...prev };
      delete next[id];
      return next;
    });

  const submitScore = useCallback(
    async (todo: Todo, value: number) => {
      if (value === todo.score) {
        clearDraft(todo.id);
        return;
      }
      const base = getBaseTarget(todo.scoreMax);
      const completed = base > 0 ? value >= base : value > 0;
      try {
        const updated = await updateTodo(todo.id, { score: value, completed });
        setTodos((cur) => cur.map((t) => (t.id === updated.id ? updated : t)));
        clearDraft(todo.id);
        onChanged();
      } catch (err) {
        setError(message(err, "Failed to update score"));
      }
    },
    [onChanged]
  );

  return {
    todos, drafts, loading, refreshing, error,
    reload: load, refresh, add, toggle, remove, removeFuture, setDraft, submitScore
  };
}
