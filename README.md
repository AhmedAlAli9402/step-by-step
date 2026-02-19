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
| GET    | /todos        | List todos. Use `?date=YYYY-MM-DD` to filter for a specific day. |
| POST   | /todos        | Create a new todo for a given `dueDate` plus its `score`/`scoreMax`. |
| GET    | /todos/{id}   | Retrieve a todo      |
| PUT    | /todos/{id}   | Update title/status/date/score |
| DELETE | /todos/{id}   | Remove a todo        |
| GET    | /stats        | Retrieve stored day-by-day performance deltas + overall score |

Payloads include both a `dueDate` field in `YYYY-MM-DD` (UTC) format and `score` + `scoreMax` integers. `scoreMax` must be between 1 and 10, and `score` cannot exceed it.

CORS is enabled for quick local development. Data now persists in Postgres, so restarting the server keeps your tasks.

## Frontend (React Native with Expo)

```
cd frontend
npm install
npm run start
```

The app expects the backend to be reachable via `http://localhost:8080` by default. When running on a simulator or device, set the Expo environment variable before starting:

```
EXPO_PUBLIC_API_URL=http://<your-ip>:8080 npm run start
```

You'll see a month view calendar at the top of the app. Tap any day (or use the "Jump to today" shortcut) and the app opens a full-screen day view where you can focus on that day's tasks. The add-task form lets you assign a `max` score (up to 10) and each task includes a slider for logging results: the first 60% represents the main goal (“you did what you had to do”) and the remaining 40% is bonus territory with encouraging messages at 25%, 50%, 75%, and 100% completion. You can also toggle a weekly mode to create the same task across multiple days of the week in a single action (and later remove all future occurrences of that weekly task). The day view aggregates the total score, turning green when you clear 50% (red if not) and updates an overall score (starting at 1, also shown on the homepage) that shifts up or down by the day's percentage difference (capped at ±20% per day and applied multiplicatively). Use the on-screen form to add tasks for the currently selected day, tap a task to toggle completion, and use the delete button to remove it. Pull down on the list to refresh.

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
