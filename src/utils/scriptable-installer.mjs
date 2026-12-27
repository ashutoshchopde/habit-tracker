'use strict';

export const SCRIPTABLE_SETUP_ASSET = './downloads/InstallWidgets.scriptable';
export const SCRIPTABLE_SETUP_FILENAME = 'InstallWidgets.scriptable';

export function downloadScriptableSetup(documentRef) {
  if (!documentRef || typeof documentRef.createElement !== 'function' ||
      !documentRef.body || typeof documentRef.body.appendChild !== 'function') {
    throw new TypeError('Scriptable setup download requires a document body');
  }

  const link = documentRef.createElement('a');
  if (!link || typeof link.click !== 'function') {
    throw new TypeError('Scriptable setup download requires an anchor element');
  }

  link.href = SCRIPTABLE_SETUP_ASSET;
  link.download = SCRIPTABLE_SETUP_FILENAME;
  link.rel = 'noopener';
  link.hidden = true;
  documentRef.body.appendChild(link);

  try {
    link.click();
    return true;
  } finally {
    if (typeof link.remove === 'function') {
      link.remove();
    } else if (link.parentNode && typeof link.parentNode.removeChild === 'function') {
      link.parentNode.removeChild(link);
    }
  }
}
