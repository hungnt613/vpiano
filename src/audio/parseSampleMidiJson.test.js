import assert from 'node:assert/strict'
import test from 'node:test'
import { parseSampleMidiJson } from './parseSampleMidiJson.js'

test('parseSampleMidiJson organizes track notes by start time', () => {
  const data = {
    tracks: [
      {
        notes: [
          { name: 'D5', midi: 74, time: 1.415909, duration: 1.0590909 },
          { name: 'D6', midi: 86, time: 1.421, duration: 1.0340909 },
          { name: 'E5', midi: 76, time: 2.497727, duration: 0.5113636 },
        ],
      },
    ],
  }

  const items = parseSampleMidiJson(data)

  assert.deepEqual(
    items.map((item) => item.map(([key]) => key.midi)),
    [[74, 86], [76]],
  )
  assert.equal(items[0][0][1], 1059)
  assert.equal(items[1][0][1], 511)
})

test('parseSampleMidiJson filters notes outside the piano range', () => {
  const data = {
    tracks: [
      {
        notes: [
          { midi: 20, time: 0, duration: 1 },
          { midi: 60, time: 0, duration: 0.25 },
          { midi: 109, time: 1, duration: 1 },
        ],
      },
    ],
  }

  assert.deepEqual(
    parseSampleMidiJson(data).map((item) => item.map(([key]) => key.midi)),
    [[60]],
  )
})
