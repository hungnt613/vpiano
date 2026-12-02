const BASE_URL = `${import.meta.env.BASE_URL}samples/salamander/`

const SAMPLE_PITCHES = [
  ['C', 0],
  ['Ds', 3],
  ['Fs', 6],
  ['A', 9],
]

const sampleDefinitions = [{ midi: 21, file: 'A0.mp3' }]
for (let octave = 1; octave <= 7; octave += 1) {
  SAMPLE_PITCHES.forEach(([name, pitchClass]) => {
    sampleDefinitions.push({ midi: 12 * (octave + 1) + pitchClass, file: `${name}${octave}.mp3` })
  })
}
sampleDefinitions.push({ midi: 108, file: 'C8.mp3' })

export async function loadPianoSamples(context) {
  const loaded = await Promise.all(
    sampleDefinitions.map(async ({ midi, file }) => {
      try {
        const response = await fetch(`${BASE_URL}${file}`)
        if (!response.ok) return null
        const buffer = await context.decodeAudioData(await response.arrayBuffer())
        return { midi, buffer }
      } catch {
        return null
      }
    }),
  )
  return loaded.filter(Boolean)
}

export function pickPianoSample(samples, midi) {
  if (!samples || samples.length === 0) return null

  let nearest = samples[0]
  samples.forEach((sample) => {
    if (Math.abs(sample.midi - midi) < Math.abs(nearest.midi - midi)) nearest = sample
  })

  return { buffer: nearest.buffer, playbackRate: 2 ** ((midi - nearest.midi) / 12) }
}
