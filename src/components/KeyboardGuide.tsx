import { useEffect, useState } from 'react';
import { KEY_ORDER } from '../config/constants';

interface Props {
  count: number;
  notes: string[];
  lastPluck: { string: number; id: number } | null;
  onPluck: (i: number) => void;
}

export function KeyboardGuide({ count, notes, lastPluck, onPluck }: Props) {
  const [lit, setLit] = useState<number | null>(null);
  useEffect(() => {
    if (!lastPluck) return;
    setLit(lastPluck.string);
    const t = setTimeout(() => setLit(null), 160);
    return () => clearTimeout(t);
  }, [lastPluck]);
  return (
    <div className="kbd" aria-label="Keyboard guide">
      <span className="kbd-title">Keyboard</span>
      {KEY_ORDER.slice(0, count).map((k, i) => (
        <button key={k} className={'key' + (lit === i ? ' lit' : '')} onClick={() => onPluck(i)} aria-label={`String ${i + 1}, key ${k.toUpperCase()}, note ${notes[i] ?? ''}`}>
          <b>{k.toUpperCase()}</b>
          <small>{notes[i]}</small>
        </button>
      ))}
    </div>
  );
}
