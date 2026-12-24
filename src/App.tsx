import { useEffect, useState } from 'react';
import { deleteThought, loadThoughts, saveThought, type Thought } from './db';

export default function App() {
  const [text, setText] = useState('');
  const [thoughts, setThoughts] = useState<Thought[]>([]);
  const [error, setError] = useState('');

  // Runs once, when the app opens.
  useEffect(() => {
    loadThoughts().then(setThoughts, () => setError('Could not open your saved thoughts.'));
  }, []);

  async function add() {
    if (!text.trim()) return;
    const thought = { id: crypto.randomUUID(), text: text.trim(), createdAt: Date.now() };
    try {
      await saveThought(thought);
      setThoughts((old) => [thought, ...old]);
      setText('');
      setError('');
    } catch {
      setError('That thought was not saved. Try again.');
    }
  }

  async function remove(id: string) {
    try {
      await deleteThought(id);
      setThoughts((old) => old.filter((t) => t.id !== id));
      setError('');
    } catch {
      setError('That thought was not deleted. Try again.');
    }
  }

  return (
    <main>
      <h1>Memory Web</h1>
      <form onSubmit={(e) => { e.preventDefault(); add(); }}>
        <input
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder="What's on your mind?"
        />
        <button>Add</button>
      </form>
      {error && <p role="alert">{error}</p>}
      <ul>
        {thoughts.map((t) => (
          <li key={t.id}>
            {t.text} <button onClick={() => remove(t.id)}>Delete</button>
          </li>
        ))}
      </ul>
    </main>
  );
}