import { useEffect, useMemo, useRef, useState } from "react";
import { api, audioUrl } from "./api.js";

/* ---------- small helpers ---------- */
const ICONS = {
  play: "M8 5v14l11-7z",
  pause: "M6 5h4v14H6zM14 5h4v14h-4z",
  next: "M6 18l8.5-6L6 6v12zM16 6v12h2V6h-2z",
  prev: "M6 6h2v12H6zM9.5 12l8.5 6V6z",
  shuffle: "M10.59 9.17L5.41 4 4 5.41l5.17 5.17 1.42-1.41zM14.5 4l2.04 2.04L4 18.59 5.41 20 17.96 7.46 20 9.5V4h-5.5zm.33 9.41l-1.41 1.41 3.13 3.13L14.5 20H20v-5.5l-2.04 2.04-3.13-3.13z",
  music: "M12 3v10.55A4 4 0 1 0 14 17V7h4V3h-6z",
  plus: "M19 13h-6v6h-2v-6H5v-2h6V5h2v6h6v2z",
  search: "M15.5 14h-.79l-.28-.27A6.47 6.47 0 0 0 16 9.5 6.5 6.5 0 1 0 9.5 16c1.61 0 3.09-.59 4.23-1.57l.27.28v.79l5 4.99L20.49 19l-4.99-5zm-6 0C7.01 14 5 11.99 5 9.5S7.01 5 9.5 5 14 7.01 14 9.5 11.99 14 9.5 14z",
  volume: "M3 9v6h4l5 5V4L7 9H3zm13.5 3A4.5 4.5 0 0 0 14 7.97v8.05c1.48-.73 2.5-2.25 2.5-4.02z",
  edit: "M3 17.25V21h3.75L17.81 9.94l-3.75-3.75L3 17.25zM20.71 7.04a1 1 0 0 0 0-1.41l-2.34-2.34a1 1 0 0 0-1.41 0l-1.83 1.83 3.75 3.75 1.83-1.83z",
};
export const Icon = ({ name, size = 20 }) => (
  <svg viewBox="0 0 24 24" width={size} height={size} fill="currentColor" aria-hidden="true"><path d={ICONS[name]} /></svg>
);

export const hue = (str = "") => [...str].reduce((h, c) => (h * 31 + c.charCodeAt(0)) % 360, 7);

/** Cover art, or a colourful placeholder built from the title when there is no image. */
export function Cover({ src, title, size = 48, icon = false, round = 4 }) {
  const box = { width: size, height: size, borderRadius: round };
  if (src) return <img className="cover" src={src} alt="" loading="lazy" style={box} />;
  const h = hue(title);
  return (
    <div className="cover ph" aria-hidden="true"
      style={{ ...box, background: `linear-gradient(135deg, hsl(${h} 55% 42%), hsl(${(h + 55) % 360} 60% 22%))`, fontSize: size * 0.4 }}>
      {icon ? <Icon name="music" size={size * 0.45} /> : (title || "?").trim().charAt(0).toUpperCase()}
    </div>
  );
}

/** Average colour of an image, used to tint the page header like Spotify does. */
export function useAvgColor(src) {
  const [color, setColor] = useState(null);
  useEffect(() => {
    if (!src) { setColor(null); return; }
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.onload = () => {
      try {
        const c = document.createElement("canvas");
        c.width = c.height = 1;
        const ctx = c.getContext("2d");
        ctx.drawImage(img, 0, 0, 1, 1);
        const [r, g, b] = ctx.getImageData(0, 0, 1, 1).data;
        setColor(`rgb(${r},${g},${b})`);
      } catch { setColor(null); }
    };
    img.onerror = () => setColor(null);
    img.src = src;
  }, [src]);
  return color;
}

const fmt = (t) => (isFinite(t) ? `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, "0")}` : "0:00");

/* ---------- modal + image picker ---------- */
function Modal({ title, onClose, children }) {
  useEffect(() => {
    const onKey = (e) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);
  return (
    <div className="overlay" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="modal" role="dialog" aria-modal="true" aria-label={title}>
        <div className="mhead"><h2>{title}</h2><button className="x" onClick={onClose} aria-label="Close">×</button></div>
        {children}
      </div>
    </div>
  );
}

function ImagePicker({ current, title, state, setState }) {
  const preview = useMemo(
    () => (state.file ? URL.createObjectURL(state.file) : state.remove ? null : current),
    [state, current]
  );
  return (
    <div className="picker">
      <Cover src={preview} title={title} size={132} round={6} />
      <div className="pbtns">
        <label className="btn ghost">
          {preview ? "Change image" : "Choose image"}
          <input type="file" accept="image/*" hidden
            onChange={(e) => e.target.files[0] && setState({ file: e.target.files[0], remove: false })} />
        </label>
        {preview && <button type="button" className="link" onClick={() => setState({ file: null, remove: true })}>Remove image</button>}
        <span className="muted small">JPG, PNG, WebP or GIF, up to 5 MB</span>
      </div>
    </div>
  );
}

function appendImage(fd, img) {
  if (img.file) fd.append("cover", img.file);
  else if (img.remove) fd.append("removeCover", "true");
}

/* ---------- edit song ---------- */
export function SongModal({ song, coverUrl, onClose, onSaved, onDeleted, onError }) {
  const [f, setF] = useState({ title: song.title, description: song.description });
  const [img, setImg] = useState({ file: null, remove: false });
  const [busy, setBusy] = useState(false);
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });

  async function save(e) {
    e.preventDefault();
    setBusy(true);
    try {
      const fd = new FormData();
      Object.entries(f).forEach(([k, v]) => fd.append(k, v));
      appendImage(fd, img);
      await api.updateSong(song.id, fd);
      onSaved();
    } catch (err) { onError(err); setBusy(false); }
  }
  async function del() {
    if (!confirm(`Delete "${song.title}" for everyone?`)) return;
    try { await api.deleteSong(song.id); onDeleted(); } catch (err) { onError(err); }
  }

  return (
    <Modal title="Edit song" onClose={onClose}>
      <form onSubmit={save} className="mform">
        <ImagePicker current={coverUrl} title={f.title} state={img} setState={setImg} />
        <label>Title<input value={f.title} onChange={set("title")} required /></label>
        <label>Description<textarea rows={3} value={f.description} onChange={set("description")} /></label>
        <div className="mfoot">
          <button type="button" className="link danger" onClick={del}>Delete song</button>
          <button className="btn primary" disabled={busy}>{busy ? "Saving…" : "Save"}</button>
        </div>
      </form>
    </Modal>
  );
}

/* ---------- create / edit playlist ---------- */
export function PlaylistModal({ playlist, coverUrl, onClose, onSaved, onDeleted, onError }) {
  const [name, setName] = useState(playlist?.name || "");
  const [img, setImg] = useState({ file: null, remove: false });
  const [busy, setBusy] = useState(false);

  async function save(e) {
    e.preventDefault();
    setBusy(true);
    try {
      const fd = new FormData();
      fd.append("name", name);
      appendImage(fd, img);
      const res = playlist ? await api.updatePlaylist(playlist.id, fd) : await api.createPlaylist(fd);
      onSaved(res.id);
    } catch (err) { onError(err); setBusy(false); }
  }
  async function del() {
    if (!confirm(`Delete the playlist "${playlist.name}"? The songs stay in the library.`)) return;
    try { await api.deletePlaylist(playlist.id); onDeleted(); } catch (err) { onError(err); }
  }

  return (
    <Modal title={playlist ? "Edit playlist" : "New playlist"} onClose={onClose}>
      <form onSubmit={save} className="mform">
        <ImagePicker current={coverUrl} title={name} state={img} setState={setImg} />
        <label>Name<input value={name} onChange={(e) => setName(e.target.value)} placeholder="Road trip, Sunday morning…" required autoFocus /></label>
        <div className="mfoot">
          {playlist ? <button type="button" className="link danger" onClick={del}>Delete playlist</button> : <span />}
          <button className="btn primary" disabled={busy}>{busy ? "Saving…" : playlist ? "Save" : "Create"}</button>
        </div>
      </form>
    </Modal>
  );
}

/* ---------- add several songs at once ---------- */
// "03_my_song.mp3" -> "my song": drops the extension, underscores and leading track numbers
function parseName(name) {
  return { title: name.replace(/\.[^.]+$/, "").replace(/_/g, " ").replace(/^\d+[\s.\-]+/, "").trim() };
}

function TrackRow({ r, busy, patch }) {
  const preview = useMemo(() => (r.cover ? URL.createObjectURL(r.cover) : null), [r.cover]);
  return (
    <fieldset className={"track " + r.status} disabled={busy || r.status === "done"}>
      <Cover src={preview} title={r.title} size={64} round={6} />
      <div className="tfields">
        <input value={r.title} onChange={(e) => patch(r.id, { title: e.target.value })} placeholder="Song title" required />
        <textarea rows={2} value={r.description} onChange={(e) => patch(r.id, { description: e.target.value })}
          placeholder="Why this one? (optional)" />
        <div className="trow">
          <label className="btn ghost sm">{r.cover ? "Change cover" : "Add cover"}
            <input type="file" accept="image/*" hidden onChange={(e) => patch(r.id, { cover: e.target.files[0] || null })} />
          </label>
          <span className="muted small">{r.file.name}{r.status === "uploading" ? " · uploading…" : r.status === "done" ? " · added" : ""}</span>
        </div>
        {r.error && <span className="error small">{r.error}</span>}
      </div>
    </fieldset>
  );
}

export function AddSongsModal({ onClose, onChange, onError }) {
  const [rows, setRows] = useState([]);
  const [busy, setBusy] = useState(false);

  const pick = (e) =>
    setRows([...e.target.files].map((file, id) => ({ id, file, ...parseName(file.name), description: "", cover: null, status: "ready" })));
  const patch = (id, changes) => setRows((rs) => rs.map((r) => (r.id === id ? { ...r, ...changes } : r)));

  async function submit(e) {
    e.preventDefault();
    setBusy(true);
    let failed = 0;
    for (const r of rows) {
      if (r.status === "done") continue;
      patch(r.id, { status: "uploading", error: "" });
      try {
        const fd = new FormData();
        fd.append("title", r.title);
        fd.append("description", r.description);
        fd.append("file", r.file);
        if (r.cover) fd.append("cover", r.cover);
        await api.upload(fd);
        patch(r.id, { status: "done" });
      } catch (err) {
        failed++;
        patch(r.id, { status: "error", error: err.message });
      }
    }
    setBusy(false);
    onChange();
    if (failed === 0) onClose();
    else onError(new Error(`${failed} song${failed > 1 ? "s" : ""} didn't upload. Fix them and try again.`));
  }

  const left = rows.filter((r) => r.status !== "done").length;
  return (
    <Modal title="Add songs" onClose={busy ? () => {} : onClose}>
      <form onSubmit={submit} className="mform">
        <label className="drop">
          <Icon name="plus" size={28} />
          <span>{rows.length ? "Choose different files" : "Choose audio files (pick as many as you like)"}</span>
          <input type="file" accept="audio/*" multiple hidden onChange={pick} disabled={busy} />
        </label>
        <div className="tracks">{rows.map((r) => <TrackRow key={r.id} r={r} busy={busy} patch={patch} />)}</div>
        {rows.length > 0 && (
          <div className="mfoot"><span />
            <button className="btn primary" disabled={busy || left === 0}>
              {busy ? "Uploading…" : `Upload ${left} song${left === 1 ? "" : "s"}`}
            </button>
          </div>
        )}
      </form>
    </Modal>
  );
}

/* ---------- player bar ---------- */
export function Player({ song, coverUrl, playing, setPlaying, shuffle, toggleShuffle, onNext, onPrev }) {
  const ref = useRef(null);
  const [t, setT] = useState(0);
  const [dur, setDur] = useState(0);
  const [vol, setVol] = useState(0.8);

  useEffect(() => {
    const a = ref.current;
    if (!a) return;
    if (playing) a.play().catch(() => setPlaying(false)); else a.pause();
  }, [playing, song?.id]);
  useEffect(() => { if (ref.current) ref.current.volume = vol; }, [vol, song?.id]);
  useEffect(() => { setT(0); setDur(0); }, [song?.id]);

  if (!song) {
    return <footer className="player idle"><span className="muted">Pick a song to start listening</span></footer>;
  }
  const prev = () => (ref.current.currentTime > 3 ? (ref.current.currentTime = 0) : onPrev());
  const seek = (e) => { ref.current.currentTime = +e.target.value; setT(+e.target.value); };

  return (
    <footer className="player">
      <audio ref={ref} key={song.id} src={audioUrl(song.id)}
        onTimeUpdate={(e) => setT(e.target.currentTime)}
        onLoadedMetadata={(e) => setDur(e.target.duration)}
        onPlay={() => setPlaying(true)}
        onPause={(e) => !e.target.ended && setPlaying(false)}
        onEnded={onNext} />
      <div className="pnow">
        <Cover src={coverUrl} title={song.title} size={56} />
        <div className="pmeta"><div className="ptitle">{song.title}</div><div className="muted">Added by {song.addedBy}</div></div>
      </div>
      <div className="pmid">
        <div className="pctl">
          <button className={"ib" + (shuffle ? " on" : "")} onClick={toggleShuffle} aria-pressed={shuffle} aria-label="Shuffle"><Icon name="shuffle" /></button>
          <button className="ib" onClick={prev} aria-label="Previous"><Icon name="prev" size={24} /></button>
          <button className="bigplay" onClick={() => setPlaying(!playing)} aria-label={playing ? "Pause" : "Play"}><Icon name={playing ? "pause" : "play"} size={22} /></button>
          <button className="ib" onClick={onNext} aria-label="Next"><Icon name="next" size={24} /></button>
        </div>
        <div className="seekrow">
          <span className="muted small">{fmt(t)}</span>
          <input type="range" className="range" min="0" max={dur || 0} step="0.1" value={t} onChange={seek}
            style={{ "--pct": `${dur ? (t / dur) * 100 : 0}%` }} aria-label="Seek" />
          <span className="muted small">{fmt(dur)}</span>
        </div>
      </div>
      <div className="pvol">
        <Icon name="volume" size={18} />
        <input type="range" className="range" min="0" max="1" step="0.01" value={vol} onChange={(e) => setVol(+e.target.value)}
          style={{ "--pct": `${vol * 100}%` }} aria-label="Volume" />
      </div>
    </footer>
  );
}
