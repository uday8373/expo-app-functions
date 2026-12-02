// Tiny in-memory store for the demo. A real app would use SQLite or similar,
// because headless calls may start a fresh JS runtime.
export type Note = { id: string; title: string; body: string; createdAt: number };

const notes: Note[] = [];
const listeners = new Set<() => void>();

export const notesStore = {
  add(title: string, body = ''): Note {
    const note = { id: String(Date.now()), title, body, createdAt: Date.now() };
    notes.unshift(note);
    listeners.forEach((l) => l());
    return note;
  },
  search(query: string, limit = 10): Note[] {
    const q = query.toLowerCase();
    return notes
      .filter((n) => n.title.toLowerCase().includes(q) || n.body.toLowerCase().includes(q))
      .slice(0, limit);
  },
  all: () => notes.slice(),
  subscribe(listener: () => void) {
    listeners.add(listener);
    return () => {
      listeners.delete(listener);
    };
  },
};
