import React from 'react';
import { View, TextInput, Pressable, Text, FlatList, Alert, StyleSheet } from 'react-native';
import * as ImagePicker from 'expo-image-picker';
import { createCustomer, queryAll, run } from '../db/sqlite';

const PAGE_SIZE = 20;

export default function CustomersScreen({ navigation }) {
  const [search, setSearch] = React.useState('');
  const [rows, setRows] = React.useState([]);
  const [page, setPage] = React.useState(0);

  const load = React.useCallback(async () => {
    const term = `%${search}%`;
    setRows(await queryAll('SELECT * FROM customers WHERE name LIKE ? OR mobile LIKE ? OR unique_id LIKE ? OR CAST(index_number AS TEXT) LIKE ? ORDER BY updated_at DESC LIMIT ? OFFSET ?', [term, term, term, term, PAGE_SIZE, page * PAGE_SIZE]));
  }, [search, page]);

  React.useEffect(() => { load(); }, [load]);

  const add = async () => {
    const r = await ImagePicker.launchImageLibraryAsync({ base64: false, quality: 0.5 });
    try {
      await createCustomer({ name: `Customer ${Date.now() % 1000}`, mobile: `${9000000000 + Math.floor(Math.random() * 999999)}`, unique_id: `${Math.floor(1000000000 + Math.random() * 9000000000)}`, photo: r.assets?.[0]?.uri || null });
      await load();
    } catch (e) { Alert.alert('Error', e.message); }
  };

  const del = async (id) => { await run('DELETE FROM customers WHERE id=?', [id]); load(); };

  return (
    <View style={styles.container}>
      <View style={{ flexDirection: 'row', gap: 8 }}>
        <TextInput style={styles.search} value={search} onChangeText={(v) => { setSearch(v); setPage(0); }} placeholder="Search customers" />
        <Pressable style={styles.btn} onPress={add}><Text style={styles.btnText}>Add</Text></Pressable>
      </View>
      <FlatList data={rows} keyExtractor={(i) => i.id} renderItem={({ item }) => (
        <Pressable style={styles.card} onPress={() => navigation.navigate('CustomerProfile', { customerId: item.id })}>
          <Text style={styles.title}>{item.name}</Text>
          <Text>{item.mobile} | {item.unique_id}</Text>
          <Pressable onPress={() => del(item.id)}><Text style={{ color: 'red' }}>Delete</Text></Pressable>
        </Pressable>
      )} />
      <View style={styles.pagination}><Pressable style={styles.pageBtn} disabled={page === 0} onPress={() => setPage((p) => Math.max(0, p - 1))}><Text>Prev</Text></Pressable><Text>Page {page + 1}</Text><Pressable style={styles.pageBtn} onPress={() => setPage((p) => p + 1)}><Text>Next</Text></Pressable></View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, padding: 12, backgroundColor: '#f4f6ff' },
  search: { flex: 1, backgroundColor: 'white', borderRadius: 10, padding: 12 },
  btn: { backgroundColor: '#5f3dc4', borderRadius: 10, justifyContent: 'center', paddingHorizontal: 14 },
  btnText: { color: 'white', fontWeight: '700' },
  card: { backgroundColor: 'white', borderRadius: 12, padding: 12, marginTop: 8, gap: 4 }, title: { fontWeight: '700' },
  pagination: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }, pageBtn: { backgroundColor: 'white', padding: 10, borderRadius: 8 }
});
