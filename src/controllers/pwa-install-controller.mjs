export function createPwaInstallController(options = {}){
  const windowRef = options.window || globalThis;
  const navigatorRef = options.navigator || (windowRef && windowRef.navigator);
  if (!windowRef || typeof windowRef.addEventListener !== 'function'){
    throw new TypeError('PWA install controller requires a window event target');
  }
  if (!navigatorRef) throw new TypeError('PWA install controller requires navigator');

  const onChange = typeof options.onChange === 'function' ? options.onChange : () => {};
  let deferredPrompt = null;
  let started = false;
  let prompting = false;
  let promptGeneration = 0;

  function isStandaloneMode(){
    try {
      return Boolean(windowRef.matchMedia &&
        windowRef.matchMedia('(display-mode: standalone)').matches) ||
        navigatorRef.standalone === true;
    } catch (_) {
      return navigatorRef.standalone === true;
    }
  }

  function isIOS(){
    const userAgent = String(navigatorRef.userAgent || '');
    if (/iPad|iPhone|iPod/.test(userAgent)) return true;
    return navigatorRef.maxTouchPoints > 1 && /Macintosh/.test(userAgent);
  }

  function getState(){
    if (isStandaloneMode()) return 'installed';
    if (deferredPrompt && !prompting) return 'chromium-ready';
    if (isIOS()) return 'ios-guide';
    return 'unsupported';
  }

  function notifyChange(){
    onChange(getState());
  }

  function handleBeforeInstallPrompt(event){
    if (!event || typeof event.preventDefault !== 'function' ||
        typeof event.prompt !== 'function' || !event.userChoice){
      return;
    }
    event.preventDefault();
    deferredPrompt = event;
    notifyChange();
  }

  function handleAppInstalled(){
    deferredPrompt = null;
    notifyChange();
  }

  function start(){
    if (started) return false;
    windowRef.addEventListener('beforeinstallprompt', handleBeforeInstallPrompt);
    windowRef.addEventListener('appinstalled', handleAppInstalled);
    started = true;
    return true;
  }

  function stop(){
    if (!started) return false;
    windowRef.removeEventListener('beforeinstallprompt', handleBeforeInstallPrompt);
    windowRef.removeEventListener('appinstalled', handleAppInstalled);
    started = false;
    deferredPrompt = null;
    promptGeneration++;
    prompting = false;
    notifyChange();
    return true;
  }

  async function prompt(){
    if (prompting || !deferredPrompt) return null;
    const event = deferredPrompt;
    const generation=++promptGeneration;
    // Consume the one-shot browser event before awaiting user input so rapid
    // repeat activation cannot invoke the prompt more than once.
    deferredPrompt = null;
    prompting = true;
    notifyChange();
    try {
      await event.prompt();
      const choice = await event.userChoice;
      return choice && choice.outcome === 'accepted' ? 'accepted' : 'dismissed';
    } catch (_) {
      return 'failed';
    } finally {
      if(generation===promptGeneration){
        prompting = false;
        if(started) notifyChange();
      }
    }
  }

  return Object.freeze({ start, stop, getState, isStandaloneMode, isIOS, prompt });
}
