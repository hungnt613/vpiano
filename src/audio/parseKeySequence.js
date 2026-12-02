import { generateKeyList } from './generateKeyList.js'
import { parseSampleMidiJson } from './parseSampleMidiJson.js'

const keys = generateKeyList().keys
const keysByMidi = new Map(keys.map((key) => [key.midi, key]))
const keysByLabel = new Map(keys.map((key) => [key.label.toUpperCase(), key]))
const maximumDuration = 2147483647

const resolveKey = (value) => {
  if (Number.isInteger(value)) return keysByMidi.get(value)
  if (typeof value === 'string') return keysByLabel.get(value.trim().toUpperCase())
  if (!value || typeof value !== 'object' || Array.isArray(value)) return undefined

  if (Number.isInteger(value.midi)) return keysByMidi.get(value.midi)
  if (typeof value.label === 'string') {
    return keysByLabel.get(value.label.trim().toUpperCase())
  }

  return undefined
}

export function parseKeySequenceJson(json) {
  let items
  try {
    items = JSON.parse(json)
  } catch (error) {
    throw new Error(`JSON không hợp lệ: ${error.message}`)
  }

  if (items && typeof items === 'object' && !Array.isArray(items)) {
    const sequence = parseSampleMidiJson(items)
    if (sequence.length === 0) {
      throw new Error('Dữ liệu mẫu không có nốt hợp lệ trong dải A0–C8.')
    }
    return sequence
  }

  if (!Array.isArray(items) || items.length === 0) {
    throw new Error('Dữ liệu phải là một mảng JSON có ít nhất một item.')
  }

  return items.map((item, itemIndex) => {
    if (!Array.isArray(item) || item.length === 0 || item.length > 2) {
      throw new Error(
        `Item ${itemIndex + 1} phải chứa 1 hoặc 2 cặp [key, msecond], ví dụ [["C4", 500]].`,
      )
    }

    return item.map((entry, keyIndex) => {
      if (!Array.isArray(entry) || entry.length !== 2) {
        throw new Error(
          `Phím ${keyIndex + 1} trong item ${itemIndex + 1} phải có dạng [key, msecond], ví dụ ["C4", 500].`,
        )
      }

      const [inputKey, duration] = entry
      const key = resolveKey(inputKey)
      if (!key) {
        throw new Error(
          `Key trong item ${itemIndex + 1} phải là tên phím A0–C8 hoặc số MIDI từ 21 đến 108.`,
        )
      }
      if (
        typeof duration !== 'number' ||
        !Number.isFinite(duration) ||
        duration <= 0 ||
        duration > maximumDuration
      ) {
        throw new Error(`msecond trong item ${itemIndex + 1} phải là số dương hợp lệ.`)
      }

      return [key, duration]
    })
  })
}
