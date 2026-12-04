import { useEffect, useMemo, useRef, useState } from 'react'
import { generateKeyList } from './audio/generateKeyList.js'
import HomeMenu from './HomeMenu.jsx'

const STEP_PX = 48
const MIN_BAR_PX = 8
const noSkippedSteps = new Map()
const LABEL_EVERY_STEPS = 4 // trùng với các vạch ngang của .fall-layer

const allKeys = generateKeyList().keys
const whiteCount = allKeys.filter((key) => !key.isBlack).length
const whiteWidth = 100 / whiteCount
const blackWidth = whiteWidth * 0.6

const whiteKeyList = []
const blackKeyList = []
const keyGeometry = new Map()
allKeys.forEach((key) => {
  const whiteBefore = whiteKeyList.length
  if (key.isBlack) {
    const geometry = { left: whiteBefore * whiteWidth - blackWidth / 2, width: blackWidth }
    keyGeometry.set(key.midi, geometry)
    blackKeyList.push({ ...key, ...geometry })
  } else {
    const geometry = { left: whiteBefore * whiteWidth, width: whiteWidth }
    keyGeometry.set(key.midi, geometry)
    whiteKeyList.push({ ...key, ...geometry })
  }
})
const keyLabels = new Map(allKeys.map((key) => [key.midi, key.label]))
const octaveLines = whiteKeyList.filter((key) => key.midi % 12 === 0)

function formatTime(seconds, decimals) {
  const total = Number(seconds.toFixed(decimals))
  const minutes = Math.floor(total / 60)
  const rest = (total - minutes * 60).toFixed(decimals).padStart(decimals ? 4 : 2, '0')
  return `${minutes}:${rest}`
}

function hexToRgba(hex, alpha) {
  const normalized = hex.replace('#', '')
  const full = normalized.length === 3 ? normalized.split('').map((c) => c + c).join('') : normalized
  const value = parseInt(full, 16)
  const r = (value >> 16) & 255
  const g = (value >> 8) & 255
  const b = value & 255
  return `rgba(${r}, ${g}, ${b}, ${alpha})`
}

function FallingNotes({
  items,
  skippedByStep = noSkippedSteps,
  stepIndex,
  interval,
  isPlaying,
  hasTimedPlayback,
  activeMidis,
  fileName,
  canRecord,
  isRecording,
  isTriggered,
  recorderZoom = false,
  recorderBadge = 0,
  isBusy,
  toastMessage,
  onToggleRecord,
  onScrollStateChange,
  onSetScrollBySmooth,
  onPress,
  onRelease,
  onTogglePlay,
  isSoundEnabled,
  onToggleSound,
  onOpenLibrary,
  onOpenSettings,
  virtualFingerWidth = 52,
  virtualFingerOpacity = 0.16,
  virtualFingerColor = '#ffc828',
}) {
  const [virtualFingerEnabled, setVirtualFingerEnabled] = useState(() => {
    const saved = window.localStorage.getItem('vpiano-virtual-finger')
    return saved ? JSON.parse(saved) : false
  })

  const handleToggleVirtualFinger = () => {
    setVirtualFingerEnabled((prev) => {
      const next = !prev
      window.localStorage.setItem('vpiano-virtual-finger', JSON.stringify(next))
      if (next && isPlaying) onTogglePlay()
      return next
    })
  }

  const handleTogglePlay = () => {
    if (!isPlaying && virtualFingerEnabled) {
      setVirtualFingerEnabled(false)
      window.localStorage.setItem('vpiano-virtual-finger', JSON.stringify(false))
    }
    onTogglePlay()
  }

  const bars = useMemo(() => {
    const toBars = (group, index, isSkipped) =>
      group.map(([key, duration], noteIndex) => ({
        id: `${isSkipped ? 's' : 'p'}${index}-${noteIndex}-${key.midi}`,
        index,
        midi: key.midi,
        label: key.label,
        isBlack: key.isBlack,
        isSkipped,
        steps: hasTimedPlayback ? duration / interval : 1,
      }))
    const skippedBars = Array.from(skippedByStep, ([index, group]) => toBars(group, index, true)).flat()
    return [...skippedBars, ...items.flatMap((group, index) => toBars(group, index, false))]
  }, [items, skippedByStep, interval, hasTimedPlayback])

  const [userOffset, setUserOffset] = useState(0)
  const [isScrolling, setIsScrolling] = useState(false)
  const scrollTimer = useRef(null)
  const dragY = useRef(null)
  const bounds = useRef({ min: 0, max: 0 })

  useEffect(() => {
    if (onScrollStateChange) onScrollStateChange(isScrolling)
  }, [isScrolling, onScrollStateChange])

  const currentStep = Math.max(0, stepIndex)
  const isInRange = stepIndex >= 0 && stepIndex < items.length
  const offsetPx = isPlaying ? (currentStep + 1) * STEP_PX : isInRange ? stepIndex * STEP_PX : 0
  const maxOffsetPx = items.length * STEP_PX
  const totalOffsetPx = Math.min(maxOffsetPx, Math.max(0, offsetPx + userOffset))
  const elapsedSeconds = (Math.min(Math.max(0, stepIndex), items.length) * interval) / 1000
  const totalSeconds = (items.length * interval) / 1000
  const progressPercent = items.length > 0 ? Math.min(100, (offsetPx / STEP_PX / items.length) * 100) : 0
  // Progress based on actual scroll position (for progress bar display)
  const displayProgressPercent = items.length > 0 ? Math.min(100, (totalOffsetPx / STEP_PX / items.length) * 100) : 0
  const visibleSteps = Math.ceil(window.innerHeight / STEP_PX) + 2
  const viewStep = Math.max(0, Math.floor(totalOffsetPx / STEP_PX) - 1)
  const visibleBars = bars.filter(
    (bar) => bar.index <= viewStep + visibleSteps && bar.index + bar.steps >= viewStep - 1,
  )
  const labelDecimals = Number.isInteger((interval * LABEL_EVERY_STEPS) / 1000) ? 0 : 1
  const timeLabels = []
  for (
    let index = Math.floor(viewStep / LABEL_EVERY_STEPS) * LABEL_EVERY_STEPS;
    index <= viewStep + visibleSteps && index <= items.length;
    index += LABEL_EVERY_STEPS
  ) {
    timeLabels.push({ index, text: formatTime((index * interval) / 1000, labelDecimals) })
  }
  const isOffCurrent = Math.abs(totalOffsetPx - offsetPx) > 4

  // Get MIDI notes at current scroll position (top of viewport)
  const scrollPositionMidis = useMemo(() => {
    const topStep = viewStep
    return bars
      .filter((bar) => bar.index === topStep)
      .map((bar) => bar.midi)
  }, [bars, viewStep])

  useEffect(() => {
    bounds.current = { min: -offsetPx, max: maxOffsetPx - offsetPx }
  })

  useEffect(() => () => clearTimeout(scrollTimer.current), [])
  useEffect(() => () => clearTimeout(smoothScrollTimer.current), [])

  // Kéo/cuộn xuống (dy > 0) đưa các nốt phía trên (tương lai) rơi xuống; dy < 0 xem lại các nốt đã qua.
  const scrollBy = (dy) => {
    setIsScrolling(true)
    clearTimeout(scrollTimer.current)
    scrollTimer.current = setTimeout(() => setIsScrolling(false), 150)
    setUserOffset((prev) => Math.min(bounds.current.max, Math.max(bounds.current.min, prev + dy)))
  }

  const [isSmoothScrolling, setIsSmoothScrolling] = useState(false)
  const smoothScrollTimer = useRef(null)
  const scrollBySmooth = (dy) => {
    setIsSmoothScrolling(true)
    clearTimeout(smoothScrollTimer.current)
    smoothScrollTimer.current = setTimeout(() => setIsSmoothScrolling(false), 220)
    setUserOffset((prev) => Math.min(bounds.current.max, Math.max(bounds.current.min, prev + dy)))
  }

  useEffect(() => {
    if (onSetScrollBySmooth) onSetScrollBySmooth(() => scrollBySmooth(STEP_PX))
  }, [onSetScrollBySmooth])

  const handleWheel = (event) => scrollBy(-event.deltaY)

  const handlePointerDown = (event) => {
    if (event.target.closest('button')) return
    dragY.current = event.clientY
    event.currentTarget.setPointerCapture(event.pointerId)
  }

  const handlePointerMove = (event) => {
    if (dragY.current === null) return
    scrollBy(event.clientY - dragY.current)
    dragY.current = event.clientY
  }

  const handlePointerEnd = () => {
    dragY.current = null
  }

  return (
    <main className="fall-page">
      <header className="fall-header">
        <img
          className="fall-logo"
          src={`${import.meta.env.BASE_URL}favicon.svg`}
          alt="vpiano"
          width="20"
          height="20"
        />
        <button
          className="fall-progress-circle"
          role="progressbar"
          aria-label="Tiến trình phát"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={Math.round(displayProgressPercent)}
          style={{ '--progress': Math.round(displayProgressPercent) }}
          onClick={onOpenLibrary}
          type="button"
        >
          <span>{formatTime(Math.floor(elapsedSeconds), 0)}</span>
        </button>
        <div className="fall-center">
          <div className="fall-title-row">
            <span className="fall-time">{formatTime(Math.floor(elapsedSeconds), 0)}</span>
            <button
              className="fall-file-name"
              type="button"
              title="Mở thư viện"
              onClick={onOpenLibrary}
            >
              {fileName || 'vpiano'}
            </button>
            <span className="fall-time">{formatTime(Math.floor(totalSeconds), 0)}</span>
          </div>
          <button
            className="fall-progress-bar"
            role="progressbar"
            aria-label="Tiến trình phát"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={Math.round(displayProgressPercent)}
            style={{ '--progress': Math.round(displayProgressPercent) }}
            onClick={onOpenLibrary}
            type="button"
          >
            <span style={{ width: `${displayProgressPercent}%` }} />
          </button>
          <span className="fall-time fall-time-mobile">{formatTime(Math.floor(elapsedSeconds), 0)}</span>
        </div>
        <div className="fall-header-actions">
        {canRecord ? (
        <button
          className={`fall-header-button fall-record-button${isRecording ? ' is-recording' : ''}${isTriggered ? ' is-triggered' : ''}`}
          type="button"
          aria-label={isRecording ? 'Dừng ghi âm' : 'Ghi âm'}
          aria-pressed={isRecording}
          title={isRecording ? 'Dừng ghi âm' : 'Ghi âm'}
          disabled={isBusy}
          onClick={onToggleRecord}
        >
          <svg className={recorderZoom ? 'is-zooming' : ''} viewBox="0 0 24 24" aria-hidden="true">
            <circle cx="12" cy="12" r={isRecording ? 2 : 3.5} />
            {isRecording ? <circle className="fall-record-ring" cx="12" cy="12" r="11" /> : null}
          </svg>
          {recorderBadge > 0 && (
            <span className="fall-record-badge">{recorderBadge}</span>
          )}
        </button>
        ) : null}
        <button
          className="fall-header-button"
          type="button"
          aria-label={isPlaying ? 'Tạm dừng' : 'Phát'}
          aria-pressed={isPlaying}
          onClick={handleTogglePlay}
        >
          <svg viewBox="0 0 24 24" aria-hidden="true">
            {isPlaying ? (
              <path d="M7 5h4v14H7zM15 5h4v14h-4z" />
            ) : (
              <path d="M8 5v14l11-7z" />
            )}
          </svg>
        </button>
        <button
          className="fall-header-button"
          type="button"
          aria-label="Mở cài đặt"
          title="Cài đặt"
          onClick={onOpenSettings}
        >
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <path d="M3 6h18M3 12h18M3 18h18" />
          </svg>
        </button>
        </div>
      </header>

      <section
        className="fall-stage"
        aria-label="Các nốt đang rơi"
        onWheel={handleWheel}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerEnd}
        onPointerCancel={handlePointerEnd}
      >
        <div className="fall-octave-lines" aria-hidden="true">
          {octaveLines.map((key) => (
            <i key={key.midi} style={{ left: `${key.left}%` }} />
          ))}
        </div>
        <div
          className="fall-layer"
          aria-hidden="true"
          style={{
            height: `${(items.length + visibleSteps) * STEP_PX}px`,
            backgroundSize: `100% ${STEP_PX * 4}px`,
            transform: `translateY(${totalOffsetPx}px)`,
            transition:
              isScrolling ? 'none'
              : isSmoothScrolling ? 'transform 220ms ease-out'
              : isPlaying ? `transform ${interval}ms linear`
              : isRecording ? 'transform 150ms ease-out'
              : 'none',
          }}
        >
          {timeLabels.map((label) => (
            <span
              className="fall-time-label"
              key={label.index}
              style={{ bottom: `${label.index * STEP_PX}px` }}
            >
              {label.text}
            </span>
          ))}
          {visibleBars.map((bar) => {
            const geometry = keyGeometry.get(bar.midi)
            const height = Math.max(MIN_BAR_PX, bar.steps * STEP_PX - 2)
            return (
              <span
                className={`fall-note${bar.isBlack ? ' is-black' : ''}${bar.isSkipped ? ' is-skipped' : ''}`}
                key={bar.id}
                style={{
                  left: `${geometry.left}%`,
                  width: `${geometry.width}%`,
                  bottom: `${bar.index * STEP_PX}px`,
                  height: `${height}px`,
                }}
              >
                {height >= 18 ? <b>{bar.label}</b> : null}
              </span>
            )
          })}
        </div>
        {activeMidis.length > 0 ? (
          <div className="fall-active-notes" aria-live="polite">
            {[...new Set(activeMidis)]
              .sort((a, b) => a - b)
              .map((midi) => (
                <span key={midi}>{keyLabels.get(midi)}</span>
              ))}
          </div>
        ) : null}
      </section>

      <div className="fall-keyboard" role="group" aria-label="Bàn phím piano">
        {whiteKeyList.map((key) => (
          <div
            className={`fall-white-key${activeMidis.includes(key.midi) || scrollPositionMidis.includes(key.midi) ? ' is-active' : ''}`}
            key={key.midi}
            style={{ left: `${key.left}%`, width: `${key.width}%` }}
            onPointerDown={() => onPress(key.midi)}
            onPointerUp={() => onRelease(key.midi)}
            onPointerLeave={() => onRelease(key.midi)}
          >
            {key.midi === 60 ? <span>C4</span> : null}
          </div>
        ))}
        {blackKeyList.map((key) => (
          <div
            className={`fall-black-key${activeMidis.includes(key.midi) || scrollPositionMidis.includes(key.midi) ? ' is-active' : ''}`}
            key={key.midi}
            style={{ left: `${key.left}%`, width: `${key.width}%` }}
            onPointerDown={() => onPress(key.midi)}
            onPointerUp={() => onRelease(key.midi)}
            onPointerLeave={() => onRelease(key.midi)}
          />
        ))}

        {virtualFingerEnabled && (
          <div
            className="fall-virtual-fingers"
            style={{
              '--vf-width': `${virtualFingerWidth}px`,
              '--vf-bg': hexToRgba(virtualFingerColor, virtualFingerOpacity),
            }}
          >
            {allKeys
              .filter((key) => activeMidis.includes(key.midi) || scrollPositionMidis.includes(key.midi))
              .map((key) => {
                const geometry = keyGeometry.get(key.midi)
                const centerPercent = geometry.left + geometry.width / 2
                const isAtScrollPosition = scrollPositionMidis.includes(key.midi)
                return (
                  <div
                    key={`vfinger-${key.midi}`}
                    className="fall-virtual-finger"
                    style={{
                      left: `${centerPercent}%`,
                    }}
                    onPointerDown={() => {
                      onPress(key.midi)
                      if (isAtScrollPosition && !isPlaying) scrollBySmooth(STEP_PX)
                    }}
                    onPointerUp={() => onRelease(key.midi)}
                    onPointerLeave={() => onRelease(key.midi)}
                  />
                )
              })}
          </div>
        )}
      </div>

      {toastMessage ? (
        <div className="practice-toast" role="alert">
          {toastMessage}
        </div>
      ) : null}

      <HomeMenu
        isSoundEnabled={isSoundEnabled}
        onToggleSound={onToggleSound}
        onReturnToPosition={() => setUserOffset(0)}
        virtualFingerEnabled={virtualFingerEnabled}
        onToggleVirtualFinger={handleToggleVirtualFinger}
      />
    </main>
  )
}

export default FallingNotes
