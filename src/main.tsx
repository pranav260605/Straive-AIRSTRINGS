import { createRoot } from 'react-dom/client';
import '@fontsource-variable/sora';
import './styles/app.css';
import './styles/orchestra.css';
import OrchestraApp from './OrchestraApp';

createRoot(document.getElementById('root')!).render(<OrchestraApp />);
