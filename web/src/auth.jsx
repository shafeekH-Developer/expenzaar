import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import { api } from "./api.js";

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);

  // On first load, ask the server whether the login cookie is still valid.
  useEffect(() => {
    let active = true;
    api("/auth/me")
      .then((data) => active && setUser(data.user))
      .catch(() => {})
      .finally(() => active && setLoading(false));
    return () => {
      active = false;
    };
  }, []);

  const login = useCallback(async (email, password) => {
    const data = await api("/auth/login", { method: "POST", body: { email, password } });
    setUser(data.user);
  }, []);

  const register = useCallback(async (name, email, password) => {
    // The account is not logged in yet: a code was emailed and must be entered first.
    return api("/auth/register", { method: "POST", body: { name, email, password } });
  }, []);

  const verifyEmail = useCallback(async (email, code) => {
    const data = await api("/auth/verify-email", { method: "POST", body: { email, code } });
    setUser(data.user);
  }, []);

  const logout = useCallback(async () => {
    try {
      await api("/auth/logout", { method: "POST" });
    } catch {
      // even if the call fails, forget the user on this device
    }
    setUser(null);
  }, []);

  const value = useMemo(
    () => ({ user, loading, login, register, verifyEmail, logout, updateUser: setUser }),
    [user, loading, login, register, verifyEmail, logout]
  );
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  return useContext(AuthContext);
}