import { useCallback, useEffect, useMemo, useState } from "react";
import { api, getAuth, setAuth, songCoverUrl, playlistCoverUrl } from "./api.js";
import Login from "./Login.jsx";
import { AddSongsModal, Cover, Icon, Player, PlaylistModal, SongModal, hue, useAvgColor } from "./parts.jsx";

export default function App() {
  const [auth, setAuthState] = useState(getAuth());
  if (!auth) return <Login onAuth={setAuthState} />;
  return <Library auth={auth} onLogout={() => { setAuth(null); setAuthState(null); }} />;
}

function Library({ auth, onLogout }) {
  const [songs, setSongs] = useState([]);
  const [playlists, setPlaylists] = useState([]);
  const [q, setQ] = useState("");
  const [plId, setPlId] = useState(0); // 0 = all songs
  const [nowId, setNowId] = useState(null);
  const [playing, setPlaying] = useState(false);
  const [shuffle, setShuffle] = useState(false);
  const [modal, setModal] = useState(null); // {type:"song"|"playlist"|"add", ...}
  const [error, setError] = useState("");

  const fail = useCallback((e) => setError(e.message), []);
  const loadSongs = useCallback(() => api.songs(q).then(setSongs).catch(fail), [q, fail]);
  const loadPlaylists = useCallback(() => api.playlists().then(setPlaylists).catch(fail), [fail]);

  useEffect(() => { const t = setTimeout(loadSongs, 200); return () => clearTimeout(t); }, [loadSongs]);
  useEffect(() => { loadPlaylists(); }, [loadPlaylists]);
  useEffect(() => { if (error) { const t = setTimeout(() => setError(""), 6000); return () => clearTimeout(t); } }, [error]);

  const playlist = playlists.find((p) => p.id === plId);
  useEffect(() => { if (plId && !playlist && playlists.length) setPlId(0); }, [plId, playlist, playlists]);

  const view = useMemo(
    () => (playlist ? songs.filter((s) => playlist.songIds.includes(s.id)) : songs),
    [songs, playlist]
  );
  const nowSong = songs.find((s) => s.id === nowId);
  const nowInView = view.some((s) => s.id === nowId);

  /* ---- playback ---- */
  function step(dir) {
    if (!view.length) return;
    const idx = view.findIndex((s) => s.id === nowId);
    let pick;
    if (shuffle && dir === 1) {
      const pool = view.length > 1 ? view.filter((s) => s.id !== nowId) : view;
      pick = pool[Math.floor(Math.random() * pool.length)];
    } else {
      pick = view[(Math.max(idx, 0) + dir + view.length) % view.length];
    }
    if (pick.id === nowId) return setPlaying(false); // a one-song list just stops
    setNowId(pick.id);
    setPlaying(true);
  }
  function playSong(s) {
    if (s.id === nowId) return setPlaying(!playing);
    setNowId(s.id);
    setPlaying(true);
  }
  function heroPlay() {
    if (nowInView) return setPlaying(!playing);
    if (!view.length) return;
    playSong(shuffle ? view[Math.floor(Math.random() * view.length)] : view[0]);
  }
  function toggleShuffle() {
    const on = !shuffle;
    setShuffle(on);
    if (on && !playing && view.length) playSong(view[Math.floor(Math.random() * view.length)]);
  }

  /* ---- playlists ---- */
  const run = (fn) => async (...a) => { try { await fn(...a); } catch (e) { fail(e); } };
  const addTo = run(async (pid, sid) => { await api.addToPlaylist(pid, sid); await loadPlaylists(); });
  const removeFrom = run(async (pid, sid) => { await api.removeFromPlaylist(pid, sid); await loadPlaylists(); });

  /* ---- header colour ---- */
  const heroCover = playlistCoverUrl(playlist);
  const avg = useAvgColor(heroCover);
  const base = avg ? `color-mix(in srgb, ${avg} 75%, #000)` : `hsl(${playlist ? hue(playlist.name) : 150} 42% 30%)`;
  const canEditPl = playlist && playlist.ownerId === auth.userId;

  return (
    <div className="app">
      <aside className="side">
        <div className="brand"><span className="logo"><Icon name="music" size={18} /></span> Friend Tunes</div>
        <button className={"navbtn" + (plId === 0 ? " on" : "")} onClick={() => setPlId(0)}>
          <Cover title="All songs" size={48} icon /><span><b>All songs</b><small className="muted">{songs.length} in the library</small></span>
        </button>
        <div className="sidehead">
          <span>Playlists</span>
          <button className="ib" onClick={() => setModal({ type: "playlist", playlist: null })} aria-label="New playlist" title="New playlist"><Icon name="plus" /></button>
        </div>
        <div className="pllist">
          {playlists.map((p) => (
            <button key={p.id} className={"navbtn" + (plId === p.id ? " on" : "")} onClick={() => setPlId(p.id)}>
              <Cover src={playlistCoverUrl(p)} title={p.name} size={48} />
              <span><b>{p.name}</b><small className="muted">Playlist · {p.songIds.length} song{p.songIds.length === 1 ? "" : "s"}</small></span>
            </button>
          ))}
          {!playlists.length && <p className="muted small pad">Make a playlist for a mood, a trip or a person.</p>}
        </div>
      </aside>

      <main className="main" style={{ "--hero": base }}>
        <div className="topbar">
          <label className="searchbox"><Icon name="search" size={18} />
            <input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search titles and descriptions" aria-label="Search songs" />
          </label>
          <div className="user"><span className="avatar" aria-hidden="true">{auth.username.charAt(0).toUpperCase()}</span>
            <span className="uname">{auth.username}</span>
            <button className="link" onClick={onLogout}>Log out</button></div>
        </div>

        <section className="hero">
          <Cover src={heroCover} title={playlist ? playlist.name : "All songs"} size={176} icon={!playlist} round={6} />
          <div className="heroinfo">
            <span className="small">{playlist ? "Playlist" : "Library"}</span>
            <h1>{playlist ? playlist.name : "All songs"}</h1>
            <span className="small muted2">{view.length} song{view.length === 1 ? "" : "s"}{q && " found"}</span>
          </div>
        </section>

        <div className="actions">
          <button className="heroplay" onClick={heroPlay} disabled={!view.length} aria-label={nowInView && playing ? "Pause" : "Play"}>
            <Icon name={nowInView && playing ? "pause" : "play"} size={28} />
          </button>
          <button className={"ib big" + (shuffle ? " on" : "")} onClick={toggleShuffle} aria-pressed={shuffle} aria-label="Shuffle" title="Shuffle"><Icon name="shuffle" size={26} /></button>
          <button className="btn ghost" onClick={() => setModal({ type: "add" })}><Icon name="plus" size={16} /> Add songs</button>
          {canEditPl && <button className="btn ghost" onClick={() => setModal({ type: "playlist", playlist })}><Icon name="edit" size={16} /> Edit playlist</button>}
        </div>

        <div className="table">
          <div className="row head"><span className="c1">#</span><span>Title</span><span className="cdesc">Description</span><span className="cby">Added by</span><span /></div>
          {view.map((s, i) => {
            const isNow = s.id === nowId;
            return (
              <div key={s.id} className={"row" + (isNow ? " now" : "")} onDoubleClick={() => playSong(s)}>
                <button className="c1 idx" onClick={() => playSong(s)} aria-label={`${isNow && playing ? "Pause" : "Play"} ${s.title}`}>
                  <span className="n">{isNow && playing ? "♪" : i + 1}</span>
                  <span className="pi"><Icon name={isNow && playing ? "pause" : "play"} size={18} /></span>
                </button>
                <div className="rt">
                  <Cover src={songCoverUrl(s)} title={s.title} size={44} />
                  <div className="rtext"><div className="rtitle">{s.title}</div><div className="muted rsub">{s.addedBy}</div></div>
                </div>
                <div className="cdesc muted desc">{s.description}</div>
                <div className="cby muted">{s.addedBy}</div>
                <div className="ract">
                  {playlist ? (
                    <button className="link" onClick={() => removeFrom(plId, s.id)}>Remove</button>
                  ) : playlists.length > 0 && (
                    <select className="addsel" value="" onChange={(e) => e.target.value && addTo(Number(e.target.value), s.id)} aria-label={`Add ${s.title} to a playlist`}>
                      <option value="">+ Playlist</option>
                      {playlists.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
                    </select>
                  )}
                  {s.addedById === auth.userId && (
                    <button className="ib" onClick={() => setModal({ type: "song", song: s })} aria-label={`Edit ${s.title}`} title="Edit"><Icon name="edit" size={18} /></button>
                  )}
                </div>
              </div>
            );
          })}
          {!view.length && (
            <div className="empty">
              <Icon name="music" size={40} />
              <p>{q ? "Nothing matches that search." : playlist ? "This playlist is empty. Add songs from All songs." : "No songs yet. Add the first one."}</p>
              {!q && !playlist && <button className="btn primary" onClick={() => setModal({ type: "add" })}>Add songs</button>}
            </div>
          )}
        </div>
      </main>

      <Player song={nowSong} coverUrl={songCoverUrl(nowSong)} playing={playing} setPlaying={setPlaying}
        shuffle={shuffle} toggleShuffle={toggleShuffle} onNext={() => step(1)} onPrev={() => step(-1)} />

      {error && <div className="toast" role="alert" onClick={() => setError("")}>{error}</div>}

      {modal?.type === "add" && <AddSongsModal onClose={() => setModal(null)} onChange={loadSongs} onError={fail} />}
      {modal?.type === "song" && (
        <SongModal song={modal.song} coverUrl={songCoverUrl(modal.song)} onClose={() => setModal(null)} onError={fail}
          onSaved={() => { setModal(null); loadSongs(); }}
          onDeleted={() => { if (nowId === modal.song.id) { setNowId(null); setPlaying(false); } setModal(null); loadSongs(); loadPlaylists(); }} />
      )}
      {modal?.type === "playlist" && (
        <PlaylistModal playlist={modal.playlist} coverUrl={playlistCoverUrl(modal.playlist)} onClose={() => setModal(null)} onError={fail}
          onSaved={async (id) => { setModal(null); await loadPlaylists(); setPlId(id); }}
          onDeleted={() => { setModal(null); setPlId(0); loadPlaylists(); }} />
      )}
    </div>
  );
}
