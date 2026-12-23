import { useState } from 'react';

export default function App() {
  const [text, setText] = useState('');
  const [thoughts, setThoughts] = useState<string[]>([]);

  function add() {
    if (!text.trim()) return;
    setThoughts([text.trim(), ...thoughts]);
    setText('');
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
      <ul>
        {thoughts.map((thought, i) => <li key={i}>{thought}</li>)}
      </ul>
    </main>
  );
}