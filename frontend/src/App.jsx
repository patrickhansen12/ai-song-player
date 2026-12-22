import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import * as signalR from "@microsoft/signalr";
import { api, getAuth, hubUrl, setAuth, songCoverUrl, playlistCoverUrl } from "./api.js";
import Login from "./Login.jsx";
import { applyRating, sortSongs } from "./songs.js";
import { AddMenu, AddSongsModal, Cover, Icon, Player, PickerModal, HeartButton, PlaylistModal, QueueModal, RoomModal, SongModal, StarRating, hue, useAvgColor } from "./parts.jsx";

export default function App() {
  const [auth, setAuthState] = useState(getAuth());
  if (!auth) return <Login onAuth={setAuthState} />;
  return <Library auth={auth} onLogout={() => { setAuth(null); setAuthState(null); }} />;
}

// The queue is a list of {songId, by} (who queued it). The server uses the same operations for room queues.
function editQueue(q, op, songId, index, by) {
  switch (op) {
    case "add": return [...q, { songId, by }];
    case "next": return [{ songId, by }, ...q];
    case "remove": return q.filter((_, i) => i !== index);
    case "up": {
      if (index <= 0 || index >= q.length) return q;
      const c = [...q];
      [c[index - 1], c[index]] = [c[index], c[index - 1]];
      return c;
    }
    case "clear": return [];
    default: return q;
  }
}

const LIKED = -1; // the built-in "Liked songs" list: your hearts, not a real playlist
const playsLabel = (n) => `${n || 0} ${n === 1 ? "play" : "plays"}`;

// Drag and drop is for mouse users; on a touchscreen it would fight with scrolling
const canDrag = typeof matchMedia === "function" && matchMedia("(pointer: fine)").matches;

function Library({ auth, onLogout }) {
  const [allSongs, setAllSongs] = useState([]); // the whole library; search only filters what is shown
  const [playlists, setPlaylists] = useState([]);
  const [q, setQ] = useState("");
  const [plId, setPlId] = useState(0); // 0 = all songs
  const [nowId, setNowId] = useState(null);
  const [playing, setPlaying] = useState(false);
  const [shuffle, setShuffle] = useState(false);
  const sortKey = `friend-tunes-sort-${auth.userId}`;
  const [sort, setSort] = useState(() => { try { return localStorage.getItem(sortKey); } catch { return null; } });
  const changeSort = (v) => { setSort(v); try { localStorage.setItem(sortKey, v); } catch { /* storage blocked */ } };
  const [repeat, setRepeat] = useState("all"); // "all" = loop the list, "one" = loop the song, "off" = stop at the end
  const [queue, setQueue] = useState([]); // song ids, shared when you are in a room
  const [ctx, setCtx] = useState(null); // ids of the list the current song was started from
  const [modal, setModal] = useState(null);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState(""); // short green confirmation
  const [rooms, setRooms] = useState([]); // rooms friends are in right now
  const [dismissed, setDismissed] = useState([]); // room codes whose "join" banner was closed
  const [menu, setMenu] = useState(null); // quick "add to…" menu: {song, rect}
  const [dropId, setDropId] = useState(0); // playlist currently hovered while dragging a song
  const [room, setRoom] = useState(null); // {code, members} while in a listen-together room
  const connRef = useRef(null);
  const audioRef = useRef(null);
  const pendingSeek = useRef(null);
  const nowIdRef = useRef(null);
  nowIdRef.current = nowId;
  const byIdRef = useRef({});
  const shuffleBag = useRef(new Set()); // songs already played in this shuffle round
  const shuffleNextRef = useRef({ from: null, id: null, newRound: false }); // the next shuffle pick, once chosen
  const lastCtxRef = useRef(null); // the last song played from the current list

  const fail = useCallback((e) => setError(e.message), []);
  const loadSongs = useCallback(() => api.songs("").then(setAllSongs).catch(fail), [fail]);
  const loadPlaylists = useCallback(() => api.playlists().then(setPlaylists).catch(fail), [fail]);
  useEffect(() => { loadSongs(); loadPlaylists(); }, [loadSongs, loadPlaylists]);
  useEffect(() => { if (notice) { const t = setTimeout(() => setNotice(""), 2500); return () => clearTimeout(t); } }, [notice]);
  useEffect(() => { if (error) { const t = setTimeout(() => setError(""), 6000); return () => clearTimeout(t); } }, [error]);

  useEffect(() => { // look for active rooms while we are not in one
    if (room) { setRooms([]); return; }
    let alive = true;
    const load = () => api.rooms().then((r) => alive && setRooms(r)).catch(() => {});
    load();
    const t = setInterval(load, 8000);
    return () => { alive = false; clearInterval(t); };
  }, [room]);

  const byId = useMemo(() => Object.fromEntries(allSongs.map((s) => [s.id, s])), [allSongs]);
  const likedIds = useMemo(() => allSongs.filter((s) => s.liked).map((s) => s.id), [allSongs]);
  const likedList = useMemo(() => ({ id: LIKED, name: "Liked songs", isShared: false, ownerId: auth.userId, songIds: likedIds, virtual: true }), [likedIds, auth.userId]);
  const playlist = plId === LIKED ? likedList : playlists.find((p) => p.id === plId);
  useEffect(() => { if (plId && !playlist && playlists.length) setPlId(0); }, [plId, playlist, playlists]);

  // "manual" = the order songs were added to the playlist. It only exists inside a playlist.
  const effSort = sort === "manual" && !playlist ? "newest" : (sort ?? (playlist ? "manual" : "newest"));
  const view = useMemo(() => {
    const term = q.trim().toLowerCase();
    const base = playlist ? playlist.songIds.map((id) => byId[id]).filter(Boolean) : allSongs;
    const found = term ? base.filter((s) => `${s.title} ${s.description}`.toLowerCase().includes(term)) : base;
    return sortSongs(found, effSort);
  }, [allSongs, byId, playlist, q, effSort]);
  // Next/previous follow the list you started from, so searching or switching lists never interrupts the music
  const ctxSongs = useMemo(() => (ctx ? ctx.map((id) => byId[id]).filter(Boolean) : view), [ctx, byId, view]);
  byIdRef.current = byId;
  const nowSong = byId[nowId];
  const nowInView = view.some((s) => s.id === nowId);
  const queueItems = queue.map((q, index) => ({ song: byId[q.songId], by: q.by, index })).filter((x) => x.song);
  const upNext = modal?.type === "queue" ? peekNext() : null;

  useEffect(() => {
    if (nowId == null) return;
    shuffleBag.current.add(nowId);
    if (ctxSongs.some((s) => s.id === nowId)) lastCtxRef.current = nowId;
  }, [nowId]);

  /* ---- sharing changes with the room ---- */
  const notifyLibrary = () => connRef.current?.invoke("LibraryChanged").catch(() => {});
  const changed = () => { loadSongs(); loadPlaylists(); notifyLibrary(); };

  /* ---- listen together ---- */
  const pos = () => audioRef.current?.currentTime ?? 0;
  function sendRoom(songId, isPlaying, position, popQueue = false) {
    // In a room nothing changes locally until the server echoes the new state back to everyone
    connRef.current?.invoke("SetState", { songId, playing: isPlaying, position, expectedSongId: nowIdRef.current, popQueue }).catch(fail);
  }
  function applyRemote(st) {
    setNowId(st.songId ?? null);
    setPlaying(!!st.playing && st.songId != null);
    setQueue(st.queue ?? []);
    if (st.songId != null && !byIdRef.current[st.songId]) loadSongs(); // someone just added this song
    const a = audioRef.current;
    if (st.songId != null && st.songId === nowIdRef.current && a && a.readyState >= 1) {
      if (Math.abs(a.currentTime - st.position) > 1) a.currentTime = st.position;
      pendingSeek.current = null;
    } else {
      pendingSeek.current = st.position; // applied when the new song has loaded
    }
  }
  function leaveRoom() {
    connRef.current?.stop();
    connRef.current = null;
    setRoom(null);
  }
  async function joinRoom(code) {
    leaveRoom();
    try {
      const conn = new signalR.HubConnectionBuilder()
        .withUrl(hubUrl(), { accessTokenFactory: () => getAuth()?.token || "" })
        .withAutomaticReconnect()
        .build();
      conn.on("State", applyRemote);
      conn.on("Members", (members) => setRoom((r) => (r ? { ...r, members } : r)));
      conn.on("Queue", (ids) => setQueue(ids));
      conn.on("Library", () => { loadSongs(); loadPlaylists(); });
      await conn.start();
      const snap = await conn.invoke("Join", code);
      conn.onreconnected(async () => applyRemote(await conn.invoke("Join", snap.code)));
      connRef.current = conn;
      setRoom({ code: snap.code, members: snap.members });
      applyRemote(snap);
      return true;
    } catch (e) {
      fail(new Error((e.message || "").replace(/^.*HubException: /, "") || "Couldn't join the room."));
      return false;
    }
  }
  useEffect(() => {
    const c = new URLSearchParams(location.search).get("room"); // invite links look like ?room=ABCD
    if (c) joinRoom(c);
    return () => connRef.current?.stop();
  }, []);

  /* ---- playback ---- */
  const togglePlay = () => (room ? sendRoom(nowId, !playing, pos()) : setPlaying(!playing));
  const seekTo = (p) => {
    if (room) sendRoom(nowId, playing, p);
    else if (audioRef.current) audioRef.current.currentTime = p;
  };
  function onLoaded() {
    if (pendingSeek.current != null && audioRef.current) {
      audioRef.current.currentTime = pendingSeek.current;
      pendingSeek.current = null;
    }
  }
  const clearRepeatOne = () => setRepeat((r) => (r === "one" ? "all" : r)); // next, previous or another song ends "repeat one"

  // Next/previous are counted from the last song of the list you started from. Queued songs don't move that
  // position, so when the queue is empty the music carries on where the list was.
  function neighbour(list, dir) {
    const anchor = list.some((s) => s.id === nowId) ? nowId : lastCtxRef.current;
    const idx = list.findIndex((s) => s.id === anchor);
    const from = idx < 0 ? (dir === 1 ? -1 : 0) : idx;
    return { song: list[(from + dir + list.length) % list.length], atEnd: idx === list.length - 1 };
  }
  // The next shuffle pick is decided once and kept, so the queue window shows the song that really plays next
  function shufflePick(list) {
    const c = shuffleNextRef.current;
    if (c.from === nowId && c.id != null) {
      const kept = list.find((s) => s.id === c.id);
      if (kept) return kept;
    }
    const bag = shuffleBag.current;
    let pool = list.filter((s) => !bag.has(s.id));
    const newRound = !pool.length;
    if (newRound) pool = list.length > 1 ? list.filter((s) => s.id !== nowId) : list;
    const pick = pool[Math.floor(Math.random() * pool.length)];
    shuffleNextRef.current = { from: nowId, id: pick?.id ?? null, newRound };
    return pick;
  }
  function peekNext() { // what plays after the queue, for the queue window
    if (!nowSong) return null;
    if (repeat === "one") return { song: nowSong, note: "Repeating this song" };
    const list = ctxSongs;
    if (!list.length) return null;
    if (shuffle) {
      const pick = shufflePick(list);
      if (shuffleNextRef.current.newRound && repeat === "off") return { song: null, note: "That was the whole shuffle round" };
      return pick ? { song: pick, note: "Picked by shuffle" } : null;
    }
    const n = neighbour(list, 1);
    if (repeat === "off" && n.atEnd) return { song: null, note: "That is the end of the list" };
    return { song: n.song, note: "Next in the list" };
  }
  function step(dir, auto = false) { // auto = the song ended by itself
    const queued = dir === 1 ? queue.find((q) => byId[q.songId]) : undefined; // queued songs go first
    if (queued) {
      if (room) return sendRoom(queued.songId, true, 0, true);
      setQueue((cur) => cur.slice(cur.indexOf(queued) + 1));
      setNowId(queued.songId);
      setPlaying(true);
      return;
    }
    const list = ctxSongs;
    if (!list.length) return;
    const stop = () => (room ? sendRoom(nowId, false, 0) : setPlaying(false));
    let pick;
    if (shuffle && dir === 1) {
      // every song plays once per round, so the same few songs can't keep coming back
      pick = shufflePick(list);
      if (shuffleNextRef.current.newRound) {
        if (auto && repeat === "off") return stop(); // the round is over
        shuffleBag.current = new Set(nowId != null ? [nowId] : []);
    shuffleNextRef.current = { from: null, id: null, newRound: false };
      }
    } else {
      const n = neighbour(list, dir);
      if (auto && repeat === "off" && dir === 1 && n.atEnd) return stop(); // end of the list
      pick = n.song;
    }
    if (!pick || pick.id === nowId) return stop(); // a one-song list just stops
    if (room) return sendRoom(pick.id, true, 0);
    setNowId(pick.id);
    setPlaying(true);
  }

  // Headsets, car displays (CarPlay / Android Auto) and the lock screen
  const media = useRef({});
  media.current = {
    play: () => { if (!playing) togglePlay(); },
    pause: () => { if (playing) togglePlay(); },
    next: () => { clearRepeatOne(); step(1); },
    prev: () => (pos() > 3 ? seekTo(0) : (clearRepeatOne(), step(-1))),
    seekto: (d) => seekTo(d.seekTime ?? 0),
  };
  useEffect(() => {
    if (!("mediaSession" in navigator)) return;
    const ms = navigator.mediaSession;
    const handlers = {
      play: () => media.current.play(),
      pause: () => media.current.pause(),
      nexttrack: () => media.current.next(),
      previoustrack: () => media.current.prev(),
      seekto: (d) => media.current.seekto(d),
    };
    for (const [name, fn] of Object.entries(handlers)) { try { ms.setActionHandler(name, fn); } catch { /* not supported */ } }
    return () => { for (const name of Object.keys(handlers)) { try { ms.setActionHandler(name, null); } catch { /* ignore */ } } };
  }, []);
  useEffect(() => { // what the lock screen and the car display show
    if (!("mediaSession" in navigator)) return;
    if (!nowSong) { navigator.mediaSession.metadata = null; return; }
    const cover = songCoverUrl(nowSong);
    try {
      navigator.mediaSession.metadata = new MediaMetadata({
        title: nowSong.title, artist: `Added by ${nowSong.addedBy}`, album: "Friend Tunes",
        artwork: cover ? [{ src: new URL(cover, location.href).href, sizes: "512x512" }] : [],
      });
    } catch { /* not supported */ }
  }, [nowSong?.id, nowSong?.title, nowSong?.cover]);
  useEffect(() => {
    if ("mediaSession" in navigator) navigator.mediaSession.playbackState = nowSong ? (playing ? "playing" : "paused") : "none";
  }, [playing, nowSong?.id]);

  function handleEnded() {
    if (repeat === "one") { // play the same song again
      if (room) return sendRoom(nowId, true, 0);
      const a = audioRef.current;
      if (a) { a.currentTime = 0; a.play().catch(() => {}); }
      return;
    }
    step(1, true);
  }
  function playSong(s) { // the number/play button: starts the song, or pauses it if it is already playing
    if (s.id !== nowId) { setCtx(view.map((x) => x.id)); shuffleBag.current.clear(); shuffleNextRef.current = { from: null, id: null, newRound: false }; clearRepeatOne(); }
    if (room) return s.id === nowId ? sendRoom(s.id, !playing, pos()) : sendRoom(s.id, true, 0);
    if (s.id === nowId) return setPlaying(!playing);
    setNowId(s.id);
    setPlaying(true);
  }
  function startSong(s) { // double-click: always plays, never pauses
    if (s.id !== nowId) { setCtx(view.map((x) => x.id)); shuffleBag.current.clear(); shuffleNextRef.current = { from: null, id: null, newRound: false }; clearRepeatOne(); }
    if (room) return sendRoom(s.id, true, s.id === nowId ? pos() : 0);
    setNowId(s.id);
    setPlaying(true);
  }
  function heroPlay() {
    if (nowInView) return togglePlay();
    if (!view.length) return;
    playSong(shuffle ? view[Math.floor(Math.random() * view.length)] : view[0]);
  }
  function toggleShuffle() {
    const on = !shuffle;
    setShuffle(on);
    shuffleBag.current = new Set(nowId != null ? [nowId] : []);
    shuffleNextRef.current = { from: null, id: null, newRound: false };
    if (on && !playing && view.length) playSong(view[Math.floor(Math.random() * view.length)]);
  }

  function previewSong(s) { // used by the "add songs" window: tap a song to hear it
    if (s.id !== nowId) clearRepeatOne();
    if (room) return s.id === nowId ? sendRoom(s.id, !playing, pos()) : sendRoom(s.id, true, 0);
    if (s.id === nowId) return setPlaying(!playing);
    setNowId(s.id);
    setPlaying(true);
  }
  function togglePick(song, isOn) { // check / uncheck a song in the open playlist right away
    const p = playlist;
    if (!p) return;
    setPlaylists((ps) => ps.map((x) => (x.id === p.id
      ? { ...x, songIds: isOn ? x.songIds.filter((id) => id !== song.id) : [...x.songIds, song.id] }
      : x)));
    (isOn ? api.removeFromPlaylist(p.id, song.id) : api.addToPlaylist(p.id, song.id))
      .then(notifyLibrary)
      .catch((e) => { fail(e); loadPlaylists(); });
  }
  async function uploaded(ids) { // songs uploaded from inside a playlist go into that playlist too
    const target = modal?.toPlaylist;
    if (target && ids.length) {
      try { await Promise.all(ids.map((id) => api.addToPlaylist(target, id))); } catch (e) { fail(e); }
    }
    changed();
  }

  async function toggleLike(song) { // the heart: private to you
    const now = !song.liked;
    setAllSongs((ss) => ss.map((s) => (s.id === song.id ? { ...s, liked: now } : s)));
    try { await (now ? api.like(song.id) : api.unlike(song.id)); } catch (e) { fail(e); loadSongs(); }
  }
  async function rateSong(song, stars) { // stars 0 = take your rating back
    if (stars === (song.myRating || 0)) return;
    setAllSongs((ss) => ss.map((s) => (s.id === song.id ? applyRating(s, stars) : s))); // show it at once
    try {
      const r = stars ? await api.rate(song.id, stars) : await api.unrate(song.id);
      setAllSongs((ss) => ss.map((s) => (s.id === song.id ? { ...s, rating: r.rating, ratingCount: r.ratingCount, myRating: r.myRating } : s)));
      notifyLibrary();
    } catch (e) { fail(e); loadSongs(); }
  }

  /* ---- queue and playlists ---- */
  function queueOp(op, songId = null, index = -1) {
    if (room) return connRef.current?.invoke("QueueEdit", { op, songId, index }).catch(fail);
    setQueue((cur) => editQueue(cur, op, songId, index, auth.username));
  }
  const run = (fn) => async (...a) => { try { await fn(...a); } catch (e) { fail(e); } };
  const addTo = run(async (pid, sid, name) => {
    await api.addToPlaylist(pid, sid);
    await loadPlaylists();
    notifyLibrary();
    setNotice(`Added to ${name || playlists.find((p) => p.id === pid)?.name || "the playlist"}`);
  });
  const removeFrom = run(async (pid, sid) => { await api.removeFromPlaylist(pid, sid); await loadPlaylists(); notifyLibrary(); });
  function openAdd(song, el) { setMenu({ song, rect: el.getBoundingClientRect() }); }
  const toggleInPlaylist = run(async (p, song) => {
    if (p.songIds.includes(song.id)) { await api.removeFromPlaylist(p.id, song.id); setNotice(`Removed from ${p.name}`); }
    else { await api.addToPlaylist(p.id, song.id); setNotice(`Added to ${p.name}`); }
    await loadPlaylists();
    notifyLibrary();
  });
  function dropOnPlaylist(e, p) { // drag a song row onto a playlist in the sidebar
    e.preventDefault();
    setDropId(0);
    const id = Number(e.dataTransfer.getData("text/plain"));
    if (id) addTo(p.id, id, p.name);
  }

  /* ---- header colour ---- */
  const heroCover = playlistCoverUrl(playlist);
  const avg = useAvgColor(heroCover);
  const base = avg ? `color-mix(in srgb, ${avg} 75%, #000)` : `hsl(${playlist ? hue(playlist.name) : 150} 42% 30%)`;
  const canEditPl = playlist && !playlist.virtual && (playlist.isShared || playlist.ownerId === auth.userId);
  const shared = playlists.filter((p) => p.isShared);
  const mine = playlists.filter((p) => !p.isShared);

  const PlButton = (p) => (
    <button key={p.id} className={"navbtn" + (plId === p.id ? " on" : "") + (dropId === p.id ? " drop" : "")} onClick={() => setPlId(p.id)}
      onDragOver={(e) => { e.preventDefault(); setDropId(p.id); }} onDragLeave={() => setDropId(0)} onDrop={(e) => dropOnPlaylist(e, p)}>
      <Cover src={playlistCoverUrl(p)} title={p.name} size={48} />
      <span><b>{!p.isShared && <span className="lock"><Icon name="lock" size={12} /></span>}{p.name}</b><small className="muted">{p.songIds.length} song{p.songIds.length === 1 ? "" : "s"}</small></span>
    </button>
  );

  return (
    <div className="app">
      <aside className="side">
        <div className="brand"><span className="logo"><Icon name="music" size={18} /></span> Friend Tunes</div>
        <button className={"navbtn" + (plId === 0 ? " on" : "")} onClick={() => setPlId(0)}>
          <Cover title="All songs" size={48} icon /><span><b>All songs</b><small className="muted">{allSongs.length} in the library</small></span>
        </button>
        <div className="sidehead">
          <span>Shared playlists</span>
          <button className="ib" onClick={() => setModal({ type: "playlist", playlist: null, shared: true })} aria-label="New shared playlist" title="New shared playlist"><Icon name="plus" /></button>
        </div>
        <div className="pllist">
          {shared.map(PlButton)}
          {!shared.length && <p className="muted small pad">Playlists everyone can add songs to.</p>}
        </div>
        <div className="sidehead">
          <span>My playlists</span>
          <button className="ib" onClick={() => setModal({ type: "playlist", playlist: null, shared: false })} aria-label="New personal playlist" title="New personal playlist"><Icon name="plus" /></button>
        </div>
        <div className="pllist">
          <button className={"navbtn" + (plId === LIKED ? " on" : "")} onClick={() => setPlId(LIKED)}>
            <Cover title="Liked songs" size={48} icon="heart" />
            <span><b>Liked songs</b><small className="muted">{likedIds.length} song{likedIds.length === 1 ? "" : "s"}</small></span>
          </button>
          {mine.map(PlButton)}
          {!mine.length && <p className="muted small pad">Only you can see these.</p>}
        </div>
      </aside>

      <main className="main" style={{ "--hero": base }}>
        <div className="topbar">
          <label className="searchbox"><Icon name="search" size={18} />
            <input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search titles and descriptions" aria-label="Search songs" />
          </label>
          <div className="user">
            <button className={"btn ghost sm" + (room ? " live" : "")} onClick={() => setModal({ type: "room" })}>
              <Icon name="headphones" size={16} /> <span className="lbl">{room ? `Room ${room.code}` : "Listen together"}</span>{!room && rooms.length > 0 && <span className="dot" title="Friends are listening together" />}
            </button>
            <span className="avatar" aria-hidden="true">{auth.username.charAt(0).toUpperCase()}</span>
            <span className="uname">{auth.username}</span>
            <button className="link" onClick={onLogout}>Log out</button></div>
        </div>

        {!room && rooms.filter((r) => !dismissed.includes(r.code)).slice(0, 1).map((r) => (
          <div className="roombar" key={r.code}>
            <Icon name="headphones" size={18} />
            <span><b>{r.members.join(", ")}</b> {r.members.length > 1 ? "are" : "is"} listening together
              {r.songId != null && byId[r.songId] ? <> · {byId[r.songId].title}</> : null}
              {rooms.length > 1 ? ` (+${rooms.length - 1} more room${rooms.length > 2 ? "s" : ""})` : ""}</span>
            <button className="btn primary sm" onClick={() => joinRoom(r.code)}>Join</button>
            <button className="ib" onClick={() => setDismissed((d) => [...d, r.code])} aria-label="Hide this" title="Hide"><Icon name="close" size={16} /></button>
          </div>
        ))}
        {room && (
          <div className="roombar">
            <Icon name="headphones" size={18} />
            <span><b>Room {room.code}</b> · {room.members.join(", ")} listening</span>
            <button className="link" onClick={() => setModal({ type: "room" })}>Invite</button>
            <button className="link" onClick={leaveRoom}>Leave</button>
          </div>
        )}

        <section className="hero">
          <Cover src={heroCover} title={playlist ? playlist.name : "All songs"} size={176} icon={playlist?.virtual ? "heart" : !playlist} round={6} />
          <div className="heroinfo">
            <span className="small">
              {playlist?.virtual ? "Your favourites" : playlist ? (playlist.isShared ? "Shared playlist" : <><span className="lock"><Icon name="lock" size={13} /></span>Personal playlist</>) : "Library"}
            </span>
            <h1>{playlist ? playlist.name : "All songs"}</h1>
            <span className="small muted2">{view.length} song{view.length === 1 ? "" : "s"}{q && " found"}</span>
          </div>
        </section>

        <div className="actions">
          <button className="heroplay" onClick={heroPlay} disabled={!view.length} aria-label={nowInView && playing ? "Pause" : "Play"}>
            <Icon name={nowInView && playing ? "pause" : "play"} size={28} />
          </button>
          <button className={"ib big" + (shuffle ? " on" : "")} onClick={toggleShuffle} aria-pressed={shuffle} aria-label="Shuffle" title="Shuffle"><Icon name="shuffle" size={26} /></button>
          {!playlist?.virtual && <button className="btn ghost" onClick={() => setModal(playlist ? { type: "pick" } : { type: "add" })}><Icon name="plus" size={16} /> Add songs</button>}
          <button className="btn ghost mobonly" onClick={() => setModal({ type: "playlist", playlist: null, shared: true })}><Icon name="plus" size={16} /> New playlist</button>
          {canEditPl && <button className="btn ghost" onClick={() => setModal({ type: "playlist", playlist })}><Icon name="edit" size={16} /> Edit playlist</button>}
          <label className="sortbox"><span className="muted small">Sort</span>
            <select className="sortsel" value={effSort} onChange={(e) => changeSort(e.target.value)} aria-label="Sort songs">
              {playlist && <option value="manual">Order added</option>}
              <option value="newest">Newest first</option>
              <option value="oldest">Oldest first</option>
              <option value="rating">Highest rated</option>
              <option value="plays">Most played</option>
              <option value="title">Title A–Z</option>
              <option value="adder">Added by</option>
            </select>
          </label>
        </div>

        <div className="table">
          <div className="row head"><span className="c1">#</span><span>Title</span><span className="cdesc">Description</span><span className="cby">Added by</span><span className="cplays">Plays</span><span className="crate">Rating</span><span /></div>
          {view.map((s, i) => {
            const isNow = s.id === nowId;
            return (
              <div key={s.id} className={"row" + (isNow ? " now" : "")} draggable={canDrag}
                onDragStart={(e) => { e.dataTransfer.setData("text/plain", String(s.id)); e.dataTransfer.effectAllowed = "copy"; }}>
                <button className="c1 idx" onClick={() => playSong(s)} aria-label={`${isNow && playing ? "Pause" : "Play"} ${s.title}`}>
                  <span className="n">{isNow && playing ? "♪" : i + 1}</span>
                  <span className="pi"><Icon name={isNow && playing ? "pause" : "play"} size={18} /></span>
                </button>
                <div className="rt" onDoubleClick={() => startSong(s)}>
                  <Cover src={songCoverUrl(s)} title={s.title} size={44} />
                  <div className="rtext"><div className="rtitle" title={s.title}>{s.title}</div><div className="muted rsub">{s.addedBy} · {playsLabel(s.plays)}</div><div className="mrate"><StarRating song={s} onRate={rateSong} compact /></div></div>
                </div>
                <div className="cdesc muted desc">{s.description}</div>
                <div className="cby muted">{s.addedBy}</div>
                <div className="cplays muted">{s.plays || 0}</div>
                <div className="crate"><StarRating song={s} onRate={rateSong} /></div>
                <div className="ract">
                  {playlist && !playlist.virtual ? <button className="link" onClick={() => removeFrom(plId, s.id)}>Remove</button> : <span />}
                  <HeartButton liked={!!s.liked} onToggle={() => toggleLike(s)} title={s.title} />
                  <button className="ib always" onClick={(e) => openAdd(s, e.currentTarget)} aria-label={`Add ${s.title} to the queue or a playlist`} title="Add to queue or playlist"><Icon name="plus" size={20} /></button>
                  <button className="ib" onClick={() => setModal({ type: "song", song: s })} aria-label={`Edit ${s.title}`} title="Edit"><Icon name="edit" size={18} /></button>
                </div>
              </div>
            );
          })}
          {!view.length && (
            <div className="empty">
              <Icon name="music" size={40} />
              <p>{q ? "Nothing matches that search." : playlist?.virtual ? "Tap the heart on a song to save it here." : playlist ? "This playlist is empty. Use \"Add songs\" to pick some from the library." : "No songs yet. Add the first one."}</p>
              {!q && !playlist?.virtual && <button className="btn primary" onClick={() => setModal(playlist ? { type: "pick" } : { type: "add" })}>Add songs</button>}
            </div>
          )}
        </div>
      </main>

      <Player song={nowSong} coverUrl={songCoverUrl(nowSong)} playing={playing} setPlaying={setPlaying}
        shuffle={shuffle} toggleShuffle={toggleShuffle} onNext={() => { clearRepeatOne(); step(1); }} onPrev={() => { clearRepeatOne(); step(-1); }} inRoom={!!room}
        liked={!!nowSong?.liked} onLike={() => nowSong && toggleLike(nowSong)}
        onListened={(id) => { api.countPlay(id).catch(() => {}); setAllSongs((ss) => ss.map((x) => (x.id === id ? { ...x, plays: (x.plays || 0) + 1 } : x))); }}
        repeat={repeat} onRepeat={() => setRepeat((r) => ({ all: "one", one: "off", off: "all" }[r]))} onEnded={handleEnded}
        audioRef={audioRef} onTogglePlay={togglePlay} onSeek={seekTo} onLoaded={onLoaded}
        onQueue={() => setModal({ type: "queue" })} queueCount={queueItems.length} userKey={auth.userId}
        onAdd={(e) => nowSong && openAdd(nowSong, e.currentTarget)} />

      {menu && (
        <AddMenu rect={menu.rect} song={menu.song} playlists={playlists} onClose={() => setMenu(null)}
          onQueue={(op) => { queueOp(op, menu.song.id); setNotice(op === "next" ? "Playing next" : "Added to the queue"); setMenu(null); }}
          onToggle={(p) => toggleInPlaylist(p, menu.song)}
          onNew={() => { setModal({ type: "playlist", playlist: null, shared: true, thenAdd: menu.song.id }); setMenu(null); }} />
      )}
      {notice && <div className="toast ok" role="status">{notice}</div>}
      {error && <div className="toast" role="alert" onClick={() => setError("")}>{error}</div>}

      {modal?.type === "queue" && (
        <QueueModal nowSong={nowSong} coverOf={songCoverUrl} items={queueItems} upNext={upNext} inRoom={!!room} onClose={() => setModal(null)}
          onUp={(i) => queueOp("up", null, i)} onRemove={(i) => queueOp("remove", null, i)} onClear={() => queueOp("clear")} />
      )}
      {modal?.type === "room" && <RoomModal room={room} rooms={rooms} titleOf={(id) => byId[id]?.title} onClose={() => setModal(null)} onJoin={joinRoom} onLeave={leaveRoom} />}
      {modal?.type === "pick" && playlist && (
        <PickerModal playlist={playlist} songs={allSongs} coverOf={songCoverUrl} nowId={nowId} playing={playing} inRoom={!!room}
          onPreview={previewSong} onToggle={togglePick} onClose={() => setModal(null)}
          onUpload={() => setModal({ type: "add", toPlaylist: playlist.id })} />
      )}
      {modal?.type === "add" && (
        <AddSongsModal onClose={() => setModal(modal.toPlaylist ? { type: "pick" } : null)} onChange={uploaded} onError={fail}
          playlistName={modal.toPlaylist ? playlists.find((p) => p.id === modal.toPlaylist)?.name : null} />
      )}
      {modal?.type === "song" && (
        <SongModal song={modal.song} coverUrl={songCoverUrl(modal.song)} canDelete={modal.song.addedById === auth.userId} uploader={modal.song.addedBy} onClose={() => setModal(null)} onError={fail}
          onSaved={() => { setModal(null); changed(); }}
          onDeleted={() => { if (nowId === modal.song.id) { setNowId(null); setPlaying(false); } setModal(null); changed(); }} />
      )}
      {modal?.type === "playlist" && (
        <PlaylistModal playlist={modal.playlist} defaultShared={modal.shared} isOwner={!modal.playlist || modal.playlist.ownerId === auth.userId} coverUrl={playlistCoverUrl(modal.playlist)} onClose={() => setModal(null)} onError={fail}
          onSaved={async (id) => { const add = modal.thenAdd; setModal(null); await loadPlaylists(); notifyLibrary(); if (add) await addTo(id, add, "your new playlist"); setPlId(id); }}
          onDeleted={() => { setModal(null); setPlId(0); changed(); }} />
      )}
    </div>
  );
}
