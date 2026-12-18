(function(global) {
  'use strict';

  function create(dependencies = {}) {
    const document = dependencies.document || global.document;
    const window = dependencies.window || global;
    if (!document || typeof document.getElementById !== 'function' ||
        !window || typeof window !== 'object') {
      throw new TypeError('Modal lifecycle requires a document and window');
    }

    let focusRestoreTarget = null;
    let viewportCleanup = null;

    function captureFocusRestore(target) {
      focusRestoreTarget = arguments.length
        ? target || null
        : document.activeElement || null;
    }

    function restoreFocus() {
      const target = focusRestoreTarget;
      focusRestoreTarget = null;
      if (!target || target.isConnected !== true || typeof target.focus !== 'function') {
        return false;
      }
      target.focus();
      return true;
    }

    function startViewportTracking() {
      if (viewportCleanup) return viewportCleanup;
      const modal = document.getElementById('modal');
      const root = document.documentElement;
      if (!modal || !root || !root.style) return () => {};

      const viewport = window.visualViewport || null;
      let active = true;
      const sync = () => {
        if (!active || !viewport) return;
        root.style.setProperty('--vv-height', viewport.height + 'px');
        root.style.setProperty('--vv-offset-top', viewport.offsetTop + 'px');
      };
      const onFocusIn = event => {
        const activeElement = event.target;
        if (!modal.contains(activeElement) ||
            typeof activeElement.scrollIntoView !== 'function') return;
        const schedule = typeof window.requestAnimationFrame === 'function'
          ? window.requestAnimationFrame.bind(window)
          : callback => callback();
        schedule(() => {
          if (active && !modal.classList.contains('hidden') &&
              activeElement.isConnected === true &&
              typeof activeElement.scrollIntoView === 'function') {
            activeElement.scrollIntoView({ block:'nearest' });
          }
        });
      };

      if (viewport){
        sync();
        viewport.addEventListener('resize', sync);
        viewport.addEventListener('scroll', sync);
      }
      modal.addEventListener('focusin', onFocusIn);

      const cleanup = () => {
        if (!active) return;
        active = false;
        if (viewport){
          viewport.removeEventListener('resize', sync);
          viewport.removeEventListener('scroll', sync);
        }
        modal.removeEventListener('focusin', onFocusIn);
        root.style.removeProperty('--vv-height');
        root.style.removeProperty('--vv-offset-top');
        if (viewportCleanup === cleanup) viewportCleanup = null;
      };
      viewportCleanup = cleanup;
      return cleanup;
    }

    function stopViewportTracking() {
      if (!viewportCleanup) return false;
      const cleanup = viewportCleanup;
      cleanup();
      return true;
    }

    return Object.freeze({
      captureFocusRestore,
      restoreFocus,
      startViewportTracking,
      stopViewportTracking
    });
  }

  global.ModalLifecycle = Object.freeze({ create });
})(typeof window !== 'undefined' ? window : globalThis);
