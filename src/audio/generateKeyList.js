const noteNames = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B']
const blackPitchClasses = new Set([1, 3, 6, 8, 10])

export function generateKeyList(sourceUrl = null) {
  const keys = Array.from({ length: 88 }, (_, index) => {
    const midi = index + 21
    const pitchClass = midi % 12

    return {
      midi,
      label: `${noteNames[pitchClass]}${Math.floor(midi / 12) - 1}`,
      isBlack: blackPitchClasses.has(pitchClass),
    }
  })

  return { sourceUrl, keys }
}
