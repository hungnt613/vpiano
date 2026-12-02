const MODEL_URL = `${import.meta.env.BASE_URL}models/basic-pitch/model.json`
const TARGET_SAMPLE_RATE = 22050

let basicPitchPromise = null

const loadBasicPitch = () => {
  basicPitchPromise ??= import('@spotify/basic-pitch').then((module) => ({
    ...module,
    instance: new module.BasicPitch(MODEL_URL),
  }))
  return basicPitchPromise
}

const decodeToMono22k = async (fileData) => {
  const AudioContext = window.AudioContext || window.webkitAudioContext
  const context = new AudioContext()
  try {
    const decoded = await context.decodeAudioData(fileData)
    const offline = new OfflineAudioContext(
      1,
      Math.max(1, Math.ceil(decoded.duration * TARGET_SAMPLE_RATE)),
      TARGET_SAMPLE_RATE,
    )
    const source = offline.createBufferSource()
    source.buffer = decoded
    source.connect(offline.destination)
    source.start()
    return (await offline.startRendering()).getChannelData(0)
  } finally {
    void context.close()
  }
}

export async function audioFileToSampleJson(fileData, fileName, onProgress = () => {}) {
  const samples = await decodeToMono22k(fileData)
  const { instance, outputToNotesPoly, noteFramesToTime } = await loadBasicPitch()

  const frames = []
  const onsets = []
  await instance.evaluateModel(
    samples,
    (nextFrames, nextOnsets) => {
      frames.push(...nextFrames)
      onsets.push(...nextOnsets)
    },
    onProgress,
  )

  const notes = noteFramesToTime(outputToNotesPoly(frames, onsets, 0.5, 0.3, 11))
    .sort((left, right) => left.startTimeSeconds - right.startTimeSeconds)
    .map((note) => ({
      midi: note.pitchMidi,
      time: Math.round(note.startTimeSeconds * 1000) / 1000,
      duration: Math.max(0.05, Math.round(note.durationSeconds * 1000) / 1000),
    }))

  return {
    header: { PPQ: 220, bpm: 120, timeSignature: [4, 4], name: fileName },
    tracks: [{ name: fileName, notes }],
  }
}
