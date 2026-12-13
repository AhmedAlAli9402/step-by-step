import { useCallback, useEffect, useState } from "react";
import { AuthUser, loginUser, registerUser, setAuthUser } from "../api";
import { isServerUnavailable, UNREACHABLE_MESSAGE, WAKING_MESSAGE, withWakeRetry } from "../lib/network";

/** Show the "waking up" notice if a request is still pending after this long. */
const SLOW_REQUEST_MS = 3000;

export type AuthMode = "login" | "register";

export function useAuth() {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [visible, setVisible] = useState(true);
  const [mode, setModeState] = useState<AuthMode>("login");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // Informational status shown while waiting on a sleeping server (not an error).
  const [notice, setNotice] = useState<string | null>(null);
  // Increments on every login / guest / logout so data hooks reload.
  const [sessionKey, setSessionKey] = useState(0);

  useEffect(() => {
    setAuthUser(null);
  }, []);

  const setMode = useCallback((next: AuthMode) => {
    setModeState(next);
    setError(null);
  }, []);

  const submit = useCallback(
    async (username: string, password: string, confirm: string) => {
      if (submitting) return;
      if (!username.trim() || !password.trim()) {
        setError("Username and password are required.");
        return;
      }
      if (mode === "register" && password !== confirm) {
        setError("Passwords do not match.");
        return;
      }
      const slowTimer = setTimeout(() => setNotice(WAKING_MESSAGE), SLOW_REQUEST_MS);
      try {
        setError(null);
        setSubmitting(true);
        const next = await withWakeRetry(
          (signal) =>
            mode === "register"
              ? registerUser(username.trim(), password, confirm, signal)
              : loginUser(username.trim(), password, signal),
          { onWaiting: () => setNotice(WAKING_MESSAGE) }
        );
        setUser(next);
        setAuthUser(next.id);
        setVisible(false);
        setSessionKey((k) => k + 1);
      } catch (err) {
        setError(
          isServerUnavailable(err)
            ? UNREACHABLE_MESSAGE
            : err instanceof Error
            ? err.message
            : "Authentication failed"
        );
      } finally {
        clearTimeout(slowTimer);
        setNotice(null);
        setSubmitting(false);
      }
    },
    [mode, submitting]
  );

  const continueAsGuest = useCallback(() => {
    setUser(null);
    setAuthUser(null);
    setVisible(false);
    setError(null);
    setSessionKey((k) => k + 1);
  }, []);

  const logout = useCallback(() => {
    setUser(null);
    setAuthUser(null);
    setVisible(true);
    setSessionKey((k) => k + 1);
  }, []);

  const open = useCallback(() => {
    setError(null);
    setVisible(true);
  }, []);

  return {
    user,
    visible,
    mode,
    setMode,
    submitting,
    error,
    notice,
    submit,
    continueAsGuest,
    logout,
    open,
    sessionKey,
    ready: sessionKey > 0 && !visible
  };
}
