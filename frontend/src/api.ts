console.log(">>> API file loaded. URL =", process.env.EXPO_PUBLIC_API_URL);

/** Day tasks score one day; month and year tasks score a whole month or year, like a day. */
export type TaskPeriod = "day" | "month" | "year";

export type Todo = {
  id: number;
  title: string;
  completed: boolean;
  dueDate: string;
  score: number;
  scoreMax: number;
  weeklyGroup?: string;
  userId?: number;
  period?: TaskPeriod;
};

export type UpdateTodoPayload = {
  title?: string;
  completed?: boolean;
  dueDate?: string;
  score?: number;
  scoreMax?: number;
  weeklyGroup?: string | null;
};

export type DailyResultStats = {
  totalScore: number;
  totalMax: number;
  percent: number;
  delta: number;
};

/** A month or year scored like a day. Once settled, its delta lands on `settlesOn`. */
export type PeriodResult = {
  period: "month" | "year";
  start: string;
  settlesOn: string;
  totalScore: number;
  totalMax: number;
  percent: number;
  delta: number;
  settled: boolean;
};

export type StatsResponse = {
  dailyResults: Record<string, DailyResultStats>;
  /** Missing from servers that predate month and year goals. */
  periodResults?: PeriodResult[];
  overallScore: number;
};

export type AuthUser = {
  id: number;
  username: string;
};

const env =
  (globalThis as typeof globalThis & {
    process?: { env?: Record<string, string | undefined> };
  }).process?.env ?? {};

const rawApiUrl =
  env.EXPO_PUBLIC_API_URL && env.EXPO_PUBLIC_API_URL.trim().length > 0
    ? env.EXPO_PUBLIC_API_URL.trim()
    : __DEV__
    ? "http://localhost:8080"
    : "https://step-by-step-4pic.onrender.com";
export const API_URL = rawApiUrl.replace(/\/$/, "");

let currentUserId: number | null = null;

export const setAuthUser = (userId: number | null) => {
  currentUserId = userId;
};

/**
 * An error response; `status` is the HTTP status code. `fromApi` is false when the body was not
 * our API's JSON error, i.e. the answer came from the host's proxy rather than the server.
 */
export class ApiError extends Error {
  status: number;
  fromApi: boolean;

  constructor(message: string, status: number, fromApi = true) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.fromApi = fromApi;
  }
}

async function parseJSON<T>(response: Response): Promise<T> {
  if (!response.ok) {
    const errorBody: { error?: unknown } = await response.json().catch(() => ({}));
    if (typeof errorBody.error === "string") {
      throw new ApiError(errorBody.error, response.status);
    }
    throw new ApiError(`Request failed (HTTP ${response.status})`, response.status, false);
  }
  return response.json() as Promise<T>;
}

const withAuth = (headers: Record<string, string> = {}) => {
  const next = { ...headers };
  if (currentUserId !== null) {
    next["X-User-ID"] = String(currentUserId);
  }
  return next;
};

export async function fetchTodos(date: string, period: TaskPeriod = "day"): Promise<Todo[]> {
  const params = [date ? `date=${encodeURIComponent(date)}` : "", period !== "day" ? `period=${period}` : ""].filter(Boolean);
  const query = params.length ? `?${params.join("&")}` : "";
  const response = await fetch(`${API_URL}/todos${query}`, {
    headers: withAuth()
  });
  const data = await parseJSON<Todo[] | null>(response);
  return Array.isArray(data) ? data : [];
}

export async function createTodo(
  title: string,
  dueDate: string,
  score: number,
  scoreMax: number,
  weeklyGroup?: string,
  period: TaskPeriod = "day"
): Promise<Todo> {
  const response = await fetch(`${API_URL}/todos`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      ...withAuth()
    },
    body: JSON.stringify({ title, dueDate, score, scoreMax, weeklyGroup, period })
  });
  return parseJSON<Todo>(response);
}

export async function updateTodo(
  id: number,
  payload: UpdateTodoPayload
): Promise<Todo> {
  const response = await fetch(`${API_URL}/todos/${id}`, {
    method: "PUT",
    headers: {
      "Content-Type": "application/json",
      ...withAuth()
    },
    body: JSON.stringify(payload)
  });
  return parseJSON<Todo>(response);
}

export async function deleteTodo(id: number, options?: { future?: boolean }): Promise<void> {
  const query = options?.future ? "?future=true" : "";
  const response = await fetch(`${API_URL}/todos/${id}${query}`, {
    method: "DELETE",
    headers: withAuth()
  });
  if (!response.ok) {
    throw new Error("Failed to delete todo");
  }
}

export async function fetchStats(): Promise<StatsResponse> {
  const response = await fetch(`${API_URL}/stats`, {
    headers: withAuth()
  });
  return parseJSON<StatsResponse>(response);
}

export async function registerUser(
  username: string,
  password: string,
  confirmPassword?: string,
  signal?: AbortSignal
): Promise<AuthUser> {
  const response = await fetch(`${API_URL}/auth/register`, {
    method: "POST",
    signal,
    headers: {
      "Content-Type": "application/json"
    },
    body: JSON.stringify({ username, password, confirmPassword })
  });
  return parseJSON<AuthUser>(response);
}

export async function loginUser(
  username: string,
  password: string,
  signal?: AbortSignal
): Promise<AuthUser> {
  const response = await fetch(`${API_URL}/auth/login`, {
    method: "POST",
    signal,
    headers: {
      "Content-Type": "application/json"
    },
    body: JSON.stringify({ username, password })
  });
  return parseJSON<AuthUser>(response);
}
