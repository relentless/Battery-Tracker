# Battery Tracker

Tracks the measured capacity and internal resistance of rechargeable AA and AAA cells over time. It's a static, installable web app (PWA) that works offline. It has no server, account, build step or third-party requests.

## Structure

| File | Role |
|---|---|
| `index.html` | All of the interface and app logic |
| `store.js` | Data store: one IndexedDB record per battery, with its tests inside it |
| `sw.js` | Service worker that caches the app's files for offline use |
| `manifest.webmanifest`, `icons/` | What Android needs to install it |
| `fonts/` | Nunito, under the SIL Open Font License |

## Where the data lives

Battery data stays in the browser's IndexedDB on the device that entered it. It is never uploaded and is not in this repo. Clearing the site's data in Chrome, or losing the device, deletes it, so use **Back up** regularly. A few preferences, such as the last view used, are in `localStorage`.

## Automatic backup

In Chrome 132 or later, **Back up > Choose a folder** picks a folder on the device. After every change the app rewrites `battery-log.json` there, then reads it back to check it. The app doesn't upload the file; use a sync app on that folder to get it to Google Drive or similar.

- The folder handle is kept in its own IndexedDB database, `battery-tracker-meta`. Chrome may ask for access again after a restart, and the home screen shows when that's needed.
- If the chosen folder already has a backup with cells or tests the app lacks, it asks whether to restore them first.
- An empty app never overwrites a backup.

## Manual backups

- **Share backup** opens Android's share menu with a `.txt` file. It's JSON inside; Chrome on Android doesn't share `.json` files.
- **Save to this device** downloads the same data as `.json`.
- **Save as CSV** is for spreadsheets and can't be restored.
- **Restore** takes either backup file. It adds missing cells and tests, and removes or overwrites nothing.

```json
{ "app": "battery-log", "version": 1, "cells": [
  { "id": "abc123", "label": "A1", "size": "AA", "model": "eneloop", "rated": 1900, "year": 2020,
    "casing": "white", "place": "", "notes": "", "retired": false,
    "readings": [{ "id": "r1", "d": "2026-01-31", "mah": 1850, "mo": 25, "mode": "discharge", "rate": 0.5, "note": "" }] } ] }
```

`mah` is capacity, `mo` is resistance in mΩ, `rate` is the discharge rate in amps, and `mode` is `refresh`, `discharge`, `breakin` or empty.

## Hosting

GitHub Pages: **Settings > Pages > Deploy from a branch**, then `main` and `/ (root)`. Any static HTTPS host works, as all paths are relative. Moving to a different address starts with an empty store, so back up first and restore afterwards.

The version under the app's name is in the `<h1>` of `index.html`. It follows [Semver](https://semver.org): major if older versions couldn't read the new data, minor for something new or different, patch for a fix. Raise it with every push.

After a push, the new version appears the next time the app is opened with a connection.

To run it locally: `python3 -m http.server`, then open `http://localhost:8000`.
