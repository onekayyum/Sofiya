import React from 'react';
import { View, TextInput, Pressable, Text, FlatList, Alert, StyleSheet } from 'react-native';
import { queryAll, saveProduct, run } from '../db/sqlite';

const PAGE_SIZE = 20;

export default function ProductsScreen() {
  const [search, setSearch] = React.useState('');
  const [rows, setRows] = React.useState([]);
  const [csv, setCsv] = React.useState('name,barcode,price');
  const [page, setPage] = React.useState(0);

  const load = React.useCallback(async () => {
    const term = `%${search}%`;
    setRows(await queryAll('SELECT * FROM products WHERE name LIKE ? OR barcode LIKE ? ORDER BY updated_at DESC LIMIT ? OFFSET ?', [term, term, PAGE_SIZE, page * PAGE_SIZE]));
  }, [search, page]);
  React.useEffect(() => { load(); }, [load]);

  const add = async () => {
    try { await saveProduct({ name: `Product ${Date.now() % 999}`, barcode: `${Date.now()}`, price: 10 }); load(); }
    catch (e) { Alert.alert('Error', e.message); }
  };

  const importCsv = async () => {
    const lines = csv.split('\n').slice(1).filter(Boolean);
    for (const line of lines) {
      const [name, barcode, price] = line.split(',').map((s) => s.trim());
      if (!name || !barcode || Number.isNaN(Number(price))) continue;
      try { await saveProduct({ name, barcode, price: Number(price) }); } catch {}
    }
    load();
    Alert.alert('Done', 'CSV imported');
  };

  return (
    <View style={styles.container}>
      <View style={{ flexDirection: 'row', gap: 8 }}>
        <TextInput style={styles.search} placeholder="Search by name/barcode" value={search} onChangeText={(v) => { setSearch(v); setPage(0); }} />
        <Pressable style={styles.btn} onPress={add}><Text style={styles.txt}>Add</Text></Pressable>
      </View>
      <TextInput style={styles.csv} value={csv} onChangeText={setCsv} multiline />
      <Pressable style={styles.btn} onPress={importCsv}><Text style={styles.txt}>Import CSV</Text></Pressable>
      <FlatList data={rows} keyExtractor={(i) => i.id} renderItem={({ item }) => (
        <View style={styles.card}><Text>{item.name} • {item.barcode} • ₹{item.price}</Text><Pressable onPress={async () => { await run('DELETE FROM products WHERE id=?', [item.id]); load(); }}><Text style={{ color: 'red' }}>Delete</Text></Pressable></View>
      )} />
      <View style={styles.pagination}><Pressable style={styles.pageBtn} disabled={page === 0} onPress={() => setPage((p) => Math.max(0, p - 1))}><Text>Prev</Text></Pressable><Text>Page {page + 1}</Text><Pressable style={styles.pageBtn} onPress={() => setPage((p) => p + 1)}><Text>Next</Text></Pressable></View>
    </View>
  );
}

const styles = StyleSheet.create({ container: { flex: 1, padding: 12, backgroundColor: '#f4f6ff', gap: 8 }, search: { flex: 1, backgroundColor: 'white', borderRadius: 10, padding: 12 }, btn: { backgroundColor: '#5f3dc4', padding: 12, borderRadius: 10, alignItems: 'center' }, txt: { color: 'white', fontWeight: '700' }, csv: { backgroundColor: 'white', borderRadius: 10, minHeight: 100, padding: 10 }, card: { backgroundColor: 'white', borderRadius: 10, padding: 10, marginBottom: 6, flexDirection: 'row', justifyContent: 'space-between' }, pagination: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }, pageBtn: { backgroundColor: 'white', padding: 10, borderRadius: 8 } });
