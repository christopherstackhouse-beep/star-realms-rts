import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './app';
import './styles.css';

const container = document.getElementById('root');
if (!container) throw new Error('Missing React root.');

const root = createRoot(container);
if (new URLSearchParams(location.search).get('shipyard') === 'true') {
  import('./yard/Shipyard')
    .then(({ Shipyard }) => root.render(<Shipyard />))
    .catch((error) => {
      root.render(
        <main role="alert">
          Shipyard unavailable. {String(error)} <a href="?">Return to game</a>
        </main>,
      );
    });
} else
  root.render(
    <StrictMode>
      <App />
    </StrictMode>,
  );
