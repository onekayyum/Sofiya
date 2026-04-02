import React from 'react';
import { View, Text, FlatList, Pressable, Linking, StyleSheet } from 'react-native';
import { queryOne, queryAll, getCustomerBalance } from '../db/sqlite';

export default function CustomerProfileScreen({ route }) {
  const { customerId } = route.params;
  const [customer, setCustomer] = React.useState(null);
  const [txs, setTxs] = React.useState([]);
  const [balance, setBalance] = React.useState(0);

  React.useEffect(() => {
    (async () => {
      const c = await queryOne('SELECT * FROM customers WHERE id=?', [customerId]);
      const t = await queryAll('SELECT * FROM transactions WHERE customer_id=? ORDER BY created_at DESC', [customerId]);
      setCustomer(c); setTxs(t); setBalance(await getCustomerBalance(customerId));
    })();
  }, [customerId]);

  const whatsapp = async () => {
    const lines = txs.slice(0, 5).map((t) => `${t.type}: ₹${t.total_amount}`).join('%0A');
    const msg = encodeURIComponent(`Udhaar Shop\nCustomer: ${customer.name}\nTransactions:\n${decodeURIComponent(lines)}\nTotal Balance: ₹${balance}\nDate: ${new Date().toLocaleDateString()}`);
    const url = `https://wa.me/${customer.mobile}?text=${msg}`;
    Linking.openURL(url);
  };

  if (!customer) return null;
  return (
    <View style={styles.container}>
      <Text style={styles.name}>{customer.name}</Text>
      <Text>Mobile: {customer.mobile}</Text>
      <Text style={styles.balance}>Balance: ₹{balance.toFixed(2)}</Text>
      <Pressable style={styles.btn} onPress={whatsapp}><Text style={styles.btnText}>Send WhatsApp Summary</Text></Pressable>
      <FlatList data={txs} keyExtractor={(i) => i.id} renderItem={({ item }) => <Text>{item.type.toUpperCase()} ₹{item.total_amount} on {new Date(item.created_at).toLocaleString()}</Text>} />
    </View>
  );
}

const styles = StyleSheet.create({ container: { flex: 1, padding: 12, backgroundColor: 'white', gap: 8 }, name: { fontSize: 22, fontWeight: '700' }, balance: { fontSize: 20, fontWeight: '700', color: '#c92a2a' }, btn: { backgroundColor: '#25D366', padding: 12, borderRadius: 10 }, btnText: { color: 'white', fontWeight: '700', textAlign: 'center' } });
