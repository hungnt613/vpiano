import assert from 'node:assert/strict'
import test from 'node:test'
import { parseKeySequenceJson } from './parseKeySequence.js'

test('parseKeySequenceJson converts labels and MIDI numbers to key groups', () => {
  const items = parseKeySequenceJson(
    '[[["C4", 250], [64, 500]], [[{"midi": 67}, 125]]]',
  )

  assert.deepEqual(
    items.map((item) => item.map(([key, duration]) => [key.midi, duration])),
    [
      [[60, 250], [64, 500]],
      [[67, 125]],
    ],
  )
})

test('parseKeySequenceJson rejects items with more than two keys', () => {
  assert.throws(
    () => parseKeySequenceJson('[[["C4", 100], ["D4", 100], ["E4", 100]]]'),
    /Item 1 phải chứa 1 hoặc 2 cặp/,
  )
})

test('parseKeySequenceJson reports invalid key names and durations', () => {
  assert.throws(() => parseKeySequenceJson('[[["H4", 100]]]'), /Key trong item 1/)
  assert.throws(() => parseKeySequenceJson('[[["C4", 0]]]'), /msecond trong item 1/)
})

test('parseKeySequenceJson accepts sample.json structure', () => {
  const items = parseKeySequenceJson(JSON.stringify({
    tracks: [
      {
        notes: [
          { name: 'C4', midi: 60, time: 0, duration: 0.5 },
          { name: 'E4', midi: 64, time: 0.5, duration: 0.25 },
          { name: 'G4', midi: 67, time: 1, duration: 0.75 },
        ],
      },
    ],
  }))

  assert.deepEqual(
    items.map((item) => item.map(([key, duration]) => [key.midi, duration])),
    [
      [[60, 500]],
      [[64, 250]],
      [[67, 750]],
    ],
  )
})
