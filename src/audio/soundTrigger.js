// Nghe micro và gọi onTrigger mỗi khi có âm thanh lớn (ví dụ tiếng đập bàn, tiếng đàn).
// Đây là file để tự tùy chỉnh cách nhận biết "âm thanh lớn": sửa createOnsetDetector,
// hoặc giá trị mặc định ở defaultTriggerSettings.

export const defaultTriggerSettings = {
  minLevel: 0.04, // mức âm tối thiểu (0–1, RMS)
  onsetRatio: 1.8, // âm phải lớn gấp bao nhiêu lần mức thấp nhất trong referenceMs vừa qua
  cooldownMs: 200, // khoảng nghỉ tối thiểu giữa hai lần kích hoạt
}

const referenceMs = 120
const fftSize = 1024

// Trả về hàm (level, now, settings) => boolean cho biết khung âm thanh hiện tại có phải một "nốt mới".
// Dùng mức thấp nhất (không phải trung bình) làm mốc so sánh để các âm cùng độ lớn, nối tiếp nhau vẫn được nhận.
export function createOnsetDetector() {
  const history = []
  let lastTriggerAt = 0

  return (level, now, { minLevel, onsetRatio, cooldownMs }) => {
    while (history.length > 0 && history[0].time < now - referenceMs) history.shift()
    const reference = history.length > 0 ? Math.min(...history.map((entry) => entry.level)) : 0
    history.push({ time: now, level })

    if (level > Math.max(minLevel, reference * onsetRatio) && now - lastTriggerAt > cooldownMs) {
      lastTriggerAt = now
      return true
    }
    return false
  }
}

// Bắt đầu nghe micro. getSettings() được gọi mỗi khung hình nên có thể đổi ngưỡng khi đang nghe.
// Trả về { stop }. Ném Error có `code`: 'unsupported' (trình duyệt không hỗ trợ) hoặc 'denied' (không có quyền micro).
export async function startSoundTrigger({ getSettings = () => defaultTriggerSettings, onTrigger }) {
  const AudioContext = window.AudioContext || window.webkitAudioContext
  if (!navigator.mediaDevices?.getUserMedia || !AudioContext) {
    throw Object.assign(new Error('Trình duyệt không hỗ trợ ghi âm.'), { code: 'unsupported' })
  }

  let stream
  try {
    stream = await navigator.mediaDevices.getUserMedia({
      audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false },
    })
  } catch {
    throw Object.assign(new Error('Không truy cập được micro.'), { code: 'denied' })
  }

  const context = new AudioContext()
  if (context.state !== 'running') void context.resume()
  const analyser = context.createAnalyser()
  analyser.fftSize = fftSize
  // Giữ tham chiếu tới source: nếu không, trình duyệt có thể thu gom nó và analyser chỉ còn nhận im lặng.
  const source = context.createMediaStreamSource(stream)
  source.connect(analyser)

  const buffer = new Float32Array(analyser.fftSize)
  const isOnset = createOnsetDetector()
  let frameId = 0
  let preLevel = 0;
  const tick = (now) => {
    frameId = window.requestAnimationFrame(tick)
    analyser.getFloatTimeDomainData(buffer)
    let sum = 0
    for (const value of buffer) sum += value * value
    const level = Math.sqrt(sum / buffer.length);
    var v = isOnset(level, now, getSettings());
    console.log('record',v, level.toFixed(6), sum.toFixed(6))
    if (v) onTrigger()
  }
  frameId = window.requestAnimationFrame(tick)

  return {
    source,
    stop() {
      window.cancelAnimationFrame(frameId)
      stream.getTracks().forEach((track) => track.stop())
      void context.close()
    },
  }
}
