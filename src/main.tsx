import React from 'react'
import ReactDOM from 'react-dom/client'
import App from './App'
import './index.css'

async function start() {
  if (import.meta.env.PROD && 'serviceWorker' in navigator) {
    try {
      await navigator.serviceWorker.register('/service-worker.js')
      await navigator.serviceWorker.ready
      if (!navigator.serviceWorker.controller) {
        await new Promise<void>((resolve) => {
          const timeout = setTimeout(resolve, 5000)
          navigator.serviceWorker.addEventListener('controllerchange', () => {
            clearTimeout(timeout)
            resolve()
          }, { once: true })
        })
      }
    } catch (error) {
      console.error('Offline support could not be started:', error)
    }
  }
  ReactDOM.createRoot(document.getElementById('root')!).render(
    <React.StrictMode>
      <App />
    </React.StrictMode>
  )
}

void start()
