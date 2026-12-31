import { useEffect, useMemo, useState } from 'react';
import { findLinks } from './connect';
import { deleteThought, loadThoughts, saveThought, type Thought } from './db';
import { embed, MODEL } from './embed';
import { findThemes } from './themes';

export default function App() {
  const [text, setText] = useState('');
  const [thoughts, setThoughts] = useState<Thought[]>([]);
  const [error, setError] = useState('');
  const [completed, setCompleted] = useState<Thought | null>(null);
  const [min, setMin] = useState(() => Number(localStorage.getItem('min')) || 0.25);

  // Work out the links again only when the thoughts or the slider change.
  const links = useMemo(() => findLinks(thoughts, min), [thoughts, min]);
  const themes = useMemo(() => findThemes(thoughts, links), [thoughts, links]);
  const inTheme = new Set(themes.flatMap((theme) => theme.thoughts.map((t) => t.id)));
  const loose = thoughts.filter((t) => !inTheme.has(t.id));

  // Runs once, when the app opens.
  useEffect(() => {
    loadThoughts().then(setThoughts, () => setError('Could not open your saved thoughts.'));
  }, []);

  // Whenever the list changes, read the next thought the model hasn't seen yet.
  useEffect(() => {
    const next = thoughts.find((t) => t.model !== MODEL);
    if (!next) return;
    let outdated = false;
    embed(next.text)
      .then(async (vec) => {
        if (outdated) return;
        const done = { ...next, vec, model: MODEL };
        await saveThought(done);
        setThoughts((old) => old.map((t) => (t.id === done.id ? done : t)));
      })
      .catch((e) => {
        console.error(e);
        setError('The model could not read your thoughts. They are still saved.');
      });
    return () => { outdated = true; };
  }, [thoughts]);

  async function add() {
    if (!text.trim()) return;
    const thought: Thought = { id: crypto.randomUUID(), text: text.trim(), createdAt: Date.now() };
    try {
      await saveThought(thought);
      setThoughts((old) => [thought, ...old]);
      setText('');
      setError('');
    } catch {
      setError('That thought was not saved. Try again.');
    }
  }

  // Ticking a thought deletes it, but remembers it so you can undo.
  async function complete(thought: Thought) {
    try {
      await deleteThought(thought.id);
      setThoughts((old) => old.filter((t) => t.id !== thought.id));
      setCompleted(thought);
      setError('');
    } catch {
      setError('That thought was not removed. Try again.');
    }
  }

  async function undo() {
    if (!completed) return;
    try {
      await saveThought(completed);
      setThoughts((old) => [...old, completed].sort((a, b) => b.createdAt - a.createdAt));
      setCompleted(null);
      setError('');
    } catch {
      setError('That thought could not be brought back. Try again.');
    }
  }

  function changeMin(value: number) {
    setMin(value);
    localStorage.setItem('min', String(value));
  }

  // The thoughts linked to this one, closest first.
  function relatedTo(id: string) {
    return links
      .filter((l) => l.a === id || l.b === id)
      .map((l) => ({
        score: l.score,
        thought: thoughts.find((t) => t.id === (l.a === id ? l.b : l.a))!,
      }));
  }

  function showThought(t: Thought) {
    return (
      <li key={t.id}>
        <label>
          <input type="checkbox" checked={false} onChange={() => complete(t)} /> {t.text}
        </label>
        {!t.vec && <small> Reading…</small>}
        <ul>
          {relatedTo(t.id).map((r) => (
            <li key={r.thought.id}>
              <small>{r.score.toFixed(2)} {r.thought.text}</small>
            </li>
          ))}
        </ul>
      </li>
    );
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
      <label>
        How alike thoughts must be to connect: {min.toFixed(2)}{' '}
        <input
          type="range" min="0.1" max="0.6" step="0.01"
          value={min}
          onChange={(e) => changeMin(Number(e.target.value))}
        />
      </label>
      <p>{thoughts.length} thoughts, {links.length} connections, {themes.length} themes</p>
      {completed && (
        <p role="status">
          Completed: {completed.text} <button onClick={undo}>Undo</button>
        </p>
      )}

      {themes.map((theme) => (
        <section key={theme.id}>
          <h2>{theme.name}</h2>
          <ul>{theme.thoughts.map(showThought)}</ul>
        </section>
      ))}
      {loose.length > 0 && (
        <section>
          <h2>Not connected yet</h2>
          <ul>{loose.map(showThought)}</ul>
        </section>
      )}
    </main>
  );
}