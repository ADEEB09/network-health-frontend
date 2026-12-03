import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { domAnimation, LazyMotion, MotionConfig } from 'motion/react'
// Inter with optical sizing: tighter "display" cuts at large sizes, open text cuts small.
import '@fontsource-variable/inter/opsz.css'
import './index.css'
import App from './App.tsx'
import { APP_NAME } from './config'

document.title = APP_NAME

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    {/* Motion follows the OS "reduce motion" setting for every animation it runs. */}
    <LazyMotion features={domAnimation} strict>
      <MotionConfig reducedMotion="user">
        <App />
      </MotionConfig>
    </LazyMotion>
  </StrictMode>,
)
