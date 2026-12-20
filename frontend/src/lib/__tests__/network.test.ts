import { API_URL, ApiError, loginUser } from "../../api";
import { isServerUnavailable, wakeServer, withWakeRetry } from "../network";

const noSleep = () => Promise.resolve();

describe("isServerUnavailable", () => {
  it("treats fetch network failures and gateway errors as the server being unavailable", () => {
    expect(isServerUnavailable(new TypeError("NetworkError when attempting to fetch resource."))).toBe(true);
    expect(isServerUnavailable(new ApiError("Request failed", 502))).toBe(true);
    expect(isServerUnavailable(new ApiError("Request failed", 503))).toBe(true);
    expect(isServerUnavailable(new ApiError("Request failed", 504))).toBe(true);
  });

  it("treats error pages that did not come from our API (e.g. the host's proxy) as unavailable", () => {
    expect(isServerUnavailable(new ApiError("Request failed (HTTP 521)", 521, false))).toBe(true);
    expect(isServerUnavailable(new ApiError("Request failed (HTTP 404)", 404, false))).toBe(true);
    expect(isServerUnavailable(new ApiError("Request failed (HTTP 429)", 429, false))).toBe(true);
  });

  it("does not treat real answers from the server as unavailable", () => {
    expect(isServerUnavailable(new ApiError("invalid username or password", 401))).toBe(false);
    expect(isServerUnavailable(new ApiError("bad request", 400))).toBe(false);
    expect(isServerUnavailable(new Error("boom"))).toBe(false);
  });
});

describe("withWakeRetry", () => {
  it("retries while the server is waking and returns the first success", async () => {
    const fn = jest
      .fn()
      .mockRejectedValueOnce(new TypeError("Failed to fetch"))
      .mockRejectedValueOnce(new ApiError("Request failed", 503))
      .mockResolvedValueOnce("ok");
    const onWaiting = jest.fn();
    await expect(withWakeRetry(fn, { onWaiting, sleep: noSleep })).resolves.toBe("ok");
    expect(fn).toHaveBeenCalledTimes(3);
    expect(onWaiting).toHaveBeenCalledTimes(2);
  });

  it("does not retry errors the server actually returned", async () => {
    const fn = jest.fn().mockRejectedValue(new ApiError("invalid username or password", 401));
    await expect(withWakeRetry(fn, { sleep: noSleep })).rejects.toThrow("invalid username or password");
    expect(fn).toHaveBeenCalledTimes(1);
  });

  it("abandons an attempt that hangs past the timeout, aborts it and retries", async () => {
    const signals: AbortSignal[] = [];
    const fn = jest
      .fn()
      .mockImplementationOnce((signal: AbortSignal) => {
        signals.push(signal);
        return new Promise(() => {}); // stuck request: never settles
      })
      .mockImplementationOnce(() => Promise.resolve("ok"));
    await expect(withWakeRetry(fn, { attemptTimeoutMs: 5, sleep: noSleep })).resolves.toBe("ok");
    expect(fn).toHaveBeenCalledTimes(2);
    expect(signals[0].aborted).toBe(true);
  });

  it("treats a timed-out attempt as the server being unavailable", async () => {
    const fn = jest.fn(() => new Promise(() => {}));
    let caught: unknown;
    await withWakeRetry(fn, { attempts: 2, attemptTimeoutMs: 5, sleep: noSleep }).catch((e) => (caught = e));
    expect(fn).toHaveBeenCalledTimes(2);
    expect(isServerUnavailable(caught)).toBe(true);
  });

  it("gives up after the given number of attempts and rethrows the last error", async () => {
    const fn = jest.fn().mockRejectedValue(new TypeError("Failed to fetch"));
    const sleep = jest.fn(noSleep);
    await expect(withWakeRetry(fn, { attempts: 4, delayMs: 7, sleep })).rejects.toBeInstanceOf(TypeError);
    expect(fn).toHaveBeenCalledTimes(4);
    expect(sleep).toHaveBeenCalledTimes(3);
    expect(sleep).toHaveBeenCalledWith(7);
  });
});

describe("wakeServer", () => {
  it("pings the read-only stats endpoint and never throws", async () => {
    const fetchImpl = jest.fn().mockRejectedValue(new TypeError("offline"));
    await expect(wakeServer(fetchImpl)).resolves.toBeUndefined();
    expect(fetchImpl).toHaveBeenCalledWith(`${API_URL}/stats`);
  });
});

describe("API error responses", () => {
  const originalFetch = global.fetch;
  afterEach(() => {
    global.fetch = originalFetch;
  });

  const respond = (status: number, body: string, contentType: string) => {
    global.fetch = jest.fn().mockResolvedValue(
      new Response(body, { status, headers: { "Content-Type": contentType } })
    ) as unknown as typeof fetch;
  };

  it("keeps the API's own error message and marks it as coming from the API", async () => {
    respond(401, JSON.stringify({ error: "invalid username or password" }), "application/json");
    const err = await loginUser("a", "b").catch((e) => e);
    expect(err).toBeInstanceOf(ApiError);
    expect(err.message).toBe("invalid username or password");
    expect(err.fromApi).toBe(true);
    expect(isServerUnavailable(err)).toBe(false);
  });

  it("marks a non-JSON error page as not from the API and names the status", async () => {
    respond(521, "<html>Web server is down</html>", "text/html");
    const err = await loginUser("a", "b").catch((e) => e);
    expect(err).toBeInstanceOf(ApiError);
    expect(err.message).toBe("Request failed (HTTP 521)");
    expect(err.fromApi).toBe(false);
    expect(isServerUnavailable(err)).toBe(true);
  });
});
