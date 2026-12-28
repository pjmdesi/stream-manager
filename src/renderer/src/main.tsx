import React, { Component } from 'react'
import ReactDOM from 'react-dom/client'
import App from './App'
import { StoreProvider } from './context/StoreContext'
import { WatcherProvider } from './context/WatcherContext'
import { ConversionProvider } from './context/ConversionContext'
import { OpenItemsProvider } from './context/OpenItemsContext'
import './assets/index.css'
import { restoreStartupTheme } from './themes/startup'
import { installPageLog, logPageCrash } from './lib/pageLog'

// The theme of the last run, before anything is rendered (APP-86).
restoreStartupTheme()

// Top-level fallback: shown when the entire app tree crashes (e.g. a broken context provider).
// Always renders window controls so the user can close the app.
class AppErrorBoundary extends Component<{ children: React.ReactNode }, { error: Error | null }> {
  constructor(props: { children: React.ReactNode }) {
    super(props)
    this.state = { error: null }
  }
  static getDerivedStateFromError(error: Error) { return { error } }
  // Into the app log, with the component stack (IDEA-6).
  componentDidCatch(error: Error, info: React.ErrorInfo) { logPageCrash('The app crashed', error, info.componentStack) }
  render() {
    if (this.state.error) {
      return (
        <div className="flex flex-col h-screen bg-page text-primary">
          <div
            className="flex items-center justify-between h-10 bg-sidebar border-b border-line-soft px-4 shrink-0"
            style={{ WebkitAppRegion: 'drag' } as React.CSSProperties}
          >
            <span className="font-heading text-sm font-semibold text-accent-400 tracking-wide">Stream Manager</span>
            <div
              className="flex items-center gap-1"
              style={{ WebkitAppRegion: 'no-drag' } as React.CSSProperties}
            >
              <button
                onClick={() => window.api.windowMinimize()}
                className="p-1.5 btn-shape hover-layer text-secondary hover:text-label transition-colors"
              >―</button>
              <button
                onClick={() => window.api.windowClose()}
                className="p-1.5 btn-shape window-close text-secondary transition-colors"
              >✕</button>
            </div>
          </div>
          <div className="flex flex-col items-center justify-center flex-1 gap-4 text-center px-8">
            <p className="text-sm text-label font-medium">The app encountered an unexpected error.</p>
            <p className="text-xs text-secondary font-mono break-all max-w-lg">{this.state.error.message}</p>
            <button
              onClick={() => window.location.reload()}
              className="px-3 py-1.5 btn-shape text-xs bg-fill hover-layer text-label transition-colors"
            >
              Reload app
            </button>
          </div>
        </div>
      )
    }
    return this.props.children
  }
}

// Swallow the benign "ResizeObserver loop completed with undelivered
// notifications" warning. Chromium fires it whenever a resize observation is
// deferred to the next frame — normal behavior, not an app bug — but it spams
// the console and trips Vite's dev error overlay. The actual loop-prevention
// lives in the observers themselves (e.g. the auto-grow textarea's width-only
// guard); this only quiets the noise.
const RO_NOISE = /^ResizeObserver loop (completed with undelivered notifications|limit exceeded)/
window.addEventListener('error', (e) => {
  if (RO_NOISE.test(e.message)) {
    e.stopImmediatePropagation()
    e.preventDefault()
  }
})

// The page's errors and warnings join the app log (IDEA-6). After the
// listener above, so the ResizeObserver noise is stopped before it.
installPageLog()

ReactDOM.createRoot(document.getElementById('root') as HTMLElement).render(
  <React.StrictMode>
    <AppErrorBoundary>
      <StoreProvider>
        <WatcherProvider>
          <ConversionProvider>
            <OpenItemsProvider>
              <App />
            </OpenItemsProvider>
          </ConversionProvider>
        </WatcherProvider>
      </StoreProvider>
    </AppErrorBoundary>
  </React.StrictMode>
)
