import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import '@fontsource/barlow-semi-condensed/latin-500.css'
import '@fontsource/barlow-semi-condensed/latin-600.css'
import '@fontsource/barlow-semi-condensed/latin-700.css'
import '@fontsource/barlow-semi-condensed/latin-800.css'
// No .css on these two: see ui/theme/fontsource.d.ts
import '@fontsource/big-shoulders-display/latin-900'
import '@fontsource/big-shoulders-stencil-display/latin-900'
import '@fontsource/permanent-marker/latin-400.css'
import './index.css'
import './ui/parts/parts.css'
import App from './App'

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
