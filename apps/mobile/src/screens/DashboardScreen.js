import React from 'react';
import { View, Text, StyleSheet } from 'react-native';
import { queryOne } from '../db/sqlite';

export default function DashboardScreen() {
  const [stats, setStats] = React.useState({ total_credit: 0, total_recovered: 0, pending: 0, total_customers: 0, top_debtor: '-' });

  React.useEffect(() => {
    (async () => {
      const sums = await queryOne(`SELECT
        COALESCE(SUM(CASE WHEN type='credit' THEN total_amount ELSE 0 END),0) total_credit,
        COALESCE(SUM(CASE WHEN type='payment' THEN total_amount ELSE 0 END),0) total_recovered
      FROM transactions`);
      const c = await queryOne('SELECT COUNT(*) c FROM customers');
      const td = await queryOne(`SELECT c.name, COALESCE(SUM(CASE WHEN t.type='credit' THEN t.total_amount ELSE -t.total_amount END),0) bal
        FROM customers c LEFT JOIN transactions t ON t.customer_id=c.id GROUP BY c.id ORDER BY bal DESC LIMIT 1`);
      setStats({ total_credit: sums.total_credit, total_recovered: sums.total_recovered, pending: sums.total_credit - sums.total_recovered, total_customers: c.c, top_debtor: td?.name || '-' });
    })();
  }, []);

  const Card = ({ title, value }) => <View style={styles.card}><Text>{title}</Text><Text style={styles.value}>{value}</Text></View>;
  return <View style={styles.container}><Card title="Total Credit" value={`₹${stats.total_credit}`} /><Card title="Total Recovered" value={`₹${stats.total_recovered}`} /><Card title="Pending" value={`₹${stats.pending}`} /><Card title="Customers" value={stats.total_customers} /><Card title="Top Debtor" value={stats.top_debtor} /></View>;
}

const styles = StyleSheet.create({ container: { flex: 1, backgroundColor: '#f4f6ff', padding: 12, gap: 8 }, card: { backgroundColor: 'white', borderRadius: 12, padding: 14 }, value: { fontWeight: '700', fontSize: 20 } });
