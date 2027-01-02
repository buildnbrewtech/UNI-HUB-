import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { api, clearCsrfToken } from '../lib/apiClient.js';

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);

  // Restore session from httpOnly cookie on page load.
  useEffect(() => {
    api
      .get('/auth/me')
      .then((data) => setUser(data.user))
      .catch(() => setUser(null))
      .finally(() => setLoading(false));
  }, []);

  const sendOtp = useCallback((payload) => api.post('/auth/otp/send', payload), []);
  const verifyOtp = useCallback((payload) => api.post('/auth/otp/verify', payload), []);

  const login = useCallback(async (credentials) => {
    const data = await api.post('/auth/login', credentials);
    setUser(data.user);
    return data.user;
  }, []);

  const register = useCallback(async (input) => {
    const data = await api.post('/auth/register', input);
    setUser(data.user);
    return data.user;
  }, []);

  const resetPassword = useCallback(
    (payload) => api.post('/auth/password/reset', payload),
    [],
  );

  const updateProfile = useCallback(async (input) => {
    const data = await api.patch('/users/me', input);
    setUser(data.user);
    return data.user;
  }, []);

  const updatePreferences = useCallback(async (input) => {
    const data = await api.patch('/users/me/preferences', input);
    setUser(data.user);
    return data.user;
  }, []);

  const refreshUser = useCallback(async () => {
    const data = await api.get('/auth/me');
    setUser(data.user);
    return data.user;
  }, []);

  const logout = useCallback(async () => {
    try {
      await api.post('/auth/logout', {});
    } finally {
      clearCsrfToken();
      setUser(null);
    }
  }, []);

  const hasRole = useCallback(
    (...roles) => Boolean(user?.roles?.some((r) => roles.includes(r))),
    [user],
  );

  const value = useMemo(
    () => ({
      user,
      loading,
      sendOtp,
      verifyOtp,
      login,
      register,
      resetPassword,
      updateProfile,
      updatePreferences,
      refreshUser,
      logout,
      hasRole,
    }),
    [
      user,
      loading,
      sendOtp,
      verifyOtp,
      login,
      register,
      resetPassword,
      updateProfile,
      updatePreferences,
      refreshUser,
      logout,
      hasRole,
    ],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

// eslint-disable-next-line react-refresh/only-export-components
export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside <AuthProvider>');
  return ctx;
}
