import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App';
import './styles.css';

// Puts the React app into the page's #root element.
function renderApp(): void {
  const rootElement = document.getElementById('root');
  if (rootElement === null) {
    throw new Error('The page has no #root element');
  }
  const root = createRoot(rootElement);
  root.render(
    <StrictMode>
      <App />
    </StrictMode>,
  );
}

renderApp();
