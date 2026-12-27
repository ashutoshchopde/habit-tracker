// Variables used by Scriptable.
/* global args, Alert, module, FileManager, Safari, Script */
// These must be at the very top of the file. Do not edit.
// icon-color: blue; icon-glyph: download;

/*
 * InstallWidgets — installs only the Habit Tracker Scriptable widget.
 * The download destinations are hard-coded and limited to the approved
 * Habit Tracker scripts in the companion Iphone_Widgets repository.
 */

const INSTALL_FILES = [
  {
    filename: "HabitTrackerWidget.js",
    url: "https://raw.githubusercontent.com/ashutoshchopde/Iphone_Widgets/main/Habit_Tracker/scripts/HabitTrackerWidget.js",
    requiredMarkers: ["HabitTrackerWidget — offline, read-only Scriptable widget", "Script.setWidget(widget);"],
    maxLength: 50000
  },
  {
    filename: "ImportHabitSnapshot.js",
    url: "https://raw.githubusercontent.com/ashutoshchopde/Iphone_Widgets/main/Habit_Tracker/scripts/ImportHabitSnapshot.js",
    requiredMarkers: ["ImportHabitSnapshot — schema-validated, offline-first importer", "habit-tracker.widget-snapshot", "await main();"],
    maxLength: 50000
  }
];

function selectTarget(target) {
  const selected = target || "habit-tracker";
  if (selected === "habit-tracker") return INSTALL_FILES;
  if (["HabitTrackerWidget.js", "ImportHabitSnapshot.js"].includes(selected)) {
    return INSTALL_FILES.filter(file => file.filename === selected);
  }
  throw new Error("Unsupported install target. Use habit-tracker or an individual Habit Tracker script name.");
}

function usesICloudScriptDirectory(filename) {
  // Scriptable iCloud script paths contain /iCloud~<bundle-id>/Documents/.
  return typeof filename === "string" && /(?:^|\/)iCloud~[^/]+\/Documents\//.test(filename);
}

function scriptDirectoryFromFilename(filename) {
  if (typeof filename !== "string" || filename.charAt(0) !== "/" ||
      !filename.endsWith("/InstallWidgets.js")) {
    throw new Error("Cannot determine the Scriptable scripts folder from this installer location.");
  }
  const separator = filename.lastIndexOf("/");
  if (separator <= 0) {
    throw new Error("The Scriptable installer does not have a valid scripts folder.");
  }
  return filename.slice(0, separator);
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

function writeVerifiedFile(fileManager, file, code, directory) {
  if (typeof directory !== "string" || directory.charAt(0) !== "/") {
    throw new Error("A verified Scriptable scripts folder is required.");
  }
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
    files = selectTarget(args.queryParameters ? args.queryParameters.target : "habit-tracker");
  } catch (error) {
    const invalid = new Alert();
    invalid.title = "Unsupported install request";
    invalid.message = error.message;
    invalid.addAction("OK");
    await invalid.presentAlert();
    return;
  }

  const existingManager = usesICloudScriptDirectory(module.filename)
    ? FileManager.iCloud()
    : FileManager.local();
  let scriptsDirectory;
  try {
    // The installer itself is already inside Scriptable's registered scripts
    // directory (including the private app-group directory when iCloud is off).
    // Write beside that script; FileManager.local().documentsDirectory() is a
    // different, user-files directory on some Scriptable/iOS configurations.
    scriptsDirectory = scriptDirectoryFromFilename(module.filename);
    if (!existingManager.fileExists(module.filename)) {
      throw new Error("The running installer could not be found in its Scriptable scripts folder.");
    }
  } catch (error) {
    const failed = new Alert();
    failed.title = "Cannot locate Scriptable scripts";
    failed.message = error.message;
    failed.addAction("OK");
    await failed.presentAlert();
    return;
  }

  const projectTitle = "Install Habit Tracker Widget";
  const scriptToRun = "HabitTrackerWidget";
  const existingNames = files.filter(file =>
    existingManager.fileExists(existingManager.joinPath(scriptsDirectory, file.filename))
  ).map(file => file.filename);

  const confirm = new Alert();
  confirm.title = projectTitle;
  confirm.message =
    "Scriptable will download " + files.map(file => file.filename).join(" and ") +
    " from the project's public GitHub source and add them to its script folder.\n\n" +
    (existingNames.length
      ? "Existing scripts will be backed up before replacement: " + existingNames.join(", ") + ".\n\n"
      : "No existing scripts with these names were found.\n\n") +
    "The installer does not access or replace your Habit Tracker snapshot. Export and import that file separately. Review the source before proceeding.";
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
      installed.push(writeVerifiedFile(existingManager, item.file, item.code, scriptsDirectory));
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
  const visibleFiles = existingManager.listContents(scriptsDirectory);
  const missingFiles = installed.filter(item => !visibleFiles.includes(item.filename));
  if (missingFiles.length) {
    const failed = new Alert();
    failed.title = "Scriptable registration check failed";
    failed.message = "The files were written but are not visible in the running Scriptable scripts folder: " +
      missingFiles.map(item => item.filename).join(", ") +
      ". No preview was launched. Installer folder: " + scriptsDirectory;
    failed.addAction("OK");
    await failed.presentAlert();
    return;
  }

  finished.message = installed.map(item =>
    item.filename + (item.backup ? "\nBackup: " + item.backup : "")
  ).join("\n\n") +
    "\n\nVerified in Scriptable's active scripts folder. Your Habit Tracker snapshot was not changed. Import an export with ImportHabitSnapshot.js. To add the widget to your Home Screen, add a Scriptable widget and choose HabitTrackerWidget.";
  finished.addAction("Preview Habit Tracker widget");
  finished.addAction("Done");
  if (await finished.presentAlert() === 0) {
    await Safari.open("scriptable:///run/" + encodeURIComponent(scriptToRun));
  }
}

main().catch(error => {
  const failed = new Alert();
  failed.title = "Installation failed";
  failed.message = error && error.message ? error.message : String(error);
  failed.addAction("OK");
  return failed.presentAlert();
}).finally(() => Script.complete());
