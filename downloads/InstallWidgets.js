// Variables used by Scriptable.
/* global args, Alert, module, FileManager, Safari, Script */
// These must be at the very top of the file. Do not edit.
// icon-color: blue; icon-glyph: download;

/*
 * InstallWidgets — fetches the approved Daily Motivational Quotes scripts.
 * The download destinations and source URLs are deliberately hard-coded.
 * It never accepts an arbitrary URL from the page or query parameters.
 */

const INSTALL_FILES = [
  {
    filename: "QuoteWidget.js",
    project: "quotes",
    url: "https://raw.githubusercontent.com/ashutoshchopde/Iphone_Widgets/main/Daily_Motivational_Quotes/scripts/QuoteWidget.js",
    requiredMarkers: ["QuoteWidget — offline quote widget", "Script.setWidget(widget);"],
    maxLength: 50000
  },
  {
    filename: "ImportQuotes.js",
    project: "quotes",
    url: "https://raw.githubusercontent.com/ashutoshchopde/Iphone_Widgets/main/Daily_Motivational_Quotes/scripts/ImportQuotes.js",
    requiredMarkers: ["ImportQuotes — validated, offline-first quote import", "MAX_QUOTES = 5000", "await main();"],
    maxLength: 50000
  },
  {
    filename: "HabitTrackerWidget.js",
    project: "habit-tracker",
    url: "https://raw.githubusercontent.com/ashutoshchopde/Iphone_Widgets/main/Habit_Tracker/scripts/HabitTrackerWidget.js",
    requiredMarkers: ["HabitTrackerWidget — offline, read-only Scriptable widget", "Script.setWidget(widget);"],
    maxLength: 50000
  },
  {
    filename: "ImportHabitSnapshot.js",
    project: "habit-tracker",
    url: "https://raw.githubusercontent.com/ashutoshchopde/Iphone_Widgets/main/Habit_Tracker/scripts/ImportHabitSnapshot.js",
    requiredMarkers: ["ImportHabitSnapshot — schema-validated, offline-first importer", "habit-tracker.widget-snapshot", "await main();"],
    maxLength: 50000
  }
];

function selectTarget(target) {
  const selected = target || "all";
  if (selected === "all") return INSTALL_FILES.filter(file => file.project === "quotes");
  if (selected === "habit-tracker") return INSTALL_FILES.filter(file => file.project === "habit-tracker");
  if (["QuoteWidget.js", "ImportQuotes.js", "HabitTrackerWidget.js", "ImportHabitSnapshot.js"].includes(selected)) {
    return INSTALL_FILES.filter(file => file.filename === selected);
  }
  throw new Error("Unsupported install target. Use all, habit-tracker, or an individual approved script name.");
}

function validateHttpResponse(file, statusCode) {
  if (statusCode !== 200) {
    throw new Error(file.filename + " download returned HTTP " + statusCode + ".");
  }
}

function validateDownloadedSource(file, code, responseUrl) {
  if (typeof code !== "string" || code.length < 100 || code.length > file.maxLength) {
    throw new Error(file.filename + " download was empty or outside the allowed size.");
  }
  if (responseUrl !== file.url) {
    throw new Error(file.filename + " came from an unexpected redirect destination.");
  }
  if (code.indexOf("<!DOCTYPE html") !== -1 || code.indexOf("<html") !== -1) {
    throw new Error(file.filename + " response looks like a web page, not JavaScript.");
  }
  for (const marker of file.requiredMarkers) {
    if (code.indexOf(marker) === -1) {
      throw new Error(file.filename + " failed source validation.");
    }
  }
  return true;
}

function writeVerifiedFile(fileManager, file, code) {
  const directory = fileManager.documentsDirectory();
  const destination = fileManager.joinPath(directory, file.filename);
  const temporary = destination + ".installing";
  const hadOriginal = fileManager.fileExists(destination);
  const originalContent = hadOriginal ? fileManager.readString(destination) : null;
  const backup = hadOriginal
    ? fileManager.joinPath(directory, file.filename + ".backup-" + Date.now())
    : null;

  try {
    if (fileManager.fileExists(temporary)) fileManager.remove(temporary);
    fileManager.writeString(temporary, code);
    if (fileManager.readString(temporary) !== code) {
      throw new Error("Temporary-file verification failed for " + file.filename + ".");
    }

    if (hadOriginal) {
      fileManager.writeString(backup, originalContent);
      if (fileManager.readString(backup) !== originalContent) {
        throw new Error("Backup verification failed for " + file.filename + ".");
      }
    }

    try {
      fileManager.writeString(destination, fileManager.readString(temporary));
      if (fileManager.readString(destination) !== code) {
        throw new Error("Installed-file verification failed for " + file.filename + ".");
      }
    } catch (writeError) {
      try {
        if (hadOriginal) {
          fileManager.writeString(destination, originalContent);
          if (fileManager.readString(destination) !== originalContent) {
            throw new Error("Restored contents did not match the original.");
          }
        } else if (fileManager.fileExists(destination)) {
          fileManager.remove(destination);
        }
      } catch (rollbackError) {
        throw new Error(
          "Install failed and rollback failed for " + file.filename +
          ". Preserve backup " + backup + ". Install error: " + writeError.message +
          ". Rollback error: " + rollbackError.message
        );
      }
      throw new Error("Install failed; the previous script was restored. " + writeError.message);
    }

    fileManager.remove(temporary);
    return { filename: file.filename, backup: backup };
  } catch (error) {
    if (fileManager.fileExists(temporary)) fileManager.remove(temporary);
    throw error;
  }
}

async function main() {
  let files;
  try {
    files = selectTarget(args.queryParameters ? args.queryParameters.target : "all");
  } catch (error) {
    const invalid = new Alert();
    invalid.title = "Unsupported install request";
    invalid.message = error.message;
    invalid.addAction("OK");
    await invalid.presentAlert();
    return;
  }

  const existingManager = module.filename.indexOf("/Documents/iCloud~") !== -1
    ? FileManager.iCloud()
    : FileManager.local();

  const isHabitTracker = files.some(file => file.project === "habit-tracker");
  const projectTitle = isHabitTracker ? "Install Habit Tracker Widget" : "Install Daily Motivational Quotes";
  const scriptToOpen = isHabitTracker ? "HabitTrackerWidget" : "QuoteWidget";
  const existingNames = files.filter(file =>
    existingManager.fileExists(existingManager.joinPath(existingManager.documentsDirectory(), file.filename))
  ).map(file => file.filename);

  const confirm = new Alert();
  confirm.title = projectTitle;
  confirm.message =
    "Scriptable will download " + files.map(file => file.filename).join(" and ") +
    " from the project's public GitHub source and add them to its script folder.\n\n" +
    (existingNames.length
      ? "Existing scripts will be backed up before replacement: " + existingNames.join(", ") + ".\n\n"
      : "No existing scripts with these names were found.\n\n") +
    (isHabitTracker
      ? "The installer does not access or replace your Habit Tracker snapshot. Export and import that file separately. Review the source before proceeding."
      : "The installer does not access or replace your quotes.txt data. Review the source before proceeding.");
  confirm.addAction(existingNames.length ? "Install / Update" : "Download and Install");
  confirm.addCancelAction("Cancel");
  if (await confirm.presentAlert() !== 0) return;

  const downloaded = [];
  try {
    for (const file of files) {
      const request = new Request(file.url);
      request.timeoutInterval = 30;
      const code = await request.loadString();
      const response = request.response || {};
      validateHttpResponse(file, response.statusCode);
      validateDownloadedSource(file, code, response.url);
      downloaded.push({ file: file, code: code });
    }
  } catch (error) {
    const failed = new Alert();
    failed.title = "Download or validation failed";
    failed.message = error.message + "\n\nNo scripts have been installed.";
    failed.addAction("OK");
    await failed.presentAlert();
    return;
  }

  const installed = [];
  try {
    for (const item of downloaded) {
      installed.push(writeVerifiedFile(existingManager, item.file, item.code));
    }
  } catch (error) {
    const failed = new Alert();
    failed.title = "Installation failed";
    failed.message = error.message;
    failed.addAction("OK");
    await failed.presentAlert();
    return;
  }

  const finished = new Alert();
  finished.title = "Scripts installed";
  finished.message = installed.map(item =>
    item.filename + (item.backup ? "\nBackup: " + item.backup : "")
  ).join("\n\n") +
    (isHabitTracker
      ? "\n\nYour Habit Tracker snapshot was not changed. Import an export with ImportHabitSnapshot, then add HabitTrackerWidget."
      : "\n\nYour quote data was not changed. Add a Scriptable widget and choose QuoteWidget.");
  finished.addAction("Open " + scriptToOpen);
  finished.addAction("Done");
  if (await finished.presentAlert() === 0) {
    await Safari.open("scriptable:///open/" + scriptToOpen);
  }
}

main().catch(error => {
  const failed = new Alert();
  failed.title = "Installation failed";
  failed.message = error && error.message ? error.message : String(error);
  failed.addAction("OK");
  return failed.presentAlert();
}).finally(() => Script.complete());
