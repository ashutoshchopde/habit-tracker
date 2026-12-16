# Practice exporting and restoring a backup

Use a fresh browser profile for this exercise. Work with an invented habit such as **Practice backup**. Do not clear your usual profile or share an export: it can contain habit names, completion history, and notes.

1. In **Today**, add **Practice backup** and mark it complete. In **Settings → Data & Backup**, choose **Export JSON**. For this synthetic test, choose **Cancel** at **Encrypt this backup with a password?**, then save the JSON locally from the download or share sheet.
2. In the same practice profile, add an uncompleted habit named **After export**. It should not be in the exported file.
3. Open **Settings → Data & Backup → Import** and choose the exported JSON. At **Replace all current data with the imported file?**, cancel. Return to **Today** and confirm **After export** is still there.
4. Import the same file again and accept the replacement prompt. Look for **Restore complete**. In **Today**, verify **After export** is gone and **Practice backup** is still marked complete under **Done today**. Reload the app to confirm the restored data persists.

## Save or restore a real backup

- **Encrypted JSON:** In **Settings → Data & Backup → Export JSON**, accept the encryption prompt, enter a password, and save the file. To restore it, choose **Import**, select that JSON file, enter the same password, and confirm replacement. Keep the password somewhere safe. The app cannot recover it or unlock an encrypted file without it.
- **JSON imports replace existing data:** Export a fresh copy first if you may want to keep the current version. Import does not merge habits.
- **Automatic backups:** **Restore Auto-Backup** uses a recent snapshot from this browser rather than a downloaded file. Read the overwrite prompt before accepting. A local snapshot is not a substitute for a separate JSON export.
- **CSV and calendar exports:** CSV is for spreadsheets, and the `.ics` export is for calendar apps. Neither restores your Habit Tracker data. Use a Habit Tracker JSON backup.
- **Before clearing data:** Save a JSON backup outside the browser. Clearing browser or site data can erase both your habits and the local automatic snapshots.
