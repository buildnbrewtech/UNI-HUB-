import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { api } from '../lib/apiClient.js';
import { tokenStorage } from '../lib/storage.js';

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(Boolean(tokenStorage.get()));

  // Restore the session on page load.
  useEffect(() => {
    if (!tokenStorage.get()) return;
    api
      .get('/auth/me')
      .then((data) => setUser(data.user))
      .catch(() => tokenStorage.clear())
      .finally(() => setLoading(false));
  }, []);

  const handleAuth = useCallback(({ user: u, token }) => {
    tokenStorage.set(token);
    setUser(u);
    return u;
  }, []);

  const login = useCallback(
    async (credentials) => handleAuth(await api.post('/auth/login', credentials)),
    [handleAuth],
  );

  const register = useCallback(
    async (input) => handleAuth(await api.post('/auth/register', input)),
    [handleAuth],
  );

  const logout = useCallback(() => {
    tokenStorage.clear();
    setUser(null);
  }, []);

  const hasRole = useCallback(
    (...roles) => Boolean(user?.roles?.some((r) => roles.includes(r))),
    [user],
  );

  const value = useMemo(
    () => ({ user, loading, login, register, logout, hasRole }),
    [user, loading, login, register, logout, hasRole],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

// eslint-disable-next-line react-refresh/only-export-components
export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside <AuthProvider>');
  return ctx;
}
