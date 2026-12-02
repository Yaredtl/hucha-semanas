import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'

// Fuentes alojadas en el proyecto (subconjunto latino: incluye tildes, ñ y €).
import '@fontsource/bricolage-grotesque/latin-600.css'
import '@fontsource/bricolage-grotesque/latin-700.css'
import '@fontsource/bricolage-grotesque/latin-800.css'
import '@fontsource/instrument-sans/latin-400.css'
import '@fontsource/instrument-sans/latin-500.css'
import '@fontsource/instrument-sans/latin-600.css'
import '@fontsource/instrument-sans/latin-700.css'
import '@fontsource/dm-mono/latin-400.css'
import '@fontsource/dm-mono/latin-500.css'

import './styles/tokens.css'
import './styles/base.css'
import './styles/components.css'

import App from './App'
import { requestPersistentStorage } from './state/pwa'
import { UIProvider } from './state/ui'

// iOS/Safari puede borrar el almacenamiento de webs poco usadas: se pide que sea persistente.
requestPersistentStorage()

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <UIProvider>
      <App />
    </UIProvider>
  </StrictMode>,
)
