import { useCallback, useEffect, useState } from "react";
import { AuthUser, loginUser, registerUser, setAuthUser } from "../api";

export type AuthMode = "login" | "register";

export function useAuth() {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [visible, setVisible] = useState(true);
  const [mode, setModeState] = useState<AuthMode>("login");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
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
      try {
        setError(null);
        setSubmitting(true);
        const next =
          mode === "register"
            ? await registerUser(username.trim(), password, confirm)
            : await loginUser(username.trim(), password);
        setUser(next);
        setAuthUser(next.id);
        setVisible(false);
        setSessionKey((k) => k + 1);
      } catch (err) {
        setError(err instanceof Error ? err.message : "Authentication failed");
      } finally {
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
    submit,
    continueAsGuest,
    logout,
    open,
    sessionKey,
    ready: sessionKey > 0 && !visible
  };
}
