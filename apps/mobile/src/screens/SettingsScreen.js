import React from 'react';
import { View, Text, Pressable, Alert, StyleSheet } from 'react-native';
import * as FileSystem from 'expo-file-system';
import * as Sharing from 'expo-sharing';
import * as DocumentPicker from 'expo-document-picker';
import { useSettings } from '../contexts/SettingsContext';
import { useAuth } from '../contexts/AuthContext';
import { getPendingData, markSynced, upsertRows, getMeta, setMeta, exportAllData, restoreAllData } from '../db/sqlite';
import { api } from '../services/api';

export default function SettingsScreen() {
  const { theme, language, currency, setSettings } = useSettings();
  const { logout } = useAuth();

  const sync = async () => {
    try {
      const pending = await getPendingData();
      await api.pushSync(pending);
      await markSynced('customers', pending.customers.map((x) => x.id));
      await markSynced('products', pending.products.map((x) => x.id));
      await markSynced('transactions', pending.transactions.map((x) => x.id));
      const since = (await getMeta('last_sync')) || '1970-01-01T00:00:00.000Z';
      const pull = await api.pullSync(since);
      await upsertRows('customers', pull.customers);
      await upsertRows('products', pull.products);
      await upsertRows('transactions', pull.transactions);
      await upsertRows('transaction_items', pull.transaction_items);
      await setMeta('last_sync', pull.server_time);
      Alert.alert('Synced', 'Manual sync completed');
    } catch (e) { Alert.alert('Sync failed', e.message); }
  };

  const backupData = async () => {
    try {
      const payload = await exportAllData();
      const path = `${FileSystem.cacheDirectory}udhaar-backup-${Date.now()}.json`;
      await FileSystem.writeAsStringAsync(path, JSON.stringify(payload));
      if (await Sharing.isAvailableAsync()) {
        await Sharing.shareAsync(path, { mimeType: 'application/json' });
      }
      Alert.alert('Backup complete', 'Data exported successfully');
    } catch (e) { Alert.alert('Backup failed', e.message); }
  };

  const restoreData = async () => {
    try {
      const doc = await DocumentPicker.getDocumentAsync({ type: 'application/json', copyToCacheDirectory: true });
      if (doc.canceled) return;
      const content = await FileSystem.readAsStringAsync(doc.assets[0].uri);
      const parsed = JSON.parse(content);
      await restoreAllData(parsed);
      Alert.alert('Restore complete', 'Backup restored without duplicates');
    } catch (e) { Alert.alert('Restore failed', e.message); }
  };

  return (
    <View style={styles.container}>
      <Text style={styles.head}>Settings</Text>
      <Pressable style={styles.btn} onPress={() => setSettings({ theme: theme === 'dark' ? 'light' : 'dark' })}><Text>Theme: {theme}</Text></Pressable>
      <Pressable style={styles.btn} onPress={() => setSettings({ language: language === 'en' ? 'hi' : 'en' })}><Text>Language: {language}</Text></Pressable>
      <Pressable style={styles.btn} onPress={() => setSettings({ currency: currency === 'INR' ? 'USD' : 'INR' })}><Text>Currency: {currency}</Text></Pressable>
      <Pressable style={styles.sync} onPress={sync}><Text style={styles.white}>Manual Sync</Text></Pressable>
      <Pressable style={styles.sync} onPress={backupData}><Text style={styles.white}>Backup Data</Text></Pressable>
      <Pressable style={styles.sync} onPress={restoreData}><Text style={styles.white}>Restore Data</Text></Pressable>
      <Pressable style={styles.logout} onPress={logout}><Text style={styles.white}>Logout</Text></Pressable>
    </View>
  );
}

const styles = StyleSheet.create({ container: { flex: 1, padding: 12, backgroundColor: '#f4f6ff', gap: 8 }, head: { fontSize: 24, fontWeight: '700' }, btn: { backgroundColor: 'white', padding: 12, borderRadius: 10 }, sync: { backgroundColor: '#2b8a3e', padding: 12, borderRadius: 10, alignItems: 'center' }, logout: { backgroundColor: '#c92a2a', padding: 12, borderRadius: 10, alignItems: 'center' }, white: { color: 'white', fontWeight: '700' } });
