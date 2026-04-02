import React from 'react';
import { View, Text, FlatList, Pressable, Linking, StyleSheet } from 'react-native';
import { queryOne, queryAll, getCustomerBalance } from '../db/sqlite';

const PAGE_SIZE = 20;

export default function CustomerProfileScreen({ route }) {
  const { customerId } = route.params;
  const [customer, setCustomer] = React.useState(null);
  const [txs, setTxs] = React.useState([]);
  const [balance, setBalance] = React.useState(0);
  const [page, setPage] = React.useState(0);

  React.useEffect(() => {
    (async () => {
      const c = await queryOne('SELECT * FROM customers WHERE id=?', [customerId]);
      const t = await queryAll('SELECT * FROM transactions WHERE customer_id=? ORDER BY created_at DESC LIMIT ? OFFSET ?', [customerId, PAGE_SIZE, page * PAGE_SIZE]);
      setCustomer(c); setTxs(t); setBalance(await getCustomerBalance(customerId));
    })();
  }, [customerId, page]);

  const whatsapp = async () => {
    const lines = txs.slice(0, 5).map((t) => `${t.type}: ₹${t.total_amount}`).join('\n');
    const msg = encodeURIComponent(`Udhaar Shop\nCustomer: ${customer.name}\nTransactions:\n${lines}\nTotal Balance: ₹${balance}\nDate: ${new Date().toLocaleDateString()}`);
    Linking.openURL(`https://wa.me/${customer.mobile}?text=${msg}`);
  };

  if (!customer) return null;
  const settleLabel = balance <= 0 ? 'Fully Settled' : 'Partially Paid';
  return (
    <View style={styles.container}>
      <Text style={styles.name}>{customer.name}</Text>
      <Text>Mobile: {customer.mobile}</Text>
      <Text style={styles.balance}>Balance: ₹{balance.toFixed(2)} ({settleLabel})</Text>
      <Pressable style={styles.btn} onPress={whatsapp}><Text style={styles.btnText}>Send WhatsApp Summary</Text></Pressable>
      <FlatList data={txs} keyExtractor={(i) => i.id} renderItem={({ item }) => (
        <View style={styles.txRow}><Text>{item.type.toUpperCase()} ₹{item.total_amount} on {new Date(item.created_at).toLocaleString()}</Text><Text>{item.note || ''}</Text>{item.type === 'payment' && <Text style={{ color: balance <= 0 ? '#2b8a3e' : '#e67700', fontWeight: '700' }}>{settleLabel}</Text>}</View>
      )} />
      <View style={styles.pagination}><Pressable style={styles.pageBtn} disabled={page === 0} onPress={() => setPage((p) => Math.max(0, p - 1))}><Text>Prev</Text></Pressable><Text>Page {page + 1}</Text><Pressable style={styles.pageBtn} onPress={() => setPage((p) => p + 1)}><Text>Next</Text></Pressable></View>
    </View>
  );
}

const styles = StyleSheet.create({ container: { flex: 1, padding: 12, backgroundColor: 'white', gap: 8 }, name: { fontSize: 22, fontWeight: '700' }, balance: { fontSize: 20, fontWeight: '700', color: '#c92a2a' }, btn: { backgroundColor: '#25D366', padding: 12, borderRadius: 10 }, btnText: { color: 'white', fontWeight: '700', textAlign: 'center' }, txRow: { backgroundColor: '#f8f9fa', padding: 8, borderRadius: 8, marginBottom: 6 }, pagination: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }, pageBtn: { backgroundColor: '#f1f3f5', padding: 10, borderRadius: 8 } });
