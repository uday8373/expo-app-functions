import { AppFunctionError, implementAppFunction } from 'expo-app-functions';

import { countNotes, createNote, searchNotes } from './appfunctions.schema';
import { notesStore } from './notesStore';

implementAppFunction(createNote, async ({ title, body }) => {
  if (!title.trim()) throw new AppFunctionError('INVALID_ARGUMENT', 'Title cannot be empty.');
  const note = notesStore.add(title.trim(), body ?? '');
  return { id: note.id };
});

implementAppFunction(searchNotes, async ({ query, limit }) => ({
  titles: notesStore.search(query, limit ?? 10).map((n) => n.title),
}));

implementAppFunction(countNotes, async () => ({ count: notesStore.all().length }));
