import { useEffect, useRef } from 'react'
import type { ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { AnimatePresence, motion, useReducedMotion } from 'motion/react'
import { X } from 'lucide-react'

interface Props {
  open: boolean
  onClose: () => void
  label: string
  header: ReactNode
  children: ReactNode
}

const DRAWER: [number, number, number, number] = [0.32, 0.72, 0, 1]

/**
 * Side sheet that enters and leaves along the same path (from the right). The panel is a
 * thick glass material over a dimming scrim, so focus moves to it. Escape or the scrim closes it,
 * and focus returns to whatever opened it.
 */
export function Sheet({ open, onClose, label, header, children }: Props) {
  const reduce = useReducedMotion()
  const panel = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!open) return
    const opener = document.activeElement as HTMLElement | null
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
    }
    document.addEventListener('keydown', onKey)
    // Lock page scroll without the scrollbar jump: reserve its width.
    const gap = window.innerWidth - document.documentElement.clientWidth
    const prev = { overflow: document.body.style.overflow, pad: document.body.style.paddingRight }
    document.body.style.overflow = 'hidden'
    document.body.style.paddingRight = `${gap}px`
    const t = setTimeout(() => panel.current?.focus(), 30)
    return () => {
      clearTimeout(t)
      document.removeEventListener('keydown', onKey)
      document.body.style.overflow = prev.overflow
      document.body.style.paddingRight = prev.pad
      opener?.focus?.()
    }
  }, [open, onClose])

  return createPortal(
    <AnimatePresence>
      {open && (
        <div className="sheet-root">
          <motion.div
            className="sheet-scrim"
            onClick={onClose}
            initial={{ opacity: 0 }}
            animate={{ opacity: 1, transition: { duration: 0.3, ease: DRAWER } }}
            exit={{ opacity: 0, transition: { duration: 0.22, ease: DRAWER } }}
          />
          <motion.div
            ref={panel}
            role="dialog"
            aria-modal="true"
            aria-label={label}
            tabIndex={-1}
            className="sheet glass-strong"
            initial={reduce ? { opacity: 0 } : { x: '104%' }}
            animate={reduce ? { opacity: 1 } : { x: 0 }}
            // Exit is quicker than entry: the system responding, not the user deciding.
            exit={
              reduce
                ? { opacity: 0, transition: { duration: 0.16 } }
                : { x: '104%', transition: { duration: 0.3, ease: DRAWER } }
            }
            transition={{ duration: reduce ? 0.2 : 0.42, ease: DRAWER }}
          >
            <div className="sheet-head">
              <div style={{ minWidth: 0 }}>{header}</div>
              <button type="button" className="icon-btn" onClick={onClose} aria-label="Close details">
                <X size={18} aria-hidden="true" />
              </button>
            </div>
            <div className="sheet-body">{children}</div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>,
    document.body,
  )
}
