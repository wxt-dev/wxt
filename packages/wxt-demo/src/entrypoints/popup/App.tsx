import { useState } from 'react';

import reactLogo from '@/assets/react.svg';
import wxtLogo from '@/assets/wxt.svg';

import './App.css';

function App() {
  const [count, setCount] = useState(0);

  return (
    <>
      <div>
        <a href="https://wxt.dev" target="_blank">
          <img src={wxtLogo} className="logo" alt="WXT logo" />
        </a>
        <a href="https://react.dev" target="_blank">
          <img src={reactLogo} className="logo react" alt="React logo" />
        </a>
      </div>
      <h1>WXT + React</h1>
      <div className="card">
        <div className="buttons">
          <button onClick={() => setCount((count) => count + 1)}>
            count is {count}
          </button>
          <button
            onClick={() => {
              browser.tabs.create({
                url: browser.runtime.getURL('/sandbox.html'),
              });
            }}
          >
            Open sandbox
          </button>
        </div>
        <p>
          Edit <code>src/entrypoints/popup/App.tsx</code> and save to test HMR
        </p>
      </div>
      <p className="read-the-docs">
        Click on the WXT and React logos to learn more
      </p>
    </>
  );
}

export default App;
