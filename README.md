# Friend Tunes

A private music library for friends: invite-only accounts, song uploads with descriptions and cover images,
search, shared playlists and shuffle.

- `backend/`  ASP.NET Core 8 API, JWT login. Data in **Supabase Postgres**, files in **Supabase Storage**
- `frontend/` React 18 + Vite

## 1. Set up Supabase (free)

1. Create a project at supabase.com. Save the database password you choose.
2. Click **Connect** at the top of the project and copy the **Session pooler** connection string
   (use the pooler: the direct connection is IPv6-only and Render can't reach it). Put your password in it.
3. In **Project Settings > API** copy the **Project URL** and the **secret key** (or the legacy `service_role` key).
   This key is a master key: keep it on the server, never in the frontend or on GitHub.
4. That's all. On first start the backend creates its tables (in their own `friendtunes` schema) and a private
   storage bucket called `friend-tunes`. If the bucket step fails, create a private bucket with that name by hand.

Free-plan limits (check supabase.com/pricing): 500 MB database, 1 GB file storage, 50 MB per file,
5 GB bandwidth a month, and projects pause after a week without activity (resume them in the dashboard).

## 2. Run it locally (two terminals)

Copy `backend/appsettings.Local.example.json` to `backend/appsettings.Local.json` and fill in everything:
your own invite code, a long random `Jwt:Key`, and the Supabase values. That file is git-ignored.
**No secret is stored in the repo.** `appsettings.json` only holds empty placeholders, and the real values
live in `appsettings.Local.json` (your computer) and Render's environment settings (the server).

    cd backend  && dotnet run                   # API on http://localhost:5000
    cd frontend && npm install && npm run dev   # site on http://localhost:5173

Open http://localhost:5173, choose "Join with an invite code" and use your `InviteCode`.

## 3. Deploy on Render (free plan)

Push the repo to GitHub, then in Render choose New > Blueprint and pick the repo. It asks for:
`InviteCode`, `ConnectionStrings__Db` (the pooler string), `Supabase__Url` and `Supabase__ServiceKey`.
`render.yaml` and the `Dockerfile` do the rest, and one address serves both site and API.
Free Render services may sleep when idle, so the first visit can be slow; check Render's pricing page for current rules.

**Optional: React on Netlify instead.** Deploy the API on Render, set `AllowedOrigins` to your Netlify address,
then import the repo on Netlify (`netlify.toml` is set up) and add `VITE_API_URL` = your Render address.

## Listen together
Click **Listen together** (top right) to start a room, then send the invite link or code to your friends.
Everyone in a room hears the same song at the same position, and anyone can play, pause, seek or skip.
It uses a live connection (SignalR/WebSockets), which Render supports. Rooms live in the server's memory,
so they reset when the server restarts or goes to sleep.

## Ratings, plays and sorting
Every friend can give each song 1 to 5 stars (click the same star again to take it back). The number next to the stars is the average, with the number of ratings in brackets. The **Sort** menu orders the list by newest, oldest, highest rated, most played, title or who added it. A play counts after 30 seconds of listening (or half of a short song), and the same person can add at most one play per song every 20 seconds.

## Hearts and Liked songs
The heart next to a song (and in the player) saves it to your own **Liked songs** list, which sits at the top of *My playlists*. Hearts are private: nobody else sees what you liked, and they do not change the ratings.

## Notes
- Only upload music you have the right to share with your group.
- Every friend can edit any song (title, description, cover) and any shared playlist. Only the person who uploaded a song can delete it, and only the creator can delete a playlist or turn a shared playlist into a personal one.
- In a playlist, **Add songs** opens a window with the whole library: tap a cover to hear a song, tap the circle to add or remove it. **Upload new songs** inside that window also adds the new songs to the playlist.
- "Add songs" accepts many audio files at once; titles are guessed from the filenames.
- Settings can be given as environment variables: `Jwt__Key`, `InviteCode`, `ConnectionStrings__Db`,
  `Supabase__Url`, `Supabase__ServiceKey`, `Supabase__Bucket`, `MaxUploadBytes`, `AllowedOrigins`.
