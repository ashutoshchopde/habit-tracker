# Track your first habit

This walkthrough takes you from opening Habit Tracker to creating a habit, completing it, and reviewing your progress. You do not need an account, subscription, or installation.

## Create and complete a habit

1. [Open Habit Tracker](https://ashutoshchopde.github.io/habit-tracker/) on a phone or desktop. The app opens on **Today**.
2. Select **Add habit**. In the habit form, enter a name such as **Read 10 pages**.
3. Choose a **Schedule** (for example, **Daily**) and a **Time of day**:
   - **Morning (AM)**
   - **Afternoon (PM)**
   - **Evening**
   - **Any time**
   
   Choose the schedule and time grouping that fit your routine, then select **Save**.
4. On **Today**, select the completion control next to the habit. The daily progress ring updates and the habit moves into **Done today**. Expand that section to find a completed habit or undo its completion.

![Today view on desktop](screenshots/today-desktop.png)

![Today view in the simulated iPhone PWA](screenshots/today-iphone-pwa.png)

## Review your progress

5. Open **Stats**. You can review the activity heatmaps, category totals, per-habit performance, and the weekly habit review. One completed habit is enough to try the basic flow; sample history makes the longer-term views easier to explore.
6. To add demonstration history, open **Settings → Data & Backup → Load sample data**. This adds synthetic demo habits and history to the current browser profile. Use a separate or fresh browser profile so that sample data does not mix with personal habits.

The committed Stats screenshots below are genuine captures from the app using synthetic data. They illustrate the activity-heatmap view; the current Stats screen also includes the additional yearly, category, and weekly-review sections described above.

![Stats activity heatmap on desktop](screenshots/stats-desktop.png)

![Stats activity heatmap in the simulated iPhone PWA](screenshots/stats-iphone-pwa.png)

## Back up your habits

7. When you want to keep a copy of your data, open **Settings → Data & Backup → Export JSON** and choose **Save JSON**. Keep the downloaded file somewhere outside the browser profile. To restore it later, use **Settings → Data & Backup → Import**.

**Important:** importing a JSON backup replaces the current app data; it does not merge habits. Export a fresh copy before importing anything you may want to keep. Clearing browser or site data can erase your habits, completion history, notes, and on-device automatic snapshots.

## iPhone and desktop notes

- On iPhone, open the live app in Safari. You can use it directly in the browser or choose **Share → Add to Home Screen** to install it.
- On desktop, use the live app in a modern browser. No installation is required.
- The iPhone screenshots in this repository are viewport-sized captures made with Playwright's iPhone device profile in Chromium. They are simulated PWA screenshots, not photographs or captures from physical iPhone hardware or iOS Safari.

Your habit data is stored in the browser's IndexedDB database on the device and browser profile where you use the app. A namespaced localStorage compatibility fallback is used only if IndexedDB cannot be initialized. Habit Tracker does not create an account or sync your records to a cloud service.
