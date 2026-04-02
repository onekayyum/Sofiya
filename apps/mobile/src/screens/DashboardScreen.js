import React from 'react';
import { View, Text, StyleSheet, FlatList } from 'react-native';
import { queryOne, queryAll } from '../db/sqlite';

export default function DashboardScreen() {
  const [stats, setStats] = React.useState({ total_credit: 0, total_recovered: 0, pending: 0, total_customers: 0, top_debtor: '-', today_credit: 0, today_payments: 0, overdue: [] });

  React.useEffect(() => {
    (async () => {
      const today = new Date(); today.setHours(0, 0, 0, 0);
      const sums = await queryOne(`SELECT
        COALESCE(SUM(CASE WHEN type='credit' THEN total_amount ELSE 0 END),0) total_credit,
        COALESCE(SUM(CASE WHEN type='payment' THEN total_amount ELSE 0 END),0) total_recovered,
        COALESCE(SUM(CASE WHEN type='credit' AND created_at >= ? THEN total_amount ELSE 0 END),0) today_credit,
        COALESCE(SUM(CASE WHEN type='payment' AND created_at >= ? THEN total_amount ELSE 0 END),0) today_payments
      FROM transactions`, [today.toISOString(), today.toISOString()]);
      const c = await queryOne('SELECT COUNT(*) c FROM customers');
      const td = await queryOne(`SELECT c.name, COALESCE(SUM(CASE WHEN t.type='credit' THEN t.total_amount ELSE -t.total_amount END),0) bal
        FROM customers c LEFT JOIN transactions t ON t.customer_id=c.id GROUP BY c.id ORDER BY bal DESC LIMIT 1`);
      const overdue = await queryAll(`SELECT c.name, MAX(t.created_at) last_activity FROM customers c LEFT JOIN transactions t ON t.customer_id=c.id GROUP BY c.id HAVING COALESCE(MAX(t.created_at), c.created_at) < ? ORDER BY last_activity ASC LIMIT 10`, [new Date(Date.now() - 7 * 24 * 3600 * 1000).toISOString()]);
      setStats({ total_credit: sums.total_credit, total_recovered: sums.total_recovered, pending: sums.total_credit - sums.total_recovered, total_customers: c.c, top_debtor: td?.name || '-', today_credit: sums.today_credit, today_payments: sums.today_payments, overdue });
    })();
  }, []);

  const Card = ({ title, value }) => <View style={styles.card}><Text>{title}</Text><Text style={styles.value}>{value}</Text></View>;
  return (
    <View style={styles.container}>
      <Card title="Total Credit" value={`₹${stats.total_credit}`} />
      <Card title="Total Recovered" value={`₹${stats.total_recovered}`} />
      <Card title="Pending" value={`₹${stats.pending}`} />
      <Card title="Today's Credit" value={`₹${stats.today_credit}`} />
      <Card title="Today's Payments" value={`₹${stats.today_payments}`} />
      <Card title="Customers" value={stats.total_customers} />
      <Card title="Top Debtor" value={stats.top_debtor} />
      <Text style={styles.section}>Overdue Customers (7+ days)</Text>
      <FlatList data={stats.overdue} keyExtractor={(i, idx) => `${i.name}-${idx}`} renderItem={({ item }) => <Text>{item.name} • {item.last_activity || 'No activity'}</Text>} />
    </View>
  );
}

const styles = StyleSheet.create({ container: { flex: 1, backgroundColor: '#f4f6ff', padding: 12, gap: 8 }, card: { backgroundColor: 'white', borderRadius: 12, padding: 14 }, value: { fontWeight: '700', fontSize: 20 }, section: { marginTop: 6, fontWeight: '700' } });
