// Giữ thiết bị âm thanh "thức" bằng tiếng ồn cực nhỏ (không nghe thấy) chạy liên tục.
// Một số loa/tai nghe (Bluetooth, USB) và trình duyệt tự tắt đầu ra khi im lặng, làm nốt đầu bị mất tiếng
// cho đến khi có âm thanh khác (ví dụ YouTube) giữ thiết bị hoạt động.

const KEEP_ALIVE_GAIN = 0.0005 // khoảng -66 dB

export function startKeepAlive(context) {
  const length = context.sampleRate
  const buffer = context.createBuffer(1, length, context.sampleRate)
  const data = buffer.getChannelData(0)
  for (let index = 0; index < length; index += 1) data[index] = Math.random() * 2 - 1

  const source = context.createBufferSource()
  source.buffer = buffer
  source.loop = true
  const gain = context.createGain()
  gain.gain.value = KEEP_ALIVE_GAIN
  source.connect(gain)
  gain.connect(context.destination)
  source.start()

  return () => {
    source.stop()
    source.disconnect()
    gain.disconnect()
  }
}
