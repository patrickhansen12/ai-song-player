const KEY = "friend-tunes-auth";
// Empty = same site as the page. Set VITE_API_URL when the API lives elsewhere (e.g. Netlify site + Render API).
const BASE = (import.meta.env.VITE_API_URL || "").replace(/\/$/, "");

export const getAuth = () => {
  try { return JSON.parse(localStorage.getItem(KEY)); } catch { return null; }
};
export const setAuth = (a) =>
  a ? localStorage.setItem(KEY, JSON.stringify(a)) : localStorage.removeItem(KEY);

async function req(path, { json, ...opts } = {}) {
  const auth = getAuth();
  const headers = { ...(opts.headers || {}) };
  if (auth) headers.Authorization = `Bearer ${auth.token}`;
  if (json !== undefined) {
    headers["Content-Type"] = "application/json";
    opts.body = JSON.stringify(json);
  }
  const res = await fetch(`${BASE}/api${path}`, { ...opts, headers });
  if (res.status === 401 && auth) { setAuth(null); location.reload(); }
  if (!res.ok) {
    let msg = "Something went wrong. Try again.";
    try { msg = (await res.json()).error || msg; } catch { /* no body */ }
    throw new Error(msg);
  }
  return res.status === 204 ? null : res.json();
}

export const api = {
  login: (username, password) => req("/auth/login", { method: "POST", json: { username, password } }),
  register: (username, password, inviteCode) =>
    req("/auth/register", { method: "POST", json: { username, password, inviteCode } }),
  songs: (q) => req(`/songs?q=${encodeURIComponent(q || "")}`),
  upload: (formData) => req("/songs", { method: "POST", body: formData }),
  updateSong: (id, formData) => req(`/songs/${id}`, { method: "PUT", body: formData }),
  rate: (id, stars) => req(`/songs/${id}/rating`, { method: "PUT", json: { stars } }),
  unrate: (id) => req(`/songs/${id}/rating`, { method: "DELETE" }),
  like: (id) => req(`/songs/${id}/favorite`, { method: "PUT" }),
  unlike: (id) => req(`/songs/${id}/favorite`, { method: "DELETE" }),
  countPlay: (id) => req(`/songs/${id}/play`, { method: "POST" }),
  deleteSong: (id) => req(`/songs/${id}`, { method: "DELETE" }),
  playlists: () => req("/playlists"),
  rooms: () => req("/rooms"),
  createPlaylist: (formData) => req("/playlists", { method: "POST", body: formData }),
  updatePlaylist: (id, formData) => req(`/playlists/${id}`, { method: "PUT", body: formData }),
  deletePlaylist: (id) => req(`/playlists/${id}`, { method: "DELETE" }),
  addToPlaylist: (pid, sid) => req(`/playlists/${pid}/songs/${sid}`, { method: "PUT" }),
  removeFromPlaylist: (pid, sid) => req(`/playlists/${pid}/songs/${sid}`, { method: "DELETE" }),
};

// <audio> can't send an Authorization header, so the token rides in the URL
export const audioUrl = (id) => `${BASE}/api/songs/${id}/audio?access_token=${getAuth()?.token}`;

export const hubUrl = () => `${BASE}/hubs/room`;

// Cover images are <img> tags, so they use the same token-in-URL trick. `v` changes when the image does.
const tok = () => getAuth()?.token;
export const songCoverUrl = (s) =>
  s?.cover ? `${BASE}/api/songs/${s.id}/cover?access_token=${tok()}&v=${s.cover}` : null;
export const playlistCoverUrl = (p) =>
  p?.cover ? `${BASE}/api/playlists/${p.id}/cover?access_token=${tok()}&v=${p.cover}` : null;
