import { generateKeyList } from './generateKeyList.js'

const readUint16 = (bytes, offset) => (bytes[offset] << 8) | bytes[offset + 1]

const readUint32 = (bytes, offset) =>
  (bytes[offset] * 0x1000000) +
  (bytes[offset + 1] * 0x10000) +
  (bytes[offset + 2] * 0x100) +
  bytes[offset + 3]

const readChunkType = (bytes, offset) =>
  String.fromCharCode(bytes[offset], bytes[offset + 1], bytes[offset + 2], bytes[offset + 3])

const readVariableLength = (bytes, cursor, end) => {
  let value = 0

  for (let count = 0; count < 4; count += 1) {
    if (cursor.offset >= end) throw new Error('Unexpected end of MIDI event')
    const byte = bytes[cursor.offset]
    cursor.offset += 1
    value = (value << 7) | (byte & 0x7f)
    if ((byte & 0x80) === 0) return value
  }

  throw new Error('Invalid MIDI variable-length value')
}

const parseTrack = (bytes, start, end, trackIndex) => {
  const cursor = { offset: start }
  const events = []
  let tick = 0
  let runningStatus = null
  let eventIndex = 0

  while (cursor.offset < end) {
    tick += readVariableLength(bytes, cursor, end)

    let status = bytes[cursor.offset]
    if (status >= 0x80) {
      cursor.offset += 1
      if (status < 0xf0) runningStatus = status
      else if (status !== 0xff) runningStatus = null
    } else {
      if (runningStatus === null) throw new Error('Missing MIDI running status')
      status = runningStatus
    }

    if (status === 0xff) {
      if (cursor.offset >= end) throw new Error('Invalid MIDI meta event')
      const metaType = bytes[cursor.offset]
      cursor.offset += 1
      const metaLength = readVariableLength(bytes, cursor, end)
      if (metaType === 0x51 && metaLength === 3) {
        const microsecondsPerQuarter =
          (bytes[cursor.offset] << 16) |
          (bytes[cursor.offset + 1] << 8) |
          bytes[cursor.offset + 2]
        events.push({
          type: 'tempo',
          tick,
          microsecondsPerQuarter,
          trackIndex,
          eventIndex,
        })
      }
      cursor.offset += metaLength
      if (cursor.offset > end) throw new Error('MIDI meta event exceeds track')
      eventIndex += 1
      continue
    }

    if (status === 0xf0 || status === 0xf7) {
      const systemLength = readVariableLength(bytes, cursor, end)
      cursor.offset += systemLength
      if (cursor.offset > end) throw new Error('MIDI system event exceeds track')
      eventIndex += 1
      continue
    }

    if (status >= 0x80 && status <= 0xef) {
      const eventType = status >> 4
      const dataLength = eventType === 0xc || eventType === 0xd ? 1 : 2
      if (cursor.offset + dataLength > end) throw new Error('MIDI channel event exceeds track')

      const note = bytes[cursor.offset]
      const velocity = dataLength === 2 ? bytes[cursor.offset + 1] : 0
      cursor.offset += dataLength

      if (eventType === 0x8 || (eventType === 0x9 && velocity === 0)) {
        events.push({
          type: 'noteOff',
          midi: note,
          channel: status & 0x0f,
          tick,
          trackIndex,
          eventIndex,
        })
      } else if (eventType === 0x9) {
        events.push({
          type: 'noteOn',
          midi: note,
          channel: status & 0x0f,
          tick,
          trackIndex,
          eventIndex,
        })
      }

      eventIndex += 1
      continue
    }

    const systemDataLength = {
      0xf1: 1,
      0xf2: 2,
      0xf3: 1,
    }[status] ?? 0
    cursor.offset += systemDataLength
    if (cursor.offset > end) throw new Error('MIDI system event exceeds track')
    eventIndex += 1
  }

  return events
}

export function parseMidiFile(arrayBuffer) {
  const bytes = new Uint8Array(arrayBuffer)
  if (bytes.length < 14 || readChunkType(bytes, 0) !== 'MThd') {
    throw new Error('Invalid MIDI header')
  }

  const headerLength = readUint32(bytes, 4)
  if (headerLength < 6 || 8 + headerLength > bytes.length) {
    throw new Error('Invalid MIDI header length')
  }

  const trackCount = readUint16(bytes, 10)
  const timeDivision = readUint16(bytes, 12)
  const isSmpte = (timeDivision & 0x8000) !== 0
  const ticksPerQuarter = timeDivision & 0x7fff
  const framesPerSecondCode = (timeDivision >> 8) - 0x100
  const ticksPerFrame = timeDivision & 0xff
  if ((!isSmpte && ticksPerQuarter === 0) || (isSmpte && ticksPerFrame === 0)) {
    throw new Error('Invalid MIDI time division')
  }
  if (isSmpte && ![-24, -25, -29, -30].includes(framesPerSecondCode)) {
    throw new Error('Unsupported MIDI frame rate')
  }

  let offset = 8 + headerLength
  let parsedTrackCount = 0
  const events = []

  while (offset + 8 <= bytes.length && parsedTrackCount < trackCount) {
    const chunkType = readChunkType(bytes, offset)
    const chunkLength = readUint32(bytes, offset + 4)
    const chunkStart = offset + 8
    const chunkEnd = chunkStart + chunkLength
    if (chunkEnd > bytes.length) throw new Error('MIDI chunk exceeds file')

    if (chunkType === 'MTrk') {
      events.push(...parseTrack(bytes, chunkStart, chunkEnd, parsedTrackCount))
      parsedTrackCount += 1
    }

    offset = chunkEnd
  }

  if (parsedTrackCount !== trackCount) throw new Error('Missing MIDI track')

  const keysByMidi = new Map(generateKeyList().keys.map((key) => [key.midi, key]))
  const sortedEvents = events.sort((left, right) =>
    left.tick - right.tick ||
    left.trackIndex - right.trackIndex ||
    left.eventIndex - right.eventIndex,
  )
  const tempoSegments = [{ tick: 0, milliseconds: 0, microsecondsPerQuarter: 500000 }]
  if (!isSmpte) {
    sortedEvents
      .filter(({ type }) => type === 'tempo')
      .forEach((event) => {
        const previous = tempoSegments[tempoSegments.length - 1]
        if (event.tick === previous.tick) {
          previous.microsecondsPerQuarter = event.microsecondsPerQuarter
          return
        }

        tempoSegments.push({
          tick: event.tick,
          milliseconds:
            previous.milliseconds +
            ((event.tick - previous.tick) * previous.microsecondsPerQuarter) /
              ticksPerQuarter /
              1000,
          microsecondsPerQuarter: event.microsecondsPerQuarter,
        })
      })
  }

  const millisecondsAtTick = isSmpte
    ? (tick) => {
        const framesPerSecond = framesPerSecondCode === -29 ? 30000 / 1001 : -framesPerSecondCode
        return (tick * 1000) / (framesPerSecond * ticksPerFrame)
      }
    : (tick) => {
        let segment = tempoSegments[0]
        for (const candidate of tempoSegments) {
          if (candidate.tick > tick) break
          segment = candidate
        }

        return (
          segment.milliseconds +
          ((tick - segment.tick) * segment.microsecondsPerQuarter) / ticksPerQuarter / 1000
        )
      }

  const activeNotes = new Map()
  const notes = []
  sortedEvents.forEach((event) => {
    if (event.type === 'tempo') return

    const noteId = `${event.channel}:${event.midi}`
    if (event.type === 'noteOn') {
      const noteQueue = activeNotes.get(noteId) ?? []
      noteQueue.push(event)
      activeNotes.set(noteId, noteQueue)
      return
    }

    const noteQueue = activeNotes.get(noteId)
    if (!noteQueue?.length) return

    const noteOn = noteQueue.shift()
    if (noteQueue.length === 0) activeNotes.delete(noteId)
    if (!keysByMidi.has(event.midi)) return

    notes.push({
      tick: noteOn.tick,
      trackIndex: noteOn.trackIndex,
      eventIndex: noteOn.eventIndex,
      midi: event.midi,
      duration: Math.max(1, millisecondsAtTick(event.tick) - millisecondsAtTick(noteOn.tick)),
    })
  })

  const groupedNotes = []
  notes
    .sort((left, right) =>
      left.tick - right.tick ||
      left.trackIndex - right.trackIndex ||
      left.eventIndex - right.eventIndex,
    )
    .forEach((note) => {
      let group = groupedNotes[groupedNotes.length - 1]
      if (!group || group.tick !== note.tick || group.notes.length === 2) {
        group = { tick: note.tick, notes: [] }
        groupedNotes.push(group)
      }

      group.notes.push([keysByMidi.get(note.midi), note.duration])
    })

  const result = groupedNotes.map(({ notes: group }) => group)
  const sampleNotes = notes
    .slice()
    .sort((left, right) =>
      left.tick - right.tick ||
      left.trackIndex - right.trackIndex ||
      left.eventIndex - right.eventIndex,
    )
    .filter((note) => keysByMidi.has(note.midi))
    .map((note) => {
      const key = keysByMidi.get(note.midi)
      const timeMs = millisecondsAtTick(note.tick)
      return {
        name: key.label,
        midi: note.midi,
        time: timeMs / 1000,
        velocity: 1,
        duration: note.duration / 1000,
      }
    })

  const startTime = sampleNotes[0]?.time ?? 0
  const duration = sampleNotes.length
    ? Math.max(...sampleNotes.map((note) => note.time + note.duration)) - startTime
    : 0
  const initialTempo = tempoSegments[0]?.microsecondsPerQuarter ?? 500000
  const sampleJson = {
    header: {
      PPQ: isSmpte ? ticksPerFrame : ticksPerQuarter,
      bpm: Math.round(60000000 / initialTempo),
      timeSignature: [4, 4],
      name: 'MIDI',
    },
    tempo: tempoSegments.map((segment) => ({
      absoluteTime: segment.tick,
      seconds: segment.milliseconds / 1000,
      bpm: Math.round(60000000 / segment.microsecondsPerQuarter),
    })),
    startTime,
    duration,
    tracks: [
      {
        startTime,
        duration,
        length: sampleNotes.length,
        notes: sampleNotes,
        controlChanges: {},
        id: 0,
        name: 'MIDI',
      },
    ],
  }

  Object.defineProperty(result, 'sampleJson', {
    value: sampleJson,
    enumerable: false,
  })

  return result
}
