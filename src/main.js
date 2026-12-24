import { FloraParkScene, CAMERA_PRESETS } from './scene.js';
import { FlowerDesignGallery } from './flowerGallery.js';

const sceneContainer = document.getElementById('scene-container');
const loadingOverlay = document.getElementById('loading-overlay');
const flowerTotalEl = document.getElementById('flower-total');
const speciesCountBadge = document.getElementById('species-count-badge');
const speciesListEl = document.getElementById('species-list');
const aerialHero = document.getElementById('aerial-hero');
const enterParkBtn = document.getElementById('enter-park-btn');
const walkEntryBtn = document.getElementById('walk-entry-btn');
const statusBanner = document.getElementById('status-banner');
const statusText = document.getElementById('status-text');
const designsOpenBtn = document.getElementById('designs-open-btn');
const guideToggleBtn = document.getElementById('guide-toggle-btn');
const guideCloseBtn = document.getElementById('guide-close-btn');
const botanicalGuide = document.getElementById('botanical-guide');
const windSlider = document.getElementById('wind-slider');
const windValue = document.getElementById('wind-value');

// Orbit carousel + Orbit/Walk mode controls
const orbitCarousel = document.getElementById('orbit-carousel');
const dockSep = document.getElementById('dock-sep');
const presetPrevBtn = document.getElementById('preset-prev-btn');
const presetNextBtn = document.getElementById('preset-next-btn');
const presetCurrentBtn = document.getElementById('preset-current-btn');
const presetCurrentName = document.getElementById('preset-current-name');
const presetCurrentIndex = document.getElementById('preset-current-index');
const modeOrbitBtn = document.getElementById('mode-orbit-btn');
const modeWalkBtn = document.getElementById('mode-walk-btn');
const controlsHint = document.getElementById('controls-hint');

// Native Android / touch Walk controls
const walkTouchUI = document.getElementById('walk-touch-ui');
const joystickZone = document.getElementById('joystick-zone');
const joystickKnob = document.getElementById('joystick-knob');
const walkJogBtn = document.getElementById('walk-jog-btn');
const walkRecenterBtn = document.getElementById('walk-recenter-btn');

const hudHideBtn = document.getElementById('hud-hide-btn');
const hudRestoreBtn = document.getElementById('hud-restore-btn');

// Unified ordered list of Orbit viewpoints including Cinematic Fly-In!
const VIEWPOINTS = [
  CAMERA_PRESETS[0], // Top View
  {
    id: 'dive',
    label: 'Cinematic Fly-In',
    description: 'Smooth top-down dive over the sakura trees into Fountain Plaza.',
  },
  ...CAMERA_PRESETS.slice(1),
];

let parkScene = null;
let currentMode = 'orbit';
let currentViewIdx = 0;
let focusedSpecies = null; // set while the camera is on a species bed
let hudHidden = false;
let isJogging = false;

function formatNumber(n) {
  return new Intl.NumberFormat('en-US').format(n);
}

function hapticTap(ms = 12) {
  if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
    navigator.vibrate(ms);
  }
}

function updateCarouselUI() {
  if (focusedSpecies) {
    presetCurrentName.textContent = focusedSpecies.name;
    presetCurrentIndex.textContent = 'Flower bed';
    presetCurrentBtn.title = focusedSpecies.zone;
    return;
  }
  const vp = VIEWPOINTS[currentViewIdx] || VIEWPOINTS[0];
  presetCurrentName.textContent = vp.label;
  presetCurrentIndex.textContent = `${currentViewIdx + 1} / ${VIEWPOINTS.length}`;
  presetCurrentBtn.title = vp.description || vp.label;
}

function setActivePresetById(id) {
  if (!id) return;
  const idx = VIEWPOINTS.findIndex((v) => v.id === id);
  if (idx !== -1) {
    focusedSpecies = null;
    currentViewIdx = idx;
    updateCarouselUI();
  }
}

function goToViewpointIndex(idx, { animate = true } = {}) {
  focusedSpecies = null;
  currentViewIdx = (idx + VIEWPOINTS.length) % VIEWPOINTS.length;
  const vp = VIEWPOINTS[currentViewIdx];
  updateCarouselUI();
  hapticTap(10);

  if (!animate || !parkScene) return;

  if (vp.id === 'dive') {
    dismissHero();
    parkScene.startCinematicDive();
  } else {
    if (vp.id !== 'aerial') dismissHero();
    else aerialHero.classList.remove('is-dismissed');
    parkScene.goToPreset(vp.id);
  }
}

function setModeUI(mode) {
  currentMode = mode;
  const isWalk = mode === 'walk';

  modeOrbitBtn.classList.toggle('active', !isWalk);
  modeWalkBtn.classList.toggle('active', isWalk);

  // Show centered carousel in Orbit, hide it in Walk for a wide-open Android-native feel!
  orbitCarousel.hidden = isWalk;
  dockSep.hidden = isWalk;
  walkTouchUI.hidden = !isWalk;

  if (isWalk) {
    controlsHint.innerHTML =
      'Left joystick or <kbd>W</kbd><kbd>A</kbd><kbd>S</kbd><kbd>D</kbd> to walk · Swipe right side to look around';
  } else {
    controlsHint.innerHTML =
      'Drag to orbit · Use <kbd>←</kbd><kbd>→</kbd> arrows to switch views · <kbd>Space</kbd> Fly-In · <kbd>H</kbd> hide UI';
  }
}

function dismissHero() {
  aerialHero.classList.add('is-dismissed');
}

function renderSpeciesList(speciesList) {
  speciesCountBadge.textContent = String(speciesList.length);
  speciesListEl.innerHTML = '';

  const sorted = [...speciesList].sort((a, b) => b.count - a.count);
  sorted.forEach((sp) => {
    const card = document.createElement('button');
    card.type = 'button';
    card.className = 'species-item';

    const swatchesHtml = sp.swatches
      .map((hex) => `<span class="swatch-dot" style="background:${hex}" title="${hex}"></span>`)
      .join('');

    card.innerHTML = `
      <div class="species-top">
        <span class="species-name">${sp.name}</span>
        <span class="species-count">${formatNumber(sp.count)}</span>
      </div>
      <span class="species-latin">${sp.latin} · ${sp.zone}</span>
      <p class="species-desc">${sp.description}</p>
      <div class="swatch-row">${swatchesHtml}</div>
    `;

    card.addEventListener('click', () => {
      dismissHero();
      parkScene?.focusSpecies(sp.id);
      if (window.innerWidth < 720) {
        toggleGuide(false);
      }
    });

    speciesListEl.appendChild(card);
  });
}

function toggleGuide(forceState) {
  const isOpen = typeof forceState === 'boolean' ? forceState : botanicalGuide.hidden;
  botanicalGuide.hidden = !isOpen;
  guideToggleBtn.setAttribute('aria-expanded', String(isOpen));
}

function toggleHud(forceHide) {
  hudHidden = typeof forceHide === 'boolean' ? forceHide : !hudHidden;
  document.body.classList.toggle('hud-hidden', hudHidden);
  hudRestoreBtn.hidden = !hudHidden;
}

function showStatus(msg, autoClearMs = 0) {
  statusText.textContent = msg;
  statusBanner.hidden = false;
  if (showStatus._timer) clearTimeout(showStatus._timer);
  if (autoClearMs > 0) {
    showStatus._timer = setTimeout(() => {
      statusBanner.hidden = true;
    }, autoClearMs);
  }
}

// Native Multi-Touch Virtual Joystick setup for Android & mobile Walk mode
function setupVirtualJoystick() {
  let activePointerId = null;
  let originX = 0;
  let originY = 0;
  const maxRadius = 38;

  const updateKnob = (clientX, clientY) => {
    let dx = clientX - originX;
    let dy = clientY - originY;
    const dist = Math.hypot(dx, dy);
    if (dist > maxRadius) {
      dx = (dx / dist) * maxRadius;
      dy = (dy / dist) * maxRadius;
    }
    joystickKnob.style.transform = `translate3d(${dx.toFixed(1)}px, ${dy.toFixed(1)}px, 0)`;
    parkScene?.setJoystick(dx / maxRadius, dy / maxRadius);
  };

  const resetStick = () => {
    activePointerId = null;
    joystickZone.classList.remove('is-active');
    joystickKnob.style.transform = 'translate3d(0, 0, 0)';
    parkScene?.setJoystick(0, 0);
  };

  joystickZone.addEventListener('pointerdown', (e) => {
    if (activePointerId !== null) return;
    e.stopPropagation();
    activePointerId = e.pointerId;
    joystickZone.setPointerCapture(e.pointerId);
    const rect = joystickZone.getBoundingClientRect();
    originX = rect.left + rect.width / 2;
    originY = rect.top + rect.height / 2;
    joystickZone.classList.add('is-active');
    hapticTap(10);
    updateKnob(e.clientX, e.clientY);
  });

  joystickZone.addEventListener('pointermove', (e) => {
    if (e.pointerId !== activePointerId) return;
    e.stopPropagation();
    updateKnob(e.clientX, e.clientY);
  });

  joystickZone.addEventListener('pointerup', (e) => {
    if (e.pointerId === activePointerId) {
      e.stopPropagation();
      resetStick();
    }
  });

  joystickZone.addEventListener('pointercancel', (e) => {
    if (e.pointerId === activePointerId) {
      resetStick();
    }
  });
}

updateCarouselUI();
setupVirtualJoystick();

// Replaces the loading spinner when the park cannot be built
function showLoadError(err) {
  console.error(err);
  loadFailed = true;
  loadingOverlay.classList.remove('is-hidden');
  loadingOverlay.classList.add('has-failed');
  loadingOverlay.querySelector('.loading-subtitle').textContent =
    'Sorry, this browser or device could not start the 3D park. Try reloading, or use a recent browser with hardware acceleration turned on.';
}

// Initialize the 3D scene
let loadFailed = false;
const sceneCallbacks = {
  onReady: ({ totalFlowers, species }) => {
    flowerTotalEl.textContent = `${formatNumber(totalFlowers)} Flowers`;
    renderSpeciesList(species);
    requestAnimationFrame(() => {
      setTimeout(() => {
        if (!loadFailed) loadingOverlay.classList.add('is-hidden');
      }, 280);
    });
  },
  onStateChange: ({ cinematic, mode, activePreset: nextPreset, species }) => {
    if (species) {
      focusedSpecies = species;
      updateCarouselUI();
    }
    if (typeof mode === 'string') setModeUI(mode);
    if (nextPreset !== undefined && nextPreset !== null) setActivePresetById(nextPreset);
    if (cinematic) {
      showStatus('Cinematic fly-in descending from aerial view to Fountain Plaza…');
    } else if (mode === 'walk') {
      showStatus('Walk Mode — use joystick or WASD to stroll', 2600);
    } else {
      statusBanner.hidden = true;
    }
  },
  onMoodChange: (moodKey) => {
    document.body.classList.toggle('theme-twilight', moodKey === 'twilight');
    document.querySelectorAll('.mood-btn').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.mood === moodKey);
    });
  },
};

try {
  parkScene = new FloraParkScene(sceneContainer, sceneCallbacks);
  document.querySelectorAll('.quality-btn').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.quality === parkScene.currentQuality);
  });
} catch (err) {
  showLoadError(err);
}

// Wire Orbit carousel arrows & center label
presetPrevBtn.addEventListener('click', () => goToViewpointIndex(currentViewIdx - 1));
presetNextBtn.addEventListener('click', () => goToViewpointIndex(currentViewIdx + 1));
presetCurrentBtn.addEventListener('click', () => {
  if (focusedSpecies) parkScene.focusSpecies(focusedSpecies.id);
  else goToViewpointIndex(currentViewIdx);
});

// Wire Orbit / Walk mode selector
modeOrbitBtn.addEventListener('click', () => {
  hapticTap(10);
  parkScene.setMode('orbit');
});
modeWalkBtn.addEventListener('click', () => {
  hapticTap(12);
  dismissHero();
  parkScene.setMode('walk');
});

// Wire native Android Walk action buttons
walkJogBtn.addEventListener('click', () => {
  isJogging = !isJogging;
  walkJogBtn.classList.toggle('active', isJogging);
  walkJogBtn.setAttribute('aria-pressed', String(isJogging));
  parkScene.setJog(isJogging);
  hapticTap(10);
});

walkRecenterBtn.addEventListener('click', () => {
  parkScene.recenterWalk();
  hapticTap(8);
});

// Wire Hero CTA buttons
enterParkBtn.addEventListener('click', () => {
  dismissHero();
  setActivePresetById('dive');
  parkScene.startCinematicDive();
});

walkEntryBtn.addEventListener('click', () => {
  dismissHero();
  parkScene.setMode('walk');
});

document.querySelectorAll('.mood-btn').forEach((btn) => {
  btn.addEventListener('click', () => {
    parkScene.setMood(btn.dataset.mood);
  });
});

const flowerGallery = new FlowerDesignGallery({
  onOpenChange: (isOpen) => parkScene?.setInputSuspended(isOpen),
  onJumpToZone: (speciesId) => {
    dismissHero();
    parkScene?.focusSpecies(speciesId);
  },
});

designsOpenBtn?.addEventListener('click', () => {
  toggleGuide(false);
  flowerGallery.open('rose');
});

guideToggleBtn.addEventListener('click', () => toggleGuide());
guideCloseBtn.addEventListener('click', () => toggleGuide(false));

windSlider.addEventListener('input', () => {
  const val = parseFloat(windSlider.value);
  windValue.textContent = `${val.toFixed(1)}×`;
  parkScene.setWindStrength(val);
});

document.querySelectorAll('.quality-btn').forEach((btn) => {
  btn.addEventListener('click', () => {
    document.querySelectorAll('.quality-btn').forEach((b) => b.classList.remove('active'));
    btn.classList.add('active');
    parkScene.setQuality(btn.dataset.quality);
  });
});

hudHideBtn.addEventListener('click', () => toggleHud(true));
hudRestoreBtn.addEventListener('click', () => toggleHud(false));

// Keyboard shortcuts
window.addEventListener('keydown', (e) => {
  if (!parkScene) return;
  if (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA') return;
  if (flowerGallery.isOpen) return;

  if (e.code === 'Space') {
    // Space must still activate a focused button
    if (e.target.closest?.('button')) return;
    e.preventDefault();
    dismissHero();
    setActivePresetById('dive');
    parkScene.startCinematicDive();
  } else if (e.key === 'h' || e.key === 'H') {
    toggleHud();
  } else if (currentMode === 'orbit' && e.code === 'ArrowLeft') {
    e.preventDefault();
    goToViewpointIndex(currentViewIdx - 1);
  } else if (currentMode === 'orbit' && e.code === 'ArrowRight') {
    e.preventDefault();
    goToViewpointIndex(currentViewIdx + 1);
  } else if (e.key >= '1' && e.key <= '9') {
    const idx = parseInt(e.key, 10) - 1;
    if (idx < VIEWPOINTS.length) {
      goToViewpointIndex(idx);
    }
  }
});
