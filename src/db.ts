export interface Thought {
  id: string;
  text: string;
  createdAt: number;
  vec?: Float32Array; // the meaning, as numbers
  model?: string; // which model made them
}

// Open the database, creating it the first time.
function open(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open('memory-web', 1);
    request.onupgradeneeded = () => {
      request.result.createObjectStore('thoughts', { keyPath: 'id' });
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

const database = open();

// Read every thought, newest first.
export async function loadThoughts(): Promise<Thought[]> {
  const db = await database;
  return new Promise((resolve, reject) => {
    const request = db.transaction('thoughts').objectStore('thoughts').getAll();
    request.onsuccess = () => {
      const thoughts: Thought[] = request.result;
      resolve(thoughts.sort((a, b) => b.createdAt - a.createdAt));
    };
    request.onerror = () => reject(request.error);
  });
}

// Add a thought, or replace the one with the same id.
export async function saveThought(thought: Thought): Promise<void> {
  const db = await database;
  return new Promise((resolve, reject) => {
    const tx = db.transaction('thoughts', 'readwrite');
    tx.objectStore('thoughts').put(thought);
    tx.oncomplete = () => resolve();
    tx.onabort = () => reject(tx.error);
  });
}

export async function deleteThought(id: string): Promise<void> {
  const db = await database;
  return new Promise((resolve, reject) => {
    const tx = db.transaction('thoughts', 'readwrite');
    tx.objectStore('thoughts').delete(id);
    tx.oncomplete = () => resolve();
    tx.onabort = () => reject(tx.error);
  });
}