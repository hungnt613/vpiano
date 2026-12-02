function UploadIcon({ children }) {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      {children}
    </svg>
  )
}

function Library({
  entries,
  activeSongId,
  onSelectSong,
  onDeleteSong,
  songError,
  onImportAudio,
  onImportMidi,
  importingKind,
  audioProgress,
  importError,
  onClose,
}) {
  const isImporting = importingKind !== ''

  return (
    <main className="settings-page" data-theme="light">
      <header className="settings-header library-header">
        <span className="settings-header-title">Thư viện</span>
        <div className="library-header-actions">
          <label
            className={`library-icon-button${isImporting ? ' is-disabled' : ''}`}
            htmlFor="library-audio-file"
            title="Nhập tệp MP3 / MP4"
          >
            <input
              className="source-file-input"
              id="library-audio-file"
              type="file"
              accept=".mp3,.mp4,.m4a,audio/mpeg,audio/mp4,video/mp4,audio/*"
              disabled={isImporting}
              aria-label="Nhập tệp MP3 / MP4"
              onChange={onImportAudio}
            />
            <UploadIcon>
              <path d="M9 18V6l9-2v12M9 18a2.5 2.5 0 1 1-5 0 2.5 2.5 0 0 1 5 0Zm9-2a2.5 2.5 0 1 1-5 0 2.5 2.5 0 0 1 5 0Z" />
            </UploadIcon>
          </label>
          <label
            className={`library-icon-button${isImporting ? ' is-disabled' : ''}`}
            htmlFor="library-midi-file"
            title="Nhập tệp MIDI"
          >
            <input
              className="source-file-input"
              id="library-midi-file"
              type="file"
              accept=".mid,.midi,audio/midi,audio/x-midi"
              disabled={isImporting}
              aria-label="Nhập tệp MIDI"
              onChange={onImportMidi}
            />
            <UploadIcon>
              <rect x="3" y="5" width="18" height="14" rx="2" />
              <path d="M7 5v7m5-7v7m5-7v7M9.5 12v7m5-7v7" />
            </UploadIcon>
          </label>
          <button className="settings-close" type="button" onClick={onClose} aria-label="Đóng thư viện">
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <path d="m15 18-6-6 6-6M9 12h11" />
            </svg>
            <span>Quay lại</span>
          </button>
        </div>
      </header>
      <section className="library-content" aria-label="Danh sách bài">
        <div className="library-messages">
          {importingKind === 'audio' ? (
            <p className="audio-file-status" role="status">
              Đang chuyển âm thanh sang MIDI... {audioProgress}%
            </p>
          ) : null}
          {importingKind === 'midi' ? (
            <p className="audio-file-status" role="status">
              Đang đọc tệp MIDI...
            </p>
          ) : null}
          {importError ? (
            <p className="audio-file-error" role="alert">
              {importError}
            </p>
          ) : null}
          {songError ? (
            <p className="audio-file-error" role="alert">
              {songError}
            </p>
          ) : null}
        </div>
          {entries.length > 0 ? (
            <ul className="library-song-list">
              {entries.map((entry) => {
                const isActive = entry.id === activeSongId
                return (
                  <li className="library-item" key={entry.id}>
                    <button
                      className={`library-song${isActive ? ' is-active' : ''}`}
                      type="button"
                      aria-current={isActive ? 'true' : undefined}
                      onClick={() => onSelectSong(entry)}
                    >
                      <span>{entry.name.replace(/\.(midi?|mp3|mp4|m4a)$/i, '')}</span>
                      {isActive ? <small>Đang chọn</small> : null}
                    </button>
                    {entry.isSaved ? (
                      <button
                        className="library-delete"
                        type="button"
                        aria-label={`Xóa ${entry.name}`}
                        title="Xóa khỏi thư viện"
                        onClick={() => onDeleteSong(entry)}
                      >
                        <svg viewBox="0 0 24 24" aria-hidden="true">
                          <path d="M4 7h16M10 11v6m4-6v6M6 7l1 12a1 1 0 0 0 1 1h8a1 1 0 0 0 1-1l1-12M9 7V4h6v3" />
                        </svg>
                      </button>
                    ) : null}
                  </li>
                )
              })}
            </ul>
          ) : (
            <p className="audio-file-status">Chưa có bài nào.</p>
          )}
      </section>
    </main>
  )
}

export default Library
