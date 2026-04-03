import React from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';

const defaults = { theme: 'light', language: 'en', currency: 'INR' };
const Ctx = React.createContext({ ...defaults, setSettings: () => {} });

export function SettingsProvider({ children }) {
  const [settings, setSettings] = React.useState(defaults);
  React.useEffect(() => {
    AsyncStorage.getItem('settings').then((s) => s && setSettings(JSON.parse(s)));
  }, []);

  const update = async (next) => {
    const merged = { ...settings, ...next };
    setSettings(merged);
    await AsyncStorage.setItem('settings', JSON.stringify(merged));
  };

  return <Ctx.Provider value={{ ...settings, setSettings: update }}>{children}</Ctx.Provider>;
}

export const useSettings = () => React.useContext(Ctx);
