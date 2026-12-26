import { useEffect, type JSX } from 'react';
import { MotionConfig } from 'framer-motion';
import { useGameStore, type Screen } from './game/store';
import { TitleScreen } from './ui/TitleScreen';
import { SongSelect } from './ui/SongSelect';
import { GameScreen } from './ui/GameScreen';
import { Results } from './ui/Results';
import { Profile } from './ui/Profile';
import { Toasts } from './ui/Toasts';
import { SettingsPanel } from './ui/SettingsPanel';
import { Director } from './ui/transition/Director';
import { useReducedMotion } from './ui/theme/useReducedMotion';

const SCREENS: Record<Screen, () => JSX.Element | null> = {
  title: TitleScreen,
  songSelect: SongSelect,
  game: GameScreen,
  results: Results,
  profile: Profile,
};

// A file dropped anywhere but on the song list would make the browser open it and leave the show
function ignoreDroppedFiles(e: DragEvent): void {
  if (e.dataTransfer?.types.includes('Files')) e.preventDefault();
}

function App() {
  const settingsOpen = useGameStore(s => s.settingsOpen);
  const reducedMotion = useReducedMotion();

  useEffect(() => {
    window.addEventListener('dragover', ignoreDroppedFiles);
    window.addEventListener('drop', ignoreDroppedFiles);
    return () => {
      window.removeEventListener('dragover', ignoreDroppedFiles);
      window.removeEventListener('drop', ignoreDroppedFiles);
    };
  }, []);

  return (
    <MotionConfig reducedMotion={reducedMotion ? 'always' : 'never'}>
      {/* Settings lie over the screen: nothing underneath can be clicked or focused meanwhile */}
      <div className="stage-root" inert={settingsOpen}>
        <Director>
          {(shown) => {
            const Screen = SCREENS[shown];
            return <Screen />;
          }}
        </Director>
      </div>
      <SettingsPanel />
      <Toasts />
    </MotionConfig>
  );
}

export default App;
