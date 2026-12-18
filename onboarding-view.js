(function attachHabitOnboarding(root){
'use strict';

const INSTALL_STATES = new Set(['installed','ios-guide','chromium-ready','unsupported']);

function render(container,context){
  if(!container || typeof container.appendChild !== 'function'){
    throw new TypeError('Onboarding view requires a root element');
  }
  if(!context || typeof context !== 'object'){
    throw new TypeError('Onboarding view requires an application context');
  }
  const {
    el,
    installState='unsupported',
    installShareSvg,
    onTrySampleData,
    onStartEmpty,
    onShowIOSInstallGuide,
    onInstall
  } = context;
  if(typeof el !== 'function'){
    throw new TypeError('Onboarding view requires an element factory');
  }
  if(typeof onTrySampleData !== 'function'){
    throw new TypeError('Onboarding view requires a sample-data callback');
  }
  if(typeof onStartEmpty !== 'function'){
    throw new TypeError('Onboarding view requires an empty-tracker callback');
  }
  if(!INSTALL_STATES.has(installState)){
    throw new TypeError('Onboarding view received an invalid install state');
  }

  const screen = el('section',{
    class:'first-run-screen',
    'data-first-run':'true',
    'aria-labelledby':'first-run-promise'
  });
  const hero = el('div',{class:'first-run-hero'},
    el('div',{class:'first-run-eyebrow'},'HABIT TRACKER'),
    el('h2',{id:'first-run-promise'},'Habit SLOs: miss a day, stay within budget'),
    el('p',{},'Build a few meaningful habits, see your progress, and recover without turning one missed day into a lost streak.')
  );
  const actions = el('div',{class:'first-run-actions'});
  const sampleButton = el('button',{
    class:'first-run-primary',
    type:'button'
  },'Try with sample data');
  sampleButton.addEventListener('click',onTrySampleData);
  const emptyButton = el('button',{
    class:'first-run-secondary',
    type:'button'
  },'Start with an empty tracker');
  emptyButton.addEventListener('click',onStartEmpty);
  actions.append(sampleButton,emptyButton);
  screen.append(hero,actions);

  let installCard = null;
  let installGuideButton = null;
  let installButton = null;
  if(installState === 'ios-guide'){
    if(typeof installShareSvg !== 'function' ||
        typeof onShowIOSInstallGuide !== 'function'){
      throw new TypeError('Onboarding view requires iOS install dependencies');
    }
    installCard = el('section',{
      class:'first-run-install',
      'aria-label':'Install on iPhone'
    },
      el('div',{class:'first-run-share-icon','aria-hidden':'true'},installShareSvg()),
      el('div',{class:'first-run-install-copy'},
        el('h3',{},'Add to Home Screen'),
        el('p',{},'Share, then Add to Home Screen in Safari for an app-like experience.')
      )
    );
    installGuideButton = el('button',{
      class:'first-run-install-button',
      type:'button'
    },'Show iPhone install steps');
    installGuideButton.addEventListener('click',onShowIOSInstallGuide);
    installCard.append(installGuideButton);
    screen.append(installCard);
  } else if(installState === 'chromium-ready'){
    if(typeof onInstall !== 'function'){
      throw new TypeError('Onboarding view requires an install callback');
    }
    installButton = el('button',{
      class:'first-run-install-button',
      type:'button'
    },'Install Habit Tracker');
    installButton.addEventListener('click',onInstall);
    screen.append(installButton);
  }

  container.append(screen);
  return Object.freeze({
    screen,
    sampleButton,
    emptyButton,
    installCard,
    installGuideButton,
    installButton
  });
}

root.HabitOnboardingView = Object.freeze({render});
})(typeof window === 'undefined' ? globalThis : window);
