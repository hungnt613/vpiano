import { useEffect, useRef, useState } from 'react'
import './HomeMenu.css'

function HomeMenu({ isSoundEnabled, onToggleSound, onReturnToPosition }) {
  const [isOpen, setIsOpen] = useState(false)
  const [position, setPosition] = useState({ bottom: 125, left: 94 })
  const [isDragging, setIsDragging] = useState(false)
  const dragStartRef = useRef({ x: 0, y: 0, bottom: 125, left: 94 })
  const dragDistanceRef = useRef(0)
  const menuRef = useRef(null)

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

  const handleToggleSound = () => {
    onToggleSound()
    setIsOpen(false)
  }

  const handleReturnToPosition = () => {
    setIsOpen(false)
    if (onReturnToPosition) onReturnToPosition()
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
        className="home-button"
        type="button"
        aria-label="Mở menu"
        aria-expanded={isOpen}
        onClick={handleButtonClick}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerUp}
      />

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
        </div>
      )}
    </div>
  )
}

export default HomeMenu
