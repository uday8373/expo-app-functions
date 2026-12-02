/**
 * What this app exposes to AI agents.
 *
 * Keep this file free of app imports: it's loaded in Node at build time to
 * generate the Android code. Handlers live in appfunctions.handlers.ts.
 */
import { defineAppFunction, t } from 'expo-app-functions/schema';

export const createNote = defineAppFunction({
  id: 'createNote',
  description: 'Creates a note in the user\'s notes app with a title and an optional body.',
  params: {
    title: t.string('Short title of the note'),
    body: t.string('Full text of the note').optional(),
  },
  returns: {
    id: t.string('ID of the created note'),
  },
  returnsDescription: 'The created note\'s ID.',
});

export const searchNotes = defineAppFunction({
  id: 'searchNotes',
  description: 'Finds notes whose title or body contains the query text.',
  params: {
    query: t.string('Text to search for'),
    limit: t.int('Maximum number of notes to return').optional(),
  },
  returns: {
    titles: t.stringList('Titles of the matching notes, newest first'),
  },
});

export const countNotes = defineAppFunction({
  id: 'countNotes',
  description: 'Returns how many notes the user has.',
  returns: {
    count: t.int('Total number of notes'),
  },
});

export default [createNote, searchNotes, countNotes];
