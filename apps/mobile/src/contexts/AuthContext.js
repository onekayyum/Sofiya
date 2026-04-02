import React from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { api } from '../services/api';

const Ctx = React.createContext(null);

export function AuthProvider({ children }) {
  const [token, setToken] = React.useState(null);
  const [loading, setLoading] = React.useState(true);

  React.useEffect(() => {
    AsyncStorage.getItem('token').then((t) => { setToken(t); setLoading(false); });
  }, []);

  const login = async (username, password, signup = false) => {
    const data = signup ? await api.signup(username, password) : await api.login(username, password);
    await AsyncStorage.setItem('token', data.token);
    setToken(data.token);
  };

  const logout = async () => {
    await AsyncStorage.removeItem('token');
    setToken(null);
  };

  if (loading) return null;
  return <Ctx.Provider value={{ token, login, logout }}>{children}</Ctx.Provider>;
}

export const useAuth = () => React.useContext(Ctx);
