import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App';
import { ControllerContext } from './context';
import { Controller } from './controller';
import { Store } from './store';
import './style.css';

const store = new Store();
const controller = new Controller(store);
controller.start();

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <ControllerContext.Provider value={controller}>
      <App />
    </ControllerContext.Provider>
  </StrictMode>,
);
