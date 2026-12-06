import React from 'react';
import ReactDOM from 'react-dom/client';
import App from './App';
import './index.css';
import { initFirebaseAuth } from './lib/firebaseAuth';

// Pre-warm Firebase Authentication (zero AWS Amplify)
initFirebaseAuth().catch(() => {
  // Guest resilience handles offline startup
});

const rootElement = document.getElementById('root');
if (rootElement) {
  ReactDOM.createRoot(rootElement).render(
    <React.StrictMode>
      <App />
    </React.StrictMode>
  );
}
