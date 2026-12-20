import { applyPalette } from './palette.js';

let currentTab = 'stat';
let savedTab = currentTab;
let tabRequest = 0;
let subMenuRequest = 0;
let profileRequest = 0;
let clockTimer;
const pages = new Map();
let subMenuskeyDownListener;
let itemListskeyDownListener;
let settingsKeyListener;
let mapKeyListener;

const profilesList = ["guest", "david", "marie"];
let isLocalFile = false;
let isMusicPlaying = false;
let isMusicRunning = false;
let isRadioSynchronized = false;
let displayName = '';

let hueValue = 120;
let satValue = 100;
let lightValue = 60;

let birthday = new Date();
let songList = [];
let currentSongIndex = 0;

let cachedLevel = 1;
let cachedLevelProgress = 0;

let glitchWeights = {
  'glitch-scanline': 10,
  'glitch-flicker': 10,
  'glitch-slice': 8,
  'glitch-noise': 5,
  'glitch-jitter': 3,
};

let autoGlitchWeights = {
  'glitch-scanline': 2,
  'glitch-flicker': 2,
  'glitch-slice': 1,
  'glitch-noise': 0,
  'glitch-jitter': 0,
};

export function getGlitchWeights() {
  return Object.assign({}, glitchWeights);
}

export function setGlitchWeights(newWeights) {
  Object.keys(glitchWeights).forEach(k => {
    if (newWeights && Object.prototype.hasOwnProperty.call(newWeights, k)) {
      const v = Number(newWeights[k]);
      glitchWeights[k] = isFinite(v) && v >= 0 ? v : glitchWeights[k];
    }
  });
}

function pickWeightedEffect() {
  return pickWeightedEffectFrom(glitchWeights);
}

function pickWeightedEffectFrom(weightsMap) {
  const entries = Object.entries(weightsMap || {}).filter(([, w]) => Number(w) > 0);
  if (entries.length === 0) return null;
  const total = entries.reduce((s, [, w]) => s + Number(w), 0);
  let r = Math.random() * total;
  for (const [effect, weight] of entries) {
    if (r < weight) return effect;
    r -= weight;
  }
  return entries[entries.length - 1][0];
}

export function getAutoGlitchWeights() {
  return Object.assign({}, autoGlitchWeights);
}

export function setAutoGlitchWeights(newWeights) {
  Object.keys(autoGlitchWeights).forEach(k => {
    if (newWeights && Object.prototype.hasOwnProperty.call(newWeights, k)) {
      const v = Number(newWeights[k]);
      autoGlitchWeights[k] = isFinite(v) && v >= 0 ? v : autoGlitchWeights[k];
    }
  });
}

export function setSubMenusKeyDownListener(newListener) {
  if (subMenuskeyDownListener) {
    document.removeEventListener('keydown', subMenuskeyDownListener);
  }
  subMenuskeyDownListener = newListener;
  document.addEventListener('keydown', subMenuskeyDownListener);
}

export function setItemListsKeyDownListener(newListener) {
  if (itemListskeyDownListener) {
    document.removeEventListener('keydown', itemListskeyDownListener);
  }
  itemListskeyDownListener = newListener;
  document.addEventListener('keydown', itemListskeyDownListener);
}

document.addEventListener('DOMContentLoaded', async () => {
  try {
    const platform = (window.electron && window.electron.getPlatform && window.electron.getPlatform()) || navigator.platform || '';
    // On Windows we want 'unset' (for dev), on other platforms use 'none' for production (e.g., RPi)
    const cursorVal = (platform === 'win32' || platform.indexOf('Win') === 0) ? 'unset' : 'none';
    document.documentElement.style.setProperty('--cursor', cursorVal);
  } catch (e) {
    // ignore if platform detection fails
  }
  const menuItems = document.querySelectorAll('#menu .nav-item');
  
  menuItems.forEach(item => {
    item.addEventListener('click', () => {
      setActiveTab(item.dataset.tab);
    });
  });
  
  try {
    const vaultBoy = new Image();
    vaultBoy.src = 'images/vaultBoy.gif';
    await Promise.all([
      injectIconSprite(),
      import('./itemLists.js').then(module => module.fetchItemsData()).then(initializeProfile),
      document.fonts.load('17px Roboto'),
      document.fonts.load('700 17px Roboto'),
      vaultBoy.decode().catch(() => {}),
    ]);
    await setActiveTab(currentTab, false);
    await document.querySelector('#interface .status-vault-boy')?.decode().catch(() => {});
  } catch (error) {
    console.error('Error loading the Pip-Boy interface:', error);
  }
  document.documentElement.classList.remove('initializing');
  await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
  window.electron.signalInterfaceReady();
  
  getSongs().then(() => {
    playMusic();
    void initializeRadioSync();
  });

  try { if (autoGlitchConfig && autoGlitchConfig.enabled) scheduleNextAutoGlitch(); } catch (e) { /* ignore if scheduler not available yet */ }
});

async function injectIconSprite(path = 'images/icons-sprite.svg'){
  try {
    if (window.__iconSpriteInjected) return true;
    let svgText = null;
    try {
      const resp = await fetch(path);
      if (resp.ok) svgText = await resp.text();
      else throw new Error('sprite fetch failed: ' + resp.status);
    } catch (fetchErr) {
      if (window.electron && typeof window.electron.readFile === 'function') {
        try {
          svgText = await window.electron.readFile(path);
        } catch (rfErr) {
          throw rfErr;
        }
      } else {
        throw fetchErr;
      }
    }
    const div = document.createElement('div');
    div.style.display = 'none';
    div.innerHTML = svgText;
    if (document.body && document.body.firstChild) document.body.insertBefore(div, document.body.firstChild);
    else if (document.body) document.body.appendChild(div);
    else document.addEventListener('DOMContentLoaded', () => { document.body.insertBefore(div, document.body.firstChild); });
    window.__iconSpriteInjected = true;
    console.log('Icon sprite injected');
    return true;
  } catch (e) {
    console.warn('Could not inject icon sprite:', e);
    return false;
  }
}

function addLeadingZero(num) {
  return num < 10 ? `0${num}` : num;
}

async function initializeProfile() {
  try {
    isLocalFile = await setProfile('Local');
    if (isLocalFile) return;
  } catch (error) {
    console.warn('Error reading local profile, loading Demo.', error);
  }
  await setProfile('Demo');
}

async function setProfile(chosenName, isCurrent = () => true) {
  let profile;
  if (chosenName === 'Local') {
    const data = await window.electron.readFile(window.electron.getLocalProfilePath());
    if (!data) return false;
    profile = JSON.parse(data);
  } else {
    const file = chosenName === 'Demo' ? 'guest' : chosenName;
    const response = await fetch(`profiles/${file}.json`);
    if (!response.ok) throw new Error(`Failed to load profile ${file}: ${response.status}`);
    profile = await response.json();
  }

  const { config } = profile;
  if (!config || typeof config !== 'object') throw new Error('Missing profile configuration');
  const { setProfileItems } = await import('./itemLists.js');
  if (!isCurrent()) return false;

  displayName = config.displayName ?? '';
  if (chosenName === 'Demo') displayName = 'DEMO MODE';
  if (chosenName === 'guest') displayName = '\u00a0';
  hueValue = config.hue;
  satValue = config.sat;
  lightValue = config.light;
  birthday = new Date(config.birthday);
  setProfileItems(profile);
  updateLevelUI();
  applyPalette(hueValue, satValue, lightValue);
  return true;
}

async function selectProfile(chosenName, label) {
  const request = ++profileRequest;
  const settingsTab = tabRequest;
  const isCurrent = () => request === profileRequest && settingsTab === tabRequest;
  const errorMessage = document.getElementById('profile-error');
  errorMessage.hidden = true;
  try {
    const applied = await setProfile(chosenName, isCurrent);
    if (!isCurrent()) return;
    if (!applied) throw new Error('Profile file missing');
    await setActiveTab(savedTab);
  } catch (error) {
    if (!isCurrent()) return;
    console.warn(`Failed to apply profile ${chosenName}`, error);
    errorMessage.textContent = `Unable to load the ${label} profile.`;
    errorMessage.hidden = false;
  }
}

function updateLevelUI() {
  const { level, levelProgress } = calculateLevelAndProgress(birthday);
  if (document.getElementById("currentLevel")) document.getElementById("currentLevel").innerHTML = "LEVEL " + level + '<span class="loading-bar" id="level-bar"><span id="levels"></span></span>';
  if (document.getElementById("levels")) {
    document.getElementById("levels").setAttribute('style', 'width: ' + levelProgress + '%');
  }
}

export function calculateLevelAndProgress(birthdayStr) {
  try {
    if (!birthdayStr) return { level: 1, levelProgress: 0 };
    const today = new Date();
    const birthdate = new Date(birthdayStr);
    let level = today.getFullYear() - birthdate.getFullYear();
    let birthDayThisYear = new Date(`${today.getFullYear()}-${birthdate.getMonth() + 1}-${birthdate.getDate()}`);
    if (today > birthDayThisYear) {
      birthDayThisYear.setFullYear(today.getFullYear() + 1);
    } else {
      level--;
    }
    let totalDaysLeft = Math.round(Math.abs(birthDayThisYear.getTime() - today.getTime()) / 86400000);
    const levelProgress = 100 * (1 - (totalDaysLeft / 365));
    const out = { level: Math.max(1, level), levelProgress };
    try { cachedLevel = out.level; cachedLevelProgress = out.levelProgress; } catch(e){}
    return out;
  } catch (e) {
    return { level: 1, levelProgress: 0 };
  }
}

export function getCachedLevel() { return cachedLevel; }
export function getCachedLevelProgress() { return cachedLevelProgress; }

function setActiveTab(tab, playGlitch = true) {
  const request = ++tabRequest;
  ++subMenuRequest;
  if (document.body.classList.contains('glitch-active')) stopGlitch();
  if (tab === 'settings' && currentTab !== 'settings') savedTab = currentTab;
  currentTab = tab;
  if (subMenuskeyDownListener) {
    document.removeEventListener('keydown', subMenuskeyDownListener);
    subMenuskeyDownListener = null;
  }
  if (itemListskeyDownListener) {
    document.removeEventListener('keydown', itemListskeyDownListener);
    itemListskeyDownListener = null;
  }

  if (settingsKeyListener) {
    document.removeEventListener('keydown', settingsKeyListener);
    settingsKeyListener = null;
  }

  if (mapKeyListener) {
    document.removeEventListener('keydown', mapKeyListener);
    mapKeyListener = null;
  }

  const menuItems = document.querySelectorAll('#menu .nav-item');
  menuItems.forEach(item => item.classList.remove('active'));

  const activeItem = document.querySelector(`#menu .nav-item[data-tab="${tab}"]`);
  if (activeItem) {
    activeItem.classList.add('active');
  }

  return loadTabContent(tab, request).then(() => {
    if (request !== tabRequest) return;

    if (tab === "stat") {
      updateLevelUI();
    }
		if (tab === "data" || tab === "map") {
      updateDateAndTimeContinuously();
    }
    if (tab === "radio") {
      return import('./radioWave.js').then(module => {
        if (request === tabRequest) module.radioWave();
      });
    }
  }).then(() => {
    if (!playGlitch || request !== tabRequest) return;
    const subMenu = subMenuRequest;
    requestAnimationFrame(() => requestAnimationFrame(() => {
      if (request === tabRequest && subMenu === subMenuRequest) triggerRandomGlitch();
    }));
  }).catch(error => console.error(`Error loading ${tab} content:`, error));
}

function readPage(name) {
  if (!pages.has(name)) {
    pages.set(name, fetch(`tabs/${name}.html`).then(response => {
      if (!response.ok) throw new Error(`Failed to load ${name}: ${response.status}`);
      return response.text();
    }).catch(error => {
      pages.delete(name);
      throw error;
    }));
  }
  return pages.get(name);
}

function loadTabContent(tab, request) {
  return readPage(tab)
    .then(html => {
      if (request !== tabRequest) return;
      const parser = new DOMParser();
      const doc = parser.parseFromString(html, 'text/html');
      const template = doc.querySelector('template');
      const content = document.importNode(template.content, true);
      const interfaceDiv = document.getElementById('interface');

      interfaceDiv.innerHTML = '';
      interfaceDiv.appendChild(content);

      if (tab === "stat" || tab === "inv" || tab === "data") {
        return import('./subMenus.js').then(module => {
          if (request === tabRequest) return module.initializeSubMenuActions();
        });
      }

      if (tab === "settings") {
        initializeColorSliders();
        return window.electron.canPowerOff().then(available => {
          if (request !== tabRequest) return;
          if (available) initializePowerOff();
          initializeSettingsKeyNavigation();
        });
      }

      if (tab === "map") {
        initializeMapKeyNavigation();
      }

      if (tab === "radio") {
        import('./itemLists.js').then(module => {
          if (request === tabRequest) module.initializeItemListActions();
        });
        updateRadio();
      }

      return Promise.resolve();
    })
    .catch(error => {
      console.error(`Error loading ${tab} content:`, error);
      return Promise.reject(error);
    });
}

export function loadSubMenuContent(category) {
  const request = ++subMenuRequest;
  if (document.body.classList.contains('glitch-active')) stopGlitch();
  const contentArea = document.getElementById('content-area');
  const tableContent = document.getElementById('table-content');
  const activeSubMenu = document.querySelector('#interface .sub-nav-item.active');
  const isCurrent = () => request === subMenuRequest && contentArea?.isConnected && activeSubMenu?.classList.contains('active');
  if (itemListskeyDownListener) {
    document.removeEventListener('keydown', itemListskeyDownListener);
    itemListskeyDownListener = null;
  }

  return readPage(category)
    .then(html => {
      if (!isCurrent()) return;
      contentArea.innerHTML = html;
      const footerContent = document.getElementById('footer-content');

      if (tableContent) {
        if (footerContent) {
          tableContent.innerHTML = footerContent.innerHTML;
          import('./itemLists.js').then(module => {
            if (isCurrent()) module.updateLimbGaugesFromProfile(0);
          }).catch(() => {});
        } else {
          tableContent.innerHTML = '';
        }
      }
      if (category === "stat/status") {
        document.getElementById("name").textContent = displayName;
        if (displayName === "DEMO MODE") {
          document.getElementById("name").classList.add("slow-blink");
        } else {
          document.getElementById("name").classList.remove("slow-blink");
        }
        return import('./itemLists.js').then(module => {
          if (!isCurrent()) return;
          try { module.updateLimbGaugesFromProfile(0); } catch (e) { console.warn('Failed to update limb gauges after loading status subpage', e); }
          try { module.updateEquippedStats(); } catch(e) { console.warn('Failed to update equipped stats after loading status subpage', e); }
        }).catch(err => console.warn('Failed to import itemLists for limb update', err));
      }
      if (category.startsWith('inv/') || ['stat/perks', 'stat/special', 'data/quests'].includes(category)) {
        return import('./itemLists.js').then(module => module.initializeItemList(category, isCurrent));
      }
    })
    .catch(error => console.error('Failed to load content:', error));
}

function updateDateAndTimeContinuously() {
  const update = () => {
    const dateArea = document.getElementById('date');
    const timeArea = document.getElementById('time');
    const now = new Date();

    if (dateArea) {
      dateArea.innerHTML = `${addLeadingZero(now.getDate())}/${addLeadingZero(now.getMonth() + 1)}/${now.getFullYear()}`;
    }
    if (timeArea) {
      timeArea.innerHTML = `${addLeadingZero(now.getHours())}:${addLeadingZero(now.getMinutes())}`;
    }
  };

  update();
  clockTimer ??= setInterval(update, 60000);
}

function initializeColorSliders() {
  const hueSlider = document.getElementById('hue-slider');
  const satSlider = document.getElementById('sat-slider');
  const lightSlider = document.getElementById('light-slider');

  const hueDisplay = document.getElementById('hue-val');
  const satDisplay = document.getElementById('sat-val');
  const lightDisplay = document.getElementById('light-val');

  if (hueSlider) hueSlider.value = hueValue;
  if (satSlider) satSlider.value = satValue;
  if (lightSlider) lightSlider.value = lightValue;

  if (hueDisplay) hueDisplay.textContent = hueValue;
  if (satDisplay) satDisplay.textContent = satValue;
  if (lightDisplay) lightDisplay.textContent = lightValue;

  function updateColor() {
    if (hueSlider) hueValue = Number(hueSlider.value);
    if (satSlider) satValue = Number(satSlider.value);
    if (lightSlider) lightValue = Number(lightSlider.value);

    if (hueDisplay) hueDisplay.textContent = hueValue;
    if (satDisplay) satDisplay.textContent = satValue;
    if (lightDisplay) lightDisplay.textContent = lightValue;

    applyPalette(hueValue, satValue, lightValue);
  }

  if (hueSlider) hueSlider.oninput = updateColor;
  if (satSlider) satSlider.oninput = updateColor;
  if (lightSlider) lightSlider.oninput = updateColor;

  const profileButtonsContainer = document.getElementById('profile-buttons');
  if (profileButtonsContainer) {
    profileButtonsContainer.innerHTML = '<span>Choose an existing profile:&nbsp;</span>';

    const availableProfiles = isLocalFile ? ['Local', ...profilesList] : profilesList;
    availableProfiles.forEach(profileName => {
      const button = document.createElement('button');
      button.className = 'settings-button profile-btn';
      button.dataset.profile = profileName.toLowerCase();
      button.textContent = profileName.charAt(0).toUpperCase() + profileName.slice(1);
      button.addEventListener('click', () => selectProfile(profileName, button.textContent));
      profileButtonsContainer.appendChild(button);
    });
  }
}

document.addEventListener('keydown', (event) => {
  if (currentTab === 'settings' && document.querySelector('#poweroff-dialog[open]')) return;
  switch (event.code) {
    case 'Digit1':
      if (currentTab !== 'stat')
        setActiveTab('stat');
      break;
    case 'Digit2':
      if (currentTab !== 'inv')
        setActiveTab('inv');
      break;
    case 'Digit3':
      if (currentTab !== 'data')
        setActiveTab('data');
      break;
    case 'Digit4':
      if (currentTab !== 'map')
        setActiveTab('map');
      break;
    case 'Digit5':
      if (currentTab !== 'radio')
        setActiveTab('radio');
      break;
    case 'KeyP':
      if (currentTab !== 'settings') {
        setActiveTab('settings');
      } else {
        setActiveTab(savedTab);
      }
      break;
    default:
      break;
  }
});

function initializeSettingsKeyNavigation() {
  const settings = document.getElementById('settings-template');
  const elements = Array.from(settings.querySelectorAll('input[type="range"], .profile-btn, #poweroff-button:not([hidden])'));
  const dialog = settings.querySelector('#poweroff-dialog');
  elements[0].focus();
  if (settingsKeyListener) {
    document.removeEventListener('keydown', settingsKeyListener);
  }
  settingsKeyListener = event => {
    if (dialog.open) return;
    const active = document.activeElement;
    const index = elements.indexOf(active);
    switch (event.code) {
      case 'KeyW':
        elements[index > 0 ? index - 1 : elements.length - 1].focus();
        break;
      case 'KeyS':
        elements[(index + 1) % elements.length].focus();
        break;
      case 'KeyQ':
      case 'KeyE':
        if (index === -1) return;
        if (active.type === 'range') {
          if (event.code === 'KeyQ') active.stepDown();
          else active.stepUp();
          active.dispatchEvent(new Event('input'));
        } else if (event.code === 'KeyE' && !event.repeat) {
          active.click();
        }
        break;
    }
  };
  document.addEventListener('keydown', settingsKeyListener);
}

function initializePowerOff() {
  const trigger = document.getElementById('poweroff-button');
  const dialog = document.getElementById('poweroff-dialog');
  const cancel = document.getElementById('poweroff-cancel');
  const confirm = document.getElementById('poweroff-confirm');
  const status = document.getElementById('poweroff-status');
  const audio = document.getElementById('audio');
  const menu = document.getElementById('menu');

  trigger.hidden = false;
  trigger.addEventListener('click', () => {
    if (dialog.open) return;
    ++profileRequest;
    status.hidden = true;
    dialog.show();
    menu.inert = true;
    document.addEventListener('keydown', onPowerOffKey);
    cancel.focus();
  });
  cancel.addEventListener('click', closePowerOff);

  function closePowerOff() {
    dialog.close();
    document.removeEventListener('keydown', onPowerOffKey);
    menu.inert = false;
    trigger.focus();
  }

  function onPowerOffKey(event) {
    if (!dialog.open || confirm.disabled) return;
    if (event.code === 'Escape') closePowerOff();
    if (event.code === 'Tab') {
      event.preventDefault();
      (document.activeElement === cancel ? confirm : cancel).focus();
    }
    if (event.code === 'KeyW') cancel.focus();
    if (event.code === 'KeyS') confirm.focus();
    if (event.code === 'KeyE' && !event.repeat && [cancel, confirm].includes(document.activeElement)) {
      document.activeElement.click();
    }
  }
  confirm.addEventListener('click', async () => {
    if (!dialog.open || confirm.disabled) return;
    cancel.disabled = true;
    confirm.disabled = true;
    status.textContent = 'Requesting shutdown…';
    status.hidden = false;
    status.focus();
    const wasPlaying = !audio.paused;
    audio.pause();
    stopGlitch();
    document.documentElement.classList.add('powering-off');

    try {
      await window.electron.powerOff();
      status.textContent = 'Shutting down…';
    } catch (error) {
      document.documentElement.classList.remove('powering-off');
      console.error('Failed to shut down the Pip-Boy:', error);
      if (wasPlaying) audio.play().catch(error => console.warn('Unable to resume the radio:', error));
      status.textContent = 'Shutdown failed. Try again or cancel.';
      cancel.disabled = false;
      confirm.disabled = false;
      cancel.focus();
    }
  });
}

function initializeMapKeyNavigation() {

  let mapTemplate = document.getElementById('map-template');

  const mapKeyListenerHandler = (event) => {
    if (currentTab === "map") {
      switch (event.code) {
        case 'KeyW':
          mapTemplate.scrollTop -= 20;
          break;
        case 'KeyS':
          mapTemplate.scrollTop += 20;
          break;
        case 'KeyA':
          mapTemplate.scrollLeft -= 20;
          break;
        case 'KeyD':
          mapTemplate.scrollLeft += 20;
          break;
      }
    }
  };

  if (mapKeyListener) {
    document.removeEventListener('keydown', mapKeyListener);
  }
  mapKeyListener = mapKeyListenerHandler;
  document.addEventListener('keydown', mapKeyListenerHandler);
}

export function updateRadio(item) {
  let isEquipped = false;
  if (!item) {
    if(isMusicPlaying) {
      document.getElementById('music-radio').classList.add('equipped');
    }
    return;
  }
  item.classList.forEach(currentClass => {
    if (currentClass == 'equipped') isEquipped = true;
  });
  if (item.firstChild.innerText === "Rocket's Hideout Radio") {
    if (isEquipped) {
      isMusicPlaying = true;
      playMusic();
    } else {
      if(isMusicPlaying) {
        isMusicPlaying = false;
        playMusic();
      }
    }
  } else {
    if (isEquipped) {
      if(isMusicPlaying) {
        isMusicPlaying = false;
        playMusic();
      }
    }
  }
}

async function getSongs() {
  try {
    songList = await window.electron.getSongs();
    shuffleSongs();
  } catch (error) {
    console.error('Failed to load songs:', error);
  }
}

async function initializeRadioSync() {
  try {
    const tracks = await window.electron.getRadioTracks();
    if (!tracks?.length) return;
    const { startSyncedRadio } = await import('./radio/player.mjs');
    const audio = document.getElementById('audio');
    startSyncedRadio(audio, tracks, window.electron.getRadioStation, () => {
      isRadioSynchronized = true;
      audio.removeEventListener('ended', playNextSong);
    });
  } catch (error) {
    console.warn('Unable to initialize synchronized radio:', error);
  }
}

function shuffleSongs() {
  for (let i = songList.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [songList[i], songList[j]] = [songList[j], songList[i]];
  }
}

function reportRadioPlaybackError(error) {
  if (error.name !== 'AbortError') console.warn('Unable to play the radio:', error);
}

function playNextSong() {
  currentSongIndex = (currentSongIndex + 1) % songList.length;
  const audio = document.getElementById('audio');
  audio.src = songList[currentSongIndex];
  if (!isMusicRunning) {
    audio.currentTime = 30;
  }
  audio.play().catch(reportRadioPlaybackError);
}

function playMusic() {
  const audio = document.getElementById('audio');
  audio.volume = isMusicPlaying ? 1 : 0;
  if (isRadioSynchronized || !songList.length) return;
  if (!isMusicRunning) {
    audio.addEventListener('ended', playNextSong);
    playNextSong();
    isMusicRunning = true;
  } else {
    audio.play().catch(reportRadioPlaybackError);
  }
}

let glitchCleanup;

function stopGlitch() {
  clearTimeout(glitchCleanup);
  const overlay = document.querySelector('body > .glitch-overlay');
  if (overlay) {
    overlay.className = 'glitch-overlay fixed';
    overlay.replaceChildren();
    overlay.style.zIndex = '';
  }
  document.body.classList.remove('glitch-active');
}

function triggerRandomGlitch(auto = false) {
  if (document.documentElement.classList.contains('powering-off')) return;
  const chosen = (auto ? pickWeightedEffectFrom(autoGlitchWeights) : pickWeightedEffect()) || 'glitch-flicker';
  const container = document.getElementById('innerBody');
  if (!container) return;

  let overlay = document.querySelector('.glitch-overlay');
  if (!overlay) {
    overlay = document.createElement('div');
    overlay.className = 'glitch-overlay fixed';
    overlay.inert = true;
    overlay.setAttribute('aria-hidden', 'true');
    document.body.appendChild(overlay);
  }
  stopGlitch();

  const rect = container.getBoundingClientRect();
  overlay.style.left = rect.left + 'px';
  overlay.style.top = rect.top + 'px';
  overlay.style.width = rect.width + 'px';
  overlay.style.height = rect.height + 'px';

  const allClasses = ['glitch-scanline','glitch-flicker','glitch-slice','glitch-noise','glitch-jitter'];
  overlay.classList.remove(...allClasses);
  void overlay.offsetWidth;
  overlay.classList.add(chosen);

  overlay.style.zIndex = 80;

  document.body.classList.add('glitch-active');

  const usesImageCopy = chosen === 'glitch-slice' || chosen === 'glitch-jitter';
  if (usesImageCopy) {
    const cloneWrapper = document.createElement('div');
    cloneWrapper.style.position = 'absolute';
    cloneWrapper.style.inset = '0';
    cloneWrapper.style.overflow = 'hidden';
    overlay.appendChild(cloneWrapper);

    const makeCopy = (layer, transform) => {
      const copy = container.cloneNode(true);
      copy.querySelector('audio')?.remove();
      copy.style.position = 'absolute';
      copy.style.left = '0';
      copy.style.top = '0';
      copy.style.width = '100%';
      layer.appendChild(copy);
      copy.animate([{transform: 'translate(0, 0)'}, {transform}], {
        duration: 420,
        easing: 'cubic-bezier(.2,.7,.2,1)',
        fill: 'forwards',
      });
    };

    if (chosen === 'glitch-slice') {
      const slices = Math.round(Math.random() * 17 + 3);
      const layers = Array.from({length: Math.min(4, slices)}, () => []);
      let layer = -1;
      for (let index = 0; index < slices; index++) {
        layer = (layer + 1 + Math.floor(Math.random() * (layers.length - 1))) % layers.length;
        layers[layer].push(index);
      }
      for (const bands of layers) {
        if (bands.length === 0) continue;
        const layer = document.createElement('div');
        layer.style.position = 'absolute';
        layer.style.inset = '0';
        const stops = bands.flatMap(band => {
          const top = 100 * band / slices;
          const bottom = 100 * (band + 1) / slices;
          return [`transparent ${top}%`, `black ${top}% ${bottom}%`, `transparent ${bottom}%`];
        });
        layer.style.maskImage = `linear-gradient(to bottom, ${stops.join(', ')})`;
        cloneWrapper.appendChild(layer);
        const shift = (Math.random() > 0.5 ? 1 : -1) * (8 + Math.round(Math.random() * 16));
        makeCopy(layer, `translateX(${shift}px)`);
      }
    } else {
      const tx = (Math.random() > 0.5 ? 1 : -1) * (6 + Math.round(Math.random() * 8));
      const ty = (Math.random() > 0.5 ? 1 : -1) * (2 + Math.round(Math.random() * 4));
      makeCopy(cloneWrapper, `translate(${tx}px, ${ty}px)`);
    }
    cloneWrapper.animate([{opacity: 1}, {opacity: 0}], {
      duration: 200,
      easing: 'steps(1, end)',
      fill: 'forwards',
    });
  }

  glitchCleanup = setTimeout(stopGlitch, usesImageCopy ? 200 : 600);
}

let autoGlitchConfig = {
  enabled: true,
  minDelaySec: 5,
  maxDelaySec: 30,
  chancePerAttempt: 1.0, // [0..1]
};

let autoGlitchTimeoutId = null;

function scheduleNextAutoGlitch() {
  if (!autoGlitchConfig.enabled) return;
  const min = Math.max(0, Number(autoGlitchConfig.minDelaySec) || 0);
  const max = Math.max(min, Number(autoGlitchConfig.maxDelaySec) || min);
  const delay = (Math.random() * (max - min) + min) * 1000;
  if (autoGlitchTimeoutId) clearTimeout(autoGlitchTimeoutId);
  autoGlitchTimeoutId = setTimeout(() => {
    autoGlitchTimeoutId = null;
    try {
      if (!autoGlitchConfig.enabled) return scheduleNextAutoGlitch();
      if (document.hidden) return scheduleNextAutoGlitch();
      if (document.body.classList.contains('glitch-active')) return scheduleNextAutoGlitch();
      if (currentTab === 'settings') return scheduleNextAutoGlitch();

      if (Math.random() <= (Number(autoGlitchConfig.chancePerAttempt) || 0)) {
        triggerRandomGlitch(true);
      }
    } catch (e) {
      // swallow errors and continue scheduling
    }
    scheduleNextAutoGlitch();
  }, delay);
}

export function enableAutoGlitch(enable) {
  autoGlitchConfig.enabled = !!enable;
  if (autoGlitchConfig.enabled) {
    scheduleNextAutoGlitch();
  } else {
    if (autoGlitchTimeoutId) {
      clearTimeout(autoGlitchTimeoutId);
      autoGlitchTimeoutId = null;
    }
  }
}

export function setAutoGlitchConfig(newCfg) {
  if (!newCfg || typeof newCfg !== 'object') return;
  if (Object.prototype.hasOwnProperty.call(newCfg, 'minDelaySec')) autoGlitchConfig.minDelaySec = Math.max(0, Number(newCfg.minDelaySec) || 0);
  if (Object.prototype.hasOwnProperty.call(newCfg, 'maxDelaySec')) autoGlitchConfig.maxDelaySec = Math.max(0, Number(newCfg.maxDelaySec) || 0);
  if (Object.prototype.hasOwnProperty.call(newCfg, 'chancePerAttempt')) {
    const c = Number(newCfg.chancePerAttempt);
    autoGlitchConfig.chancePerAttempt = isFinite(c) ? Math.min(1, Math.max(0, c)) : autoGlitchConfig.chancePerAttempt;
  }
  if (Object.prototype.hasOwnProperty.call(newCfg, 'enabled')) autoGlitchConfig.enabled = !!newCfg.enabled;
  if (autoGlitchConfig.enabled) scheduleNextAutoGlitch();
}

export function getAutoGlitchConfig() {
  return Object.assign({}, autoGlitchConfig);
}
