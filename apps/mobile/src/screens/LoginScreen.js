import React from 'react';
import { View, Text, TextInput, Pressable, StyleSheet, Alert } from 'react-native';
import { useAuth } from '../contexts/AuthContext';

export default function LoginScreen() {
  const { login } = useAuth();
  const [mode, setMode] = React.useState('login');
  const [username, setUsername] = React.useState('shopkeeper');
  const [password, setPassword] = React.useState('password123');

  const submit = async () => {
    try {
      await login(username, password, mode === 'signup');
    } catch (e) {
      Alert.alert('Auth error', e.message);
    }
  };

  return (
    <View style={styles.container}>
      <Text style={styles.title}>Udhaar System</Text>
      <TextInput style={styles.input} value={username} onChangeText={setUsername} placeholder="Username" />
      <TextInput style={styles.input} value={password} onChangeText={setPassword} secureTextEntry placeholder="Password" />
      <Pressable style={styles.button} onPress={submit}><Text style={styles.buttonText}>{mode === 'login' ? 'Login' : 'Sign Up'}</Text></Pressable>
      <Pressable onPress={() => setMode(mode === 'login' ? 'signup' : 'login')}><Text style={styles.link}>{mode === 'login' ? 'Create account' : 'Already have account?'}</Text></Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, justifyContent: 'center', padding: 20, gap: 12, backgroundColor: '#f5f7ff' },
  title: { fontSize: 28, fontWeight: '700', marginBottom: 16, textAlign: 'center' },
  input: { backgroundColor: 'white', borderRadius: 12, padding: 12 },
  button: { backgroundColor: '#5f3dc4', padding: 14, borderRadius: 12 },
  buttonText: { color: 'white', textAlign: 'center', fontWeight: '700' },
  link: { color: '#5f3dc4', textAlign: 'center', marginTop: 4 }
});
