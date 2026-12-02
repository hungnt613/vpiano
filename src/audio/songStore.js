// Lưu các bài người dùng nhập vào IndexedDB để dùng lại ở lần mở sau.
// Mỗi bài: { id, name, kind: 'midi' | 'audio', data, addedAt }
// - kind 'midi': data là ArrayBuffer của tệp MIDI gốc.
// - kind 'audio': data là JSON nốt nhạc đã nhận diện từ MP3/MP4 (nhận diện tốn thời gian nên lưu kết quả thay vì tệp gốc).

const DB_NAME = 'vpiano'
const STORE_NAME = 'songs'

let dbPromise = null

const openDb = () => {
  dbPromise ??= new Promise((resolve, reject) => {
    const request = window.indexedDB.open(DB_NAME, 1)
    request.onupgradeneeded = () => {
      request.result.createObjectStore(STORE_NAME, { keyPath: 'id', autoIncrement: true })
    }
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => {
      dbPromise = null
      reject(request.error)
    }
  })
  return dbPromise
}

const run = async (mode, action) => {
  const db = await openDb()
  return new Promise((resolve, reject) => {
    const transaction = db.transaction(STORE_NAME, mode)
    const request = action(transaction.objectStore(STORE_NAME))
    transaction.oncomplete = () => resolve(request.result)
    transaction.onerror = () => reject(transaction.error)
    transaction.onabort = () => reject(transaction.error)
  })
}

export async function listSavedSongs() {
  const songs = await run('readonly', (store) => store.getAll())
  return songs.sort((left, right) => left.name.localeCompare(right.name))
}

// Nhập lại tệp trùng tên thì ghi đè bài cũ.
export async function saveSong({ name, kind, data }) {
  const existing = (await listSavedSongs()).find((song) => song.name === name)
  const record = { ...(existing ? { id: existing.id } : {}), name, kind, data, addedAt: Date.now() }
  const id = await run('readwrite', (store) => store.put(record))
  return { ...record, id }
}

export async function deleteSong(id) {
  await run('readwrite', (store) => store.delete(id))
}
