import { useEffect, useMemo, useState } from 'react';
import { findLinks } from './connect';
import { deleteThought, loadThoughts, saveThought, type Thought } from './db';
import { embed, MODEL } from './embed';
import { findThemes } from './themes';
import { WebMap } from './WebMap';

export default function App() {
  const [text, setText] = useState('');
  const [thoughts, setThoughts] = useState<Thought[]>([]);
  const [error, setError] = useState('');
  const [completed, setCompleted] = useState<Thought | null>(null);
  const [selected, setSelected] = useState<string | null>(null);
  const [themeId, setThemeId] = useState<string | null>(null);
  const [min, setMin] = useState(() => Number(localStorage.getItem('min')) || 0.25);

  // Work out the links again only when the thoughts or the slider change.
  const links = useMemo(() => findLinks(thoughts, min), [thoughts, min]);
  const themes = useMemo(() => findThemes(thoughts, links), [thoughts, links]);
  const open = thoughts.find((t) => t.id === selected);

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
      setSelected(null);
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

  function pick(id: string | null) {
    setSelected(id);
    setThemeId(null);
  }

  return (
    <main>
      <WebMap
        thoughts={thoughts} links={links} themes={themes}
        selected={open?.id ?? null} theme={themeId} onPick={pick}
      />

      <aside className="side">
        <h1>Memory Web</h1>
        {themes.map((t) => (
          <button
            key={t.id}
            className="plain"
            aria-pressed={t.id === themeId}
            onClick={() => { setSelected(null); setThemeId(t.id === themeId ? null : t.id); }}
          >
            {t.name} <small>{t.thoughts.length}</small>
          </button>
        ))}
        <label>
          <small>How alike to connect: {min.toFixed(2)}</small>
          <input
            type="range" min="0.1" max="0.6" step="0.01"
            value={min}
            onChange={(e) => changeMin(Number(e.target.value))}
          />
        </label>
      </aside>

      {open && (
        <aside className="panel">
          <button className="plain" onClick={() => pick(null)}>Close</button>
          <h2>{open.text}</h2>
          <label>
            <input type="checkbox" checked={false} onChange={() => complete(open)} /> Completed
          </label>
          <h3>Connected to {relatedTo(open.id).length || 'nothing yet'}</h3>
          {relatedTo(open.id).map((r) => (
            <button key={r.thought.id} className="plain" onClick={() => pick(r.thought.id)}>
              {r.thought.text} <small>{r.score.toFixed(2)}</small>
            </button>
          ))}
        </aside>
      )}

      <div className="bottom">
        {!error && thoughts.some((t) => t.model !== MODEL) && <p role="status">Reading your thoughts…</p>}
        {error && <p role="alert">{error}</p>}
        {completed && (
          <p role="status">
            Completed: {completed.text} <button onClick={undo}>Undo</button>
          </p>
        )}
        <form onSubmit={(e) => { e.preventDefault(); add(); }}>
          <input
            value={text}
            onChange={(e) => setText(e.target.value)}
            placeholder="What's on your mind?"
            aria-label="New thought"
          />
          <button disabled={!text.trim()}>Add</button>
        </form>
      </div>
    </main>
  );
}
