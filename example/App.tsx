import {
  isAppFunctionsSupported,
  listRegisteredFunctions,
  runNativeSelfTest,
  testAppFunction,
} from 'expo-app-functions';
import { useEffect, useState } from 'react';
import { Button, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';

import { notesStore } from './notesStore';

// Preset end-to-end checks: each goes Android system → generated Kotlin → bridge → JS handler.
const NATIVE_TESTS: { label: string; fn: string; params: Record<string, unknown> }[] = [
  { label: 'countNotes', fn: 'countNotes', params: {} },
  { label: 'createNote (title + body)', fn: 'createNote', params: { title: 'Buy milk', body: 'From the agent' } },
  { label: 'createNote (title only)', fn: 'createNote', params: { title: 'Call mom' } },
  { label: 'searchNotes "milk"', fn: 'searchNotes', params: { query: 'milk', limit: 5 } },
  { label: 'createNote empty title → error', fn: 'createNote', params: { title: '   ' } },
];

export default function App() {
  const [notes, setNotes] = useState(notesStore.all());
  const [log, setLog] = useState<string[]>([]);
  const [fnId, setFnId] = useState('createNote');
  const [params, setParams] = useState('{"title": "Buy milk"}');

  useEffect(() => notesStore.subscribe(() => setNotes(notesStore.all())), []);

  const append = (line: string) => {
    console.log(`[e2e] ${line}`);
    setLog((l) => [line, ...l].slice(0, 30));
  };

  const listFns = async () => {
    try {
      const ids = await listRegisteredFunctions();
      append(`REGISTERED (${ids.length}): ${ids.join(', ') || 'none'}`);
    } catch (e) {
      append(`REGISTERED error: ${String(e)}`);
    }
  };

  const runNative = async (t: (typeof NATIVE_TESTS)[number]) => {
    try {
      const r = await runNativeSelfTest(t.fn, t.params);
      append(
        r.ok
          ? `PASS ${t.label} (${r.elapsedMs}ms) → ${r.result}`
          : `${t.label.includes('error') ? 'EXPECTED-ERROR' : 'FAIL'} ${t.label} (${r.elapsedMs ?? '-'}ms) → ${r.errorType ?? ''} ${r.error ?? ''}`
      );
    } catch (e) {
      append(`FAIL ${t.label} → ${String(e)}`);
    }
  };

  const runAll = async () => {
    await listFns();
    for (const t of NATIVE_TESTS) await runNative(t);
  };

  const runJs = async () => {
    try {
      append(`JS ${fnId} → ${JSON.stringify(await testAppFunction(fnId, JSON.parse(params)))}`);
    } catch (e) {
      append(`JS ${fnId} error → ${e instanceof Error ? e.message : String(e)}`);
    }
  };

  return (
    <ScrollView contentContainerStyle={styles.container}>
      <Text style={styles.h1}>AppFunctions E2E</Text>
      <Text>Supported on this device: {isAppFunctionsSupported() ? 'yes' : 'no (needs Android 16+)'}</Text>

      <Text style={styles.h2}>Native end-to-end</Text>
      <Button title="Run all tests" onPress={runAll} />
      <Button title="List registered functions" onPress={listFns} />
      {NATIVE_TESTS.map((t) => (
        <Button key={t.label} title={t.label} onPress={() => runNative(t)} />
      ))}

      <Text style={styles.h2}>Results</Text>
      {log.map((line, i) => (
        <Text key={i} style={[styles.mono, line.startsWith('FAIL') && styles.fail]}>
          {line}
        </Text>
      ))}

      <Text style={styles.h2}>JS-only tester</Text>
      <TextInput style={styles.input} value={fnId} onChangeText={setFnId} placeholder="function id" />
      <TextInput style={[styles.input, styles.mono]} value={params} onChangeText={setParams} multiline />
      <Button title="Run in JS" onPress={runJs} />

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
  mono: { fontFamily: 'monospace', fontSize: 12 },
  fail: { color: '#c00' },
  note: { padding: 12, borderRadius: 8, backgroundColor: '#f2f2f2' },
  bold: { fontWeight: '600' },
});
