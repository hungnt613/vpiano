import { useEffect, useRef, useState } from 'react'
import './HomeMenu.css'

function HomeMenu({ isSoundEnabled, onToggleSound, onReturnToPosition, virtualFingerEnabled, onToggleVirtualFinger }) {
  const [isOpen, setIsOpen] = useState(false)
  const [position, setPosition] = useState({ bottom: 180, left: 94 })
  const [isDragging, setIsDragging] = useState(false)
  const dragStartRef = useRef({ x: 0, y: 0, bottom: 180, left: 94 })
  const dragDistanceRef = useRef(0)
  const menuRef = useRef(null)
  const [vfPulse, setVfPulse] = useState(0)
  const prevVirtualFingerRef = useRef(virtualFingerEnabled)

  useEffect(() => {
    if (!isOpen) return

    const handleClickOutside = (event) => {
      if (!menuRef.current?.contains(event.target)) {
        setIsOpen(false)
      }
    }

    window.addEventListener('click', handleClickOutside)
    return () => window.removeEventListener('click', handleClickOutside)
  }, [isOpen])

  useEffect(() => {
    if (prevVirtualFingerRef.current !== virtualFingerEnabled) {
      prevVirtualFingerRef.current = virtualFingerEnabled
      setVfPulse((p) => p + 1)
    }
  }, [virtualFingerEnabled])

  const handleToggleSound = () => {
    onToggleSound()
    setIsOpen(false)
  }

  const handleReturnToPosition = () => {
    setIsOpen(false)
    if (onReturnToPosition) onReturnToPosition()
  }

  const handleToggleVirtualFinger = () => {
    onToggleVirtualFinger()
    setIsOpen(false)
  }

  const handlePointerDown = (e) => {
    if (e.target.closest('.home-menu-popup')) return
    setIsDragging(true)
    dragStartRef.current = {
      x: e.clientX,
      y: e.clientY,
      bottom: position.bottom,
      left: position.left,
    }
    e.currentTarget.setPointerCapture(e.pointerId)
  }

  const handlePointerMove = (e) => {
    if (!isDragging) return
    const { x, y, bottom, left } = dragStartRef.current
    const dx = e.clientX - x
    const dy = e.clientY - y
    const distance = Math.sqrt(dx * dx + dy * dy)

    dragDistanceRef.current = distance

    const newBottom = bottom - dy
    const newLeft = left + (dx / window.innerWidth) * 100

    setPosition({
      bottom: Math.max(0, Math.min(newBottom, window.innerHeight - 60)),
      left: Math.max(0, Math.min(newLeft, 100)),
    })
  }

  const handlePointerUp = () => {
    setIsDragging(false)
  }

  const handleButtonClick = () => {
    // Chỉ hiển thị menu nếu không phải drag (khoảng cách < 5px)
    if (dragDistanceRef.current < 5) {
      setIsOpen(!isOpen)
    }
    dragDistanceRef.current = 0
  }

  // Mặc định: âm thanh bật, ngón tay ảo tắt
  const nonDefaultCount =
    (isSoundEnabled ? 0 : 1) + (virtualFingerEnabled ? 1 : 0)

  return (
    <div
      className="home-menu"
      ref={menuRef}
      style={{
        bottom: `${position.bottom}px`,
        left: `${position.left}%`,
      }}
    >
      <button
        key={vfPulse}
        className="home-button"
        type="button"
        aria-label="Mở menu"
        aria-expanded={isOpen}
        onClick={handleButtonClick}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerUp}
      >
        {nonDefaultCount > 0 && (
          <span className="home-button-badge">{nonDefaultCount}</span>
        )}
      </button>

      {isOpen && (
        <div className="home-menu-popup">
          <button
            className="home-menu-item"
            type="button"
            aria-label={isSoundEnabled ? 'Tắt tiếng' : 'Bật tiếng'}
            onClick={handleToggleSound}
          >
            <svg viewBox="0 0 24 24" aria-hidden="true">
              {isSoundEnabled ? (
                <path d="M11 5 6 9H3v6h3l5 4V5Zm4.5 3.5a5 5 0 0 1 0 7m3-10a9 9 0 0 1 0 13" />
              ) : (
                <path d="M11 5 6 9H3v6h3l5 4V5ZM16 9l5 6m0-6-5 6" />
              )}
            </svg>
            <span>{isSoundEnabled ? 'Tắt tiếng' : 'Bật tiếng'}</span>
          </button>
          {onReturnToPosition && (
            <button
              className="home-menu-item"
              type="button"
              aria-label="Về vị trí hiện tại"
              onClick={handleReturnToPosition}
            >
              <svg viewBox="0 0 24 24" aria-hidden="true">
                <circle cx="12" cy="12" r="8" />
                <circle cx="12" cy="12" r="2" fill="currentColor" stroke="none" />
              </svg>
              <span>Về vị trí hiện tại</span>
            </button>
          )}
          <button
            className="home-menu-item"
            type="button"
            aria-label={virtualFingerEnabled ? 'Tắt ngón tay ảo' : 'Bật ngón tay ảo'}
            onClick={handleToggleVirtualFinger}
          >
            <svg viewBox="0 0 24 24" aria-hidden="true">
              {virtualFingerEnabled ? (
                <path d="M5 10c0-2.2 1.3-4 3-4 .3 0 .6.1.9.2.4-1.6 1.9-2.8 3.6-2.8 2.2 0 4 1.8 4 4v6c0 1.1.9 2 2 2h1c.6 0 1-.4 1-1s-.4-1-1-1h-1v-6c0-3.3-2.7-6-6-6-1.8 0-3.5.8-4.6 2.1-.6-.3-1.3-.5-2.1-.5C4.5 3 3 4.5 3 6.3V18c0 1.1.9 2 2 2h8c1.1 0 2-.9 2-2s-.9-2-2-2H5v-6z" />
              ) : (
                <path d="M5 10c0-2.2 1.3-4 3-4 .3 0 .6.1.9.2.4-1.6 1.9-2.8 3.6-2.8 2.2 0 4 1.8 4 4m0 0v6c0 1.1.9 2 2 2h1c.6 0 1-.4 1-1s-.4-1-1-1h-1v-6c0-3.3-2.7-6-6-6-1.8 0-3.5.8-4.6 2.1-.6-.3-1.3-.5-2.1-.5C4.5 3 3 4.5 3 6.3V18c0 1.1.9 2 2 2h8c1.1 0 2-.9 2-2s-.9-2-2-2H5v-6" />
              )}
            </svg>
            <span>{virtualFingerEnabled ? 'Tắt ngón tay ảo' : 'Bật ngón tay ảo'}</span>
          </button>
        </div>
      )}
    </div>
  )
}

export default HomeMenu
