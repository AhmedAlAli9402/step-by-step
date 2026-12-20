import { API_URL, ApiError } from "../api";

// The API runs on a host that sleeps when idle; waking it has been measured at 60–90+ seconds.
// While it wakes, a request can also get stuck on the host's proxy and never be answered, even
// after the server is up, so each attempt is time-boxed and retried on a fresh request.

export const WAKING_MESSAGE = "Waking up the server… this can take a minute or two.";
export const UNREACHABLE_MESSAGE =
  "Couldn't reach the server. It may still be starting up — try again in a minute.";

/** Gateway errors the host returns while the server is starting. */
const WAKING_STATUSES = [502, 503, 504];

/** Thrown when an attempt got no answer within its time limit. */
export class ServerTimeoutError extends Error {
  constructor() {
    super("The server took too long to answer");
    this.name = "ServerTimeoutError";
  }
}

/**
 * True when the request never got a real answer from our server: fetch itself failed (shown in
 * browsers as "NetworkError…" / "Failed to fetch"), the attempt timed out, the host answered with
 * a gateway error, or the error page came from the host's proxy (e.g. Cloudflare 52x) instead of
 * the API.
 */
export const isServerUnavailable = (err: unknown) =>
  err instanceof TypeError ||
  err instanceof ServerTimeoutError ||
  (err instanceof ApiError && (!err.fromApi || WAKING_STATUSES.includes(err.status)));

type RetryOptions = {
  attempts?: number;
  delayMs?: number;
  /** Abandon (and abort) an attempt that has not settled after this long, then retry. */
  attemptTimeoutMs?: number;
  /** Called before each retry, e.g. to tell the user the server is waking up. */
  onWaiting?: () => void;
  sleep?: (ms: number) => Promise<void>;
};

const defaultSleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

/** Runs `fn` once, rejecting with ServerTimeoutError (and aborting `fn`) if it takes too long. */
function withTimeout<T>(fn: (signal: AbortSignal) => Promise<T>, timeoutMs: number): Promise<T> {
  const controller = new AbortController();
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => {
      controller.abort();
      reject(new ServerTimeoutError());
    }, timeoutMs);
  });
  return Promise.race([fn(controller.signal), timeout]).finally(() => clearTimeout(timer));
}

/** Runs `fn`, retrying while the server is unavailable. Real API errors are thrown at once. */
export async function withWakeRetry<T>(
  fn: (signal: AbortSignal) => Promise<T>,
  // ~3 minutes in total: comfortably longer than a cold start.
  {
    attempts = 12,
    delayMs = 2000,
    attemptTimeoutMs = 15000,
    onWaiting,
    sleep = defaultSleep,
  }: RetryOptions = {}
): Promise<T> {
  for (let attempt = 1; ; attempt++) {
    try {
      return await withTimeout(fn, attemptTimeoutMs);
    } catch (err) {
      if (!isServerUnavailable(err) || attempt >= attempts) {
        throw err;
      }
      onWaiting?.();
      await sleep(delayMs);
    }
  }
}

/** Fire-and-forget request to a read-only endpoint so a sleeping server starts waking up. */
export function wakeServer(fetchImpl: typeof fetch = fetch): Promise<void> {
  return fetchImpl(`${API_URL}/stats`).then(
    () => undefined,
    () => undefined
  );
}
