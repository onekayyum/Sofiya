import React from 'react';
import { View, Text, TextInput, Pressable, FlatList, Modal, Alert, StyleSheet } from 'react-native';
import { BarCodeScanner } from 'expo-barcode-scanner';
import { queryAll, queryOne, saveCredit, savePayment, saveProduct, createCustomer, getCustomerBalance } from '../db/sqlite';

export default function HomeScreen({ navigation }) {
  const [search, setSearch] = React.useState('');
  const [customers, setCustomers] = React.useState([]);
  const [selectedCustomer, setSelectedCustomer] = React.useState(null);
  const [batch, setBatch] = React.useState([]);
  const [scanMode, setScanMode] = React.useState(null);
  const [paymentAmount, setPaymentAmount] = React.useState('');
  const [unknownBarcode, setUnknownBarcode] = React.useState(null);
  const [lastScan, setLastScan] = React.useState({ barcode: '', at: 0 });

  const load = React.useCallback(async () => {
    const term = `%${search}%`;
    const rows = await queryAll('SELECT * FROM customers WHERE name LIKE ? OR mobile LIKE ? OR unique_id LIKE ? OR CAST(index_number AS TEXT) LIKE ? ORDER BY updated_at DESC LIMIT 100', [term, term, term, term]);
    setCustomers(rows);
  }, [search]);

  React.useEffect(() => { load(); }, [load]);

  const handleScan = async ({ data }) => {
    const now = Date.now();
    if (data === lastScan.barcode && now - lastScan.at < 2000) return;
    setLastScan({ barcode: data, at: now });
    setTimeout(() => setLastScan({ barcode: '', at: 0 }), 2100);

    if (scanMode === 'customer') {
      const customer = await queryOne('SELECT * FROM customers WHERE unique_id = ?', [data]);
      if (!customer) return Alert.alert('Invalid barcode', 'Customer not found');
      setSelectedCustomer(customer);
      setScanMode(null);
      return navigation.navigate('Customers', { screen: 'CustomerProfile', params: { customerId: customer.id } });
    }

    const product = await queryOne('SELECT * FROM products WHERE barcode = ?', [data]);
    if (!product) {
      setUnknownBarcode(data);
      Alert.alert('Unknown product', 'Add Product to continue.');
      return;
    }
    addProductToBatch(product);
  };

  const addProductToBatch = (product) => {
    setBatch((prev) => {
      const i = prev.findIndex((b) => b.product_id === product.id);
      if (i >= 0) {
        const clone = [...prev];
        clone[i] = { ...clone[i], quantity: clone[i].quantity + 1 };
        return clone;
      }
      return [...prev, { product_id: product.id, name: product.name, quantity: 1, price: product.price }];
    });
  };

  const finalizeCredit = async () => {
    if (!selectedCustomer || batch.length === 0) return Alert.alert('Missing data', 'Select customer and scan products');
    await saveCredit(selectedCustomer.id, batch);
    Alert.alert('Success', 'Credit added');
    setBatch([]);
  };

  const pay = async () => {
    const amount = Number(paymentAmount);
    if (!selectedCustomer || !amount) return Alert.alert('Missing data', 'Select customer and amount');
    await savePayment(selectedCustomer.id, amount);
    setPaymentAmount('');
    Alert.alert('Saved', 'Payment added');
  };

  const batchTotal = batch.reduce((s, b) => s + b.quantity * b.price, 0);

  return (
    <View style={styles.container}>
      <View style={styles.row}>
        <TextInput style={styles.search} placeholder="Search customer" value={search} onChangeText={setSearch} />
        <Pressable style={styles.scan} onPress={() => setScanMode('customer')}><Text style={styles.scanText}>Scan</Text></Pressable>
      </View>

      <FlatList data={customers} keyExtractor={(i) => i.id} renderItem={({ item }) => (
        <Pressable style={[styles.card, selectedCustomer?.id === item.id && styles.active]} onPress={() => setSelectedCustomer(item)}>
          <Text style={styles.cardTitle}>{item.name}</Text><Text>{item.mobile} • #{item.index_number}</Text>
        </Pressable>
      )} style={{ maxHeight: 200 }} />

      <Pressable style={styles.action} onPress={() => setScanMode('product')}><Text style={styles.actionText}>Add Credit (Scan Product)</Text></Pressable>
      <FlatList data={batch} keyExtractor={(i) => i.product_id} renderItem={({ item }) => <Text>{item.name} x{item.quantity} = ₹{item.quantity * item.price}</Text>} />
      <Text style={styles.total}>Running Total: ₹{batchTotal.toFixed(2)}</Text>
      <Pressable style={styles.done} onPress={finalizeCredit}><Text style={styles.actionText}>Done</Text></Pressable>

      <View style={styles.row}><TextInput style={styles.search} keyboardType="numeric" placeholder="Payment amount" value={paymentAmount} onChangeText={setPaymentAmount} /><Pressable style={styles.scan} onPress={pay}><Text style={styles.scanText}>Add Payment</Text></Pressable></View>

      <Modal visible={!!scanMode} onRequestClose={() => setScanMode(null)}>
        <BarCodeScanner onBarCodeScanned={handleScan} style={{ flex: 1 }} />
        <Pressable style={styles.close} onPress={() => setScanMode(null)}><Text style={styles.actionText}>Close Scanner</Text></Pressable>
      </Modal>

      <Modal visible={!!unknownBarcode} transparent>
        <View style={styles.modal}><View style={styles.modalCard}>
          <Text style={styles.cardTitle}>Unknown product</Text>
          <Pressable style={styles.action} onPress={async () => {
            const product = await saveProduct({ name: `Product ${unknownBarcode}`, barcode: unknownBarcode, price: 0 });
            addProductToBatch(product);
            setUnknownBarcode(null);
          }}><Text style={styles.actionText}>Add Product</Text></Pressable>
          <Pressable onPress={() => setUnknownBarcode(null)}><Text>Cancel</Text></Pressable>
        </View></View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#f4f6ff', padding: 12, gap: 8 },
  row: { flexDirection: 'row', gap: 8 }, search: { flex: 1, backgroundColor: 'white', borderRadius: 12, padding: 12 },
  scan: { backgroundColor: '#2b8a3e', borderRadius: 12, justifyContent: 'center', paddingHorizontal: 14 }, scanText: { color: 'white', fontWeight: '700' },
  card: { padding: 10, borderRadius: 10, backgroundColor: 'white', marginBottom: 6 }, active: { borderWidth: 1, borderColor: '#5f3dc4' }, cardTitle: { fontWeight: '700' },
  action: { backgroundColor: '#5f3dc4', padding: 12, borderRadius: 12, alignItems: 'center' }, done: { backgroundColor: '#1971c2', padding: 12, borderRadius: 12, alignItems: 'center' },
  actionText: { color: 'white', fontWeight: '700' }, total: { fontSize: 16, fontWeight: '700' }, close: { backgroundColor: '#000', padding: 12, alignItems: 'center' },
  modal: { flex: 1, backgroundColor: '#0008', alignItems: 'center', justifyContent: 'center' }, modalCard: { width: '85%', backgroundColor: 'white', padding: 16, borderRadius: 12, gap: 10 }
});
