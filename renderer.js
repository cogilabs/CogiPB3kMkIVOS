let currentTab = 'stat';
let savedTab = currentTab;
let tabRequest = 0;
let subMenuRequest = 0;
let clockTimer;
const pages = new Map();
let subMenuskeyDownListener;
let itemListskeyDownListener;
let settingsKeyListener;
let mapKeyListener;

let nickName = "Demo";

const profilesList = ["guest", "david", "marie"];
let currentProfile = {};
let isLocalFile = false;
let isMusicPlaying = false;
let isMusicRunning = false;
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
      import('./itemLists.js').then(module => module.fetchItemsData()).then(() => setProfile('Local')),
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
  
  getSongs().then(() => playMusic());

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

function setProfile(chosenName) {
  return new Promise((resolve, reject) => {
    if (chosenName === "Local") {
      const localProfilePath = window.electron.getLocalProfilePath();
      window.electron.readFile(localProfilePath)
        .then(data => {
          if (data) {
            isLocalFile = true;
            const profileData = JSON.parse(data);
            const localProfile = profileData.config;
            currentProfile = localProfile;
            nickName = "Local";
            displayName = currentProfile.displayName;
            hueValue = currentProfile.hue;
            satValue = currentProfile.sat;
            lightValue = currentProfile.light;
            birthday = new Date(currentProfile.birthday);
            updateLevelUI();
            initializeColorSliders(!(currentTab === 'settings'));
            initializeColorSliders(true);
              import('./itemLists.js')
                .then(module => module.fetchProfileData('Local', data))
                .then(resolve, resolve);
          } else {
            isLocalFile = false;
            setProfile(nickName === 'Local' ? 'Demo' : nickName).then(resolve, reject);
          }
        })
        .catch(error => {
          console.warn("Error reading local profile, falling back to default profile.", error);
          setProfile(nickName === 'Local' ? 'Demo' : nickName).then(resolve, reject);
        });
    } else {
      let profileFile = `profiles/${chosenName.toLowerCase()}.json`;
      if (chosenName === "Demo") profileFile = `profiles/guest.json`;
      fetch(profileFile)
        .then(response => response.json())
        .then(data => {
          currentProfile = data.config;
          nickName = chosenName;
          displayName = currentProfile.displayName;
          if (chosenName === "Demo") {
            nickName = "Demo";
            displayName = "DEMO MODE";
          }
          if (chosenName === "guest") displayName = '&nbsp;';
          hueValue = currentProfile.hue;
          satValue = currentProfile.sat;
          lightValue = currentProfile.light;
          birthday = new Date(currentProfile.birthday);
          updateLevelUI();
          initializeColorSliders(!(currentTab === 'settings'));
          initializeColorSliders(true);
          import('./itemLists.js')
            .then(module => module.fetchProfileData(chosenName))
            .then(resolve, resolve);
        })
        .catch(error => {
          console.error(`Profile for ${chosenName} not found, loading profile Guest.`, error);
          if (chosenName !== "Guest") {
            setProfile("Guest").then(resolve).catch(reject);
          } else {
            reject(error);
          }
        });
    }
  });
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
  savedTab = currentTab;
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
        initializeSettingsKeyNavigation();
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
        document.getElementById("name").innerHTML = displayName;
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
        return import('./itemLists.js').then(module => module.initializeItemList(nickName, category, isCurrent));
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

function initializeColorSliders(force) {
  if (force) {
    updateColor();
    return;
  }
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
    if (!force) {
      if (hueSlider) hueValue = parseInt(hueSlider.value, 10) || 0;
      if (satSlider) satValue = parseInt(satSlider.value, 10) || 0;
      if (lightSlider) lightValue = parseInt(lightSlider.value, 10) || 0;

      if (hueDisplay) hueDisplay.textContent = hueValue;
      if (satDisplay) satDisplay.textContent = satValue;
      if (lightDisplay) lightDisplay.textContent = lightValue;
    }

    const normalizeAngle = a => ((a % 360) + 360) % 360;

    document.documentElement.style.setProperty('--hue', `${normalizeAngle(hueValue - 140)}deg`);
    document.documentElement.style.setProperty('--sat', `${satValue}%`);
    document.documentElement.style.setProperty('--brightness', `${lightValue * 2}%`);
    
    let invHueCorrection = 40;
    if (hueValue >= 65 && hueValue <= 110) {
      if (hueValue < 80) {
      const t = (hueValue - 70) / 10;
      invHueCorrection = Math.round(45 + t * (55 - 45));
      } else if (hueValue <= 100) {
      invHueCorrection = 55;
      } else {
      const t = (hueValue - 100) / 10;
      invHueCorrection = Math.round(55 + t * (40 - 55));
      }
    }

    let vbSatStopper = 1.0;
    let apparelSatStopper = 1.0;
    let perkSatStopper = 1.0;
    let imgSatStopper = 1.0;

    let imgBrightnessVar = lightValue;
    let perkBrightnessVar = lightValue / 1.2;
    let mapBrightnessVar = lightValue * 2;

    if (mapBrightnessVar > 100) mapBrightnessVar = 100;

    if (lightValue >= 70) {
      perkSatStopper = Math.max(0, 1.0 - Math.min(1, (lightValue - 70) / 30));
      vbSatStopper = Math.max(0, 1.0 - Math.min(1, (lightValue - 70) / 30));
      apparelSatStopper = Math.max(0, 1.0 - Math.min(1, (lightValue - 70) / 30));
    }
    if (lightValue >= 60) {
      imgSatStopper = Math.max(0, 1.0 - Math.min(1, (lightValue - 60) / 40));
    }
    let effectMultiplier = 1.0;
    if (lightValue >= 70) {
      effectMultiplier = Math.max(0, 1.0 - Math.min(1, (lightValue - 70) / 30));
      if (satValue < 10) {
        effectMultiplier = effectMultiplier * satValue / 10;
      }
    }

    const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
    const hueDistance = (h, center) => {
      const d = Math.abs(h - center);
      return Math.min(d, 360 - d);
    };

    let huePenalty = 0;
    if (hueValue <= 40 || hueValue >= 320) {
      const dist = (hueValue >= 320) ? hueDistance(hueValue, 360) : hueDistance(hueValue, 0);
      const t = clamp(1 - (dist / 40), 0, 1);
      huePenalty = 0.18 + t * 0.22;
    } else if (hueValue >= 180 && hueValue < 300) {
      const dist = hueDistance(hueValue, 240);
      const t = clamp(1 - (dist / 60), 0, 1);
      huePenalty = 0.08 + t * 0.18;
    }
    
    let vbSatCorrection = 1.0;
    let apparelSatCorrection = 1.0;
    let perkSatCorrection = 1.0;
    let imgSatCorrection = 1.0;

    if (huePenalty > 0) {
    huePenalty = huePenalty * effectMultiplier;
      const rootStyle = getComputedStyle(document.documentElement);
      const cssSatBoostVb = parseFloat(rootStyle.getPropertyValue('--satBoost-vb')) || 1.0;
      const cssSatBoostApparel = parseFloat(rootStyle.getPropertyValue('--satBoost-apparel')) || 1.0;
      const cssSatBoostPerk = parseFloat(rootStyle.getPropertyValue('--satBoost-perk')) || 1.0;
      const cssSatBoostImg = parseFloat(rootStyle.getPropertyValue('--satBoost-img')) || 1.0;

      let zoneMultiplier = 1.0;
      let zone = 'none';
      if (hueValue <= 40 || hueValue >= 320) { zone = 'red'; zoneMultiplier = 0.7; }
      else if (hueValue >= 180 && hueValue < 300) { zone = 'purple'; zoneMultiplier = 1.2; }

      const baseBoostFactor = 1 + huePenalty * zoneMultiplier;

      const finalBoostVb = Math.min(zone === 'purple' ? 3.0 : 2.2, Math.max(0.2, cssSatBoostVb * baseBoostFactor));
      const finalBoostApparel = Math.min(zone === 'purple' ? 2.8 : 2.0, Math.max(0.2, cssSatBoostApparel * baseBoostFactor));
      const finalBoostPerk = Math.min(zone === 'purple' ? 2.5 : 2.0, Math.max(0.2, cssSatBoostPerk * baseBoostFactor));
      const finalBoostImg = Math.min(zone === 'purple' ? 3.5 : 2.5, Math.max(0.2, cssSatBoostImg * baseBoostFactor));

      vbSatCorrection = Math.min(4.0, Math.max(0.2, perkSatCorrection * finalBoostVb));
      apparelSatCorrection = Math.min(3.0, Math.max(0.2, perkSatCorrection * finalBoostApparel));
      perkSatCorrection = Math.min(3.0, Math.max(0.2, perkSatCorrection * finalBoostPerk));
      imgSatCorrection = Math.min(4.0, Math.max(0.2, imgSatCorrection * finalBoostImg));

      perkBrightnessVar = Math.max(4, Math.round(perkBrightnessVar * (1 - huePenalty)));
      imgBrightnessVar = Math.max(6, Math.round(imgBrightnessVar * (1 - huePenalty * 0.6)));
    }

    const apparelBrightnessVar = Math.max(5, Math.round((lightValue * 1.7) * (1 - huePenalty * 0.6)));
    const vbBrightnessVar = Math.max(6, Math.round((lightValue * 2) * (1 - huePenalty * 0.6)));

    document.documentElement.style.setProperty('--biHue', `${normalizeAngle(hueValue - 45)}deg`);
    document.documentElement.style.setProperty('--perkHue', `${normalizeAngle(hueValue - 45)}deg`);
    document.documentElement.style.setProperty('--invHue', `${normalizeAngle(hueValue - invHueCorrection)}deg`);
    document.documentElement.style.setProperty('--realHue', `${normalizeAngle(hueValue)}deg`);

    document.documentElement.style.setProperty('--imgSat', `${(satValue * 8) * imgSatCorrection * imgSatStopper}%`);
    document.documentElement.style.setProperty('--perkSat', `${(satValue * 5) * perkSatCorrection * perkSatStopper}%`);
    document.documentElement.style.setProperty('--vbSat', `${(satValue) * vbSatCorrection * vbSatStopper}%`);
    document.documentElement.style.setProperty('--apparelSat', `${(satValue * 1.2) * apparelSatCorrection * apparelSatStopper}%`);
    document.documentElement.style.setProperty('--mapSat', `${(satValue) * imgSatCorrection * imgSatStopper}%`);

    document.documentElement.style.setProperty('--imgBrightness', `${imgBrightnessVar}%`);
    document.documentElement.style.setProperty('--perkBrightness', `${perkBrightnessVar}%`);
    document.documentElement.style.setProperty('--apparelBrightness', `${apparelBrightnessVar}%`);
    document.documentElement.style.setProperty('--vbBrightness', `${vbBrightnessVar}%`);
    document.documentElement.style.setProperty('--mapBrightness', `${mapBrightnessVar}%`);
    
    const newLight = `hsl(${hueValue}, ${satValue}%, ${lightValue}%)`;
    const newMedLight = `hsla(${hueValue}, ${satValue}%, ${lightValue}%, 0.3)`;
    const newMed = `hsla(${hueValue}, ${satValue}%, ${lightValue}%, 0.2)`;
    const newMedDark = `hsla(${hueValue}, ${satValue}%, ${lightValue}%, 0.1)`;
    const newDark = `hsla(${hueValue}, ${satValue}%, ${lightValue}%, 0.02)`;
    const newDarkText = `hsla(${hueValue}, ${satValue * imgSatStopper}%, 2%)`;

    document.documentElement.style.setProperty('--light', newLight);
    document.documentElement.style.setProperty('--mediumLight', newMedLight);
    document.documentElement.style.setProperty('--medium', newMed);
    document.documentElement.style.setProperty('--mediumDark', newMedDark);
    document.documentElement.style.setProperty('--dark', newDark);
    document.documentElement.style.setProperty('--darkText', newDarkText);
  }

  if (hueSlider) hueSlider.addEventListener('input', updateColor);
  if (satSlider) satSlider.addEventListener('input', updateColor);
  if (lightSlider) lightSlider.addEventListener('input', updateColor);

  const profileButtonsContainer = document.getElementById('profile-buttons');
  if (profileButtonsContainer) {
    profileButtonsContainer.innerHTML = '<span>Choose an existing profile:&nbsp;</span>';

    if (isLocalFile) {
      const localButton = document.createElement('button');
      localButton.className = 'profile-btn';
      localButton.dataset.profile = "local";
      localButton.textContent = "Local";
      localButton.addEventListener('click', () => setProfile("Local"));
      profileButtonsContainer.appendChild(localButton);
    }

    profilesList.forEach(profileName => {
      const button = document.createElement('button');
      button.className = 'profile-btn';
      button.dataset.profile = profileName;
      button.textContent = profileName.charAt(0).toUpperCase() + profileName.slice(1);
      button.addEventListener('click', () => setProfile(profileName));
      profileButtonsContainer.appendChild(button);
    });
  }
}

document.addEventListener('keydown', (event) => {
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
        savedTab = currentTab;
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
  let currentElementIndex = 0;
  const elements = [
    document.getElementById('hue-slider'),
    document.getElementById('sat-slider'),
    document.getElementById('light-slider'),
    ...document.querySelectorAll('.profile-btn')
  ];

  if (elements.length > 0) {
    elements[currentElementIndex].focus();
    elements[currentElementIndex].parentElement.classList.add('selected');
  }

  const settingsKeyListenerHandler = (event) => {
    if (currentTab === "settings") {
      switch (event.code) {
        case 'KeyW':
          elements[currentElementIndex].parentElement.classList.remove('selected');
          elements[currentElementIndex].classList.remove('selected');
          currentElementIndex = (currentElementIndex > 0) ? currentElementIndex - 1 : elements.length - 1;
          elements[currentElementIndex].focus();
          if (elements[currentElementIndex].type === 'range') {
            elements[currentElementIndex].parentElement.classList.add('selected');
          } else {
            elements[currentElementIndex].classList.add('selected');
          }
          break;
        case 'KeyS':
          elements[currentElementIndex].parentElement.classList.remove('selected');
          elements[currentElementIndex].classList.remove('selected');
          currentElementIndex = (currentElementIndex < elements.length - 1) ? currentElementIndex + 1 : 0;
          elements[currentElementIndex].focus();
          if (elements[currentElementIndex].type === 'range') {
            elements[currentElementIndex].parentElement.classList.add('selected');
          } else {
            elements[currentElementIndex].classList.add('selected');
          }
          break;
        case 'KeyQ':
          if (elements[currentElementIndex].type === 'range') {
            elements[currentElementIndex].value = Math.max(elements[currentElementIndex].min, elements[currentElementIndex].value - 1);
            elements[currentElementIndex].dispatchEvent(new Event('input'));
          }
          break;
        case 'KeyE':
          if (elements[currentElementIndex].type === 'range') {
            elements[currentElementIndex].value = Math.min(elements[currentElementIndex].max, parseInt(elements[currentElementIndex].value) + 1);
            elements[currentElementIndex].dispatchEvent(new Event('input'));
          } else {
            elements[currentElementIndex].click();
            setActiveTab(savedTab);
          }
          break;
      }
    }
  };

  if (settingsKeyListener) {
    document.removeEventListener('keydown', settingsKeyListener);
  }
  settingsKeyListener = settingsKeyListenerHandler;
  document.addEventListener('keydown', settingsKeyListenerHandler);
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
    songList = await window.electron.invoke('get-songs');
    shuffleSongs();
  } catch (error) {
    console.error('Failed to load songs:', error);
  }
}

function shuffleSongs() {
  for (let i = songList.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [songList[i], songList[j]] = [songList[j], songList[i]];
  }
}

function playNextSong() {
  currentSongIndex = (currentSongIndex + 1) % songList.length;
  const audio = document.getElementById('audio');
  audio.src = songList[currentSongIndex];
  if (!isMusicRunning) {
    audio.currentTime = 30;
  }
  audio.play();
}

function playMusic() {
  const audio = document.getElementById('audio');
  if (!isMusicRunning) {
    audio.addEventListener('ended', playNextSong);
    playNextSong();
    isMusicRunning = true;
  }
  audio.volume = isMusicPlaying ? 1 : 0;
  audio.play();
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
