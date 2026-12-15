import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App';
import { EditorProvider } from './context/EditorContext';
import './index.css';

const root = document.getElementById('root');
if (!root) throw new Error('Root element missing.');

createRoot(root).render(
  <StrictMode>
    <EditorProvider>
      <App />
    </EditorProvider>
  </StrictMode>,
);
