import IncursionV2 from './IncursionV2';
import Incursion from './Incursion';
import React from 'react';
import ReactDOM from 'react-dom/client';
import App from './App';
import './index.css';

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    {location.pathname.startsWith("/incursion/v2") ? <IncursionV2 /> : location.pathname.startsWith("/incursion") ? <Incursion /> : <App />}
  </React.StrictMode>
);
