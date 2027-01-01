# Step-by-step To-do App

This project contains a Go REST API backed by PostgreSQL and a React Native (Expo) client for managing a day-by-day to-do list with a built-in calendar.

## Backend (Go)

```
cd backend
go run .
```

### Requirements

- Go 1.21
- PostgreSQL 13+ (any version with `CREATE TABLE` support is fine)

### Configuration

1. Provision a Postgres database (local or remote) and create a database, e.g. `createdb stepbystep`. You can also run the helper in `backend/cmd/setupdb` to create the database and tables in one go:
   ```
   cd backend
   DATABASE_URL=postgres://postgres:postgres@localhost:5432/stepbystep?sslmode=disable go run ./cmd/setupdb
   ```
2. Export a `DATABASE_URL` pointing at that database before starting the server. Example:
   ```
   export DATABASE_URL=postgres://postgres:postgres@localhost:5432/stepbystep?sslmode=disable
   ```
   If you skip this for now, the API automatically falls back to an in-memory store (data resets whenever you restart the server).
3. Run `go run .` as shown above.

The server listens on `http://localhost:8080`, automatically ensures the `todos` table exists, and exposes:

| Method | Endpoint      | Description          |
|--------|---------------|----------------------|
| GET    | /todos        | List todos. Use `?date=YYYY-MM-DD` to filter for a specific day, and `&period=month` or `&period=year` for that month's or year's goals. |
| POST   | /todos        | Create a new todo for a given `dueDate` plus its `score`/`scoreMax`. |
| GET    | /todos/{id}   | Retrieve a todo      |
| PUT    | /todos/{id}   | Update title/status/date/score |
| DELETE | /todos/{id}   | Remove a todo        |
| GET    | /stats        | Retrieve stored day-by-day performance deltas, month and year goal results (`periodResults`) + overall score |

Payloads include both a `dueDate` field in `YYYY-MM-DD` (UTC) format and `score` + `scoreMax` integers. `scoreMax` must be between 1 and 50, and `score` cannot exceed it.

CORS is enabled for quick local development. Data now persists in Postgres, so restarting the server keeps your tasks.

## Frontend (React Native with Expo)

Built on Expo SDK 58, which needs **Node 22.13 or newer**. `frontend/.nvmrc` pins Node 22, so with nvm run `nvm use` inside `frontend/` first.

```
cd frontend
nvm use
npm install
npm run start
```

The app expects the backend to be reachable via `http://localhost:8080` by default. When running on a simulator or device, set the Expo environment variable before starting:

```
EXPO_PUBLIC_API_URL=http://<your-ip>:8080 npm run start
```

The app has three tabs:

- **Today** — the selected day's tasks. Step between days with the arrows or the week strip. Each task has a score slider: the base goal (60% of its max) fills most of the track and the rest is bonus, with encouraging messages as you go. The day card shows the day's percent (green at 50% or more). Use **Add task** to create a task with a max score (1–50, starting at 10), optionally repeating on chosen weekdays this week. Switch **Day / Month / Year** to set goals for the whole month or year: they are added and scored exactly like day tasks.
- **Progress** — your overall score (starts at 1 and moves by each day's result, capped at ±20% per day) and a candlestick chart of it. When a month or year ends, its goals are scored like a day (also up to ±20%) and the result lands on the 1st of the next month as a gap on the chart: an outlined bar tagged **M** (lighter green or red) or **Y** (deeper green or crimson). Tap a gap to see which goal it was. Pick a range (1W–All) and whether each candle is a day, a week or a month; pinch to zoom and drag to scroll. Tap a candle for details, and tap a daily candle again to open that day. Streak, best day and green-day counts sit underneath.
- **Calendar** — month view colored by each day's result. Tap a day to open it.

The profile button (top right on Progress and Calendar) holds login/logout and the light/dark switch.

## Updating the Android APK on your phone

Follow these steps whenever you want to install a new build over the existing app.

### 1. Bump Android app version

Edit `frontend/android/app/build.gradle` under `defaultConfig`:

- Increase `versionCode` (must be higher than the installed app)
- Optionally update `versionName` (display version)

Example:

```gradle
versionCode 2
versionName "1.1"
```

### 2. Build release APK

The `android/` folder is generated and not committed. After an Expo SDK upgrade (or on a fresh clone), regenerate it first. Note this recreates `android/`, so re-apply any manual edits such as the `versionCode` bump from step 1 afterwards:

```bash
cd frontend
npx expo prebuild --platform android --clean
```

Then build:

```bash
cd frontend/android
./gradlew assembleRelease
```

APK output:

`frontend/android/app/build/outputs/apk/release/app-release.apk`

### 3. Phone setup (required for ADB install)

1. Enable Developer Options:
   - `Settings -> About phone -> Build number` (tap 7 times)
   - Samsung: `Settings -> About phone -> Software information -> Build number` (tap 7 times)
2. Enable `USB debugging` in `Developer options`.
3. If Samsung shows "blocked by autoblocker":
   - `Settings -> Security and privacy -> Auto Blocker`
   - Turn off Auto Blocker, or disable "Block USB commands"
4. Connect with a data USB cable and set USB mode to `File transfer (MTP)`.
5. Accept the "Allow USB debugging?" prompt on the phone.

### 4. Verify ADB and device connection

If `adb` is not in `PATH`, use the SDK binary directly:

```bash
~/Android/Sdk/platform-tools/adb version
~/Android/Sdk/platform-tools/adb devices -l
```

Optional: add ADB to PATH

```bash
export PATH="$HOME/Android/Sdk/platform-tools:$PATH"
```

### 5. Install/update APK

From `frontend/android`:

```bash
~/Android/Sdk/platform-tools/adb install -r app/build/outputs/apk/release/app-release.apk
```

### 6. Troubleshooting

- `adb: no devices/emulators found`
  - Reconnect cable, use another USB port/cable, confirm USB mode is File transfer, re-accept USB debugging prompt.
  - Run:
    ```bash
    ~/Android/Sdk/platform-tools/adb kill-server
    ~/Android/Sdk/platform-tools/adb start-server
    ~/Android/Sdk/platform-tools/adb devices -l
    ```
- `INSTALL_FAILED_VERSION_DOWNGRADE`
  - Increase `versionCode` and rebuild.
- `INSTALL_FAILED_UPDATE_INCOMPATIBLE`
  - Installed app is signed with a different key; uninstall old app and install again.
