(function(global){
  'use strict';

  const INTENT_EVENTS = Object.freeze([
    'wheel','touchstart','touchmove','touchend','touchcancel','keydown'
  ]);

  function create(dependencies = {}){
    const window = dependencies.window || global;
    if (!window || typeof window !== 'object'){
      throw new TypeError('View scroll lifecycle requires a window');
    }
    const IntersectionObserver = dependencies.IntersectionObserver || window.IntersectionObserver;
    const MutationObserver = dependencies.MutationObserver || window.MutationObserver;
    let activeCleanup = null;

    function dispose(){
      if (!activeCleanup) return false;
      const cleanup = activeCleanup;
      cleanup();
      return true;
    }

    function start(options = {}){
      dispose();
      const {
        scrollRoot,heading,sentinel,onScroll,updateScrollEdgeIndicators
      } = options;
      if (!scrollRoot || typeof scrollRoot.addEventListener !== 'function' ||
          !heading || typeof heading.getBoundingClientRect !== 'function' ||
          !sentinel || typeof onScroll !== 'function' ||
          typeof updateScrollEdgeIndicators !== 'function'){
        throw new TypeError('View scroll lifecycle requires a scroll root, heading, sentinel and callbacks');
      }

      let active = true;
      let userScrollDirection = 0;
      let touchStartY = null;
      let animationFrame = null;
      let titleObserver = null;
      let edgeObserver = null;

      const onWheel = event => {
        if (Math.abs(event.deltaY) > 3) userScrollDirection = Math.sign(event.deltaY);
      };
      const onTouchStart = event => {
        touchStartY = event.touches && event.touches.length ? event.touches[0].clientY : null;
      };
      const onTouchMove = event => {
        if (touchStartY === null || !event.touches || !event.touches.length) return;
        const nextY = event.touches[0].clientY;
        const fingerDelta = touchStartY - nextY;
        if (Math.abs(fingerDelta) > 3) userScrollDirection = Math.sign(fingerDelta);
        touchStartY = nextY;
      };
      const onTouchEnd = () => { touchStartY = null; };
      const onKeyDown = event => {
        if (['ArrowDown','PageDown',' '].includes(event.key)) userScrollDirection = 1;
        else if (['ArrowUp','PageUp'].includes(event.key)) userScrollDirection = -1;
      };
      const refreshTitle = () => {
        if (!active) return;
        const direction = userScrollDirection;
        userScrollDirection = 0;
        onScroll(direction);
      };

      scrollRoot.addEventListener('scroll',refreshTitle,{passive:true});
      scrollRoot.addEventListener('wheel',onWheel,{passive:true});
      scrollRoot.addEventListener('touchstart',onTouchStart,{passive:true});
      scrollRoot.addEventListener('touchmove',onTouchMove,{passive:true});
      scrollRoot.addEventListener('touchend',onTouchEnd,{passive:true});
      scrollRoot.addEventListener('touchcancel',onTouchEnd,{passive:true});
      scrollRoot.addEventListener('keydown',onKeyDown);

      if (typeof MutationObserver === 'function'){
        edgeObserver = new MutationObserver(() => {
          if (active) updateScrollEdgeIndicators(scrollRoot);
        });
        edgeObserver.observe(scrollRoot,{
          childList:true,subtree:true,attributes:true,attributeFilter:['hidden']
        });
      }
      if (typeof IntersectionObserver === 'function'){
        titleObserver = new IntersectionObserver(refreshTitle,{
          root:scrollRoot,rootMargin:'0px',threshold:0
        });
        titleObserver.observe(sentinel);
      }

      updateScrollEdgeIndicators(scrollRoot);
      const requestFrame = typeof window.requestAnimationFrame === 'function'
        ? window.requestAnimationFrame.bind(window)
        : callback => { callback(); return null; };
      animationFrame = requestFrame(refreshTitle);

      const cleanup = () => {
        if (!active) return;
        active = false;
        scrollRoot.removeEventListener('scroll',refreshTitle);
        for (const eventName of INTENT_EVENTS){
          const handler = eventName === 'wheel' ? onWheel :
            eventName === 'touchstart' ? onTouchStart :
            eventName === 'touchmove' ? onTouchMove :
            eventName === 'keydown' ? onKeyDown : onTouchEnd;
          scrollRoot.removeEventListener(eventName,handler);
        }
        if (titleObserver) titleObserver.disconnect();
        if (edgeObserver) edgeObserver.disconnect();
        if (animationFrame !== null && typeof window.cancelAnimationFrame === 'function'){
          window.cancelAnimationFrame(animationFrame);
        }
        titleObserver = null;
        edgeObserver = null;
        animationFrame = null;
        touchStartY = null;
        userScrollDirection = 0;
        if (activeCleanup === cleanup) activeCleanup = null;
      };
      activeCleanup = cleanup;
      return cleanup;
    }

    return Object.freeze({ start, dispose });
  }

  global.ViewScrollLifecycle = Object.freeze({ create });
})(typeof window !== 'undefined' ? window : globalThis);
