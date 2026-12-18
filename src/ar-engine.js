const CONFIG_URL = './config/scene.json';

function mapBlendMode(mode, THREE) {
  switch ((mode || '').toLowerCase()) {
    case 'additive':
      return THREE.AdditiveBlending;
    case 'subtractive':
      return THREE.SubtractiveBlending;
    case 'multiply':
      return THREE.MultiplyBlending;
    case 'normal':
      return THREE.NormalBlending;
    case 'screen':
    default:
      return THREE.CustomBlending;
  }
}

function applyThreeBlend(mesh, mode, opacity = 1) {
  if (!mesh || !mesh.material) return;
  const THREE = window.AFRAME?.THREE;
  if (!THREE) return;

  const mat = mesh.material;
  mat.transparent = true;
  mat.opacity = opacity;
  mat.depthWrite = false;

  if (mode === 'screen') {
    mat.blending = THREE.CustomBlending;
    mat.blendEquation = THREE.AddEquation;
    mat.blendSrc = THREE.OneMinusDstColorFactor;
    mat.blendDst = THREE.OneFactor;
  } else {
    mat.blending = mapBlendMode(mode, THREE);
  }
  mat.needsUpdate = true;
}

function setVec3(el, arr) {
  if (!el || !Array.isArray(arr) || arr.length < 3) return;
  el.setAttribute('position', `${arr[0]} ${arr[1]} ${arr[2]}`);
}

function setScale(el, arr) {
  if (!el || !Array.isArray(arr) || arr.length < 3) return;
  el.setAttribute('scale', `${arr[0]} ${arr[1]} ${arr[2]}`);
}

function refreshVideoTexture(planeEl) {
  const mesh = planeEl?.getObject3D('mesh');
  const map = mesh?.material?.map;
  if (map) {
    map.needsUpdate = true;
  }
}

async function loadConfig() {
  const res = await fetch(CONFIG_URL, { cache: 'no-store' });
  if (!res.ok) throw new Error(`Gagal memuat ${CONFIG_URL}`);
  return res.json();
}

function initEngine(config) {
  const sceneEl = document.querySelector('#ar-scene');
  const targetEl = document.querySelector('#mug-target');
  const stickerPlane = document.querySelector('#sticker-plane');
  const fxPlane = document.querySelector('#fx-plane');
  const sideVideoPlane = document.querySelector('#side-video-plane');
  const calloutGroup = document.querySelector('#comic-callout-group');
  const calloutBg = calloutGroup?.querySelector('a-plane');
  const calloutText = document.querySelector('#callout-text');
  const animVideo = document.querySelector('#anim-video');
  const fxVideo = document.querySelector('#fx-video');
  const audioEl = document.querySelector('#greeting-audio');
  const statusEl = document.querySelector('#status-text');
  const btnAudio = document.querySelector('#btn-audio');
  const btnReplay = document.querySelector('#btn-replay');

  const hasAudio = Boolean(audioEl && audioEl.getAttribute('src'));
  if (!hasAudio && btnAudio) {
    btnAudio.textContent = 'Timer Cue Saja';
  }

  // Terapkan konfigurasi awal dari scene.json (dengan guard agar tidak menimpa default jika kosong)
  if (config.sticker) {
    setVec3(stickerPlane, config.sticker.position);
    setScale(stickerPlane, config.sticker.scale);
    stickerPlane?.setAttribute('visible', Boolean(config.sticker.visible));
  }

  const fxVisible = Boolean(config.fx?.visible && fxPlane && fxVideo);
  if (config.fx) {
    setVec3(fxPlane, config.fx.position);
    setScale(fxPlane, config.fx.scale);
    fxPlane?.setAttribute('visible', fxVisible);
  }

  const sideVideoVisible = config.sideVideo?.visible !== undefined
    ? Boolean(config.sideVideo.visible)
    : true;
  if (config.sideVideo) {
    setVec3(sideVideoPlane, config.sideVideo.position);
    setScale(sideVideoPlane, config.sideVideo.scale);
  }
  sideVideoPlane?.setAttribute('visible', false);

  if (config.comicCallout) {
    setVec3(calloutGroup, config.comicCallout.position);
    setScale(calloutGroup, config.comicCallout.scale);
  }

  const palette = config.comicCallout?.palette;
  if (palette?.bg && calloutBg) calloutBg.setAttribute('color', palette.bg);
  if (palette?.text && calloutText) calloutText.setAttribute('color', palette.text);

  const applyFxMaterial = () => {
    if (!fxVisible) return;
    const mesh = fxPlane?.getObject3D('mesh');
    if (mesh) {
      applyThreeBlend(mesh, config.fx?.blendMode, config.fx?.opacity ?? 0.85);
    }
  };
  fxPlane?.addEventListener('object3dset', applyFxMaterial);
  sceneEl?.addEventListener('loaded', applyFxMaterial);

  animVideo?.addEventListener('playing', () => refreshVideoTexture(sideVideoPlane));
  animVideo?.addEventListener('loadeddata', () => refreshVideoTexture(sideVideoPlane));

  let isTracking = false;
  let fallbackTimer = null;
  let fallbackElapsed = 0;
  const cues = Array.isArray(config.comicCallout?.cues)
    ? [...config.comicCallout.cues].sort((a, b) => a.at - b.at)
    : [];

  const updateCalloutByTime = (sec) => {
    if (!calloutGroup || !calloutText || cues.length === 0) return;
    let activeCue = cues[0];
    for (const cue of cues) {
      if (sec >= cue.at) activeCue = cue;
    }
    calloutText.setAttribute('value', activeCue.text);
  };

  const syncCues = () => {
    if (!isTracking) return;
    if (audioEl && !audioEl.paused && Number.isFinite(audioEl.currentTime)) {
      updateCalloutByTime(audioEl.currentTime);
    }
  };

  audioEl?.addEventListener('timeupdate', syncCues);

  const startFallbackClock = () => {
    clearInterval(fallbackTimer);
    fallbackTimer = setInterval(() => {
      if (!isTracking) return;
      fallbackElapsed += 0.25;
      updateCalloutByTime(fallbackElapsed);
    }, 250);
  };

  const stopFallbackClock = () => {
    clearInterval(fallbackTimer);
    fallbackTimer = null;
  };

  const playMedia = async (withAudio) => {
    let videoStarted = false;
    if (animVideo) {
      animVideo.muted = true;
      animVideo.playsInline = true;
      try {
        await animVideo.play();
        videoStarted = true;
        refreshVideoTexture(sideVideoPlane);
      } catch (err) {
        console.warn('animVideo.play() gagal:', err);
      }
    }

    if (fxVisible && fxVideo) {
      try {
        await fxVideo.play();
      } catch (_) {}
    }

    if (statusEl && isTracking) {
      statusEl.textContent = videoStarted
        ? 'Mug terdeteksi — video AR aktif'
        : 'Ketuk tombol Ulangi / Timer Cue Saja untuk memutar video';
    }

    if (withAudio && hasAudio && audioEl) {
      try {
        await audioEl.play();
        stopFallbackClock();
        if (btnAudio) btnAudio.textContent = 'Jeda Ucapan';
        return;
      } catch (_) {
        startFallbackClock();
      }
    } else {
      startFallbackClock();
    }
  };

  const pauseMedia = () => {
    animVideo?.pause();
    fxVideo?.pause();
    audioEl?.pause();
    stopFallbackClock();
    if (btnAudio) btnAudio.textContent = hasAudio ? 'Putar Ucapan' : 'Timer Cue Saja';
  };

  targetEl?.addEventListener('targetFound', () => {
    isTracking = true;
    if (statusEl) statusEl.textContent = 'Mug terdeteksi — memuat video AR';
    calloutGroup?.setAttribute('visible', true);
    sideVideoPlane?.setAttribute('visible', sideVideoVisible);
    updateCalloutByTime(audioEl?.currentTime || fallbackElapsed);
    playMedia(false);
  });

  targetEl?.addEventListener('targetLost', () => {
    isTracking = false;
    if (statusEl) statusEl.textContent = 'Target hilang — arahkan ulang ke depan mug';
    calloutGroup?.setAttribute('visible', false);
    sideVideoPlane?.setAttribute('visible', false);
    pauseMedia();
  });

  btnAudio?.addEventListener('click', async () => {
    sideVideoPlane?.setAttribute('visible', sideVideoVisible);
    if (!hasAudio || !audioEl) {
      await playMedia(false);
      return;
    }
    if (audioEl.paused) {
      await playMedia(true);
    } else {
      audioEl.pause();
      btnAudio.textContent = 'Putar Ucapan';
      startFallbackClock();
    }
  });

  btnReplay?.addEventListener('click', async () => {
    isTracking = true;
    calloutGroup?.setAttribute('visible', true);
    sideVideoPlane?.setAttribute('visible', sideVideoVisible);
    fallbackElapsed = 0;
    if (animVideo) animVideo.currentTime = 0;
    if (fxVideo) fxVideo.currentTime = 0;
    if (audioEl) audioEl.currentTime = 0;
    updateCalloutByTime(0);
    await playMedia(hasAudio);
  });
}

loadConfig()
  .then(initEngine)
  .catch((err) => {
    console.error(err);
    const statusEl = document.querySelector('#status-text');
    if (statusEl) statusEl.textContent = 'Error memuat config/scene.json';
  });
