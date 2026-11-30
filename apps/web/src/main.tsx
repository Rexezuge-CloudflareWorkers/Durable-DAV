import React from 'react';
import ReactDOM from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
import { configureClassMerge } from '@rexezuge/web';
import { twMerge } from 'tailwind-merge';
import './i18n';
import SpaApp from './SpaApp';
import './globals.css';

// Register Tailwind's merger once; the kit's `cn` (Button, Card, Input ...) then resolves class conflicts with it.
configureClassMerge(twMerge);

ReactDOM.createRoot(document.querySelector('#root')!).render(
  <React.StrictMode>
    <BrowserRouter>
      <SpaApp />
    </BrowserRouter>
  </React.StrictMode>,
);
