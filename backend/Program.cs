using System.IdentityModel.Tokens.Jwt;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using System.Text.Json;
using System.Security.Claims;
using System.Text;
using Microsoft.AspNetCore.Authentication.JwtBearer;
using Microsoft.AspNetCore.Http.Features;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Storage;
using Npgsql;
using Microsoft.IdentityModel.Tokens;

const long MaxCover = 5_000_000;     // 5 MB per cover image
var coverExts = new[] { ".jpg", ".jpeg", ".png", ".webp", ".gif" };

var builder = WebApplication.CreateBuilder(args);
// Optional local settings file (git-ignored) so you don't have to type secrets into appsettings.json
builder.Configuration.AddJsonFile("appsettings.Local.json", optional: true, reloadOnChange: false);
var cfg = builder.Configuration;
var jwtKey = cfg["Jwt:Key"];
if (string.IsNullOrEmpty(jwtKey) || jwtKey.Length < 32)
    throw new InvalidOperationException("Set Jwt:Key (in backend/appsettings.Local.json, or the Jwt__Key environment variable) to a random string of at least 32 characters.");
var signingKey = new SymmetricSecurityKey(Encoding.UTF8.GetBytes(jwtKey));
// Supabase's free plan allows 50 MB per file. Raise MaxUploadBytes if you upgrade.
var maxUpload = cfg.GetValue("MaxUploadBytes", 50_000_000L);

var dbConn = cfg.GetConnectionString("Db");
if (string.IsNullOrWhiteSpace(dbConn))
    throw new InvalidOperationException("Set ConnectionStrings:Db to your Supabase Postgres connection string (see README).");

// Accepts both the Npgsql format and the postgresql://user:pass@host:5432/postgres link Supabase shows
static string NormalizeConn(string c)
{
    if (!c.StartsWith("postgres://") && !c.StartsWith("postgresql://")) return c;
    var u = new Uri(c);
    var ui = u.UserInfo.Split(':', 2);
    return $"Host={u.Host};Port={(u.Port > 0 ? u.Port : 5432)};Database={u.AbsolutePath.TrimStart('/')};" +
           $"Username={Uri.UnescapeDataString(ui[0])};Password={Uri.UnescapeDataString(ui.Length > 1 ? ui[1] : "")};" +
           "SSL Mode=Require;Trust Server Certificate=true";
}

builder.Services.AddDbContext<AppDb>(o => o.UseNpgsql(NormalizeConn(dbConn)));
builder.Services.AddHttpClient<StorageService>();
builder.Services.AddAuthorization();
// Only needed when the React site is hosted somewhere else (e.g. Netlify): AllowedOrigins=https://my-site.netlify.app
var origins = (cfg["AllowedOrigins"] ?? "").Split(',', StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries);
builder.Services.AddCors(o => o.AddDefaultPolicy(p =>
{
    if (origins.Length > 0) p.WithOrigins(origins).AllowAnyHeader().AllowAnyMethod();
}));
builder.Services.AddAuthentication(JwtBearerDefaults.AuthenticationScheme).AddJwtBearer(o =>
{
    o.TokenValidationParameters = new TokenValidationParameters
    {
        ValidateIssuer = false,
        ValidateAudience = false,
        ValidateIssuerSigningKey = true,
        IssuerSigningKey = signingKey,
        ValidateLifetime = true
    };
    // <audio> and <img> tags cannot send headers, so audio and cover URLs also accept ?access_token=
    o.Events = new JwtBearerEvents
    {
        OnMessageReceived = ctx =>
        {
            var p = ctx.HttpContext.Request.Path.Value ?? "";
            if ((p.StartsWith("/api/songs/") || p.StartsWith("/api/playlists/")) && (p.EndsWith("/audio") || p.EndsWith("/cover")))
                ctx.Token = ctx.Request.Query["access_token"];
            return Task.CompletedTask;
        }
    };
});
builder.WebHost.ConfigureKestrel(o => o.Limits.MaxRequestBodySize = maxUpload + 1_000_000);
builder.Services.Configure<FormOptions>(o => o.MultipartBodyLengthLimit = maxUpload + 1_000_000);

var app = builder.Build();
using (var scope = app.Services.CreateScope())
{
    // EnsureCreated() does nothing on Supabase, because the database already holds Supabase's own tables.
    // So create our schema and tables directly (and ignore "already exists" on later starts).
    var startupDb = scope.ServiceProvider.GetRequiredService<AppDb>();
    startupDb.Database.ExecuteSqlRaw("CREATE SCHEMA IF NOT EXISTS friendtunes");
    try { startupDb.GetService<IRelationalDatabaseCreator>().CreateTables(); }
    catch (PostgresException e) when (e.SqlState == PostgresErrorCodes.DuplicateTable) { }
    try { await scope.ServiceProvider.GetRequiredService<StorageService>().EnsureBucket(); }
    catch (Exception e) { app.Logger.LogWarning("Could not check the storage bucket: {Message}", e.Message); }
}

app.UseDefaultFiles();
app.UseStaticFiles();
app.UseCors();
app.UseAuthentication();
app.UseAuthorization();

// ---------- helpers ----------
string MakeToken(User u)
{
    var claims = new[]
    {
        new Claim(ClaimTypes.NameIdentifier, u.Id.ToString()),
        new Claim(ClaimTypes.Name, u.Username)
    };
    var token = new JwtSecurityToken(claims: claims, expires: DateTime.UtcNow.AddDays(30),
        signingCredentials: new SigningCredentials(signingKey, SecurityAlgorithms.HmacSha256));
    return new JwtSecurityTokenHandler().WriteToken(token);
}
int UserId(ClaimsPrincipal p) => int.Parse(p.FindFirstValue(ClaimTypes.NameIdentifier)!);
IResult Err(string msg, int code = 400) => Results.Json(new { error = msg }, statusCode: code);

async Task<(string? Name, string? Error)> SaveCover(IFormFile? f, StorageService st)
{
    if (f is null || f.Length == 0) return (null, null);
    var ext = Path.GetExtension(f.FileName).ToLowerInvariant();
    if (!coverExts.Contains(ext) || !f.ContentType.StartsWith("image/"))
        return (null, "Covers must be JPG, PNG, WebP or GIF images.");
    if (f.Length > MaxCover) return (null, "Cover images can be up to 5 MB.");
    var name = $"covers/{Guid.NewGuid():N}{ext}";
    try
    {
        await using var stream = f.OpenReadStream();
        await st.Upload(name, stream, f.Length, f.ContentType);
    }
    catch { return (null, "Couldn't store the cover image. Try again."); }
    return (name, null);
}
async Task DeleteObject(string? name, StorageService st)
{
    if (string.IsNullOrEmpty(name)) return;
    try { await st.Delete(name); } catch { /* best effort */ }
}
// Files live in a private Supabase bucket; the browser is sent to a short-lived signed link
async Task<IResult> SignedRedirect(string? name, StorageService st, HttpContext ctx, bool cache)
{
    if (string.IsNullOrEmpty(name)) return Results.NotFound();
    var url = await st.SignedUrl(name);
    if (url is null) return Results.NotFound();
    if (cache) ctx.Response.Headers.CacheControl = "private, max-age=1800";
    return Results.Redirect(url);
}

// ---------- Auth ----------
app.MapPost("/api/auth/register", async (RegisterDto dto, AppDb db) =>
{
    var code = (cfg["InviteCode"] ?? "").Trim();
    if (code == "") return Err("Sign-ups are closed: no invite code has been configured on the server.", 403);
    if ((dto.InviteCode ?? "").Trim() != code) return Err("Wrong invite code.", 403);
    var name = (dto.Username ?? "").Trim();
    if (name.Length < 2 || (dto.Password ?? "").Length < 6)
        return Err("Username needs 2+ characters and password 6+.");
    if (await db.Users.AnyAsync(u => u.Username == name)) return Err("That username is taken.", 409);
    var user = new User { Username = name, PasswordHash = BCrypt.Net.BCrypt.HashPassword(dto.Password) };
    db.Users.Add(user);
    await db.SaveChangesAsync();
    return Results.Ok(new AuthResult(MakeToken(user), user.Id, user.Username));
});

app.MapPost("/api/auth/login", async (LoginDto dto, AppDb db) =>
{
    var user = await db.Users.FirstOrDefaultAsync(u => u.Username == (dto.Username ?? "").Trim());
    if (user is null || !BCrypt.Net.BCrypt.Verify(dto.Password ?? "", user.PasswordHash))
        return Err("Wrong username or password.", 401);
    return Results.Ok(new AuthResult(MakeToken(user), user.Id, user.Username));
});

var api = app.MapGroup("/api").RequireAuthorization();

// ---------- Songs ----------
api.MapGet("/songs", async (string? q, AppDb db) =>
{
    var query = db.Songs.AsQueryable();
    if (!string.IsNullOrWhiteSpace(q))
    {
        var t = q.Trim().ToLower();
        query = query.Where(s => s.Title.ToLower().Contains(t)
            || s.Description.ToLower().Contains(t));
    }
    return await query.OrderByDescending(s => s.Id)
        .Select(s => new SongDto(s.Id, s.Title, s.Description, s.UploadedBy!.Username, s.UploadedById, s.Cover))
        .ToListAsync();
});

api.MapPost("/songs", async (HttpRequest req, AppDb db, ClaimsPrincipal me, StorageService st) =>
{
    var form = await req.ReadFormAsync();
    var file = form.Files["file"];
    var title = form["title"].ToString().Trim();
    if (file is null || file.Length == 0 || title == "") return Err("A title and an audio file are required.");
    if (!file.ContentType.StartsWith("audio/")) return Err("Only audio files can be uploaded.");
    if (file.Length > maxUpload) return Err($"Songs can be up to {maxUpload / 1_000_000} MB.");
    var (cover, coverError) = await SaveCover(form.Files["cover"], st);
    if (coverError is not null) return Err(coverError);

    var ext = Path.GetExtension(file.FileName).ToLowerInvariant();
    if (ext.Length > 6 || !ext.Skip(1).All(char.IsLetterOrDigit)) ext = ".audio";
    var stored = $"audio/{Guid.NewGuid():N}{ext}";
    try
    {
        await using var stream = file.OpenReadStream();
        await st.Upload(stored, stream, file.Length, file.ContentType);
    }
    catch (Exception e)
    {
        await DeleteObject(cover, st);
        return Err("Couldn't store the song: " + e.Message, 502);
    }

    var song = new Song
    {
        Title = title,
        Description = form["description"].ToString().Trim(),
        FileName = stored,
        ContentType = file.ContentType,
        Cover = cover,
        UploadedById = UserId(me)
    };
    db.Songs.Add(song);
    await db.SaveChangesAsync();
    return Results.Ok(new { song.Id });
});

api.MapPut("/songs/{id:int}", async (int id, HttpRequest req, AppDb db, ClaimsPrincipal me, StorageService st) =>
{
    var s = await db.Songs.FindAsync(id);
    if (s is null) return Results.NotFound();
    if (s.UploadedById != UserId(me)) return Err("Only the person who added a song can edit it.", 403);
    var form = await req.ReadFormAsync();
    var title = form["title"].ToString().Trim();
    if (title == "") return Err("A title is required.");
    var (cover, coverError) = await SaveCover(form.Files["cover"], st);
    if (coverError is not null) return Err(coverError);

    s.Title = title;
    s.Description = form["description"].ToString().Trim();
    var oldCover = s.Cover;
    if (cover is not null) s.Cover = cover;
    else if (form["removeCover"] == "true") s.Cover = null;
    await db.SaveChangesAsync();
    if (s.Cover != oldCover) await DeleteObject(oldCover, st);
    return Results.Ok(new { s.Id });
});

api.MapGet("/songs/{id:int}/audio", async (int id, AppDb db, StorageService st, HttpContext ctx) =>
    await SignedRedirect((await db.Songs.FindAsync(id))?.FileName, st, ctx, cache: false));

api.MapGet("/songs/{id:int}/cover", async (int id, AppDb db, StorageService st, HttpContext ctx) =>
    await SignedRedirect((await db.Songs.FindAsync(id))?.Cover, st, ctx, cache: true));

api.MapDelete("/songs/{id:int}", async (int id, AppDb db, ClaimsPrincipal me, StorageService st) =>
{
    var s = await db.Songs.FindAsync(id);
    if (s is null) return Results.NotFound();
    if (s.UploadedById != UserId(me)) return Err("Only the person who added a song can delete it.", 403);
    db.Songs.Remove(s);
    await db.SaveChangesAsync();
    await DeleteObject(s.FileName, st);
    await DeleteObject(s.Cover, st);
    return Results.NoContent();
});

// ---------- Playlists (shared by all friends) ----------
api.MapGet("/playlists", async (AppDb db) =>
    await db.Playlists.OrderBy(p => p.Id)
        .Select(p => new PlaylistDto(p.Id, p.Name,
            p.Songs.OrderBy(x => x.AddedAt).Select(x => x.SongId).ToList(), p.Cover, p.OwnerId))
        .ToListAsync());

api.MapPost("/playlists", async (HttpRequest req, AppDb db, ClaimsPrincipal me, StorageService st) =>
{
    var form = await req.ReadFormAsync();
    var name = form["name"].ToString().Trim();
    if (name == "") return Err("Give the playlist a name.");
    var (cover, coverError) = await SaveCover(form.Files["cover"], st);
    if (coverError is not null) return Err(coverError);
    var p = new Playlist { Name = name, Cover = cover, OwnerId = UserId(me) };
    db.Playlists.Add(p);
    await db.SaveChangesAsync();
    return Results.Ok(new PlaylistDto(p.Id, p.Name, new List<int>(), p.Cover, p.OwnerId));
});

api.MapPut("/playlists/{id:int}", async (int id, HttpRequest req, AppDb db, ClaimsPrincipal me, StorageService st) =>
{
    var p = await db.Playlists.FindAsync(id);
    if (p is null) return Results.NotFound();
    if (p.OwnerId != UserId(me)) return Err("Only the creator can edit a playlist.", 403);
    var form = await req.ReadFormAsync();
    var name = form["name"].ToString().Trim();
    if (name == "") return Err("Give the playlist a name.");
    var (cover, coverError) = await SaveCover(form.Files["cover"], st);
    if (coverError is not null) return Err(coverError);
    p.Name = name;
    var oldCover = p.Cover;
    if (cover is not null) p.Cover = cover;
    else if (form["removeCover"] == "true") p.Cover = null;
    await db.SaveChangesAsync();
    if (p.Cover != oldCover) await DeleteObject(oldCover, st);
    return Results.Ok(new { p.Id });
});

api.MapGet("/playlists/{id:int}/cover", async (int id, AppDb db, StorageService st, HttpContext ctx) =>
    await SignedRedirect((await db.Playlists.FindAsync(id))?.Cover, st, ctx, cache: true));

api.MapDelete("/playlists/{id:int}", async (int id, AppDb db, ClaimsPrincipal me, StorageService st) =>
{
    var p = await db.Playlists.FindAsync(id);
    if (p is null) return Results.NotFound();
    if (p.OwnerId != UserId(me)) return Err("Only the creator can delete a playlist.", 403);
    db.Playlists.Remove(p);
    await db.SaveChangesAsync();
    await DeleteObject(p.Cover, st);
    return Results.NoContent();
});

api.MapPut("/playlists/{id:int}/songs/{songId:int}", async (int id, int songId, AppDb db) =>
{
    if (!await db.Playlists.AnyAsync(p => p.Id == id) || !await db.Songs.AnyAsync(s => s.Id == songId))
        return Results.NotFound();
    if (!await db.PlaylistSongs.AnyAsync(x => x.PlaylistId == id && x.SongId == songId))
    {
        db.PlaylistSongs.Add(new PlaylistSong { PlaylistId = id, SongId = songId });
        await db.SaveChangesAsync();
    }
    return Results.NoContent();
});

api.MapDelete("/playlists/{id:int}/songs/{songId:int}", async (int id, int songId, AppDb db) =>
{
    var link = await db.PlaylistSongs.FindAsync(id, songId);
    if (link is not null)
    {
        db.PlaylistSongs.Remove(link);
        await db.SaveChangesAsync();
    }
    return Results.NoContent();
});

app.MapFallbackToFile("index.html"); // serves the built React app in production
app.Run();

// ---------- Data ----------
public class User
{
    public int Id { get; set; }
    public string Username { get; set; } = "";
    public string PasswordHash { get; set; } = "";
}

public class Song
{
    public int Id { get; set; }
    public string Title { get; set; } = "";
    public string Description { get; set; } = "";
    public string FileName { get; set; } = "";
    public string ContentType { get; set; } = "audio/mpeg";
    public string? Cover { get; set; }
    public int UploadedById { get; set; }
    public User? UploadedBy { get; set; }
}

public class Playlist
{
    public int Id { get; set; }
    public string Name { get; set; } = "";
    public string? Cover { get; set; }
    public int OwnerId { get; set; }
    public List<PlaylistSong> Songs { get; set; } = new();
}

public class PlaylistSong
{
    public int PlaylistId { get; set; }
    public int SongId { get; set; }
    public DateTime AddedAt { get; set; } = DateTime.UtcNow;
}

public class AppDb(DbContextOptions<AppDb> options) : DbContext(options)
{
    public DbSet<User> Users => Set<User>();
    public DbSet<Song> Songs => Set<Song>();
    public DbSet<Playlist> Playlists => Set<Playlist>();
    public DbSet<PlaylistSong> PlaylistSongs => Set<PlaylistSong>();

    protected override void OnModelCreating(ModelBuilder b)
    {
        // Own schema: Supabase exposes the 'public' schema through its public Data API, this one stays private
        b.HasDefaultSchema("friendtunes");
        b.Entity<User>().HasIndex(u => u.Username).IsUnique();
        b.Entity<PlaylistSong>().HasKey(x => new { x.PlaylistId, x.SongId });
        b.Entity<Playlist>().HasMany(p => p.Songs).WithOne().HasForeignKey(x => x.PlaylistId).OnDelete(DeleteBehavior.Cascade);
        b.Entity<PlaylistSong>().HasOne<Song>().WithMany().HasForeignKey(x => x.SongId).OnDelete(DeleteBehavior.Cascade);
    }
}

public record RegisterDto(string? Username, string? Password, string? InviteCode);
public record LoginDto(string? Username, string? Password);
public record AuthResult(string Token, int UserId, string Username);
public record SongDto(int Id, string Title, string Description, string AddedBy, int AddedById, string? Cover);
public record PlaylistDto(int Id, string Name, List<int> SongIds, string? Cover, int OwnerId);

/// <summary>Talks to Supabase Storage with the secret key. The key stays on the server only.</summary>
public class StorageService
{
    private readonly HttpClient _http;
    private readonly string _root, _base, _bucket;

    public StorageService(HttpClient http, IConfiguration cfg)
    {
        _root = (cfg["Supabase:Url"] ?? "").TrimEnd('/');
        var key = cfg["Supabase:ServiceKey"] ?? "";
        if (_root == "" || key == "")
            throw new InvalidOperationException("Set Supabase:Url and Supabase:ServiceKey (see README).");
        _bucket = cfg["Supabase:Bucket"] ?? "friend-tunes";
        _base = _root + "/storage/v1";
        _http = http;
        _http.Timeout = TimeSpan.FromMinutes(10);
        _http.DefaultRequestHeaders.Add("apikey", key);
        if (key.StartsWith("eyJ")) // legacy service_role keys are JWTs and also go in Authorization
            _http.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue("Bearer", key);
    }

    public async Task EnsureBucket()
    {
        // Creates a private bucket; if it already exists Supabase answers with an error we can ignore
        using var res = await _http.PostAsJsonAsync($"{_base}/bucket", new { id = _bucket, name = _bucket, @public = false });
    }

    public async Task Upload(string path, Stream data, long length, string contentType)
    {
        using var content = new StreamContent(data);
        content.Headers.ContentType = MediaTypeHeaderValue.TryParse(contentType, out var ct)
            ? ct : new MediaTypeHeaderValue("application/octet-stream");
        content.Headers.ContentLength = length;
        using var res = await _http.PostAsync($"{_base}/object/{_bucket}/{path}", content);
        if (!res.IsSuccessStatusCode)
            throw new InvalidOperationException($"storage said {(int)res.StatusCode}: {await res.Content.ReadAsStringAsync()}");
    }

    public async Task<string?> SignedUrl(string path)
    {
        using var res = await _http.PostAsJsonAsync($"{_base}/object/sign/{_bucket}/{path}", new { expiresIn = 21600 });
        if (!res.IsSuccessStatusCode) return null;
        var doc = await res.Content.ReadFromJsonAsync<JsonElement>();
        var rel = doc.GetProperty("signedURL").GetString();
        if (rel is null) return null;
        if (rel.StartsWith("http")) return rel;
        return rel.StartsWith("/storage/v1") ? _root + rel : _base + rel;
    }

    public async Task Delete(string path)
    {
        using var res = await _http.DeleteAsync($"{_base}/object/{_bucket}/{path}");
    }
}
