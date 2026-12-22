import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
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
  queue: "M3 10h11v2H3zm0-4h11v2H3zm0 8h7v2H3zm13-1v8l6-4z",
  up: "M4 12l1.41 1.41L11 7.83V20h2V7.83l5.58 5.59L20 12l-8-8-8 8z",
  close: "M19 6.41L17.59 5 12 10.59 6.41 5 5 6.41 10.59 12 5 17.59 6.41 19 12 13.41 17.59 19 19 17.59 13.41 12z",
  lock: "M18 8h-1V6a5 5 0 0 0-10 0v2H6a2 2 0 0 0-2 2v10a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V10a2 2 0 0 0-2-2zM9 6a3 3 0 0 1 6 0v2H9V6z",
  headphones: "M12 1a9 9 0 0 0-9 9v7a3 3 0 0 0 3 3h3v-8H5v-2a7 7 0 0 1 14 0v2h-4v8h3a3 3 0 0 0 3-3v-7a9 9 0 0 0-9-9z",
  repeat: "M7 7h10v3l4-4-4-4v3H5v6h2V7zm10 10H7v-3l-4 4 4 4v-3h12v-6h-2v4z",
  repeatone: "M7 7h10v3l4-4-4-4v3H5v6h2V7zm10 10H7v-3l-4 4 4 4v-3h12v-6h-2v4zm-4-2V9h-1l-2 1v1h1.5v4H13z",
  mute: "M16.5 12A4.5 4.5 0 0 0 14 7.97v2.21l2.45 2.45c.03-.2.05-.41.05-.63zm2.5 0c0 .94-.2 1.82-.54 2.64l1.51 1.51A8.8 8.8 0 0 0 21 12c0-4.28-2.99-7.86-7-8.77v2.06c2.89.86 5 3.54 5 6.71zM4.27 3L3 4.27 7.73 9H3v6h4l5 5v-6.73l4.25 4.25c-.67.52-1.42.93-2.25 1.18v2.06a8.99 8.99 0 0 0 3.69-1.81L19.73 21 21 19.73l-9-9L4.27 3zM12 4L9.91 6.09 12 8.18V4z",
  heart: "M12 21.35l-1.45-1.32C5.4 15.36 2 12.28 2 8.5 2 5.42 4.42 3 7.5 3c1.74 0 3.41.81 4.5 2.09C13.09 3.81 14.76 3 16.5 3 19.58 3 22 5.42 22 8.5c0 3.78-3.4 6.86-8.55 11.54L12 21.35z",
  heartoutline: "M16.5 3c-1.74 0-3.41.81-4.5 2.09C10.91 3.81 9.24 3 7.5 3 4.42 3 2 5.42 2 8.5c0 3.78 3.4 6.86 8.55 11.54L12 21.35l1.45-1.32C18.6 15.36 22 12.28 22 8.5 22 5.42 19.58 3 16.5 3zm-4.4 15.55l-.1.1-.1-.1C7.14 14.24 4 11.39 4 8.5 4 6.5 5.5 5 7.5 5c1.54 0 3.04.99 3.57 2.36h1.87C13.46 5.99 14.96 5 16.5 5c2 0 3.5 1.5 3.5 3.5 0 2.89-3.14 5.74-7.9 10.05z",
  star: "M12 17.27L18.18 21l-1.64-7.03L22 9.24l-7.19-.61L12 2 9.19 8.63 2 9.24l5.46 4.73L5.82 21z",
  down: "M7.41 8.59L12 13.17l4.59-4.58L18 10l-6 6-6-6 1.41-1.41z",
  edit: "M3 17.25V21h3.75L17.81 9.94l-3.75-3.75L3 17.25zM20.71 7.04a1 1 0 0 0 0-1.41l-2.34-2.34a1 1 0 0 0-1.41 0l-1.83 1.83 3.75 3.75 1.83-1.83z",
};
export const Icon = ({ name, size = 20 }) => (
  <svg viewBox="0 0 24 24" width={size} height={size} fill="currentColor" aria-hidden="true"><path d={ICONS[name]} /></svg>
);

/* ---------- back button: closes the open window/menu instead of leaving the site ---------- */
const overlays = []; // open windows, newest last
let ignorePops = 0; // popstate events caused by our own history.back()
let listening = false;
function onPop() {
  if (ignorePops > 0) { ignorePops--; return; }
  const top = overlays.pop();
  if (top) top.close();
}
export function openOverlay(close) {
  if (!listening) { window.addEventListener("popstate", onPop); listening = true; }
  const entry = { close };
  overlays.push(entry);
  history.pushState({ overlay: true }, "");
  return () => { // runs when the window is closed from the screen (X, tap outside, ...)
    const i = overlays.indexOf(entry);
    if (i === -1) return; // it was closed with the back button, nothing to undo
    overlays.splice(i, 1);
    ignorePops++;
    history.back();
  };
}
export function useBackClose(open, close) {
  const ref = useRef(close);
  ref.current = close;
  useEffect(() => (open ? openOverlay(() => ref.current()) : undefined), [open]);
}

export const hue = (str = "") => [...str].reduce((h, c) => (h * 31 + c.charCodeAt(0)) % 360, 7);

/** Cover art, or a colourful placeholder built from the title when there is no image. */
export function Cover({ src, title, size = 48, icon = false, round = 4 }) {
  const box = { width: size, height: size, borderRadius: round };
  if (src) return <img className="cover" src={src} alt="" loading="lazy" style={box} />;
  const h = hue(title);
  return (
    <div className="cover ph" aria-hidden="true"
      style={{ ...box, background: icon === "heart" ? "linear-gradient(135deg, #5b3cff, #ff5c8a)" : `linear-gradient(135deg, hsl(${h} 55% 42%), hsl(${(h + 55) % 360} 60% 22%))`, fontSize: size * 0.4 }}>
      {icon ? <Icon name={icon === true ? "music" : icon} size={size * 0.45} /> : (title || "?").trim().charAt(0).toUpperCase()}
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
  useBackClose(true, onClose);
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
export function SongModal({ song, coverUrl, canDelete = true, uploader = "", onClose, onSaved, onDeleted, onError }) {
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
          {canDelete
            ? <button type="button" className="link danger" onClick={del}>Delete song</button>
            : <span className="muted small">Only {uploader || "the uploader"} can delete this song</span>}
          <button className="btn primary" disabled={busy}>{busy ? "Saving…" : "Save"}</button>
        </div>
      </form>
    </Modal>
  );
}

/* ---------- create / edit playlist ---------- */
export function PlaylistModal({ playlist, defaultShared = true, isOwner = true, coverUrl, onClose, onSaved, onDeleted, onError }) {
  const [name, setName] = useState(playlist?.name || "");
  const [shared, setShared] = useState(playlist ? playlist.isShared : defaultShared);
  const [img, setImg] = useState({ file: null, remove: false });
  const [busy, setBusy] = useState(false);

  async function save(e) {
    e.preventDefault();
    setBusy(true);
    try {
      const fd = new FormData();
      fd.append("name", name);
      fd.append("shared", shared ? "true" : "false");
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
        {(!playlist || isOwner) && (
          <label className="check"><input type="checkbox" checked={shared} onChange={(e) => setShared(e.target.checked)} />
            Shared: every friend can see it and add songs. Untick to keep it just for you.</label>
        )}
        <div className="mfoot">
          {playlist && isOwner ? <button type="button" className="link danger" onClick={del}>Delete playlist</button> : <span />}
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

export function AddSongsModal({ onClose, onChange, onError, playlistName }) {
  const [rows, setRows] = useState([]);
  const [busy, setBusy] = useState(false);

  const pick = (e) =>
    setRows([...e.target.files].map((file, id) => ({ id, file, ...parseName(file.name), description: "", cover: null, status: "ready" })));
  const patch = (id, changes) => setRows((rs) => rs.map((r) => (r.id === id ? { ...r, ...changes } : r)));

  async function submit(e) {
    e.preventDefault();
    setBusy(true);
    let failed = 0;
    const ids = [];
    for (const r of rows) {
      if (r.status === "done") continue;
      patch(r.id, { status: "uploading", error: "" });
      try {
        const fd = new FormData();
        fd.append("title", r.title);
        fd.append("description", r.description);
        fd.append("file", r.file);
        if (r.cover) fd.append("cover", r.cover);
        const res = await api.upload(fd);
        ids.push(res.id);
        patch(r.id, { status: "done" });
      } catch (err) {
        failed++;
        patch(r.id, { status: "error", error: err.message });
      }
    }
    setBusy(false);
    onChange(ids);
    if (failed === 0) onClose();
    else onError(new Error(`${failed} song${failed > 1 ? "s" : ""} didn't upload. Fix them and try again.`));
  }

  const left = rows.filter((r) => r.status !== "done").length;
  return (
    <Modal title="Add songs" onClose={busy ? () => {} : onClose}>
      <form onSubmit={submit} className="mform">
        {playlistName && <p className="muted small">The new songs are also added to “{playlistName}”.</p>}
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

/* ---------- listen together ---------- */
const randomCode = () => Array.from({ length: 4 }, () => "ABCDEFGHJKLMNPQRSTUVWXYZ"[Math.floor(Math.random() * 24)]).join("");

export function RoomModal({ room, rooms = [], titleOf = () => null, onClose, onJoin, onLeave }) {
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState(false);
  const link = room ? `${location.origin}${location.pathname}?room=${room.code}` : "";

  async function go(c) {
    if (!c.trim()) return;
    setBusy(true);
    if (await onJoin(c)) onClose(); else setBusy(false);
  }
  async function copy() {
    try { await navigator.clipboard.writeText(link); setCopied(true); } catch { /* clipboard blocked */ }
  }

  return (
    <Modal title="Listen together" onClose={onClose}>
      {room ? (
        <div className="mform">
          <p className="muted">Everyone in this room hears the same song at the same moment. Anyone can play, pause, skip or seek.</p>
          <div className="roomcode">{room.code}</div>
          <p><b>Listening now:</b> {room.members.join(", ") || "just you"}</p>
          <div className="mfoot">
            <button type="button" className="link danger" onClick={() => { onLeave(); onClose(); }}>Leave room</button>
            <button type="button" className="btn primary" onClick={copy}>{copied ? "Link copied" : "Copy invite link"}</button>
          </div>
        </div>
      ) : (
        <div className="mform">
          <p className="muted">Start a room and send the link or code to your friends. You will all hear the same music, in sync.</p>
          {rooms.length > 0 && (
            <>
              <div className="qsec muted small">Listening right now</div>
              {rooms.map((r) => (
                <div className="qrow" key={r.code}>
                  <div className="qt">
                    <b>{r.members.join(", ")}</b>
                    <div className="muted small">Room {r.code}{r.songId != null && titleOf(r.songId) ? ` · ${r.playing ? "playing" : "paused"}: ${titleOf(r.songId)}` : ""}</div>
                  </div>
                  <button className="btn primary sm" disabled={busy} onClick={() => go(r.code)}>Join</button>
                </div>
              ))}
              <div className="or muted small">or</div>
            </>
          )}
          <button className={"btn wide " + (rooms.length ? "ghost" : "primary")} disabled={busy} onClick={() => go(randomCode())}>Start a new room</button>
          <div className="or muted small">or join one</div>
          <form className="inline" onSubmit={(e) => { e.preventDefault(); go(code); }}>
            <input value={code} onChange={(e) => setCode(e.target.value.toUpperCase())} placeholder="Room code" maxLength={12} aria-label="Room code" />
            <button className="btn ghost" disabled={busy || !code.trim()}>Join</button>
          </form>
        </div>
      )}
    </Modal>
  );
}

/* ---------- heart (favourite) ---------- */
export function HeartButton({ liked, onToggle, title }) {
  return (
    <button type="button" className={"ib heart always" + (liked ? " on" : "")} onClick={onToggle} aria-pressed={liked}
      aria-label={liked ? `Remove ${title} from Liked songs` : `Add ${title} to Liked songs`}
      title={liked ? "Remove from Liked songs" : "Add to Liked songs"}>
      <Icon name={liked ? "heart" : "heartoutline"} size={18} />
    </button>
  );
}

/* ---------- star rating ---------- */
export function StarRating({ song, onRate, compact = false }) {
  const [hover, setHover] = useState(0);
  const mine = song.myRating || 0;
  const shown = hover || mine;
  const label = song.rating != null
    ? `${song.rating.toFixed(1)} from ${song.ratingCount} rating${song.ratingCount === 1 ? "" : "s"}`
    : "No ratings yet";
  return (
    <div className={"rating" + (compact ? " compact" : "")} onMouseLeave={() => setHover(0)}>
      <span className="stars" role="group" aria-label={`Your rating of ${song.title}`}>
        {[1, 2, 3, 4, 5].map((n) => (
          <button key={n} type="button" className={"star" + (n <= shown ? " on" : "")}
            onMouseEnter={() => setHover(n)}
            onClick={() => { setHover(0); onRate(song, n === mine ? 0 : n); }}
            aria-pressed={n === mine}
            aria-label={n === mine ? `Remove your ${n} star rating` : `Rate ${n} star${n === 1 ? "" : "s"}`}
            title={n === mine ? "Click again to remove your rating" : `${n} star${n === 1 ? "" : "s"}`}>
            <Icon name="star" size={compact ? 20 : 16} />
          </button>
        ))}
      </span>
      <span className="avg" title={label}>{song.rating != null ? song.rating.toFixed(1) : "–"}{song.ratingCount ? <small> ({song.ratingCount})</small> : null}</span>
    </div>
  );
}

/* ---------- pick songs for a playlist ---------- */
export function PickerModal({ playlist, songs, coverOf, nowId, playing, inRoom, onPreview, onToggle, onUpload, onClose }) {
  const [q, setQ] = useState("");
  const term = q.trim().toLowerCase();
  const list = term ? songs.filter((s) => `${s.title} ${s.description}`.toLowerCase().includes(term)) : songs;
  const inList = new Set(playlist.songIds);
  return (
    <Modal title={`Add songs to ${playlist.name}`} onClose={onClose}>
      <div className="mform">
        {inRoom && <p className="muted small">You are in a room, so tapping a song plays it for everyone.</p>}
        <input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search the library" aria-label="Search the library" autoFocus />
        <div className="picklist">
          {list.map((s) => {
            const on = inList.has(s.id);
            const isNow = s.id === nowId;
            return (
              <div className={"pickrow" + (on ? " on" : "")} key={s.id}>
                <button type="button" className="pickplay" onClick={() => onPreview(s)} aria-label={`${isNow && playing ? "Pause" : "Play"} ${s.title}`}>
                  <Cover src={coverOf(s)} title={s.title} size={48} />
                  <span className="pickicon"><Icon name={isNow && playing ? "pause" : "play"} size={20} /></span>
                </button>
                <div className="qt">
                  <div className={"rtitle" + (isNow ? " nowt" : "")} title={s.title}>{s.title}</div>
                  <div className="muted small desc1">{s.description || `Added by ${s.addedBy}`}</div>
                </div>
                <button type="button" className={"checkbtn" + (on ? " on" : "")} onClick={() => onToggle(s, on)} aria-pressed={on}
                  aria-label={on ? `Remove ${s.title} from the playlist` : `Add ${s.title} to the playlist`}>
                  {on ? "✓" : <Icon name="plus" size={18} />}
                </button>
              </div>
            );
          })}
          {!list.length && <p className="muted">Nothing matches that search.</p>}
        </div>
        <div className="mfoot">
          <button type="button" className="link" onClick={onUpload}>Upload new songs</button>
          <button type="button" className="btn primary" onClick={onClose}>Done · {playlist.songIds.length}</button>
        </div>
      </div>
    </Modal>
  );
}

/* ---------- quick add menu ---------- */
export function AddMenu({ rect, song, playlists, onQueue, onToggle, onNew, onClose }) {
  useBackClose(true, onClose);
  useEffect(() => {
    const k = (e) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", k);
    return () => window.removeEventListener("keydown", k);
  }, [onClose]);
  const w = 250;
  const left = Math.max(8, Math.min(rect.right - w, window.innerWidth - w - 8));
  const est = Math.min(window.innerHeight * 0.6, 150 + playlists.length * 40);
  const top = rect.bottom + est + 12 > window.innerHeight ? Math.max(8, rect.top - est - 6) : rect.bottom + 6;
  const group = (label, list) => list.length > 0 && (
    <>
      <div className="mlabel">{label}</div>
      {list.map((p) => {
        const on = p.songIds.includes(song.id);
        return (
          <button key={p.id} className="mi" onClick={() => onToggle(p)} aria-pressed={on}>
            <span className="qt">{p.name}</span>{on && <span className="tick" aria-label="already in this playlist">✓</span>}
          </button>
        );
      })}
    </>
  );
  return (
    <>
      <div className="menubackdrop" onMouseDown={onClose} />
      <div className="menu" style={{ left, top }} role="menu" aria-label={`Add ${song.title}`}>
        <div className="mlabel">Queue</div>
        <button className="mi" onClick={() => onQueue("next")}><Icon name="queue" size={18} /> Play next</button>
        <button className="mi" onClick={() => onQueue("add")}><Icon name="plus" size={18} /> Add to queue</button>
        {group("Shared playlists", playlists.filter((p) => p.isShared))}
        {group("My playlists", playlists.filter((p) => !p.isShared))}
        <button className="mi" onClick={onNew}><Icon name="plus" size={18} /> New playlist…</button>
      </div>
    </>
  );
}

/* ---------- queue ---------- */
export function QueueModal({ nowSong, coverOf, items, upNext, onUp, onRemove, onClear, onClose, inRoom }) {
  const row = (song, sub) => (
    <>
      <Cover src={coverOf(song)} title={song.title} size={44} />
      <div className="qt">
        <div title={song.title}>{song.title}</div>
        {sub && <div className="muted small">{sub}</div>}
      </div>
    </>
  );
  return (
    <Modal title="Queue" onClose={onClose}>
      <div className="mform">
        {inRoom && <p className="muted small">The queue is shared with everyone in the room.</p>}
        <div className="qsec muted small">Now playing</div>
        {nowSong ? <div className="qrow">{row(nowSong, `Added by ${nowSong.addedBy}`)}</div> : <p className="muted">Nothing is playing.</p>}

        <div className="qsec muted small">Next in queue</div>
        {items.length === 0 && <p className="muted">Nothing has been queued. Use the + on a song to queue it.</p>}
        {items.map(({ song, by, index }) => (
          <div className="qrow" key={index + "-" + song.id}>
            {row(song, `Queued by ${by || "someone"}`)}
            <button className="ib" disabled={index === 0} onClick={() => onUp(index)} aria-label={`Move ${song.title} up`}><Icon name="up" size={18} /></button>
            <button className="ib" onClick={() => onRemove(index)} aria-label={`Remove ${song.title} from the queue`}><Icon name="close" size={18} /></button>
          </div>
        ))}
        {items.length > 0 && <div className="mfoot"><span /><button className="link" onClick={onClear}>Clear queue</button></div>}

        <div className="qsec muted small">Next from the list</div>
        {upNext?.song
          ? <div className="qrow">{row(upNext.song, upNext.note)}</div>
          : <p className="muted">{upNext?.note || "Start a song to see what comes next."}</p>}
      </div>
    </Modal>
  );
}

/* ---------- player bar ---------- */
export function Player({ song, coverUrl, playing, setPlaying, shuffle, toggleShuffle, onNext, onPrev, onTogglePlay, onSeek, onLoaded, onQueue, queueCount, onAdd, userKey, repeat, onRepeat, onEnded, onListened, liked, onLike, inRoom, audioRef: ref }) {
  const [t, setT] = useState(0);
  const [dur, setDur] = useState(0);
  const [drag, setDrag] = useState(null); // slider value while the thumb is being dragged
  const [open, setOpen] = useState(false); // phones: the full-screen player
  const [muted, setMuted] = useState(false);
  const [rate, setRate] = useState(1); // playback speed; only for listening on your own
  const switching = useRef(false); // true from a song change until the new song has loaded
  const lastPos = useRef(0);
  const session = useRef({ last: 0, sec: 0, counted: false }); // how long this play of the song has been listened to
  // Volume is remembered for each user on this device. First time: half volume on a computer (phones use their own buttons).
  const volKey = `friend-tunes-volume-${userKey}`;
  const [vol, setVol] = useState(() => {
    try {
      const saved = parseFloat(localStorage.getItem(volKey));
      if (Number.isFinite(saved)) return Math.min(1, Math.max(0, saved));
    } catch { /* storage blocked */ }
    return window.matchMedia?.("(pointer: coarse)").matches ? 1 : 0.5;
  });
  // Each new song is a new <audio> element, which starts at 100%. Set the saved volume the moment it is created,
  // and again when it starts, so a song can never begin louder than the slider says.
  const setAudio = useCallback((el) => {
    ref.current = el;
    if (el) { el.volume = vol; el.muted = muted; }
  }, [vol, muted, ref]);
  // iPhones/iPads ignore in-page volume (use the side buttons there), so don't show a slider that does nothing
  const volumeWorks = useMemo(() => {
    try { const a = new Audio(); a.volume = 0.5; return a.volume === 0.5; } catch { return true; }
  }, []);
  const toggleMute = () => { // click the speaker icon
    if (muted || vol === 0) { setMuted(false); if (vol === 0) changeVolume(0.5); }
    else setMuted(true);
  };
  const changeVolume = (v) => {
    setMuted(false);
    setVol(v);
    try { localStorage.setItem(volKey, String(v)); } catch { /* storage blocked */ }
  };

  useEffect(() => {
    const a = ref.current;
    if (!a) return;
    // an AbortError just means a newer play/pause replaced this one, so it must not flip the state
    if (playing) a.play().catch((e) => { if (e?.name !== "AbortError") setPlaying(false); }); else a.pause();
  }, [playing, song?.id]);
  useEffect(() => { if (ref.current) ref.current.volume = vol; }, [vol, song?.id]);
  useEffect(() => { if (ref.current) ref.current.muted = muted; }, [muted, song?.id]);
  // One <audio> element is reused for every song (a new element per song is blocked by phones when the screen is off)
  useLayoutEffect(() => {
    switching.current = true;
    session.current = { last: 0, sec: 0, counted: false };
  }, [song?.id]);
  // on a phone the full-screen player is a window of its own, so the back button closes just that
  useBackClose(open && typeof matchMedia === "function" && matchMedia("(max-width: 800px)").matches, () => setOpen(false));
  const effRate = inRoom ? 1 : rate; // everyone in a room must hear the same thing, so no speed there
  useEffect(() => {
    const a = ref.current;
    if (a) { a.defaultPlaybackRate = effRate; a.playbackRate = effRate; }
  }, [effRate, song?.id]);
  useEffect(() => { setT(0); setDur(0); }, [song?.id]);
  useEffect(() => { if (!song) setOpen(false); }, [song]);

  if (!song) {
    return <footer className="player idle"><span className="muted">Pick a song to start listening</span></footer>;
  }
  const prev = () => (ref.current.currentTime > 3 ? onSeek(0) : onPrev());
  const commit = () => { if (drag !== null) { onSeek(drag); setT(drag); setDrag(null); } };
  const shown = drag ?? t;
  const shownVol = muted ? 0 : vol;
  const track = (a) => { // counts one view once the song has really been listened to (30 s, or half of a short song)
    const s = session.current;
    const dt = a.currentTime - s.last;
    if (dt > 0 && dt < 2 && !a.paused) s.sec += dt;
    s.last = a.currentTime;
    if (!s.counted && isFinite(a.duration) && s.sec >= Math.min(30, a.duration * 0.5)) {
      s.counted = true;
      onListened?.(song.id);
    }
  };
  const RATES = [1, 1.25, 1.5, 2, 3, 0.75];
  const cycleRate = () => setRate(RATES[(RATES.indexOf(rate) + 1) % RATES.length]);
  const updatePosition = (a) => { // keeps the lock screen / car display scrubber right
    const now = Date.now();
    if (now - lastPos.current < 1000 || !("mediaSession" in navigator) || !isFinite(a.duration)) return;
    lastPos.current = now;
    try { navigator.mediaSession.setPositionState({ duration: a.duration, playbackRate: a.playbackRate || 1, position: Math.min(a.currentTime, a.duration) }); } catch { /* not supported */ }
  };
  const pct = dur ? (shown / dur) * 100 : 0;

  return (
    <footer className={"player" + (open ? " open" : "") + (volumeWorks ? "" : " novol")}>
      <audio ref={setAudio} src={audioUrl(song.id)}
        onTimeUpdate={(e) => { setT(e.target.currentTime); updatePosition(e.target); track(e.target); }}
        onLoadedMetadata={(e) => { switching.current = false; e.target.volume = vol; e.target.playbackRate = effRate; setDur(e.target.duration); onLoaded(); }}
        onPlay={(e) => { e.target.volume = vol; e.target.muted = muted; setPlaying(true); }}
        onVolumeChange={(e) => { if (Math.abs(e.target.volume - vol) > 0.001) e.target.volume = vol; }}
        onPause={(e) => !e.target.ended && !switching.current && setPlaying(false)}
        onEnded={(e) => { session.current = { last: 0, sec: 0, counted: false }; onEnded(e); }} />
      <div className="minibar" style={{ width: `${pct}%` }} />
      <button className="ib pclose" onClick={() => setOpen(false)} aria-label="Close the full-screen player"><Icon name="down" size={28} /></button>
      <div className="pbig"><Cover src={coverUrl} title={song.title} size={280} round={8} /></div>
      <div className="pnow" onClick={() => setOpen(true)}>
        <Cover src={coverUrl} title={song.title} size={44} />
        <div className="pmeta"><div className="ptitle" title={song.title}>{song.title}</div><div className="muted">Added by {song.addedBy}</div></div>
        <HeartButton liked={liked} title={song.title} onToggle={(e) => { e.stopPropagation(); onLike(); }} />
        <button className="ib" onClick={(e) => { e.stopPropagation(); onAdd(e); }} aria-label="Add this song to the queue or a playlist" title="Add to…"><Icon name="plus" /></button>
      </div>
      <button className="ib minic" onClick={onTogglePlay} aria-label={playing ? "Pause" : "Play"}><Icon name={playing ? "pause" : "play"} size={28} /></button>
      <div className="pmid">
        <div className="pctl">
          <button className={"ib" + (shuffle ? " on" : "")} onClick={toggleShuffle} aria-pressed={shuffle} aria-label="Shuffle"><Icon name="shuffle" /></button>
          <button className="ib" onClick={prev} aria-label="Previous"><Icon name="prev" size={24} /></button>
          <button className="bigplay" onClick={onTogglePlay} aria-label={playing ? "Pause" : "Play"}><Icon name={playing ? "pause" : "play"} size={22} /></button>
          <button className="ib" onClick={onNext} aria-label="Next"><Icon name="next" size={24} /></button>
          <button className={"ib" + (repeat !== "off" ? " on" : "")} onClick={onRepeat} aria-pressed={repeat !== "off"}
            aria-label={`Repeat: ${repeat === "all" ? "all songs" : repeat === "one" ? "this song" : "off"}`}
            title={`Repeat: ${repeat === "all" ? "all songs" : repeat === "one" ? "this song" : "off"}`}>
            <Icon name={repeat === "one" ? "repeatone" : "repeat"} />
          </button>
          <button className="ib" onClick={onQueue} aria-label="Queue" title="Queue">
            <Icon name="queue" />{queueCount > 0 && <span className="qcount">{queueCount}</span>}
          </button>
        </div>
        <div className="seekrow">
          <span className="muted small">{fmt(shown)}</span>
          <input type="range" className="range" min="0" max={dur || 0} step="0.1" value={shown} onChange={(e) => setDrag(+e.target.value)} onPointerUp={commit} onKeyUp={commit}
            style={{ "--pct": `${pct}%` }} aria-label="Seek" />
          <span className="muted small">{fmt(dur)}</span>
          <button type="button" className={"speedbtn" + (effRate !== 1 ? " on" : "")} onClick={cycleRate} disabled={inRoom}
            title={inRoom ? "Speed isn't available in Listen together" : "Playback speed"}
            aria-label={inRoom ? "Speed isn't available in Listen together" : `Playback speed ${effRate}x, press to change`}>{effRate}x</button>
        </div>
      </div>
      <div className="pvol">
        <button className="ib" onClick={toggleMute} aria-pressed={muted} aria-label={muted || vol === 0 ? "Unmute" : "Mute"} title={muted || vol === 0 ? "Unmute" : "Mute"}>
          <Icon name={muted || vol === 0 ? "mute" : "volume"} size={18} />
        </button>
        <span className="muted small volpct">{Math.round(shownVol * 100)}%</span>
        <input type="range" className="range" min="0" max="1" step="0.01" value={shownVol} onChange={(e) => changeVolume(+e.target.value)}
          style={{ "--pct": `${shownVol * 100}%` }} aria-label="Volume" />
      </div>
    </footer>
  );
}
