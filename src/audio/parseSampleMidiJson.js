import { generateKeyList } from './generateKeyList.js'

const GROUP_TIME_TOLERANCE_SECONDS = 0.02

export function parseSampleMidiJson(value) {
  const data =
    typeof value === 'string'
      ? JSON.parse(value)
      : value

  if (!data || !Array.isArray(data.tracks)) {
    throw new Error('Dữ liệu mẫu phải có mảng tracks.')
  }

  const keysByMidi = new Map(generateKeyList().keys.map((key) => [key.midi, key]))
  const notesByTime = new Map()

  data.tracks.forEach((track) => {
    if (!Array.isArray(track?.notes)) return

    track.notes.forEach((note) => {
      if (!Number.isInteger(note?.midi) || !keysByMidi.has(note.midi)) return

      if (
        typeof note.time !== 'number' ||
        !Number.isFinite(note.time) ||
        typeof note.duration !== 'number' ||
        !Number.isFinite(note.duration)
      ) {
        return
      }

      const existingTime = Array.from(notesByTime.keys()).find(
        (time) => Math.abs(time - note.time) <= GROUP_TIME_TOLERANCE_SECONDS,
      )
      const groupTime = existingTime ?? note.time
      const noteGroup = notesByTime.get(groupTime) ?? []

      const alreadyAdded = noteGroup.some(([key]) => key.midi === note.midi)
      if (!alreadyAdded) {
        noteGroup.push([
          keysByMidi.get(note.midi),
          Math.max(1, Math.round(note.duration * 1000)),
        ])
      }

      notesByTime.set(groupTime, noteGroup)
    })
  })

  return Array.from(notesByTime.entries())
    .sort(([left], [right]) => left - right)
    .flatMap(([, notes]) => {
      const groups = []
      for (let index = 0; index < notes.length; index += 2) {
        groups.push(notes.slice(index, index + 2))
      }
      return groups
    })
}
