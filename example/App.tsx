import { isAppFunctionsSupported, testAppFunction } from 'expo-app-functions';
import { useEffect, useState } from 'react';
import { Button, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';

import { notesStore } from './notesStore';

export default function App() {
  const [notes, setNotes] = useState(notesStore.all());
  const [fnId, setFnId] = useState('createNote');
  const [params, setParams] = useState('{"title": "Buy milk"}');
  const [output, setOutput] = useState('');

  useEffect(() => notesStore.subscribe(() => setNotes(notesStore.all())), []);

  const run = async () => {
    try {
      const result = await testAppFunction(fnId, JSON.parse(params));
      setOutput(JSON.stringify(result, null, 2));
    } catch (e) {
      setOutput(`Error: ${e instanceof Error ? e.message : String(e)}`);
    }
  };

  return (
    <ScrollView contentContainerStyle={styles.container}>
      <Text style={styles.h1}>AppFunctions Notes</Text>
      <Text>AppFunctions supported on this device: {isAppFunctionsSupported() ? 'yes' : 'no (needs Android 16+)'}</Text>

      <Text style={styles.h2}>Test a function (JS only)</Text>
      <TextInput style={styles.input} value={fnId} onChangeText={setFnId} placeholder="function id" />
      <TextInput style={[styles.input, styles.mono]} value={params} onChangeText={setParams} multiline />
      <Button title="Run" onPress={run} />
      {!!output && <Text style={styles.mono}>{output}</Text>}

      <Text style={styles.h2}>Notes ({notes.length})</Text>
      {notes.map((n) => (
        <View key={n.id} style={styles.note}>
          <Text style={styles.bold}>{n.title}</Text>
          {!!n.body && <Text>{n.body}</Text>}
        </View>
      ))}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { padding: 20, paddingTop: 60, gap: 10 },
  h1: { fontSize: 24, fontWeight: '700' },
  h2: { fontSize: 18, fontWeight: '600', marginTop: 16 },
  input: { borderWidth: 1, borderColor: '#ccc', borderRadius: 8, padding: 10 },
  mono: { fontFamily: 'monospace' },
  note: { padding: 12, borderRadius: 8, backgroundColor: '#f2f2f2' },
  bold: { fontWeight: '600' },
});
