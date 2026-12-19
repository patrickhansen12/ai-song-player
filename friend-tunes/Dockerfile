# Builds the React site and the C# API into one image
FROM node:20-alpine AS web
WORKDIR /src/frontend
COPY frontend/package*.json ./
RUN npm install
COPY frontend/ ./
RUN npm run build

FROM mcr.microsoft.com/dotnet/sdk:8.0 AS api
WORKDIR /src
COPY backend/*.csproj ./backend/
RUN dotnet restore backend/FriendTunes.Api.csproj
COPY backend/ ./backend/
RUN dotnet publish backend/FriendTunes.Api.csproj -c Release -o /out --no-restore

FROM mcr.microsoft.com/dotnet/aspnet:8.0
WORKDIR /app
COPY --from=api /out .
COPY --from=web /src/backend/wwwroot ./wwwroot
# Render provides PORT; listen on all interfaces
CMD ["sh", "-c", "ASPNETCORE_URLS=http://0.0.0.0:${PORT:-10000} exec dotnet FriendTunes.Api.dll"]
