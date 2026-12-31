import { createRoot } from 'react-dom/client';
import StoryShell from './StoryShell';
import { keepOffline } from './offline';
import './styles.css';
import './story.css';

const root = document.getElementById('root');
if (!root) throw new Error('The app root is missing.');
createRoot(root).render(<StoryShell />);
window.addEventListener('load', () => { void keepOffline(); }, { once: true });
