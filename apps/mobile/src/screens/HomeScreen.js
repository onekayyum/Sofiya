import React from 'react';
import { View, Text, TextInput, Pressable, FlatList, Modal, Alert, StyleSheet, Vibration } from 'react-native';
import { BarCodeScanner } from 'expo-barcode-scanner';
import { queryAll, queryOne, saveCredit, savePayment, saveProduct, getCustomerBalance } from '../db/sqlite';

export default function HomeScreen({ navigation }) {
  const [search, setSearch] = React.useState('');
  const [customers, setCustomers] = React.useState([]);
  const [selectedCustomer, setSelectedCustomer] = React.useState(null);
  const [batch, setBatch] = React.useState([]);
  const [scanMode, setScanMode] = React.useState(null);
  const [paymentAmount, setPaymentAmount] = React.useState('');
  const [paymentNote, setPaymentNote] = React.useState('');
  const [creditNote, setCreditNote] = React.useState('');
  const [unknownBarcode, setUnknownBarcode] = React.useState(null);
  const [lastScan, setLastScan] = React.useState({ barcode: '', at: 0 });
  const [lastScannedProduct, setLastScannedProduct] = React.useState('');
  const [quickMode, setQuickMode] = React.useState(false);

  const load = React.useCallback(async () => {
    const term = `%${search}%`;
    const rows = await queryAll('SELECT * FROM customers WHERE name LIKE ? OR mobile LIKE ? OR unique_id LIKE ? OR CAST(index_number AS TEXT) LIKE ? ORDER BY updated_at DESC LIMIT 100', [term, term, term, term]);
    setCustomers(rows);
  }, [search]);

  React.useEffect(() => { load(); }, [load]);

  const updateQty = (productId, delta) => {
    setBatch((prev) => prev
      .map((item) => item.product_id === productId ? { ...item, quantity: Math.max(0, item.quantity + delta) } : item)
      .filter((item) => item.quantity > 0));
  };

  const addProductToBatch = (product) => {
    Vibration.vibrate(40);
    setLastScannedProduct(product.name);
    setTimeout(() => setLastScannedProduct(''), 1200);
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

  const handleScan = async ({ data }) => {
    const ts = Date.now();
    if (data === lastScan.barcode && ts - lastScan.at < 2000) return;
    setLastScan({ barcode: data, at: ts });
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

  const finalizeCredit = async () => {
    if (!selectedCustomer || batch.length === 0) return Alert.alert('Missing data', 'Select customer and scan products');
    await saveCredit(selectedCustomer.id, batch, creditNote || null);
    Alert.alert('Success', 'Credit added');
    setBatch([]);
    setCreditNote('');
    if (quickMode) {
      setSelectedCustomer(null);
      setScanMode('customer');
    }
  };

  const pay = async () => {
    const amount = Number(paymentAmount);
    if (!selectedCustomer || !amount) return Alert.alert('Missing data', 'Select customer and amount');
    await savePayment(selectedCustomer.id, amount, paymentNote || null);
    const balance = await getCustomerBalance(selectedCustomer.id);
    const label = balance <= 0 ? 'Fully Settled' : 'Partially Paid';
    setPaymentAmount('');
    setPaymentNote('');
    Alert.alert('Payment Added', `Remaining Balance: ₹${balance.toFixed(2)}\nStatus: ${label}`);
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
      )} style={{ maxHeight: 180 }} />

      <Pressable style={styles.action} onPress={() => setScanMode('product')}><Text style={styles.actionText}>Add Credit (Scan Product)</Text></Pressable>
      {!!lastScannedProduct && <Text style={styles.lastScan}>Last scanned: {lastScannedProduct}</Text>}
      <FlatList data={batch} keyExtractor={(i) => i.product_id} renderItem={({ item }) => (
        <View style={styles.batchRow}><Text style={{ flex: 1 }}>{item.name} • ₹{item.price}</Text><Pressable onPress={() => updateQty(item.product_id, -1)} style={styles.qtyBtn}><Text>-</Text></Pressable><Text>{item.quantity}</Text><Pressable onPress={() => updateQty(item.product_id, 1)} style={styles.qtyBtn}><Text>+</Text></Pressable><Text>₹{item.quantity * item.price}</Text></View>
      )} />
      <Text style={styles.total}>Running Total: ₹{batchTotal.toFixed(2)}</Text>
      <TextInput style={styles.search} placeholder="Credit note (optional)" value={creditNote} onChangeText={setCreditNote} />
      <View style={styles.row}><Pressable style={styles.done} onPress={finalizeCredit}><Text style={styles.actionText}>Done</Text></Pressable><Pressable style={[styles.scan, { backgroundColor: quickMode ? '#5f3dc4' : '#868e96' }]} onPress={() => setQuickMode(!quickMode)}><Text style={styles.scanText}>Quick Mode: {quickMode ? 'ON' : 'OFF'}</Text></Pressable></View>

      <View style={styles.row}><TextInput style={styles.search} keyboardType="numeric" placeholder="Payment amount" value={paymentAmount} onChangeText={setPaymentAmount} /><Pressable style={styles.scan} onPress={pay}><Text style={styles.scanText}>Add Payment</Text></Pressable></View>
      <TextInput style={styles.search} placeholder="Payment note (optional)" value={paymentNote} onChangeText={setPaymentNote} />

      <Modal visible={!!scanMode} onRequestClose={() => setScanMode(null)} animationType="slide">
        <View style={{ flex: 1, backgroundColor: 'black' }}>
          <BarCodeScanner onBarCodeScanned={handleScan} style={{ flex: 1 }} />
          <View style={styles.overlayBox} />
          <Pressable style={styles.close} onPress={() => setScanMode(null)}><Text style={styles.actionText}>Close Scanner</Text></Pressable>
        </View>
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
  action: { backgroundColor: '#5f3dc4', padding: 12, borderRadius: 12, alignItems: 'center' }, done: { flex: 1, backgroundColor: '#1971c2', padding: 12, borderRadius: 12, alignItems: 'center' },
  actionText: { color: 'white', fontWeight: '700' }, total: { fontSize: 16, fontWeight: '700' }, close: { backgroundColor: '#0009', padding: 12, alignItems: 'center' },
  modal: { flex: 1, backgroundColor: '#0008', alignItems: 'center', justifyContent: 'center' }, modalCard: { width: '85%', backgroundColor: 'white', padding: 16, borderRadius: 12, gap: 10 },
  batchRow: { flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: 'white', borderRadius: 10, padding: 8, marginBottom: 4 }, qtyBtn: { borderWidth: 1, borderColor: '#adb5bd', borderRadius: 6, paddingHorizontal: 8, paddingVertical: 2 },
  overlayBox: { position: 'absolute', left: '15%', top: '28%', width: '70%', height: '28%', borderWidth: 2, borderColor: '#51cf66', borderRadius: 16 }, lastScan: { color: '#2b8a3e', fontWeight: '700' }
});
