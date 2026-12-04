import { useEffect, useMemo, useRef, useState } from 'react'
import { generateKeyList } from './audio/generateKeyList.js'
import { parseMidiFile } from './audio/parseMidiFile.js'
import { parseSampleMidiJson } from './audio/parseSampleMidiJson.js'
import { audioFileToSampleJson } from './audio/audioToMidi.js'
import { deleteSong, listSavedSongs, saveSong } from './audio/songStore.js'
import { defaultTriggerSettings, startSoundTrigger } from './audio/soundTrigger.js'
import { startKeepAlive } from './audio/keepAlive.js'
import { loadPianoSamples, pickPianoSample } from './audio/pianoSamples.js'
import FallingNotes from './FallingNotes.jsx'
import Library from './Library.jsx'
import sampleMidiJson from '../sample.json'
import './App.css'

const MAX_GAIN = 0.5
// Bật/tắt chức năng ghi âm (nút trên header và mục cài đặt).
const ENABLE_RECORDING = true
const LISTEN_BLINK_MS = 180
const RESUME_TIMEOUT_MS = 150
const DEFAULT_SONG_STORAGE_KEY = 'vpiano-default-song'
const MIN_NOTE_STORAGE_KEY = 'vpiano-min-note-ms'
const VF_WIDTH_STORAGE_KEY = 'vpiano-vf-width'
const VF_OPACITY_STORAGE_KEY = 'vpiano-vf-opacity'
const VF_COLOR_STORAGE_KEY = 'vpiano-vf-color'
const SETTINGS_SCROLL_STORAGE_KEY = 'vpiano-settings-scroll'
// Mọi tệp .mid đặt trong src/songs sẽ tự xuất hiện trong thư viện cùng các bài người dùng đã nhập.
const songs = Object.entries(import.meta.glob('./songs/*.mid', { query: '?url', import: 'default', eager: true }))
  .map(([path, url]) => ({ name: path.split('/').pop(), url }))
  .sort((left, right) => left.name.localeCompare(right.name))
const builtinEntries = songs.map((song) => ({ id: `builtin:${song.name}`, name: song.name, isSaved: false, song }))
const savedEntry = (record) => ({ id: `saved:${record.id}`, name: record.name, isSaved: true, record })
const loadEntryKeyList = async (entry) => {
  if (!entry.isSaved) return parseMidiFile(await (await fetch(entry.song.url)).arrayBuffer())
  return entry.record.kind === 'midi' ? parseMidiFile(entry.record.data) : parseSampleMidiJson(entry.record.data)
}
const noteNames =['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B']
const audioKeys = generateKeyList().keys
const defaultPlaybackItems = audioKeys.map((key) => [[key, 500]])

function App() {
  const audioContextRef = useRef(null)
  const pianoSamplesRef = useRef(null)
  const audioDecodeRequestRef = useRef(0)
  const soundEnabledRef = useRef(true)
  const mutedByRecordingRef = useRef(false)
  const volumeRef = useRef(70)
  const playbackIntervalRef = useRef(500)
  const sequenceIndexRef = useRef(0)
  const sequenceCurrentMidisRef = useRef([])
  const sequenceTimerRef = useRef(null)
  const activeNotesRef = useRef(new Map())
  const sequenceActiveNotesRef = useRef(new Set())
  const noteTimersRef = useRef(new Map())
  const sequenceCompletedRef = useRef(false)
  const toastTimerRef = useRef(null)
  const listenerRef = useRef(null)
  const listenSettingsRef = useRef(defaultTriggerSettings)
  const blinkTimerRef = useRef(null)
  const playbackItemsRef = useRef([])
  const settingsPageRef = useRef(null)
  const [activeMidis, setActiveMidis] = useState([])
  const [isPlaying, setIsPlaying] = useState(false)
  const [playbackInterval, setPlaybackInterval] = useState(500)
  const [minNoteMs, setMinNoteMs] = useState(() => {
    const saved = Number(window.localStorage.getItem(MIN_NOTE_STORAGE_KEY))
    return Number.isFinite(saved) && saved >= 0 ? saved : 0
  })
  const [vfWidth, setVfWidth] = useState(() => {
    const saved = Number(window.localStorage.getItem(VF_WIDTH_STORAGE_KEY))
    return Number.isFinite(saved) && saved > 0 ? saved : 52
  })
  const [vfOpacity, setVfOpacity] = useState(() => {
    const saved = Number(window.localStorage.getItem(VF_OPACITY_STORAGE_KEY))
    return Number.isFinite(saved) && saved >= 0 && saved <= 1 ? saved : 0.16
  })
  const [vfColor, setVfColor] = useState(() => {
    return window.localStorage.getItem(VF_COLOR_STORAGE_KEY) || '#ffc828'
  })
  const [isSettingsOpen, setIsSettingsOpen] = useState(false)
  const [activeSettingsSection, setActiveSettingsSection] = useState('audio-settings')
  const [isLibraryOpen, setIsLibraryOpen] = useState(false)
  const [songError, setSongError] = useState('')
  const [isMobileSettingsMenuOpen, setIsMobileSettingsMenuOpen] = useState(false)
  const [sequenceStepIndex, setSequenceStepIndex] = useState(-1)
  const [isSoundEnabled, setIsSoundEnabled] = useState(true)
  const [volume, setVolume] = useState(70)
  const [savedSongs, setSavedSongs] = useState([])
  const [activeSongId, setActiveSongId] = useState('')
  const [sampleKeyList, setSampleKeyList] = useState(() => parseSampleMidiJson(sampleMidiJson))
  const [defaultFileName, setDefaultFileName] = useState('')
  const defaultSongRequestRef = useRef(0)
  const [importingKind, setImportingKind] = useState('')
  const [audioProgress, setAudioProgress] = useState(0)
  const [importError, setImportError] = useState('')
  const [toastMessage, setToastMessage] = useState('')
  const [isRecording, setIsRecording] = useState(false)
  const [isTriggered, setIsTriggered] = useState(false)
  const [listenSettings, setListenSettings] = useState(defaultTriggerSettings)
  const [isListenSoundEnabled, setIsListenSoundEnabled] = useState(true)
  const listenSoundEnabledRef = useRef(true)
  const listenNotesRef = useRef([])
  const stopKeepAliveRef = useRef(null)
  const currentFileName = defaultFileName
  const sourceItems = sampleKeyList.length ? sampleKeyList : defaultPlaybackItems
  const hasTimedPlayback = sampleKeyList.length > 0
  const libraryEntries = useMemo(
    () => [...builtinEntries, ...savedSongs.map(savedEntry)].sort((left, right) => left.name.localeCompare(right.name)),
    [savedSongs],
  )
  const { playbackItems, skippedByStep } = useMemo(() => {
    if (!hasTimedPlayback || minNoteMs <= 0) return { playbackItems: sourceItems, skippedByStep: new Map() }

    // Phím bị bỏ được gắn vào bước phát kế tiếp để khối phím trôi vẫn hiển thị được chúng.
    const keptItems = []
    const skipped = new Map()
    let pending = []
    sourceItems.forEach((item) => {
      const kept = item.filter(([, duration]) => duration >= minNoteMs)
      pending.push(...item.filter(([, duration]) => duration < minNoteMs))
      if (kept.length === 0) return
      if (pending.length > 0) {
        skipped.set(keptItems.length, pending)
        pending = []
      }
      keptItems.push(kept)
    })
    if (pending.length > 0) skipped.set(keptItems.length, pending)
    return { playbackItems: keptItems, skippedByStep: skipped }
  }, [sourceItems, hasTimedPlayback, minNoteMs])
  const ensureKeepAlive = (context) => {
    if (context.state === 'running') stopKeepAliveRef.current ??= startKeepAlive(context)
  }

  const startNote = async (midi) => {
    if (!soundEnabledRef.current || activeNotesRef.current.has(midi)) return

    const AudioContext = window.AudioContext || window.webkitAudioContext
    if (!AudioContext) return

    if (!audioContextRef.current) {
      audioContextRef.current = new AudioContext()
    }

    const context = audioContextRef.current
    if (context.state !== 'running') {
      // pointerdown chuột không được tính là thao tác người dùng nên resume() có thể treo; chờ ngắn rồi bỏ qua
      // để không có nốt bị phát muộn và kẹt khi phím đã nhả.
      await Promise.race([context.resume(), new Promise((resolve) => window.setTimeout(resolve, RESUME_TIMEOUT_MS))])
      if (context.state !== 'running') {
        showToast('Trình duyệt đang chặn âm thanh. Hãy bấm vào trang rồi thử lại.')
        return
      }
    }

    ensureKeepAlive(context)

    const frequency = 440 * 2 ** ((midi - 69) / 12)
    const gain = context.createGain()
    const now = context.currentTime

    gain.gain.setValueAtTime(0.0001, now)
    gain.gain.exponentialRampToValueAtTime(Math.max((volumeRef.current / 100) * MAX_GAIN, 0.0001), now + 0.008)
    gain.connect(context.destination)

    const pianoSample = pickPianoSample(pianoSamplesRef.current, midi)
    if (pianoSample) {
      const source = context.createBufferSource()
      source.buffer = pianoSample.buffer
      source.playbackRate.setValueAtTime(pianoSample.playbackRate, now)
      source.connect(gain)
      source.onended = () => {
        if (activeNotesRef.current.get(midi)?.source !== source) return
        activeNotesRef.current.delete(midi)
        sequenceActiveNotesRef.current.delete(midi)
        setActiveMidis((currentMidis) => currentMidis.filter((currentMidi) => currentMidi !== midi))
      }
      activeNotesRef.current.set(midi, { sources: [source], source, gain })
      source.start(now)
      return
    }

    const oscillator = context.createOscillator()
    const overtone = context.createOscillator()
    const overtoneGain = context.createGain()
    oscillator.type = 'triangle'
    oscillator.frequency.setValueAtTime(frequency, now)
    overtone.type = 'sine'
    overtone.frequency.setValueAtTime(frequency * 2, now)
    overtoneGain.gain.setValueAtTime(0.035, now)
    oscillator.connect(gain)
    overtone.connect(overtoneGain)
    overtoneGain.connect(gain)
    oscillator.start(now)
    overtone.start(now)

    activeNotesRef.current.set(midi, { sources: [oscillator, overtone], gain })
  }

  const stopNote = (midi, releaseDuration = 0.18) => {
    const noteTimer = noteTimersRef.current.get(midi)
    if (noteTimer !== undefined) {
      window.clearTimeout(noteTimer)
      noteTimersRef.current.delete(midi)
    }
    sequenceActiveNotesRef.current.delete(midi)

    const note = activeNotesRef.current.get(midi)
    const context = audioContextRef.current
    if (!note || !context) return

    const now = context.currentTime
    note.gain.gain.cancelScheduledValues(now)
    note.gain.gain.setValueAtTime(Math.max(note.gain.gain.value, 0.0001), now)
    note.gain.gain.exponentialRampToValueAtTime(0.0001, now + releaseDuration)
    note.sources.forEach((source) => source.stop(now + releaseDuration + 0.01))
    activeNotesRef.current.delete(midi)
  }

  const pressNote = (midi, isPlayable = true) => {
    const expectedMidis = sequenceCurrentMidisRef.current
    if (isPlaying && expectedMidis.length > 0 && !expectedMidis.includes(midi)) {
      const expectedLabels = expectedMidis
        .map((expectedMidi) => `${noteNames[expectedMidi % 12]}${Math.floor(expectedMidi / 12) - 1}`)
        .join(' + ')
      setToastMessage(`Sai phím. Đã dừng tự phát; nốt cần chơi là ${expectedLabels}.`)
      if (toastTimerRef.current !== null) {
        window.clearTimeout(toastTimerRef.current)
      }
      toastTimerRef.current = window.setTimeout(() => {
        setToastMessage('')
        toastTimerRef.current = null
      }, 3000)
      setActiveMidis([])
      setIsPlaying(false)
      return
    }

    setActiveMidis((currentMidis) =>
      isPlaying ? currentMidis : currentMidis.includes(midi) ? currentMidis : [...currentMidis, midi],
    )
    if (isPlayable) void startNote(midi)
  }

  const releaseNote = (midi) => {
    const currentSequenceMidis = isPlaying ? sequenceCurrentMidisRef.current : []
    setActiveMidis(currentSequenceMidis)
    if (!currentSequenceMidis.includes(midi)) stopNote(midi)
  }

  const showToast = (message) => {
    setToastMessage(message)
    if (toastTimerRef.current !== null) {
      window.clearTimeout(toastTimerRef.current)
    }
    toastTimerRef.current = window.setTimeout(() => {
      setToastMessage('')
      toastTimerRef.current = null
    }, 3000)
  }

  const importSong = async (event, kind) => {
    const selectedFile = event.currentTarget.files?.[0] ?? null
    event.currentTarget.value = ''
    if (!selectedFile) return

    const requestId = audioDecodeRequestRef.current + 1
    audioDecodeRequestRef.current = requestId
    const isStale = () => audioDecodeRequestRef.current !== requestId
    setImportError('')
    setSongError('')
    setAudioProgress(0)
    setImportingKind(kind)

    try {
      const fileData = await selectedFile.arrayBuffer()
      let record
      if (kind === 'midi') {
        if (parseMidiFile(fileData).length === 0) {
          setImportError('Tệp MIDI không có nốt trong dải 88 phím A0–C8.')
          return
        }
        record = { name: selectedFile.name, kind, data: fileData }
      } else {
        const sampleJson = await audioFileToSampleJson(fileData, selectedFile.name, (percent) => {
          if (!isStale()) setAudioProgress(Math.round(percent * 100))
        })
        if (isStale()) return
        if (parseSampleMidiJson(sampleJson).length === 0) {
          setImportError('Không nhận diện được nốt nhạc nào trong tệp này.')
          return
        }
        record = { name: selectedFile.name, kind, data: sampleJson }
      }

      let saved
      try {
        saved = await saveSong(record)
      } catch {
        setImportError('Không lưu được tệp vào trình duyệt.')
        return
      }
      if (isStale()) return
      setSavedSongs(await listSavedSongs())
      await selectEntry(savedEntry(saved))
    } catch {
      if (isStale()) return
      setImportError(
        kind === 'midi'
          ? 'Không thể đọc tệp này. Hãy chọn một tệp MIDI hợp lệ.'
          : 'Không thể chuyển tệp này sang MIDI. Hãy chọn tệp MP3 hoặc MP4 có âm thanh.',
      )
    } finally {
      if (!isStale()) setImportingKind('')
    }
  }

  const setSoundEnabled = (enabled) => {
    if (!enabled) {
      Array.from(activeNotesRef.current.keys()).forEach((midi) => stopNote(midi))
    }
    soundEnabledRef.current = enabled
    setIsSoundEnabled(enabled)
  }

  const stopListening = () => {
    const listener = listenerRef.current
    if (!listener) return
    listenerRef.current = null
    listener.stop()
    listenNotesRef.current.forEach((midi) => stopNote(midi))
    listenNotesRef.current = []
    window.clearTimeout(blinkTimerRef.current)
    setIsTriggered(false)
    setIsRecording(false)
    if (mutedByRecordingRef.current) {
      mutedByRecordingRef.current = false
      setSoundEnabled(true)
    }
  }

  // Phát tiếng cho bước vừa nhảy tới (nốt cũ tắt trước khi nốt mới vào).
  const playListenItem = (item) => {
    listenNotesRef.current.forEach((midi) => stopNote(midi, 0.05))
    listenNotesRef.current = item.map(([key]) => key.midi)
    item.forEach(([key, duration]) => {
      const midi = key.midi
      if (activeNotesRef.current.has(midi)) stopNote(midi, 0.02)
      void startNote(midi).then(() => {
        if (!activeNotesRef.current.has(midi)) return
        noteTimersRef.current.set(
          midi,
          window.setTimeout(() => {
            noteTimersRef.current.delete(midi)
            stopNote(midi, 0.02)
          }, Math.max(1, duration)),
        )
      })
    })
  }

  // Chế độ ghi âm: nghe micro, mỗi lần có âm thanh lớn (onset) thì sang bước tiếp theo của bài.
  const advanceListening = () => {
    const items = playbackItemsRef.current
    const sequenceIndex = sequenceIndexRef.current
    const item = items[sequenceIndex]
    if (!item) {
      sequenceIndexRef.current = 0
      sequenceCurrentMidisRef.current = []
      setSequenceStepIndex(items.length)
      setActiveMidis([])
      stopListening()
      showToast('Đã hết bài.')
      return
    }

    sequenceIndexRef.current = sequenceIndex + 1
    setSequenceStepIndex(sequenceIndex)
    setActiveMidis(item.map(([key]) => key.midi))
    if (listenSoundEnabledRef.current) playListenItem(item)
    setIsTriggered(true)
    window.clearTimeout(blinkTimerRef.current)
    blinkTimerRef.current = window.setTimeout(() => setIsTriggered(false), LISTEN_BLINK_MS)
  }

  const startListening = async () => {
    if (playbackItemsRef.current.length === 0) {
      showToast('Chưa có bài để theo dõi. Hãy chọn tệp trong cài đặt.')
      return
    }

    let listener
    try {
      listener = await startSoundTrigger({
        getSettings: () => listenSettingsRef.current,
        onTrigger: advanceListening,
      })
    } catch (error) {
      showToast(
        error.code === 'unsupported'
          ? 'Trình duyệt không hỗ trợ ghi âm.'
          : 'Không truy cập được micro. Hãy cho phép quyền ghi âm.',
      )
      return
    }
    if (listenerRef.current) {
      listener.stop()
      return
    }

    if (isPlaying) setIsPlaying(false)
    setActiveMidis([])
    listenerRef.current = listener
    setIsRecording(true)
    // Tắt tiếng để loa không lọt vào micro; chỉ bật lại khi dừng ghi âm nếu người dùng chưa tự đổi.
    if (soundEnabledRef.current) {
      mutedByRecordingRef.current = true
      setSoundEnabled(false)
    }
  }

  const toggleRecording = () => {
    if (listenerRef.current) stopListening()
    else void startListening()
  }

  // Chọn một bài trong thư viện (có sẵn hoặc đã nhập) và nhớ lại ở lần mở sau.
  // Trả về true nếu thành công, false nếu không tải được, null nếu đã có lựa chọn khác thay thế.
  const selectEntry = async (entry) => {
    const requestId = defaultSongRequestRef.current + 1
    defaultSongRequestRef.current = requestId
    let keyList
    try {
      keyList = await loadEntryKeyList(entry)
    } catch {
      return defaultSongRequestRef.current === requestId ? false : null
    }
    if (defaultSongRequestRef.current !== requestId) return null
    if (keyList.length === 0) return false

    setSampleKeyList(keyList)
    setDefaultFileName(entry.name)
    setActiveSongId(entry.id)
    window.localStorage.setItem(DEFAULT_SONG_STORAGE_KEY, entry.id)
    stopListening()
    sequenceIndexRef.current = 0
    sequenceCurrentMidisRef.current = []
    setSequenceStepIndex(-1)
    setActiveMidis([])
    setIsPlaying(false)
    setIsLibraryOpen(false)
    return true
  }

  const handleSongSelect = async (entry) => {
    setSongError('')
    if ((await selectEntry(entry)) === false) setSongError('Không tải được bài này.')
  }

  const handleSongDelete = async (entry) => {
    if (!window.confirm(`Xóa "${entry.name}" khỏi thư viện?`)) return
    try {
      await deleteSong(entry.record.id)
      setSavedSongs(await listSavedSongs())
      setSongError('')
    } catch {
      setSongError('Không xóa được bài này.')
    }
  }

  useEffect(() => {
    let isCancelled = false
    const restoreSong = async () => {
      let records = []
      try {
        records = await listSavedSongs()
      } catch {
        // IndexedDB không dùng được (ví dụ chế độ riêng tư): vẫn có các bài có sẵn.
      }
      if (isCancelled) return

      setSavedSongs(records)
      const savedId = window.localStorage.getItem(DEFAULT_SONG_STORAGE_KEY) ?? ''
      const entry =
        [...builtinEntries, ...records.map(savedEntry)].find(
          (item) => item.id === savedId || item.name === savedId,
        ) ?? builtinEntries[0]
      if (entry) await selectEntry(entry)
    }
    void restoreSong()
    return () => {
      isCancelled = true
      defaultSongRequestRef.current += 1
    }
  }, [])

  // Trình duyệt chặn âm thanh đến khi có thao tác người dùng hợp lệ (pointerup/click/phím), mở khóa ở lần đầu.
  useEffect(() => {
    const events = ['pointerup', 'click', 'keydown', 'touchend']
    const unlock = () => {
      const context = audioContextRef.current
      if (!context) return
      if (context.state === 'running') {
        ensureKeepAlive(context)
        events.forEach((name) => window.removeEventListener(name, unlock))
      } else {
        void context.resume().then(() => ensureKeepAlive(context))
      }
    }
    events.forEach((name) => window.addEventListener(name, unlock))
    return () => events.forEach((name) => window.removeEventListener(name, unlock))
  }, [])

  useEffect(() => {
    playbackItemsRef.current = playbackItems
  }, [playbackItems])

  useEffect(() => {
    listenSoundEnabledRef.current = isListenSoundEnabled
  }, [isListenSoundEnabled])

  useEffect(() => {
    listenSettingsRef.current = listenSettings
  }, [listenSettings])

  const handleListenSettingChange = (key) => (event) => {
    setListenSettings((current) => ({ ...current, [key]: Number(event.target.value) }))
  }

  useEffect(() => stopListening, [])

  useEffect(() => {
    const AudioContext = window.AudioContext || window.webkitAudioContext
    if (!AudioContext) return undefined

    if (!audioContextRef.current) audioContextRef.current = new AudioContext()
    let isCancelled = false
    void loadPianoSamples(audioContextRef.current).then((samples) => {
      if (!isCancelled) pianoSamplesRef.current = samples
    })
    return () => {
      isCancelled = true
    }
  }, [])

  useEffect(() => {
    const activeNotes = activeNotesRef.current
    const noteTimers = noteTimersRef.current
    const sequenceActiveNotes = sequenceActiveNotesRef.current
    return () => {
      if (toastTimerRef.current !== null) {
        window.clearTimeout(toastTimerRef.current)
      }
      stopKeepAliveRef.current?.()
      stopKeepAliveRef.current = null
      noteTimers.forEach((timer) => window.clearTimeout(timer))
      noteTimers.clear()
      activeNotes.forEach((note) => {
        note.sources.forEach((source) => source.stop())
      })
      activeNotes.clear()
      sequenceActiveNotes.clear()
    }
  }, [])

  useEffect(() => {
    const context = audioContextRef.current
    if (!context) return

    const now = context.currentTime
    activeNotesRef.current.forEach((note) => {
      note.gain.gain.cancelScheduledValues(now)
      note.gain.gain.setTargetAtTime(Math.max((volume / 100) * MAX_GAIN, 0.0001), now, 0.03)
    })
  }, [volume])

  useEffect(() => {
    if (!isPlaying) return undefined

    const sequenceActiveNotes = sequenceActiveNotesRef.current
    sequenceCompletedRef.current = false
    const playNextItem = () => {
      const sequenceIndex = sequenceIndexRef.current
      const item = playbackItems[sequenceIndex]
      if (!item) {
        sequenceIndexRef.current = 0
        sequenceCurrentMidisRef.current = []
        setSequenceStepIndex(playbackItems.length)
        setActiveMidis([])
        sequenceCompletedRef.current = true
        setIsPlaying(false)
        return
      }

      const notes = item.map(([key, duration]) => ({ key, duration }))
      const midis = notes.map(({ key }) => key.midi)
      setActiveMidis(midis)
      sequenceCurrentMidisRef.current = midis
      sequenceIndexRef.current = sequenceIndex + 1
      setSequenceStepIndex(sequenceIndex)

      notes.forEach(({ key, duration: midiDuration }) => {
        const midi = key.midi
        if (activeNotesRef.current.has(midi)) stopNote(midi, 0.02)
        sequenceActiveNotesRef.current.add(midi)
        void startNote(midi).then(() => {
          if (!activeNotesRef.current.has(midi)) {
            sequenceActiveNotesRef.current.delete(midi)
            return
          }

          const duration = hasTimedPlayback ? midiDuration : playbackIntervalRef.current
          const timer = window.setTimeout(() => {
            noteTimersRef.current.delete(midi)
            stopNote(midi, 0.02)
          }, Math.max(1, duration))
          noteTimersRef.current.set(midi, timer)
        })
      })

      const isLastItem = sequenceIndexRef.current >= playbackItems.length
      const lastItemDuration = Math.max(...notes.map(({ duration }) => duration))
      const nextItemDelay = isLastItem
        ? Math.max(playbackIntervalRef.current, hasTimedPlayback ? lastItemDuration : 0)
        : playbackIntervalRef.current
      sequenceTimerRef.current = window.setTimeout(() => {
        if (sequenceIndexRef.current >= playbackItems.length) {
          sequenceIndexRef.current = 0
          sequenceCurrentMidisRef.current = []
          setSequenceStepIndex(playbackItems.length)
          setActiveMidis([])
          sequenceCompletedRef.current = true
          setIsPlaying(false)
          return
        }

        playNextItem()
      }, nextItemDelay)
    }

    playNextItem()

    return () => {
      if (sequenceTimerRef.current !== null) {
        window.clearTimeout(sequenceTimerRef.current)
        sequenceTimerRef.current = null
      }
      if (!sequenceCompletedRef.current) {
        if (sequenceCurrentMidisRef.current.length > 0) {
          sequenceIndexRef.current = Math.max(0, sequenceIndexRef.current - 1)
        }
        sequenceActiveNotes.forEach((midi) => stopNote(midi))
        sequenceActiveNotes.clear()
        sequenceCurrentMidisRef.current = []
      }
    }
  }, [isPlaying, playbackItems, hasTimedPlayback])

  useEffect(() => {
    const handleResize = () => {
      if (window.innerWidth > 600) setIsMobileSettingsMenuOpen(false)
    }
    window.addEventListener('resize', handleResize)
    return () => window.removeEventListener('resize', handleResize)
  }, [])

  useEffect(() => {
    if (!isLibraryOpen) return undefined

    const handleKeyDown = (event) => {
      if (event.key === 'Escape') setIsLibraryOpen(false)
    }

    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [isLibraryOpen])

  useEffect(() => {
    if (!isSettingsOpen) return

    const handleKeyDown = (event) => {
      if (event.key !== 'Escape') return
      if (isMobileSettingsMenuOpen) {
        setIsMobileSettingsMenuOpen(false)
      } else {
        setIsSettingsOpen(false)
      }
    }

    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [isSettingsOpen, isMobileSettingsMenuOpen])

  const updateActiveSettingsSection = (el) => {
    const sections = el.querySelectorAll('.settings-main > section[id]')
    if (sections.length === 0) return
    const containerTop = el.getBoundingClientRect().top
    let current = sections[0].id
    sections.forEach((section) => {
      const relativeTop = section.getBoundingClientRect().top - containerTop
      if (relativeTop <= 90) current = section.id
    })
    setActiveSettingsSection(current)
  }

  useEffect(() => {
    if (!isSettingsOpen) return
    const el = settingsPageRef.current
    if (!el) return
    const saved = Number(window.localStorage.getItem(SETTINGS_SCROLL_STORAGE_KEY))
    if (Number.isFinite(saved) && saved > 0) el.scrollTop = saved
    updateActiveSettingsSection(el)
  }, [isSettingsOpen])

  const handleSettingsScroll = (event) => {
    const el = event.currentTarget
    window.localStorage.setItem(SETTINGS_SCROLL_STORAGE_KEY, String(el.scrollTop))
    updateActiveSettingsSection(el)
  }

  const toggleSound = () => {
    mutedByRecordingRef.current = false
    setSoundEnabled(!isSoundEnabled)
  }

  const startPlayback = () => {
    const AudioContext = window.AudioContext || window.webkitAudioContext
    if (!audioContextRef.current && AudioContext) {
      audioContextRef.current = new AudioContext()
    }
    if (audioContextRef.current && audioContextRef.current.state !== 'running') {
      void audioContextRef.current.resume()
    }
    if (!soundEnabledRef.current) showToast('Âm thanh bàn phím đang tắt. Bật lại trong Cài đặt > Âm thanh.')
    setIsPlaying(true)
  }

  const togglePlayback = () => {
    stopListening()
    if (isPlaying) {
      setActiveMidis([])
      setIsPlaying(false)
      return
    }

    startPlayback()
  }

  const handlePlaybackIntervalChange = (event) => {
    const nextInterval = Number(event.target.value)
    playbackIntervalRef.current = nextInterval
    setPlaybackInterval(nextInterval)
  }

  const handleMinNoteChange = (event) => {
    const nextValue = Number(event.target.value)
    window.localStorage.setItem(MIN_NOTE_STORAGE_KEY, String(nextValue))
    sequenceIndexRef.current = 0
    sequenceCurrentMidisRef.current = []
    setSequenceStepIndex(-1)
    setActiveMidis([])
    setIsPlaying(false)
    setMinNoteMs(nextValue)
  }

  const handleVfWidthChange = (event) => {
    const nextValue = Number(event.target.value)
    setVfWidth(nextValue)
    window.localStorage.setItem(VF_WIDTH_STORAGE_KEY, String(nextValue))
  }

  const handleVfOpacityChange = (event) => {
    const nextValue = Number(event.target.value)
    setVfOpacity(nextValue)
    window.localStorage.setItem(VF_OPACITY_STORAGE_KEY, String(nextValue))
  }

  const handleVfColorChange = (event) => {
    const nextValue = event.target.value
    setVfColor(nextValue)
    window.localStorage.setItem(VF_COLOR_STORAGE_KEY, nextValue)
  }

  const handleVolumeChange = (event) => {
    const nextVolume = Number(event.target.value)
    volumeRef.current = nextVolume
    setVolume(nextVolume)
  }

  if (isLibraryOpen) {
    return (
      <Library
        entries={libraryEntries}
        activeSongId={activeSongId}
        onSelectSong={handleSongSelect}
        onDeleteSong={handleSongDelete}
        songError={songError}
        onImportAudio={(event) => importSong(event, 'audio')}
        onImportMidi={(event) => importSong(event, 'midi')}
        importingKind={importingKind}
        audioProgress={audioProgress}
        importError={importError}
        onClose={() => setIsLibraryOpen(false)}
      />
    )
  }

  if (isSettingsOpen) {
    return (
      <main className="settings-page" data-theme="light" ref={settingsPageRef} onScroll={handleSettingsScroll}>
        <header className="settings-header">
          <button
            className="mobile-settings-menu-toggle"
            type="button"
            aria-label="Mở danh mục cài đặt"
            aria-expanded={isMobileSettingsMenuOpen}
            aria-controls="settings-category-menu"
            onClick={() => setIsMobileSettingsMenuOpen(true)}
          >
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <path d="M3 6h18M3 12h18M3 18h18" />
            </svg>
          </button>
          <span className="settings-header-title">Cài đặt</span>
          <button
            className="settings-close"
            type="button"
            onClick={() => setIsSettingsOpen(false)}
            aria-label="Đóng cài đặt"
          >
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <path d="m15 18-6-6 6-6M9 12h11" />
            </svg>
            <span>Quay lại</span>
          </button>
        </header>
        <section className="settings-content" aria-labelledby="settings-title">
          <div className="settings-layout">
            <aside className="settings-sidebar">
              <span className="settings-sidebar-title">Cài đặt</span>
              <nav
                id="settings-category-menu"
                className={isMobileSettingsMenuOpen ? 'is-open' : ''}
                aria-label="Danh mục cài đặt"
              >
                <div className="mobile-settings-menu-header">
                  <span>Danh mục cài đặt</span>
                  <button
                    className="mobile-settings-menu-close"
                    type="button"
                    aria-label="Đóng danh mục cài đặt"
                    onClick={() => setIsMobileSettingsMenuOpen(false)}
                  >
                    <svg viewBox="0 0 24 24" aria-hidden="true">
                      <path d="m6 6 12 12M18 6 6 18" />
                    </svg>
                  </button>
                </div>
                <a
                  href="#audio-settings"
                  className={activeSettingsSection === 'audio-settings' ? 'is-active' : undefined}
                  aria-label="Âm thanh"
                  title="Âm thanh"
                  onClick={() => setIsMobileSettingsMenuOpen(false)}
                >
                  <svg className="settings-nav-icon" viewBox="0 0 24 24" aria-hidden="true">
                    <path d="M11 5 6 9H3v6h3l5 4V5Zm4.5 3.5a5 5 0 0 1 0 7m3-10a9 9 0 0 1 0 13" />
                  </svg>
                  <span>Âm thanh</span>
                </a>
                <a
                  href="#playback-settings"
                  className={activeSettingsSection === 'playback-settings' ? 'is-active' : undefined}
                  aria-label="Tốc độ phát"
                  title="Tốc độ phát"
                  onClick={() => setIsMobileSettingsMenuOpen(false)}
                >
                  <svg className="settings-nav-icon" viewBox="0 0 24 24" aria-hidden="true">
                    <path d="M12 3v3m0 12v3m9-9h-3M6 12H3m15.36-6.36-2.12 2.12M7.76 16.24l-2.12 2.12m12.72 0-2.12-2.12M7.76 7.76 5.64 5.64M12 8a4 4 0 1 0 4 4" />
                  </svg>
                  <span>Tốc độ phát</span>
                </a>
                {ENABLE_RECORDING ? (
                <a
                  href="#listen-settings"
                  className={activeSettingsSection === 'listen-settings' ? 'is-active' : undefined}
                  aria-label="Ghi âm"
                  title="Ghi âm"
                  onClick={() => setIsMobileSettingsMenuOpen(false)}
                >
                  <svg className="settings-nav-icon" viewBox="0 0 24 24" aria-hidden="true">
                    <path d="M12 3a3 3 0 0 0-3 3v6a3 3 0 0 0 6 0V6a3 3 0 0 0-3-3Zm-7 9a7 7 0 0 0 14 0m-7 7v2" />
                  </svg>
                  <span>Ghi âm</span>
                </a>
                ) : null}
                <a
                  href="#keyboard-settings"
                  className={activeSettingsSection === 'keyboard-settings' ? 'is-active' : undefined}
                  aria-label="Bàn phím"
                  title="Bàn phím"
                  onClick={() => setIsMobileSettingsMenuOpen(false)}
                >
                  <svg className="settings-nav-icon" viewBox="0 0 24 24" aria-hidden="true">
                    <path d="M3 6h18v12H3zM6 9h1m3 0h1m3 0h1m3 0h1M6 12h1m3 0h1m3 0h1m3 0h1M7 15h10" />
                  </svg>
                  <span>Bàn phím</span>
                </a>
                <a
                  href="#virtual-finger-settings"
                  className={activeSettingsSection === 'virtual-finger-settings' ? 'is-active' : undefined}
                  aria-label="Ngón tay ảo"
                  title="Ngón tay ảo"
                  onClick={() => setIsMobileSettingsMenuOpen(false)}
                >
                  <svg className="settings-nav-icon" viewBox="0 0 24 24" aria-hidden="true">
                    <path d="M5 10c0-2.2 1.3-4 3-4 .3 0 .6.1.9.2.4-1.6 1.9-2.8 3.6-2.8 2.2 0 4 1.8 4 4v6c0 1.1.9 2 2 2h1c.6 0 1-.4 1-1s-.4-1-1-1h-1v-6c0-3.3-2.7-6-6-6-1.8 0-3.5.8-4.6 2.1-.6-.3-1.3-.5-2.1-.5C4.5 3 3 4.5 3 6.3V18c0 1.1.9 2 2 2h8c1.1 0 2-.9 2-2s-.9-2-2-2H5v-6z" />
                  </svg>
                  <span>Ngón tay ảo</span>
                </a>
                <a
                  href="#about-settings"
                  className={activeSettingsSection === 'about-settings' ? 'is-active' : undefined}
                  aria-label="Tác giả"
                  title="Tác giả"
                  onClick={() => setIsMobileSettingsMenuOpen(false)}
                >
                  <svg className="settings-nav-icon" viewBox="0 0 24 24" aria-hidden="true">
                    <circle cx="12" cy="8" r="4" />
                    <path d="M4 20c0-4.4 3.6-8 8-8s8 3.6 8 8" />
                  </svg>
                  <span>Tác giả</span>
                </a>
              </nav>
            </aside>
            <div className="settings-main">
              <div className="settings-heading">
                <span className="settings-eyebrow">PIANO SOC</span>
                <h1 id="settings-title">Cài đặt</h1>
                <p>Tùy chỉnh trải nghiệm luyện đàn của bạn.</p>
              </div>

              <section
                className="settings-card"
                id="audio-settings"
                aria-labelledby="audio-settings-title"
              >
            <div className="settings-card-heading">
              <span className="settings-icon" aria-hidden="true">
                <svg viewBox="0 0 24 24">
                  <path d="M11 5 6 9H3v6h3l5 4V5ZM15.5 8.5a5 5 0 0 1 0 7m3-10a9 9 0 0 1 0 13" />
                </svg>
              </span>
              <div>
                <h2 id="audio-settings-title">Âm thanh</h2>
                <p>Điều chỉnh âm lượng và âm thanh bàn phím.</p>
              </div>
            </div>
            <div className="settings-row">
              <div className="settings-row-copy">
                <label htmlFor="volume">Âm lượng</label>
                <span>Âm lượng khi phát nốt</span>
              </div>
              <div className="volume-control">
                <input
                  id="volume"
                  type="range"
                  min="0"
                  max="100"
                  value={volume}
                  onChange={handleVolumeChange}
                  aria-valuetext={`${volume}%`}
                />
                <output htmlFor="volume">{volume}%</output>
              </div>
            </div>
            <div className="settings-row">
              <div className="settings-row-copy">
                <span>Âm thanh bàn phím</span>
                <span>Bật hoặc tắt tiếng khi nhấn phím</span>
              </div>
              <button
                className={`settings-toggle${isSoundEnabled ? ' is-enabled' : ''}`}
                type="button"
                role="switch"
                aria-checked={isSoundEnabled}
                aria-label="Âm thanh bàn phím"
                onClick={toggleSound}
              >
                <span />
              </button>
            </div>
          </section>

          <section
            className="settings-card"
            id="playback-settings"
            aria-labelledby="playback-settings-title"
          >
            <div className="settings-card-heading">
              <span className="settings-icon playback-settings-icon" aria-hidden="true">
                <svg viewBox="0 0 24 24">
                  <circle cx="12" cy="12" r="8" />
                  <path d="M12 7v5l3 2" />
                </svg>
              </span>
              <div>
                <h2 id="playback-settings-title">Tốc độ phát</h2>
                <p>Điều chỉnh tốc độ phát tuần tự các phím.</p>
              </div>
            </div>
            <div className="settings-row">
              <div className="settings-row-copy">
                <label htmlFor="playback-speed">Phím mỗi giây</label>
                <span>Áp dụng khi nhấn nút phát</span>
              </div>
              <div className="volume-control">
                <input
                  id="playback-speed"
                  type="range"
                  min="150"
                  max="1200"
                  step="50"
                  value={playbackInterval}
                  onChange={handlePlaybackIntervalChange}
                  aria-valuetext={`${(1000 / playbackInterval).toFixed(1)} phím mỗi giây`}
                />
                <output htmlFor="playback-speed">
                  {(1000 / playbackInterval).toFixed(1)}/s
                </output>
              </div>
            </div>
            <div className="settings-row">
              <div className="settings-row-copy">
                <label htmlFor="min-note-duration">Bỏ qua phím quá ngắn</label>
                <span>Bỏ các phím ngắn hơn mức này khi phát. Đặt 0 để giữ tất cả.</span>
              </div>
              <div className="volume-control">
                <input
                  id="min-note-duration"
                  type="range"
                  min="0"
                  max="500"
                  step="10"
                  value={minNoteMs}
                  onChange={handleMinNoteChange}
                  aria-valuetext={minNoteMs === 0 ? 'Tắt' : `${minNoteMs} mili giây`}
                />
                <output htmlFor="min-note-duration">{minNoteMs === 0 ? 'Tắt' : `${minNoteMs}ms`}</output>
              </div>
            </div>
          </section>

          {ENABLE_RECORDING ? (
          <section
            className="settings-card"
            id="listen-settings"
            aria-labelledby="listen-settings-title"
          >
            <div className="settings-card-heading">
              <span className="settings-icon" aria-hidden="true">
                <svg viewBox="0 0 24 24">
                  <path d="M12 3a3 3 0 0 0-3 3v6a3 3 0 0 0 6 0V6a3 3 0 0 0-3-3Zm-7 9a7 7 0 0 0 14 0m-7 7v2" />
                </svg>
              </span>
              <div>
                <h2 id="listen-settings-title">Ghi âm</h2>
                <p>Ngưỡng âm thanh để chuyển sang nốt tiếp theo khi ở chế độ ghi âm.</p>
              </div>
            </div>
            <div className="settings-row">
              <div className="settings-row-copy">
                <label htmlFor="listen-min-level">Ngưỡng âm lượng</label>
                <span>Âm thanh phải lớn hơn mức này. Tăng nếu bị nhảy nhầm do tiếng ồn.</span>
              </div>
              <div className="volume-control">
                <input
                  id="listen-min-level"
                  type="range"
                  min="0.01"
                  max="0.3"
                  step="0.01"
                  value={listenSettings.minLevel}
                  onChange={handleListenSettingChange('minLevel')}
                  aria-valuetext={`${Math.round(listenSettings.minLevel * 100)}%`}
                />
                <output htmlFor="listen-min-level">{Math.round(listenSettings.minLevel * 100)}%</output>
              </div>
            </div>
            <div className="settings-row">
              <div className="settings-row-copy">
                <label htmlFor="listen-onset-ratio">Độ nhạy tăng vọt</label>
                <span>Âm phải lớn gấp bao nhiêu lần so với khoảnh khắc yên hơn ngay trước đó. Giảm nếu bỏ sót nốt.</span>
              </div>
              <div className="volume-control">
                <input
                  id="listen-onset-ratio"
                  type="range"
                  min="1.2"
                  max="4"
                  step="0.1"
                  value={listenSettings.onsetRatio}
                  onChange={handleListenSettingChange('onsetRatio')}
                  aria-valuetext={`gấp ${listenSettings.onsetRatio.toFixed(1)} lần`}
                />
                <output htmlFor="listen-onset-ratio">×{listenSettings.onsetRatio.toFixed(1)}</output>
              </div>
            </div>
            <div className="settings-row">
              <div className="settings-row-copy">
                <label htmlFor="listen-cooldown">Thời gian chờ</label>
                <span>Khoảng nghỉ tối thiểu giữa hai lần chuyển nốt</span>
              </div>
              <div className="volume-control">
                <input
                  id="listen-cooldown"
                  type="range"
                  min="50"
                  max="1000"
                  step="50"
                  value={listenSettings.cooldownMs}
                  onChange={handleListenSettingChange('cooldownMs')}
                  aria-valuetext={`${listenSettings.cooldownMs} mili giây`}
                />
                <output htmlFor="listen-cooldown">{listenSettings.cooldownMs}ms</output>
              </div>
            </div>
            <div className="settings-row">
              <div className="settings-row-copy">
                <span>Phát tiếng khi chuyển nốt</span>
                <span>Tắt nếu loa làm micro nghe thấy và tự chuyển nốt liên tục</span>
              </div>
              <button
                className={`settings-toggle${isListenSoundEnabled ? ' is-enabled' : ''}`}
                type="button"
                role="switch"
                aria-checked={isListenSoundEnabled}
                aria-label="Phát tiếng khi chuyển nốt"
                onClick={() => setIsListenSoundEnabled((enabled) => !enabled)}
              >
                <span />
              </button>
            </div>
          </section>
          ) : null}

          <section
            className="settings-card keyboard-settings"
            id="keyboard-settings"
            aria-labelledby="keyboard-settings-title"
          >
            <div className="settings-card-heading">
              <span className="settings-icon" aria-hidden="true">
                <svg viewBox="0 0 24 24">
                  <rect x="3" y="5" width="18" height="14" rx="2" />
                  <path d="M7 9v2m4-2v2m4-2v2m4-2v2M9 15h6" />
                </svg>
              </span>
              <div>
                <h2 id="keyboard-settings-title">Bàn phím</h2>
                <p>Thông tin về đàn piano đang sử dụng.</p>
              </div>
            </div>
            <div className="settings-row">
              <div className="settings-row-copy">
                <span>Dải phím</span>
                <span>Đàn piano tiêu chuẩn</span>
              </div>
              <span className="settings-value">88 phím</span>
            </div>
          </section>

          <section
            className="settings-card"
            id="virtual-finger-settings"
            aria-labelledby="virtual-finger-settings-title"
          >
            <div className="settings-card-heading">
              <span className="settings-icon" aria-hidden="true">
                <svg viewBox="0 0 24 24">
                  <path d="M5 10c0-2.2 1.3-4 3-4 .3 0 .6.1.9.2.4-1.6 1.9-2.8 3.6-2.8 2.2 0 4 1.8 4 4v6c0 1.1.9 2 2 2h1c.6 0 1-.4 1-1s-.4-1-1-1h-1v-6c0-3.3-2.7-6-6-6-1.8 0-3.5.8-4.6 2.1-.6-.3-1.3-.5-2.1-.5C4.5 3 3 4.5 3 6.3V18c0 1.1.9 2 2 2h8c1.1 0 2-.9 2-2s-.9-2-2-2H5v-6z" />
                </svg>
              </span>
              <div>
                <h2 id="virtual-finger-settings-title">Ngón tay ảo</h2>
                <p>Tùy chỉnh hình dáng chỉ báo ngón tay ảo trên bàn phím.</p>
              </div>
            </div>
            <div className="settings-row">
              <div className="settings-row-copy">
                <label htmlFor="vf-width">Độ rộng</label>
                <span>Độ rộng của ngón tay ảo</span>
              </div>
              <div className="volume-control">
                <input
                  id="vf-width"
                  type="range"
                  min="20"
                  max="90"
                  step="2"
                  value={vfWidth}
                  onChange={handleVfWidthChange}
                  aria-valuetext={`${vfWidth}px`}
                />
                <output htmlFor="vf-width">{vfWidth}px</output>
              </div>
            </div>
            <div className="settings-row">
              <div className="settings-row-copy">
                <label htmlFor="vf-opacity">Độ mờ</label>
                <span>Độ trong suốt của nền ngón tay ảo</span>
              </div>
              <div className="volume-control">
                <input
                  id="vf-opacity"
                  type="range"
                  min="0.05"
                  max="1"
                  step="0.01"
                  value={vfOpacity}
                  onChange={handleVfOpacityChange}
                  aria-valuetext={`${Math.round(vfOpacity * 100)}%`}
                />
                <output htmlFor="vf-opacity">{Math.round(vfOpacity * 100)}%</output>
              </div>
            </div>
            <div className="settings-row">
              <div className="settings-row-copy">
                <label htmlFor="vf-color">Màu nền</label>
                <span>Màu sắc của ngón tay ảo</span>
              </div>
              <input
                id="vf-color"
                className="settings-color-input"
                type="color"
                value={vfColor}
                onChange={handleVfColorChange}
                aria-label="Màu nền ngón tay ảo"
              />
            </div>
          </section>

          <section
            className="settings-card"
            id="about-settings"
            aria-labelledby="about-settings-title"
          >
            <div className="settings-card-heading">
              <span className="settings-icon" aria-hidden="true">
                <svg viewBox="0 0 24 24">
                  <circle cx="12" cy="8" r="4" />
                  <path d="M4 20c0-4.4 3.6-8 8-8s8 3.6 8 8" />
                </svg>
              </span>
              <div>
                <h2 id="about-settings-title">Tác giả</h2>
                <p>Thông tin về người phát triển PIANO SOC.</p>
              </div>
            </div>
            <div className="settings-row">
              <div className="settings-row-copy">
                <label>Tên</label>
                <span>Nguyễn Tiến Hùng</span>
              </div>
            </div>
            <div className="settings-row">
              <div className="settings-row-copy">
                <label>Email</label>
                <span>
                  <a href="mailto:hungnt613@gmail.com">hungnt613@gmail.com</a>
                </span>
              </div>
            </div>
            <div className="settings-row">
              <div className="settings-row-copy">
                <label>Đôi lời</label>
                <span>Chia sẻ đam mê, cùng vui cuộc sống. Mỗi ngày là một món quà.</span>
              </div>
            </div>
          </section>
            </div>
          </div>
        </section>
      </main>
    )
  }

  return (
    <FallingNotes
      items={playbackItems}
      skippedByStep={skippedByStep}
      stepIndex={sequenceStepIndex}
      interval={playbackInterval}
      isPlaying={isPlaying}
      hasTimedPlayback={hasTimedPlayback}
      activeMidis={activeMidis}
      fileName={currentFileName}
      canRecord={ENABLE_RECORDING}
      isRecording={isRecording}
      isTriggered={isTriggered}
      isBusy={importingKind !== ''}
      toastMessage={toastMessage}
      onToggleRecord={toggleRecording}
      onPress={pressNote}
      onRelease={releaseNote}
      onTogglePlay={togglePlayback}
      isSoundEnabled={isSoundEnabled}
      onToggleSound={toggleSound}
      virtualFingerWidth={vfWidth}
      virtualFingerOpacity={vfOpacity}
      virtualFingerColor={vfColor}
      onOpenLibrary={() => {
        if (isPlaying) togglePlayback()
        stopListening()
        setSongError('')
        setIsLibraryOpen(true)
      }}
      onOpenSettings={() => {
        if (isPlaying) togglePlayback()
        setIsSettingsOpen(true)
      }}
    />
  )
}

export default App
