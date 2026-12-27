# Practice exporting and restoring a backup

This guide uses invented habits in a separate browser profile. Do not use personal habit data for the practice exercise, and do not clear your usual browser profile.

## Practice a plain JSON backup

1. Open [Habit Tracker](https://ashutoshchopde.github.io/habit-tracker/) in a fresh browser profile.
2. On **Today**, add a fictional habit named **Practice backup** and mark it complete.
3. Open **Settings → Data & Backup → Export JSON**, then choose **Save JSON**. This downloads a plain JSON file. It does not open the share sheet. Save that file outside the browser profile.
4. Add a second fictional habit named **After export** and leave it incomplete.
5. Open **Settings → Data & Backup → Import** and select the JSON file you just saved. At **Replace all current data with the imported file?**, choose **Cancel**. Confirm that **After export** is still present.
6. Import the same JSON file again and confirm replacement. Verify that **Practice backup** is restored as completed and **After export** is no longer present. Reload the app and confirm the restored state remains.

This is deliberately a replace/restore exercise. JSON import does not merge the file with the data already in the app.

## Export a backup you can keep

- In **Settings → Data & Backup → Export JSON**, choose **Save JSON** for a plain file or enter a password and choose **Save encrypted JSON**. A plain JSON file can be read as text; an encrypted export uses a password and AES-GCM encryption. **Share saved file** is optional and is only available after a file has been saved.
- Save the exported file somewhere separate from the browser profile, such as a secure personal backup location. An export left only in a browser download folder that is later deleted is not a reliable backup.
- To restore on another browser or device, open Habit Tracker there, choose **Settings → Data & Backup → Import**, select the JSON file, enter its password if it is encrypted, and confirm the replacement.

**Important:** importing JSON replaces all current Habit Tracker data. Export the current data first if it may need to be retained. The app creates a safety backup before applying an import; if it cannot create that safety backup, the import is cancelled to protect the current data. An import is also rejected when it contains duplicate habit IDs or when a habit that cannot be restored has linked completion, note, activity, or goal history. This prevents the app from silently dropping records whose habit identity cannot be preserved.

## Export a read-only iPhone widget snapshot

The optional Scriptable companion uses a separate, deliberately small export. In **Settings → Data & Backup → Export Widget Snapshot**, tap the row and choose Scriptable in the iOS share sheet. This action creates a `habit-tracker.widget-snapshot` JSON file; it does not create or rotate a full restore point.

The widget file contains the current local date, timezone, the names and validated display colors of active Build habits due today or in the current week, their completion state, and aggregate progress. It excludes habit IDs, categories, notes, tasks, Break/Reduce details, raw activity history, goals, vault records and backup data. Habit names can still be personal information, so review the share destination and avoid placing the widget on a Lock Screen visible to others.

The Scriptable importer previews the file and asks for confirmation before replacing its local widget snapshot. The widget reads that local file only. It cannot write into Habit Tracker, it makes no network requests, and it does not sync automatically. Export and import a fresh snapshot after changing progress or schedules. iOS decides when widget timelines refresh; the requested next-day refresh is not a guaranteed execution time.

This file is a display snapshot, **not a backup** and cannot be imported into Habit Tracker. Keep using plain or encrypted JSON for recovery.


1. Open **Settings → Data & Backup → Restore Auto-Backup**. This opens **Backup Center**.
2. Review both restore points: **Latest snapshot** and **Previous snapshot**.
3. Check each snapshot's status:
   - **Verified** — the snapshot passed validation and can be selected for restore.
   - **Needs attention** — a snapshot is present but failed validation. Do not restore it.
   - **Not available** — no usable snapshot is available in that slot.
4. Only select a snapshot marked **Verified**. Review the displayed habit, completion-history, and note details before proceeding.
5. Read the overwrite confirmation carefully. Before replacing current data, the app creates a fresh safety snapshot. If that safety snapshot cannot be created, the restore is cancelled and current data is left in place.

Automatic snapshots are stored locally in the current browser profile. They are not uploaded, synced, or available automatically on another device. They are useful for recovery, but they are not a substitute for a separate exported JSON file.

## Know which export to use

| Format | Intended use | Full Habit Tracker restore? |
|---|---|---|
| JSON | Backup and restore of Habit Tracker data | **Yes** |
| Encrypted JSON | Password-protected Habit Tracker backup | **Yes**, with the correct password |
| CSV | Spreadsheets and data analysis | No |
| Calendar (.ics) | Importing habit events into a calendar app | No |
| Widget snapshot | Read-only display in the Scriptable iPhone widget | **No** |

The app cannot recover an encrypted export if you forget its password. Keep the password separately and securely; without it, the encrypted file cannot be restored.

## Before clearing browser data

Clearing browser or site data can erase habits, completion history, notes, and local automatic snapshots. Export a JSON backup and store it outside the browser profile before clearing data, uninstalling the browser, or moving to another device.

Do not share backup files as screenshots or attach real personal exports to bug reports. They may contain habit names, completion history, dates, and notes.
