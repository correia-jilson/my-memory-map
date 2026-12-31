import { useEffect, useRef } from 'react';
import type { Link } from './connect';
import type { Thought } from './db';
import type { Theme } from './themes';
import { SpiderMap } from './web';

interface Props {
  thoughts: Thought[];
  links: Link[];
  themes: Theme[];
  selected: string | null;
  theme: string | null;
  onPick: (id: string | null) => void;
}

// Connects React to the canvas: React holds the data, SpiderMap draws it.
export function WebMap({ thoughts, links, themes, selected, theme, onPick }: Props) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const tip = useRef<HTMLDivElement>(null);
  const map = useRef<SpiderMap | null>(null);

  useEffect(() => {
    const m = new SpiderMap(canvas.current!, tip.current!);
    map.current = m;
    return () => m.destroy();
  }, []);

  useEffect(() => { map.current!.onPick = onPick; }, [onPick]);
  useEffect(() => { map.current!.setData(thoughts, links, themes); }, [thoughts, links, themes]);
  useEffect(() => { map.current!.highlight(selected, theme); }, [selected, theme]);

  return (
    <>
      <canvas ref={canvas} className="map" role="img" aria-label="Map of your thoughts" />
      <div ref={tip} className="tip" hidden />
      <button className="fit" onClick={() => map.current!.fit()}>Fit</button>
    </>
  );
}
