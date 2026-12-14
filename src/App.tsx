import { useState } from 'react';
import { useSettings } from './hooks/useSettings';
import { Landing } from './pages/Landing';
import { Workspace } from './pages/Workspace';

interface AppProps {
  /** Straive Gesture Orchestra: lets the solo AIRSTRINGS experience link back to the orchestra
   * landing screen. Omitted entirely when AIRSTRINGS runs standalone (unchanged behaviour). */
  onExitToOrchestra?: () => void;
}

export default function App({ onExitToOrchestra }: AppProps = {}) {
  const { settings, update, reset } = useSettings();
  const [screen, setScreen] = useState<'landing' | 'play' | 'demo'>('landing');
  if (screen === 'landing') return <Landing onPlay={() => setScreen('play')} onDemo={() => setScreen('demo')} onBack={onExitToOrchestra} />;
  return <Workspace key={screen} settings={settings} update={update} reset={reset} initialAction={screen} onExit={() => setScreen('landing')} />;
}
