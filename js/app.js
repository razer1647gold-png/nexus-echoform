/* ============================================================
   NEXUS ECHOFORM — MAIN APPLICATION CONTROLLER
   Updated controller for the existing GitHub Pages project.

   Works with:
   - js/audio-engine.js   (window.NexusAudio)
   - js/library.js        (window.NexusLibrary)
   - js/visualizer.js     (window.NexusVisualizer)
   - js/visualizer-bridge.js (setActive compatibility)

   Main improvements:
   - Correct .screen.active navigation
   - Fully wired Settings screen and import button
   - Library search, count, empty and no-results states
   - Safer track rendering and delete handling
   - Playback, shuffle, repeat, seeking and iOS-friendly fallbacks
   - Persistent volume and reduced-motion preferences
   - One-time event binding and guarded initialization
   ============================================================ */

(() => {
  "use strict";

  const STORAGE_KEYS = Object.freeze({
    volume: "nexus_echoform_volume",
    muted: "nexus_echoform_muted",
    shuffle: "nexus_echoform_shuffle",
    repeat: "nexus_echoform_repeat",
    reducedMotion: "nexus_echoform_reduced_motion"
  });

  const DEFAULT_VOLUME = 0.85;
  const SCREEN_IDS = Object.freeze({
    home: "homeScreen",
    library: "libraryScreen",
    studio: "studioScreen",
    settings: "settingsScreen"
  });

  const state = {
    initialized: false,
    initializing: false,
    tracks: [],
    currentTrackId: null,
    currentTrack: null,
    shuffle: false,
    repeat: "off",
    currentScreen: "home",
    searchQuery: "",
    importBusy: false,
    loadToken: 0,
    toastTimer: null,
    unsubscribe: [],
    volume: DEFAULT_VOLUME,
    muted: false,
    reducedMotion: false
  };

  const elements = Object.create(null);

  /* ----------------------------------------------------------
     SMALL UTILITIES
  ---------------------------------------------------------- */

  const byId = (id) => document.getElementById(id);

  function cacheElements() {
    const ids = [
      "app",
      "homeScreen",
      "libraryScreen",
      "studioScreen",
      "settingsScreen",
      "audioPlayer",
      "trackTitle",
      "artistName",
      "seekBar",
      "currentTime",
      "duration",
      "playButton",
      "previousButton",
      "nextButton",
      "shuffleButton",
      "repeatButton",
      "importButton",
      "musicInput",
      "emptyLibrary",
      "trackList",
      "studioBackButton",
      "settingsBackButton"
    ];

    for (const id of ids) elements[id] = byId(id);

    elements.environmentName =
      elements.homeScreen?.querySelector(".environment-copy h3") || null;
    elements.environmentDescription =
      elements.homeScreen?.querySelector(".environment-copy p") || null;
  }

  function readStoredValue(key, fallback = null) {
    try {
      const value = window.localStorage.getItem(key);
      return value === null ? fallback : value;
    } catch (error) {
      console.warn("[NEXUS] Local preference could not be read:", error);
      return fallback;
    }
  }

  function writeStoredValue(key, value) {
    try {
      window.localStorage.setItem(key, String(value));
      return true;
    } catch (error) {
      console.warn("[NEXUS] Local preference could not be saved:", error);
      return false;
    }
  }

  function clamp(value, min, max) {
    const number = Number(value);
    if (!Number.isFinite(number)) return min;
    return Math.min(max, Math.max(min, number));
  }

  function safeTrackName(track) {
    return track?.title || track?.filename || "Unknown Track";
  }

  function formatTime(value) {
    const seconds = Number(value);
    if (!Number.isFinite(seconds) || seconds < 0) return "0:00";
    const total = Math.floor(seconds);
    const minutes = Math.floor(total / 60);
    const remainder = total % 60;
    return `${minutes}:${String(remainder).padStart(2, "0")}`;
  }

  function formatBytes(value) {
    const bytes = Number(value);
    if (!Number.isFinite(bytes) || bytes <= 0) return "0 B";
    const units = ["B", "KB", "MB", "GB", "TB"];
    const index = Math.min(
      Math.floor(Math.log(bytes) / Math.log(1024)),
      units.length - 1
    );
    const amount = bytes / Math.pow(1024, index);
    return `${amount.toFixed(index === 0 ? 0 : 1)} ${units[index]}`;
  }

  function getTrackDuration(track) {
    return Number(track?.durationSeconds ?? track?.duration ?? 0);
  }

  function showToast(message, duration = 2600) {
    let toast = byId("nexusToast");

    if (!toast) {
      toast = document.createElement("div");
      toast.id = "nexusToast";
      toast.setAttribute("role", "status");
      toast.setAttribute("aria-live", "polite");
      Object.assign(toast.style, {
        position: "fixed",
        zIndex: "120",
        left: "50%",
        bottom: "calc(104px + env(safe-area-inset-bottom, 0px))",
        transform: "translate(-50%, 12px)",
        maxWidth: "calc(100vw - 36px)",
        padding: "13px 18px",
        border: "1px solid rgba(210, 174, 255, .25)",
        borderRadius: "16px",
        background: "rgba(20, 14, 32, .96)",
        color: "#fffaff",
        boxShadow: "0 16px 50px rgba(0,0,0,.35)",
        backdropFilter: "blur(22px)",
        WebkitBackdropFilter: "blur(22px)",
        fontSize: "12px",
        lineHeight: "1.45",
        textAlign: "center",
        opacity: "0",
        pointerEvents: "none",
        transition: "opacity .2s ease, transform .2s ease"
      });
      document.body.appendChild(toast);
    }

    toast.textContent = String(message || "NEXUS ECHOFORM");
    toast.style.opacity = "1";
    toast.style.transform = "translate(-50%, 0)";

    window.clearTimeout(state.toastTimer);
    state.toastTimer = window.setTimeout(() => {
      toast.style.opacity = "0";
      toast.style.transform = "translate(-50%, 12px)";
    }, duration);
  }

  function emitScreenChange(screenName) {
    document.dispatchEvent(new CustomEvent("nexus:screenchange", {
      detail: { screen: screenName }
    }));
  }

  /* ----------------------------------------------------------
     SMALL UI ENHANCEMENTS
  ---------------------------------------------------------- */

  function injectControllerStyles() {
    if (byId("nexus-controller-styles")) return;

    const style = document.createElement("style");
    style.id = "nexus-controller-styles";
    style.textContent = `
      .screen[aria-hidden="true"] { pointer-events: none; }
      .nexus-library-tools { display:flex; align-items:center; gap:10px; margin:18px 0 8px; }
      .nexus-library-search { width:100%; min-width:0; padding:14px 16px; border:1px solid rgba(194,145,255,.24); border-radius:16px; outline:none; background:rgba(28,19,43,.78); color:#fffaff; font:inherit; font-size:13px; box-shadow:inset 0 1px 0 rgba(255,255,255,.04); }
      .nexus-library-search::placeholder { color:#8f829f; }
      .nexus-library-count { flex:0 0 auto; color:#b9a9cc; font-size:9px; font-weight:800; letter-spacing:.14em; white-space:nowrap; }
      .nexus-track-row { display:flex; align-items:center; gap:8px; width:100%; }
      .nexus-track-row .track-item { flex:1; min-width:0; }
      .nexus-track-row .track-item[aria-current="true"] { border-color:rgba(244,212,155,.68); background:rgba(80,54,100,.50); }
      .nexus-track-delete { width:42px; min-width:42px; height:46px; border:1px solid rgba(194,145,255,.18); border-radius:13px; background:rgba(255,255,255,.035); color:#b8a9ca; font-size:20px; }
      .nexus-track-delete:active { transform:scale(.96); }
      .nexus-setting-row { padding:17px 0; border-bottom:1px solid rgba(194,145,255,.16); }
      .nexus-setting-head { display:flex; align-items:center; justify-content:space-between; gap:12px; margin-bottom:11px; color:#e9e0f2; font-size:12px; }
      .nexus-setting-value { color:#f4d49b; font-variant-numeric:tabular-nums; font-weight:800; }
      .nexus-range { width:100%; accent-color:#b57aff; }
      .nexus-secondary-button { width:100%; margin-top:12px; padding:13px 15px; border:1px solid rgba(194,145,255,.22); border-radius:14px; background:rgba(255,255,255,.045); color:#eee5f7; font:inherit; font-size:11px; font-weight:800; letter-spacing:.08em; }
      .nexus-toggle-line { display:flex; align-items:center; justify-content:space-between; gap:16px; padding:15px 0; border-bottom:1px solid rgba(194,145,255,.16); color:#e9e0f2; font-size:12px; }
      .nexus-toggle-line input { width:21px; height:21px; accent-color:#b57aff; }
      .nexus-storage-meter { height:7px; margin-top:14px; overflow:hidden; border-radius:99px; background:rgba(255,255,255,.08); }
      .nexus-storage-meter span { display:block; width:0; height:100%; border-radius:inherit; background:linear-gradient(90deg,#9860e4,#f2d19a); transition:width .25s ease; }
      .nexus-studio-tools { display:flex; align-items:center; justify-content:space-between; gap:12px; margin:10px 0 4px; }
      .nexus-studio-tools label { color:#c7b7d9; font-size:10px; letter-spacing:.1em; }
      .nexus-mode-select { max-width:58%; padding:10px 12px; border:1px solid rgba(194,145,255,.25); border-radius:12px; background:#1c132b; color:#f6efff; font:inherit; font-size:11px; }
      .nexus-muted-note { color:#b6a9c8; font-size:11px; line-height:1.7; }
      .nav-button[aria-current="page"] { color:#f4d49b; }
      .control-button.is-active { color:#f4d49b; filter:drop-shadow(0 0 9px rgba(244,212,155,.35)); }
      #nexusToast { -webkit-font-smoothing:antialiased; }
      @media (prefers-reduced-motion: reduce) { .nexus-storage-meter span { transition:none; } }
    `;
    document.head.appendChild(style);
  }

  function buildLibraryTools() {
    const screen = elements.libraryScreen;
    if (!screen) return;

    let tools = byId("nexusLibraryTools");
    if (!tools) {
      tools = document.createElement("div");
      tools.id = "nexusLibraryTools";
      tools.className = "nexus-library-tools";

      const search = document.createElement("input");
      search.id = "nexusLibrarySearch";
      search.className = "nexus-library-search";
      search.type = "search";
      search.placeholder = "Search your sound universe";
      search.autocomplete = "off";
      search.setAttribute("aria-label", "Search music library");

      const count = document.createElement("span");
      count.id = "nexusLibraryCount";
      count.className = "nexus-library-count";
      count.textContent = "0 TRACKS";

      tools.append(search, count);
      const heading = screen.querySelector(".screen-heading");
      if (heading) heading.insertAdjacentElement("afterend", tools);
      else screen.prepend(tools);

      search.addEventListener("input", () => {
        state.searchQuery = search.value.trim().toLocaleLowerCase();
        renderLibrary();
      });
    }

    elements.librarySearch = byId("nexusLibrarySearch");
    elements.libraryCount = byId("nexusLibraryCount");
  }

  function buildStudioTools() {
    const screen = elements.studioScreen;
    const canvas = screen?.querySelector("#visualizerCanvas, #visualizer");
    const card = canvas?.closest(".studio-card");
    if (!card || byId("nexusVisualizerMode")) return;

    const tools = document.createElement("div");
    tools.className = "nexus-studio-tools";

    const label = document.createElement("label");
    label.htmlFor = "nexusVisualizerMode";
    label.textContent = "VISUAL FIELD";

    const select = document.createElement("select");
    select.id = "nexusVisualizerMode";
    select.className = "nexus-mode-select";
    select.setAttribute("aria-label", "Visualizer style");

    for (const [value, labelText] of [
      ["orbital", "Orbital energy"],
      ["spectrum", "Spectrum"],
      ["waveform", "Waveform"]
    ]) {
      const option = document.createElement("option");
      option.value = value;
      option.textContent = labelText;
      select.appendChild(option);
    }

    select.addEventListener("change", () => {
      const changed = window.NexusVisualizer?.setMode?.(select.value);
      if (changed !== false) showToast(`Visual field: ${select.options[select.selectedIndex].text}`);
    });

    tools.append(label, select);
    card.insertBefore(tools, canvas);
    elements.visualizerMode = select;
  }

  function buildSettingsScreen() {
    const screen = elements.settingsScreen;
    if (!screen) return;

    /* Replace the old static placeholder with controls that are
       connected to the real audio/library APIs. */
    screen.innerHTML = `
      <button class="back-button" id="settingsBackButton" type="button">← BACK TO HOME</button>
      <div class="screen-heading">
        <div class="eyebrow">PERSONAL CONFIGURATION</div>
        <h1>Settings.</h1>
        <p>Shape the way your sound universe feels.</p>
      </div>

      <section class="studio-card" aria-labelledby="settingsAudioTitle">
        <div class="panel-label" id="settingsAudioTitle">AUDIO OUTPUT</div>
        <div class="nexus-setting-row">
          <div class="nexus-setting-head">
            <label for="masterVolume">MASTER VOLUME</label>
            <output class="nexus-setting-value" id="volumeValue">85%</output>
          </div>
          <input class="nexus-range" id="masterVolume" type="range" min="0" max="1" step="0.01" value="0.85" aria-label="Master volume">
          <button class="nexus-secondary-button" id="muteButton" type="button">MUTE OUTPUT</button>
        </div>
        <p class="nexus-muted-note">The app volume control adjusts the player output. Your iPhone's hardware volume remains available.</p>
      </section>

      <section class="studio-card" aria-labelledby="settingsExperienceTitle">
        <div class="panel-label" id="settingsExperienceTitle">LISTENING EXPERIENCE</div>
        <label class="nexus-toggle-line" for="reducedMotionToggle">
          <span><strong>Reduced motion</strong><br><small class="nexus-muted-note">Use fewer animated effects.</small></span>
          <input id="reducedMotionToggle" type="checkbox">
        </label>
      </section>

      <section class="studio-card" aria-labelledby="settingsStorageTitle">
        <div class="panel-label" id="settingsStorageTitle">ON-DEVICE MUSIC STORAGE</div>
        <p class="nexus-muted-note" id="storageInfo">Checking browser storage…</p>
        <div class="nexus-storage-meter" aria-hidden="true"><span id="storageMeterFill"></span></div>
        <div class="nexus-setting-head" style="margin-top:15px;margin-bottom:0;">
          <span>YOUR COLLECTION</span>
          <strong class="nexus-setting-value" id="settingsTrackCount">0 TRACKS</strong>
        </div>
        <button class="nexus-secondary-button" id="storageRefreshButton" type="button">REFRESH STORAGE DETAILS</button>
        <button class="nexus-secondary-button" id="settingsImportButton" type="button">＋ IMPORT MUSIC</button>
      </section>

      <section class="studio-card">
        <div class="panel-label">APP IDENTITY</div>
        <h2>NEXUS ECHOFORM</h2>
        <p class="nexus-muted-note">Your personal sound universe. Your music stays in this browser on this device; it is not uploaded to a music server.</p>
        <p class="nexus-muted-note">Important: clearing Safari website data can remove locally stored music.</p>
      </section>
    `;

    elements.settingsBackButton = byId("settingsBackButton");
    elements.masterVolume = byId("masterVolume");
    elements.volumeValue = byId("volumeValue");
    elements.muteButton = byId("muteButton");
    elements.reducedMotionToggle = byId("reducedMotionToggle");
    elements.storageInfo = byId("storageInfo");
    elements.storageMeterFill = byId("storageMeterFill");
    elements.storageRefreshButton = byId("storageRefreshButton");
    elements.settingsImportButton = byId("settingsImportButton");
    elements.settingsTrackCount = byId("settingsTrackCount");
  }

  /* ----------------------------------------------------------
     NAVIGATION
  ---------------------------------------------------------- */

  function showScreen(screenName) {
    const screenId = SCREEN_IDS[screenName];
    const selected = screenId ? byId(screenId) : null;

    if (!selected) {
      showToast("This section is not available yet.");
      return false;
    }

    for (const [name, id] of Object.entries(SCREEN_IDS)) {
      const screen = byId(id);
      if (!screen) continue;
      const active = name === screenName;
      screen.classList.toggle("active", active);
      screen.setAttribute("aria-hidden", String(!active));
    }

    state.currentScreen = screenName;

    document.querySelectorAll("[data-screen]").forEach((button) => {
      const active = button.dataset.screen === screenName;
      if (button.classList.contains("nav-button")) {
        button.classList.toggle("active", active);
        if (active) button.setAttribute("aria-current", "page");
        else button.removeAttribute("aria-current");
      }
    });

    if (screenName === "library") refreshLibrary();
    if (screenName === "settings") refreshStorageInfo();

    if (window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) {
      window.scrollTo(0, 0);
    } else {
      window.scrollTo({ top: 0, behavior: "smooth" });
    }

    emitScreenChange(screenName);
    return true;
  }

  function setupNavigation() {
    document.querySelectorAll("[data-screen]").forEach((button) => {
      if (button.dataset.nexusNavigationBound === "true") return;
      button.dataset.nexusNavigationBound = "true";
      button.addEventListener("click", () => showScreen(button.dataset.screen));
    });

    elements.studioBackButton?.addEventListener("click", () => showScreen("home"));
    elements.settingsBackButton?.addEventListener("click", () => showScreen("home"));
  }

  /* ----------------------------------------------------------
     PLAYER DISPLAY AND SEEKING
  ---------------------------------------------------------- */

  function updateTrackDisplay(track) {
    if (!track) {
      if (elements.trackTitle) elements.trackTitle.textContent = "Nothing playing yet";
      if (elements.artistName) elements.artistName.textContent = "Add your first track to begin";
      if (elements.environmentName) elements.environmentName.textContent = "ECHOFORM";
      if (elements.environmentDescription) elements.environmentDescription.textContent = "Your music. Your space.";
      return;
    }

    if (elements.trackTitle) elements.trackTitle.textContent = safeTrackName(track);
    if (elements.artistName) elements.artistName.textContent = track.artist || "Unknown Artist";
    if (elements.environmentName) elements.environmentName.textContent = track.album || "Dreamscape";
    if (elements.environmentDescription) elements.environmentDescription.textContent = track.filename || "Now resonating in your universe.";
  }

  function updateProgress(audioState) {
    if (!audioState) return;

    const current = Number(audioState.currentTime) || 0;
    const duration = Number(audioState.duration) || 0;

    if (elements.currentTime) elements.currentTime.textContent = formatTime(current);
    if (elements.duration) elements.duration.textContent = formatTime(duration);

    if (elements.seekBar) {
      const percentage = duration > 0 ? clamp((current / duration) * 100, 0, 100) : 0;
      elements.seekBar.value = String(percentage);
      elements.seekBar.style.setProperty("--seek-progress", `${percentage}%`);
      elements.seekBar.disabled = !(duration > 0);
    }
  }

  function updatePlaybackButton(playing) {
    const button = elements.playButton;
    if (!button) return;

    button.setAttribute("aria-label", playing ? "Pause" : "Play");
    button.setAttribute("aria-pressed", String(Boolean(playing)));
    button.classList.toggle("is-playing", Boolean(playing));

    const svg = button.querySelector("svg");
    if (svg) {
      svg.innerHTML = playing
        ? '<path d="M7 5h4v14H7zM15 5h4v14h-4z" />'
        : '<path d="M8 5v14l11-7z" />';
    } else {
      button.textContent = playing ? "Ⅱ" : "▶";
    }
  }

  function setupSeeking() {
    const seekBar = elements.seekBar;
    if (!seekBar) return;

    seekBar.addEventListener("input", () => {
      const audioState = window.NexusAudio?.getState?.();
      const duration = Number(audioState?.duration) || 0;
      if (duration > 0 && elements.currentTime) {
        elements.currentTime.textContent = formatTime(duration * (Number(seekBar.value) / 100));
      }
    });

    seekBar.addEventListener("change", () => {
      const audioState = window.NexusAudio?.getState?.();
      const duration = Number(audioState?.duration) || 0;
      if (duration <= 0) return;
      const percentage = clamp(Number(seekBar.value) / 100, 0, 1);
      window.NexusAudio.seek(duration * percentage);
    });
  }

  async function togglePlayback() {
    if (!state.currentTrackId) {
      if (state.tracks.length) {
        showScreen("library");
        showToast("Choose a track from your library first.");
      } else {
        showScreen("library");
        showToast("Import your first music file to begin.");
      }
      return;
    }

    try {
      await window.NexusAudio.togglePlayback();
      updatePlaybackButton(window.NexusAudio.getState().playing);
    } catch (error) {
      updatePlaybackButton(false);
      showToast(error?.message || "Playback could not start. Tap Play again.");
    }
  }

  /* ----------------------------------------------------------
     TRACK LOADING AND QUEUE
  ---------------------------------------------------------- */

  async function loadTrack(trackId, options = {}) {
    const autoplay = Boolean(options.autoplay);
    const announce = options.announce !== false;
    if (!trackId) return false;

    const token = ++state.loadToken;

    try {
      const storedTrack = await window.NexusLibrary.getTrack(trackId);
      if (token !== state.loadToken) return false;

      if (!storedTrack || !storedTrack.blob) {
        showToast("This audio file is no longer available in your library.");
        return false;
      }

      const audioURL = await window.NexusLibrary.getAudioURL(trackId);
      if (token !== state.loadToken) return false;

      window.NexusAudio.load(audioURL, {
        id: storedTrack.id,
        title: storedTrack.title,
        artist: storedTrack.artist,
        album: storedTrack.album,
        artwork: storedTrack.artwork,
        filename: storedTrack.filename,
        duration: storedTrack.duration
      });

      state.currentTrackId = storedTrack.id;
      state.currentTrack = storedTrack;
      updateTrackDisplay(storedTrack);
      updatePlaybackButton(false);
      updateProgress({ currentTime: 0, duration: 0 });
      renderLibrary();

      if (announce) showToast(`Loaded: ${safeTrackName(storedTrack)}`);

      if (autoplay) {
        try {
          await window.NexusAudio.play();
        } catch (error) {
          /* iOS Safari may require a fresh direct tap after an
             IndexedDB read. The selected track remains loaded. */
          console.warn("[NEXUS] Auto-play was blocked:", error);
          showToast("Track is ready. Tap Play to start listening.");
        }
      }

      return true;
    } catch (error) {
      console.error("[NEXUS] Track loading failed:", error);
      showToast(error?.message || "Could not load this track.");
      return false;
    }
  }

  function getNextTrackId() {
    const ids = state.tracks.map((track) => track.id).filter(Boolean);
    if (!ids.length) return null;

    if (state.shuffle && ids.length > 1) {
      const options = ids.filter((id) => id !== state.currentTrackId);
      return options[Math.floor(Math.random() * options.length)] || ids[0];
    }

    const index = ids.indexOf(state.currentTrackId);
    if (index < 0) return ids[0];
    if (index + 1 < ids.length) return ids[index + 1];
    return state.repeat === "all" ? ids[0] : null;
  }

  function getPreviousTrackId() {
    const ids = state.tracks.map((track) => track.id).filter(Boolean);
    if (!ids.length) return null;

    if (state.shuffle && ids.length > 1) {
      const options = ids.filter((id) => id !== state.currentTrackId);
      return options[Math.floor(Math.random() * options.length)] || ids[0];
    }

    const index = ids.indexOf(state.currentTrackId);
    if (index <= 0) return state.repeat === "all" ? ids[ids.length - 1] : ids[0];
    return ids[index - 1];
  }

  async function playNextTrack() {
    const nextId = getNextTrackId();
    if (!nextId) {
      updatePlaybackButton(false);
      showToast("You have reached the end of your library.");
      return false;
    }
    return loadTrack(nextId, { autoplay: true, announce: false });
  }

  async function playPreviousTrack() {
    const audioState = window.NexusAudio.getState();
    if (Number(audioState.currentTime) > 3) {
      window.NexusAudio.seek(0);
      return true;
    }
    const previousId = getPreviousTrackId();
    if (!previousId) return false;
    return loadTrack(previousId, { autoplay: true, announce: false });
  }

  function updateShuffleButton() {
    const button = elements.shuffleButton;
    if (!button) return;
    button.classList.toggle("is-active", state.shuffle);
    button.setAttribute("aria-pressed", String(state.shuffle));
    button.setAttribute("aria-label", state.shuffle ? "Shuffle on" : "Shuffle off");
    button.title = state.shuffle ? "Shuffle on" : "Shuffle off";
  }

  function updateRepeatButton() {
    const button = elements.repeatButton;
    if (!button) return;
    button.classList.toggle("is-active", state.repeat !== "off");
    button.dataset.repeat = state.repeat;
    button.setAttribute("aria-pressed", String(state.repeat !== "off"));
    button.setAttribute("aria-label", `Repeat ${state.repeat}`);
    button.title = `Repeat ${state.repeat}`;
  }

  function cycleRepeat() {
    const order = ["off", "all", "one"];
    const index = order.indexOf(state.repeat);
    state.repeat = order[(index + 1) % order.length];
    writeStoredValue(STORAGE_KEYS.repeat, state.repeat);
    updateRepeatButton();
    showToast(`Repeat ${state.repeat}`);
  }

  function setupPlaybackControls() {
    elements.playButton?.addEventListener("click", togglePlayback);
    elements.nextButton?.addEventListener("click", playNextTrack);
    elements.previousButton?.addEventListener("click", playPreviousTrack);

    elements.shuffleButton?.addEventListener("click", () => {
      state.shuffle = !state.shuffle;
      writeStoredValue(STORAGE_KEYS.shuffle, state.shuffle);
      updateShuffleButton();
      showToast(state.shuffle ? "Shuffle enabled" : "Shuffle disabled");
    });

    elements.repeatButton?.addEventListener("click", cycleRepeat);
    setupSeeking();
  }

  /* ----------------------------------------------------------
     MUSIC IMPORT
  ---------------------------------------------------------- */

  function openMusicPicker() {
    if (!elements.musicInput || state.importBusy) return;
    elements.musicInput.click();
  }

  function getImportButtons() {
    return [
      byId("importButton"),
      byId("settingsImportButton"),
      elements.emptyLibrary?.querySelector("button")
    ].filter(Boolean);
  }

  async function handleMusicFiles() {
    const files = Array.from(elements.musicInput?.files || []);
    if (!files.length || state.importBusy) return;

    state.importBusy = true;
    const buttons = getImportButtons();
    const originalLabels = new Map();

    buttons.forEach((button) => {
      originalLabels.set(button, button.textContent);
      button.removeAttribute("onclick");
      button.disabled = true;
      button.textContent = "IMPORTING…";
    });

    try {
      const result = await window.NexusLibrary.importFiles(files);
      await refreshLibrary();

      const imported = result?.imported?.length || 0;
      const duplicates = result?.duplicates?.length || 0;
      const errors = result?.errors?.length || 0;

      if (imported > 0 && !state.currentTrackId) {
        const first = result.imported[0];
        await loadTrack(first.id, { autoplay: false, announce: false });
      }

      if (imported > 0) {
        showToast(`${imported} track${imported === 1 ? "" : "s"} added. Select Play when ready.`);
      } else if (duplicates > 0 && errors === 0) {
        showToast("Those files are already in your library.");
      } else if (errors > 0) {
        const detail = result.errors[0]?.message;
        showToast(detail || "Some files could not be imported.", 3800);
      } else {
        showToast("No supported audio files were added.");
      }
    } catch (error) {
      console.error("[NEXUS] Import failed:", error);
      showToast(error?.message || "Music import failed.", 3800);
    } finally {
      state.importBusy = false;
      buttons.forEach((button) => {
        button.disabled = false;
        button.textContent = originalLabels.get(button) || "IMPORT MUSIC";
      });
      if (elements.musicInput) elements.musicInput.value = "";
    }
  }

  function setupMusicImport() {
    for (const button of getImportButtons()) {
      button.removeAttribute("onclick");
      if (button.dataset.nexusImportBound === "true") continue;
      button.dataset.nexusImportBound = "true";
      button.type = "button";
      button.addEventListener("click", openMusicPicker);
    }

    if (elements.musicInput && elements.musicInput.dataset.nexusImportBound !== "true") {
      elements.musicInput.dataset.nexusImportBound = "true";
      elements.musicInput.addEventListener("change", handleMusicFiles);
    }
  }

  /* ----------------------------------------------------------
     LIBRARY DISPLAY
  ---------------------------------------------------------- */

  function createTrackElement(track) {
    const row = document.createElement("div");
    row.className = "nexus-track-row";

    const playButton = document.createElement("button");
    playButton.type = "button";
    playButton.className = "track-item";
    playButton.setAttribute("aria-label", `Play ${safeTrackName(track)}`);
    playButton.setAttribute("aria-current", String(track.id === state.currentTrackId));

    const art = document.createElement("span");
    art.className = "track-art";
    art.setAttribute("aria-hidden", "true");
    art.textContent = track.id === state.currentTrackId ? "◉" : "♫";

    const details = document.createElement("span");
    details.className = "track-details";

    const title = document.createElement("strong");
    title.textContent = safeTrackName(track);

    const artist = document.createElement("span");
    artist.textContent = track.artist || "Unknown Artist";

    details.append(title, artist);

    const duration = document.createElement("span");
    duration.className = "track-duration";
    duration.textContent = formatTime(getTrackDuration(track));

    playButton.append(art, details, duration);
    playButton.addEventListener("click", async () => {
      if (track.id === state.currentTrackId) {
        const audioState = window.NexusAudio.getState();
        if (audioState.playing) window.NexusAudio.pause();
        else {
          try {
            await window.NexusAudio.play();
          } catch (error) {
            showToast(error?.message || "Tap Play to resume this track.");
          }
        }
        return;
      }
      const loaded = await loadTrack(track.id, { autoplay: true });
      if (loaded) showScreen("home");
    });

    const deleteButton = document.createElement("button");
    deleteButton.type = "button";
    deleteButton.className = "nexus-track-delete";
    deleteButton.textContent = "×";
    deleteButton.setAttribute("aria-label", `Remove ${safeTrackName(track)}`);
    deleteButton.title = "Remove from library";
    deleteButton.addEventListener("click", async () => {
      const confirmed = window.confirm(`Remove “${safeTrackName(track)}” from your NEXUS library?`);
      if (!confirmed) return;

      try {
        if (track.id === state.currentTrackId) {
          state.loadToken += 1;
          window.NexusAudio.pause();
          const audioElement = window.NexusAudio.getAudioElement?.();
          if (audioElement) {
            audioElement.removeAttribute("src");
            audioElement.load();
          }
          state.currentTrackId = null;
          state.currentTrack = null;
          updateTrackDisplay(null);
          updatePlaybackButton(false);
          updateProgress({ currentTime: 0, duration: 0 });
        }

        await window.NexusLibrary.deleteTrack(track.id);
        window.NexusLibrary.revokeAudioURL?.(track.id);
        await refreshLibrary();
        showToast("Track removed from your library.");
      } catch (error) {
        console.error("[NEXUS] Track removal failed:", error);
        showToast(error?.message || "Could not remove this track.");
      }
    });

    row.append(playButton, deleteButton);
    return row;
  }

  function renderLibrary() {
    const trackList = elements.trackList;
    if (!trackList) return;

    const query = state.searchQuery;
    const filtered = state.tracks.filter((track) => {
      if (!query) return true;
      const haystack = [track.title, track.artist, track.album, track.filename]
        .filter(Boolean)
        .join(" ")
        .toLocaleLowerCase();
      return haystack.includes(query);
    });

    if (elements.libraryCount) {
      elements.libraryCount.textContent = `${state.tracks.length} ${state.tracks.length === 1 ? "TRACK" : "TRACKS"}`;
    }
    if (elements.settingsTrackCount) {
      elements.settingsTrackCount.textContent = `${state.tracks.length} ${state.tracks.length === 1 ? "TRACK" : "TRACKS"}`;
    }

    if (elements.emptyLibrary) {
      elements.emptyLibrary.style.display = state.tracks.length === 0 ? "block" : "none";
    }

    trackList.replaceChildren();

    if (!state.tracks.length) {
      trackList.style.display = "none";
      return;
    }

    trackList.style.display = "flex";

    if (!filtered.length) {
      const empty = document.createElement("p");
      empty.className = "studio-placeholder";
      empty.textContent = "No tracks match that search. Try another title or artist.";
      trackList.appendChild(empty);
      return;
    }

    for (const track of filtered) trackList.appendChild(createTrackElement(track));
  }

  async function refreshLibrary() {
    if (!elements.trackList || !window.NexusLibrary) return;

    try {
      state.tracks = await window.NexusLibrary.getAll();
      renderLibrary();
      return state.tracks;
    } catch (error) {
      console.error("[NEXUS] Could not load library:", error);
      elements.trackList.replaceChildren();
      elements.trackList.style.display = "flex";

      const message = document.createElement("p");
      message.className = "studio-placeholder";
      message.textContent = error?.message || "Your music library could not be opened. Check Safari storage settings.";
      elements.trackList.appendChild(message);
      if (elements.emptyLibrary) elements.emptyLibrary.style.display = "none";
      showToast("The local music library could not be opened.", 3500);
      return [];
    }
  }

  /* ----------------------------------------------------------
     SETTINGS
  ---------------------------------------------------------- */

  function updateVolumeDisplay(value) {
    if (elements.volumeValue) {
      elements.volumeValue.textContent = `${Math.round(clamp(value, 0, 1) * 100)}%`;
    }
  }

  function updateMuteButton() {
    if (!elements.muteButton) return;
    elements.muteButton.textContent = state.muted ? "UNMUTE OUTPUT" : "MUTE OUTPUT";
    elements.muteButton.setAttribute("aria-pressed", String(state.muted));
  }

  async function refreshStorageInfo() {
    if (!elements.storageInfo || !window.NexusLibrary) return;

    elements.storageInfo.textContent = "Checking local browser storage…";
    try {
      const estimate = await window.NexusLibrary.getStorageEstimate();
      if (!estimate?.supported) {
        elements.storageInfo.textContent = "Storage usage details are not available in this browser. Your library can still work.";
        if (elements.storageMeterFill) elements.storageMeterFill.style.width = "0%";
        return;
      }

      const usage = Number(estimate.usage) || 0;
      const quota = Number(estimate.quota) || 0;
      const percentage = quota > 0 ? clamp((usage / quota) * 100, 0, 100) : 0;

      elements.storageInfo.textContent = quota > 0
        ? `${formatBytes(usage)} used of approximately ${formatBytes(quota)} browser storage.`
        : `${formatBytes(usage)} currently used by this site's stored data.`;

      if (elements.storageMeterFill) elements.storageMeterFill.style.width = `${percentage}%`;
    } catch (error) {
      elements.storageInfo.textContent = "Could not read browser storage information.";
      console.warn("[NEXUS] Storage estimate failed:", error);
    }
  }

  function setupSettings() {
    const savedVolumeRaw = readStoredValue(STORAGE_KEYS.volume, String(DEFAULT_VOLUME));
    const savedVolume = Number(savedVolumeRaw);
    state.volume = Number.isFinite(savedVolume) ? clamp(savedVolume, 0, 1) : DEFAULT_VOLUME;
    state.muted = readStoredValue(STORAGE_KEYS.muted, "false") === "true";

    window.NexusAudio.setVolume(state.volume);
    window.NexusAudio.setMuted(state.muted);

    if (elements.masterVolume) elements.masterVolume.value = String(state.volume);
    updateVolumeDisplay(state.volume);
    updateMuteButton();

    elements.masterVolume?.addEventListener("input", () => {
      state.volume = clamp(elements.masterVolume.value, 0, 1);
      state.muted = false;
      window.NexusAudio.setMuted(false);
      window.NexusAudio.setVolume(state.volume);
      writeStoredValue(STORAGE_KEYS.volume, state.volume);
      writeStoredValue(STORAGE_KEYS.muted, false);
      updateVolumeDisplay(state.volume);
      updateMuteButton();
    });

    elements.muteButton?.addEventListener("click", () => {
      state.muted = window.NexusAudio.toggleMute();
      writeStoredValue(STORAGE_KEYS.muted, state.muted);
      updateMuteButton();
      showToast(state.muted ? "Output muted" : "Output restored");
    });

    const systemReducedMotion = Boolean(window.matchMedia?.("(prefers-reduced-motion: reduce)").matches);
    const storedMotion = readStoredValue(STORAGE_KEYS.reducedMotion, null);
    state.reducedMotion = storedMotion === null ? systemReducedMotion : storedMotion === "true";

    if (elements.reducedMotionToggle) {
      elements.reducedMotionToggle.checked = state.reducedMotion;
      window.NexusVisualizer?.setReducedMotion?.(state.reducedMotion);
      elements.reducedMotionToggle.addEventListener("change", () => {
        state.reducedMotion = elements.reducedMotionToggle.checked;
        writeStoredValue(STORAGE_KEYS.reducedMotion, state.reducedMotion);
        window.NexusVisualizer?.setReducedMotion?.(state.reducedMotion);
        showToast(state.reducedMotion ? "Reduced motion enabled" : "Full motion enabled");
      });
    }

    elements.storageRefreshButton?.addEventListener("click", refreshStorageInfo);
  }

  /* ----------------------------------------------------------
     AUDIO ENGINE EVENTS
  ---------------------------------------------------------- */

  function setupAudioEvents() {
    const audio = window.NexusAudio;
    if (!audio || state.unsubscribe.length) return;

    state.unsubscribe.push(
      audio.on("play", () => updatePlaybackButton(true)),
      audio.on("playing", () => updatePlaybackButton(true)),
      audio.on("pause", () => updatePlaybackButton(false)),
      audio.on("ended", async () => {
        updatePlaybackButton(false);
        if (state.repeat === "one") {
          audio.seek(0);
          try {
            await audio.play();
          } catch (error) {
            showToast("Tap Play to replay this track.");
          }
          return;
        }
        await playNextTrack();
      }),
      audio.on("timeupdate", updateProgress),
      audio.on("loadedmetadata", updateProgress),
      audio.on("durationchange", updateProgress),
      audio.on("error", (detail) => {
        updatePlaybackButton(false);
        showToast(detail?.message || "This audio file could not be played.", 3600);
      }),
      audio.on("playerror", (detail) => {
        updatePlaybackButton(false);
        showToast(detail?.message || "Playback could not start. Tap Play again.", 3600);
      }),
      audio.on("warning", (detail) => {
        if (detail?.message) console.warn("[NEXUS Audio]", detail.message, detail.error || "");
      }),
      audio.on("nexttrack", playNextTrack),
      audio.on("previoustrack", playPreviousTrack)
    );
  }

  /* ----------------------------------------------------------
     APPLICATION STARTUP
  ---------------------------------------------------------- */

  async function init() {
    if (state.initialized || state.initializing) return;
    state.initializing = true;

    try {
      cacheElements();
      injectControllerStyles();

      if (!elements.app || !elements.audioPlayer) {
        throw new Error("The main NEXUS application structure is incomplete.");
      }
      if (!window.NexusAudio) throw new Error("The NEXUS audio engine did not load.");
      if (!window.NexusLibrary) throw new Error("The NEXUS music library did not load.");

      buildSettingsScreen();
      buildLibraryTools();
      buildStudioTools();

      /* Initialize the persistent audio element exactly once.
         The audio engine connects the analyser to the visualizer. */
      if (!window.NexusAudio.init(elements.audioPlayer)) {
        throw new Error("The audio engine could not initialize.");
      }

      await window.NexusLibrary.init();

      state.shuffle = readStoredValue(STORAGE_KEYS.shuffle, "false") === "true";
      const savedRepeat = readStoredValue(STORAGE_KEYS.repeat, "off");
      state.repeat = ["off", "all", "one"].includes(savedRepeat) ? savedRepeat : "off";
      updateShuffleButton();
      updateRepeatButton();

      setupNavigation();
      setupPlaybackControls();
      setupMusicImport();
      setupSettings();
      setupAudioEvents();

      await refreshLibrary();
      updateTrackDisplay(null);
      updatePlaybackButton(false);
      updateProgress({ currentTime: 0, duration: 0 });

      /* Ask the browser to keep this site's IndexedDB data when
         the browser supports persistent storage requests. */
      window.NexusLibrary.requestPersistence?.().catch(() => false);

      state.initialized = true;
      state.initializing = false;
      showScreen("home");
      console.info("[NEXUS ECHOFORM] Updated application initialized.");
      showToast("Welcome back to your sound universe.");
    } catch (error) {
      state.initializing = false;
      console.error("[NEXUS ECHOFORM] Initialization failed:", error);
      showToast(error?.message || "NEXUS could not start. Reload the page.", 4200);
    }
  }

  window.NexusApp = Object.freeze({
    init,
    showScreen,
    refreshLibrary,
    loadTrack,
    playNextTrack,
    playPreviousTrack,
    togglePlayback,
    getState() {
      return {
        initialized: state.initialized,
        currentScreen: state.currentScreen,
        currentTrackId: state.currentTrackId,
        trackCount: state.tracks.length,
        shuffle: state.shuffle,
        repeat: state.repeat,
        volume: state.volume,
        muted: state.muted
      };
    }
  });

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init, { once: true });
  } else {
    init();
  }
})();