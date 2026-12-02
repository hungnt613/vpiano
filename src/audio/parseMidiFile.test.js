import assert from 'node:assert/strict'
import test from 'node:test'
import { parseMidiFile } from './parseMidiFile.js'

const encodeUint32 = (value) => [
  (value >>> 24) & 0xff,
  (value >>> 16) & 0xff,
  (value >>> 8) & 0xff,
  value & 0xff,
]

const makeMidiFile = (trackEvents, ticksPerQuarter = 480) => {
  const header = [
    0x4d, 0x54, 0x68, 0x64,
    0, 0, 0, 6,
    0, 0, 0, 1,
    (ticksPerQuarter >>> 8) & 0xff, ticksPerQuarter & 0xff,
  ]
  const track = [
    0x4d, 0x54, 0x72, 0x6b,
    ...encodeUint32(trackEvents.length),
    ...trackEvents,
  ]

  return Uint8Array.from([...header, ...track]).buffer
}

test('parseMidiFile groups simultaneous notes into items with at most two notes', () => {
  const midiFile = makeMidiFile([
    0, 0xff, 0x51, 3, 0x07, 0xa1, 0x20,
    0, 0x90, 60, 100,
    0, 0x90, 64, 100,
    0, 0x90, 67, 100,
    0x83, 0x60, 0x80, 60, 0,
    0, 0x80, 64, 0,
    0, 0x80, 67, 0,
    0, 0xff, 0x2f, 0,
  ])

  const items = parseMidiFile(midiFile)

  assert.deepEqual(items.map((item) => item.length), [2, 1])
  assert.deepEqual(
    items.map((item) => item.map(([key]) => key.midi)),
    [[60, 64], [67]],
  )
  assert.deepEqual(
    items.flatMap((item) => item.map(([, duration]) => duration)),
    [500, 500, 500],
  )
})

test('parseMidiFile uses tempo changes when calculating note duration', () => {
  const midiFile = makeMidiFile([
    0, 0xff, 0x51, 3, 0x07, 0xa1, 0x20,
    0, 0x90, 60, 100,
    0x83, 0x60, 0xff, 0x51, 3, 0x0f, 0x42, 0x40,
    0x83, 0x60, 0x80, 60, 0,
    0, 0xff, 0x2f, 0,
  ])

  const [[[, duration]]] = parseMidiFile(midiFile)

  assert.equal(duration, 1500)
})

test('parseMidiFile provides sample-compatible JSON metadata', () => {
  const midiFile = makeMidiFile([
    0, 0xff, 0x51, 3, 0x07, 0xa1, 0x20,
    0, 0x90, 60, 100,
    0x83, 0x60, 0x80, 60, 0,
    0, 0xff, 0x2f, 0,
  ])

  const items = parseMidiFile(midiFile)
  const sampleJson = items.sampleJson

  assert.equal(sampleJson.header.PPQ, 480)
  assert.equal(sampleJson.tracks[0].notes[0].midi, 60)
  assert.equal(sampleJson.tracks[0].notes[0].duration, 0.5)
  assert.equal(sampleJson.tracks[0].length, 1)
})
