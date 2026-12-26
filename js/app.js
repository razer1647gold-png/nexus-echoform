/**
 * ============================================================
 * NEXUS — ECHOFORM
 * MAIN APPLICATION CONTROLLER
 * Version: 1.0.0
 *
 * Connects:
 * - NexusAudio
 * - NexusLibrary
 * - NexusVisualizer
 *
 * Controls:
 * - Music playback
 * - Previous / next track
 * - Shuffle and repeat
 * - Music import
 * - Local music library
 * - Progress and seeking
 * - Navigation
 * - Settings
 * ============================================================
 */

(() => {
  "use strict";

  const state = {
    initialized: false,
    initializing: false,

    tracks: [],
    currentTrackId: null,

    shuffle: false,
    repeat: "off",

    currentScreen: "home",

    unsubscribe: [],
    toastTimeout: null
  };

  const elements = {};

  const STORAGE_KEYS = {
    volume: "nexus_echoform_volume",
    shuffle: "nexus_echoform_shuffle",
    repeat: "nexus_echoform_repeat"
  };

  /* ----------------------------------------------------------
     DOM HELPERS
  ---------------------------------------------------------- */

  function getElement(id) {
    const element = document.getElementById(id);

    if (!element) {
      console.warn(`[NEXUS] Element not found: ${id}`);
    }

    return element;
  }

  function cacheElements() {
    const ids = [
      "app",
      "homeScreen",
      "libraryScreen",
      "studioScreen",

      "libraryButton",
      "studioButton",

      "playButton",
      "previousButton",
      "nextButton",
      "shuffleButton",
      "repeatButton",

      "seekBar",
      "currentTime",
      "duration",

      "trackTitle",
      "artistName",
      "environmentName",

      "importButton",
      "musicInput",
      "trackList",

      "homeButton",
      "studioBackButton",
      "audioPlayer"
    ];

    for (const id of ids) {
      elements[id] = getElement(id);
    }
  }

  function createSettingsScreen() {
    const app = elements.app;

    if (!app || document.getElementById("settingsScreen")) {
      return;
    }

    const screen = document.createElement("section");

    screen.id = "settingsScreen";
    screen.className = "studio-screen hidden";

    screen.innerHTML = `
      <div class="eyebrow">PERSONALIZE YOUR UNIVERSE</div>

      <h2>Settings</h2>

      <p class="studio-description">
        Configure your listening experience.
      </p>

      <div class="studio-card">
        <span class="panel-label">MASTER VOLUME</span>

        <div style="
          display:flex;
          align-items:center;
          justify-content:space-between;
          gap:12px;
        ">
          <strong>Output level</strong>
          <span id="volumeValue" style="
            color:#d8b77b;
            font-size:13px;
            font-variant-numeric:tabular-nums;
          ">85%</span>
        </div>

        <input
          id="masterVolume"
          type="range"
          min="0"
          max="1"
          step="0.01"
          value="0.85"
          aria-label="Master volume"
          style="
            width:100%;
            accent-color:#b78aff;
            margin:14px 0;
          "
        />

        <button
          id="muteButton"
          class="studio-button"
          type="button"
          style="align-self:flex-start;"
        >MUTE OUTPUT</button>
      </div>

      <div class="studio-card" style="margin-top:16px;">
        <span class="panel-label">LOCAL STORAGE</span>

        <strong>Music library storage</strong>

        <p id="storageInfo">
          Checking available storage...
        </p>

        <button
          id="storageRefreshButton"
          class="studio-button"
          type="button"
          style="align-self:flex-start;"
        >REFRESH STORAGE</button>
      </div>

      <div class="studio-card" style="margin-top:16px;">
        <span class="panel-label">MOTION</span>

        <strong>Reduced motion</strong>

        <p>Reduce decorative animations when enabled.</p>

        <label style="
          display:flex;
          align-items:center;
          gap:12px;
          color:#d9d2e5;
          font-size:12px;
        ">
          <input
            id="reducedMotionToggle"
            type="checkbox"
            style="
              width:20px;
              height:20px;
              accent-color:#a477f5;
            "
          />
          Enable reduced motion
        </label>
      </div>

      <div class="studio-card" style="margin-top:16px;">
        <span class="panel-label">ABOUT</span>
        <strong>NEXUS ECHOFORM</strong>
        <p>
          Version 1.0.0<br>
          Your personal sound universe.
        </p>
      </div>

      <button
        class="back-button"
        id="settingsBackButton"
        type="button"
      >← BACK TO ECHOFORM</button>
    `;

    const nav = app.querySelector(".bottom-nav");

    if (nav) {
      app.insertBefore(screen, nav);
    } else {
      app.appendChild(screen);
    }

    elements.settingsScreen = screen;

    elements.masterVolume = screen.querySelector("#masterVolume");
    elements.volumeValue = screen.querySelector("#volumeValue");
    elements.muteButton = screen.querySelector("#muteButton");
    elements.storageInfo = screen.querySelector("#storageInfo");
    elements.storageRefreshButton = screen.querySelector("#storageRefreshButton");
    elements.reducedMotionToggle = screen.querySelector("#reducedMotionToggle");
    elements.settingsBackButton = screen.querySelector("#settingsBackButton");
  }

  /* ----------------------------------------------------------
     STORAGE HELPERS
  ---------------------------------------------------------- */

  function readStoredValue(key, fallback) {
    try {
      const value = localStorage.getItem(key);

      return value === null ? fallback : value;
    } catch (error) {
      console.warn("[NEXUS] Local settings unavailable:", error);
      return fallback;
    }
  }

  function saveStoredValue(key, value) {
    try {
      localStorage.setItem(key, String(value));
    } catch (error) {
      console.warn("[NEXUS] Could not save setting:", error);
    }
  }

  /* ----------------------------------------------------------
     GENERAL UTILITIES
  ---------------------------------------------------------- */

  function formatTime(seconds) {
    if (!Number.isFinite(seconds) || seconds < 0) {
      return "0:00";
    }

    const total = Math.floor(seconds);
    const minutes = Math.floor(total / 60);
    const remaining = total % 60;

    return `${minutes}:${String(remaining).padStart(2, "0")}`;
  }

  function formatBytes(bytes) {
    if (!Number.isFinite(bytes) || bytes <= 0) {
      return "0 B";
    }

    const units = ["B", "KB", "MB", "GB", "TB"];
    const index = Math.min(
      Math.floor(Math.log(bytes) / Math.log(1024)),
      units.length - 1
    );

    const value = bytes / Math.pow(1024, index);

    return `${value.toFixed(index === 0 ? 0 : 1)} ${units[index]}`;
  }

  function showToast(message, duration = 2600) {
    let toast = document.getElementById("nexusToast");

    if (!toast) {
      toast = document.createElement("div");

      toast.id = "nexusToast";
      toast.setAttribute("role", "status");
      toast.setAttribute("aria-live", "polite");

      Object.assign(toast.style, {
        position: "fixed",
        zIndex: "100",
        left: "50%",
        bottom: "calc(100px + env(safe-area-inset-bottom, 0px))",
        transform: "translateX(-50%) translateY(10px)",
        maxWidth: "calc(100vw - 36px)",
        padding: "13px 19px",
        border: "1px solid rgba(255,255,255,.14)",
        borderRadius: "14px",
        background: "rgba(25,19,38,.94)",
        color: "#f8f5ff",
        fontSize: "12px",
        lineHeight: "1.5",
        textAlign: "center",
        boxShadow: "0 12px 35px rgba(0,0,0,.35)",
        opacity: "0",
        pointerEvents: "none",
        transition: "opacity .2s ease, transform .2s ease",
        backdropFilter: "blur(18px)",
        WebkitBackdropFilter: "blur(18px)"
      });

      document.body.appendChild(toast);
    }

    toast.textContent = message;

    toast.style.opacity = "1";
    toast.style.transform = "translateX(-50%) translateY(0)";

    clearTimeout(state.toastTimeout);

    state.toastTimeout = setTimeout(() => {
      toast.style.opacity = "0";
      toast.style.transform = "translateX(-50%) translateY(10px)";
    }, duration);
  }

  function safeTrackName(track) {
    if (!track) return "Unknown Track";

    return track.title || track.filename || "Unknown Track";
  }

  /* ----------------------------------------------------------
     NAVIGATION
  ---------------------------------------------------------- */

  function showScreen(screenName) {
    const screens = {
      home: elements.homeScreen,
      library: elements.libraryScreen,
      studio: elements.studioScreen,
      settings: elements.settingsScreen
    };

    if (!screens[screenName]) {
      showToast("This section is not available.");
      return;
    }

    Object.entries(screens).forEach(([name, element]) => {
      if (!element) return;

      element.classList.toggle(
        "hidden",
        name !== screenName
      );
    });

    state.currentScreen = screenName;

    document.querySelectorAll(".nav-button").forEach((button) => {
      button.classList.toggle(
        "active",
        button.dataset.screen === screenName
      );
    });

    if (screenName === "library") {
      refreshLibrary();
    }

    if (screenName === "settings") {
      refreshStorageInfo();
    }

    window.scrollTo({
      top: 0,
      behavior: "smooth"
    });

    emitScreenChange(screenName);
  }

  function emitScreenChange(screenName) {
    document.dispatchEvent(
      new CustomEvent("nexus:screenchange", {
        detail: { screen: screenName }
      })
    );
  }

  function setupNavigation() {
    document.querySelectorAll("[data-screen]").forEach((button) => {
      button.addEventListener("click", () => {
        showScreen(button.dataset.screen);
      });
    });

    elements.libraryButton?.addEventListener("click", () => {
      showScreen("library");
    });

    elements.studioButton?.addEventListener("click", () => {
      showScreen("studio");
    });

    elements.homeButton?.addEventListener("click", () => {
      showScreen("home");
    });

    elements.studioBackButton?.addEventListener("click", () => {
      showScreen("home");
    });

    elements.settingsBackButton?.addEventListener("click", () => {
      showScreen("home");
    });
  }

  /* ----------------------------------------------------------
     TRACK DISPLAY
  ---------------------------------------------------------- */

  function updateTrackDisplay(track) {
    if (!track) return;

    if (elements.trackTitle) {
      elements.trackTitle.textContent =
        safeTrackName(track);
    }

    if (elements.artistName) {
      elements.artistName.textContent =
        track.artist || "Unknown Artist";
    }

    if (elements.environmentName) {
      elements.environmentName.textContent =
        track.album && track.album !== "Unknown Album"
          ? track.album
          : "Dreamscape";
    }

    if ("mediaSession" in navigator) {
      navigator.mediaSession.playbackState = "none";
    }
  }

  /* ----------------------------------------------------------
     PROGRESS DISPLAY
  ---------------------------------------------------------- */

  function updateProgress(audioState) {
    if (!audioState) return;

    const current = audioState.currentTime || 0;
    const duration = audioState.duration || 0;

    if (elements.currentTime) {
      elements.currentTime.textContent = formatTime(current);
    }

    if (elements.duration) {
      elements.duration.textContent = formatTime(duration);
    }

    if (elements.seekBar) {
      const percentage = duration > 0
        ? (current / duration) * 100
        : 0;

      elements.seekBar.value = String(percentage);

      elements.seekBar.style.background = `
        linear-gradient(
          to right,
          #a477f5 0%,
          #a477f5 ${percentage}%,
          rgba(255,255,255,.13) ${percentage}%,
          rgba(255,255,255,.13) 100%
        )
      `;
    }
  }

  function setupSeeking() {
    if (!elements.seekBar) return;

    elements.seekBar.addEventListener("input", () => {
      const percentage = Number(elements.seekBar.value);

      elements.seekBar.style.background = `
        linear-gradient(
          to right,
          #a477f5 0%,
          #a477f5 ${percentage}%,
          rgba(255,255,255,.13) ${percentage}%,
          rgba(255,255,255,.13) 100%
        )
      `;
    });

    elements.seekBar.addEventListener("change", () => {
      const audioState = NexusAudio.getState();

      if (!audioState.duration) return;

      const percentage = Number(elements.seekBar.value) / 100;

      NexusAudio.seek(
        audioState.duration * percentage
      );
    });
  }

  /* ----------------------------------------------------------
     PLAY / PAUSE
  ---------------------------------------------------------- */

  function updatePlaybackButton(playing) {
    if (!elements.playButton) return;

    elements.playButton.textContent = playing ? "Ⅱ" : "▶";

    elements.playButton.setAttribute(
      "aria-label",
      playing ? "Pause" : "Play"
    );
  }

  async function togglePlayback() {
    if (!state.currentTrackId) {
      if (state.tracks.length) {
        showScreen("library");
        showToast("Choose a track, then press Play.");
      } else {
        showScreen("library");
        showToast("Import your first music file.");
      }

      return;
    }

    try {
      await NexusAudio.togglePlayback();

      const audioState = NexusAudio.getState();

      updatePlaybackButton(audioState.playing);

    } catch (error) {
      showToast(
        error.message || "Playback could not start."
      );
    }
  }

  /* ----------------------------------------------------------
     TRACK LOADING
  ---------------------------------------------------------- */

  async function loadTrack(trackId, options = {}) {
    const {
      autoplay = false,
      announce = true
    } = options;

    if (!trackId) return false;

    try {
      const storedTrack = await NexusLibrary.getTrack(trackId);

      if (!storedTrack || !storedTrack.blob) {
        showToast("This music file is no longer available.");
        return false;
      }

      const audioURL = await NexusLibrary.getAudioURL(trackId);

      NexusAudio.load(audioURL, {
        id: storedTrack.id,
        title: storedTrack.title,
        artist: storedTrack.artist,
        album: storedTrack.album,
        artwork: storedTrack.artwork,
        filename: storedTrack.filename,
        duration: storedTrack.duration
      });

      state.currentTrackId = storedTrack.id;

      updateTrackDisplay(storedTrack);

      updatePlaybackButton(false);

      updateProgress({
        currentTime: 0,
        duration: 0
      });

      await refreshLibrary();

      if (announce) {
        showToast(`Loaded: ${safeTrackName(storedTrack)}`);
      }

      if (autoplay) {
        try {
          await NexusAudio.play();
        } catch (error) {
          showToast(
            "Track loaded. Tap Play to start listening."
          );

          console.warn(
            "[NEXUS] Automatic playback was blocked:",
            error
          );
        }
      }

      return true;

    } catch (error) {
      console.error("[NEXUS] Track loading failed:", error);

      showToast(
        error.message || "Could not load this track."
      );

      return false;
    }
  }

  /* ----------------------------------------------------------
     TRACK ORDER
  ---------------------------------------------------------- */

  function getNextTrackId() {
    const ids = state.tracks.map((track) => track.id);

    if (!ids.length) return null;

    if (state.shuffle && ids.length > 1) {
      const choices = ids.filter(
        (id) => id !== state.currentTrackId
      );

      return choices[
        Math.floor(Math.random() * choices.length)
      ];
    }

    const currentIndex = ids.indexOf(state.currentTrackId);

    if (currentIndex === -1) {
      return ids[0];
    }

    if (currentIndex + 1 < ids.length) {
      return ids[currentIndex + 1];
    }

    return state.repeat === "all" ? ids[0] : null;
  }

  function getPreviousTrackId() {
    const ids = state.tracks.map((track) => track.id);

    if (!ids.length) return null;

    const currentIndex = ids.indexOf(state.currentTrackId);

    if (currentIndex <= 0) {
      return state.repeat === "all"
        ? ids[ids.length - 1]
        : ids[0];
    }

    return ids[currentIndex - 1];
  }

  async function playNextTrack() {
    const nextId = getNextTrackId();

    if (!nextId) {
      showToast("You've reached the end of your library.");
      return;
    }

    await loadTrack(nextId, {
      autoplay: true
    });
  }

  async function playPreviousTrack() {
    const audioState = NexusAudio.getState();

    if (audioState.currentTime > 3) {
      NexusAudio.seek(0);
      return;
    }

    const previousId = getPreviousTrackId();

    if (!previousId) return;

    await loadTrack(previousId, {
      autoplay: true
    });
  }

  /* ----------------------------------------------------------
     SHUFFLE AND REPEAT
  ---------------------------------------------------------- */

  function updateShuffleButton() {
    if (!elements.shuffleButton) return;

    elements.shuffleButton.style.color = state.shuffle
      ? "#e8c992"
      : "";

    elements.shuffleButton.setAttribute(
      "aria-pressed",
      String(state.shuffle)
    );
  }

  function cycleRepeat() {
    const modes = ["off", "all", "one"];

    const currentIndex = modes.indexOf(state.repeat);

    state.repeat = modes[
      (currentIndex + 1) % modes.length
    ];

    saveStoredValue(STORAGE_KEYS.repeat, state.repeat);

    updateRepeatButton();

    const labels = {
      off: "Repeat off",
      all: "Repeat all",
      one: "Repeat one"
    };

    showToast(labels[state.repeat]);
  }

  function updateRepeatButton() {
    if (!elements.repeatButton) return;

    const labels = {
      off: "⟳",
      all: "⟳",
      one: "↻"
    };

    elements.repeatButton.textContent = labels[state.repeat];

    elements.repeatButton.style.color =
      state.repeat === "off" ? "" : "#e8c992";

    elements.repeatButton.setAttribute(
      "aria-label",
      `Repeat ${state.repeat}`
    );

    elements.repeatButton.setAttribute(
      "aria-pressed",
      String(state.repeat !== "off")
    );
  }

  function setupPlaybackControls() {
    elements.playButton?.addEventListener("click", togglePlayback);

    elements.nextButton?.addEventListener("click", playNextTrack);

    elements.previousButton?.addEventListener(
      "click",
      playPreviousTrack
    );

    elements.shuffleButton?.addEventListener("click", () => {
      state.shuffle = !state.shuffle;

      saveStoredValue(STORAGE_KEYS.shuffle, state.shuffle);

      updateShuffleButton();

      showToast(
        state.shuffle ? "Shuffle enabled" : "Shuffle disabled"
      );
    });

    elements.repeatButton?.addEventListener(
      "click",
      cycleRepeat
    );

    setupSeeking();
  }

  /* ----------------------------------------------------------
     MUSIC IMPORT
  ---------------------------------------------------------- */

  function setupMusicImport() {
    if (!elements.importButton || !elements.musicInput) return;

    elements.importButton.addEventListener("click", () => {
      elements.musicInput.click();
    });

    elements.musicInput.addEventListener("change", async () => {
      const files = elements.musicInput.files;

      if (!files || !files.length) return;

      elements.importButton.disabled = true;
      elements.importButton.textContent = "IMPORTING...";

      try {
        const result = await NexusLibrary.importFiles(files);

        await refreshLibrary();

        const imported = result.imported.length;
        const duplicates = result.duplicates.length;
        const errors = result.errors.length;

        let message = `${imported} track${imported === 1 ? "" : "s"} imported`;

        if (duplicates) {
          message += ` · ${duplicates} duplicate${duplicates === 1 ? "" : "s"} skipped`;
        }

        if (errors) {
          message += ` · ${errors} failed`;
        }

        showToast(message, 4000);

        showScreen("library");

      } catch (error) {
        console.error("[NEXUS] Import failed:", error);

        showToast(
          error.message || "Music import failed."
        );

      } finally {
        elements.importButton.disabled = false;
        elements.importButton.textContent = "＋ IMPORT";

        /*
         * Reset the input so selecting the same file again
         * can trigger another change event.
         */

        elements.musicInput.value = "";
      }
    });
  }

  /* ----------------------------------------------------------
     LIBRARY RENDERING
  ---------------------------------------------------------- */

  function createTrackElement(track) {
    const row = document.createElement("div");

    Object.assign(row.style, {
      display: "flex",
      alignItems: "center",
      gap: "7px",
      width: "100%"
    });

    const button = document.createElement("button");

    button.type = "button";
    button.className = "track-item";

    button.style.flex = "1";
    button.style.minWidth = "0";

    if (track.id === state.currentTrackId) {
      button.classList.add("active");
    }

    const artwork = document.createElement("div");

    artwork.className = "track-art";
    artwork.textContent = "✳";

    const details = document.createElement("div");

    details.className = "track-details";

    const title = document.createElement("strong");

    title.textContent = safeTrackName(track);

    const artist = document.createElement("span");

    artist.textContent =
      track.artist || "Unknown Artist";

    details.appendChild(title);
    details.appendChild(artist);

    button.appendChild(artwork);
    button.appendChild(details);

    const playIcon = document.createElement("span");

    playIcon.textContent =
      track.id === state.currentTrackId ? "◉" : "›";

    playIcon.style.color =
      track.id === state.currentTrackId
        ? "#d8b77b"
        : "#a79db9";

    button.appendChild(playIcon);

    button.addEventListener("click", async () => {
      if (track.id === state.currentTrackId) {
        showScreen("home");
        showToast("This track is already selected.");
        return;
      }

      const success = await loadTrack(track.id);

      if (success) {
        showScreen("home");
      }
    });

    const deleteButton = document.createElement("button");

    deleteButton.type = "button";
    deleteButton.textContent = "×";
    deleteButton.setAttribute(
      "aria-label",
      `Remove ${safeTrackName(track)}`
    );

    Object.assign(deleteButton.style, {
      width: "39px",
      height: "45px",
      flexShrink: "0",
      border: "1px solid rgba(255,255,255,.08)",
      borderRadius: "12px",
      color: "#a79db9",
      background: "rgba(255,255,255,.035)",
      fontSize: "22px"
    });

    deleteButton.addEventListener("click", async () => {
      const confirmed = window.confirm(
        `Remove "${safeTrackName(track)}" from your NEXUS library?`
      );

      if (!confirmed) return;

      try {
        if (track.id === state.currentTrackId) {
          NexusAudio.pause();

          state.currentTrackId = null;

          elements.trackTitle.textContent = "Enter your sound";
          elements.artistName.textContent = "Your universe is waiting.";

          updatePlaybackButton(false);

          updateProgress({
            currentTime: 0,
            duration: 0
          });

          const audio = NexusAudio.getAudioElement();

          if (audio) {
            audio.removeAttribute("src");
            audio.load();
          }
        }

        await NexusLibrary.deleteTrack(track.id);

        await refreshLibrary();

        showToast("Track removed from your library.");

      } catch (error) {
        showToast(
          error.message || "Could not remove this track."
        );
      }
    });

    row.appendChild(button);
    row.appendChild(deleteButton);

    return row;
  }

  async function refreshLibrary() {
    if (!elements.trackList) return;

    try {
      state.tracks = await NexusLibrary.getAll();

      elements.trackList.replaceChildren();

      if (!state.tracks.length) {
        const empty = document.createElement("p");

        empty.className = "empty-state";

        empty.textContent =
          "Your galaxy is empty. Import your first music.";

        elements.trackList.appendChild(empty);

        return;
      }

      for (const track of state.tracks) {
        elements.trackList.appendChild(
          createTrackElement(track)
        );
      }

    } catch (error) {
      console.error("[NEXUS] Could not load library:", error);

      const message = document.createElement("p");

      message.className = "empty-state";

      message.textContent =
        "Your music library could not be opened. Check Safari storage permissions.";

      elements.trackList.replaceChildren(message);
    }
  }

  /* ----------------------------------------------------------
     SETTINGS
  ---------------------------------------------------------- */

  function setupSettings() {
    if (!elements.masterVolume) return;

    const storedVolume = Number(
      readStoredValue(STORAGE_KEYS.volume, "0.85")
    );

    const initialVolume = Number.isFinite(storedVolume)
      ? Math.min(1, Math.max(0, storedVolume))
      : 0.85;

    NexusAudio.setVolume(initialVolume);

    elements.masterVolume.value = String(initialVolume);

    updateVolumeDisplay(initialVolume);

    elements.masterVolume.addEventListener("input", () => {
      const value = Number(elements.masterVolume.value);

      NexusAudio.setMuted(false);
      NexusAudio.setVolume(value);

      saveStoredValue(STORAGE_KEYS.volume, value);

      updateVolumeDisplay(value);
    });

    elements.muteButton?.addEventListener("click", () => {
      const muted = NexusAudio.toggleMute();

      elements.muteButton.textContent =
        muted ? "UNMUTE OUTPUT" : "MUTE OUTPUT";

      showToast(muted ? "Output muted" : "Output restored");
    });

    const prefersReducedMotion = window.matchMedia?.(
      "(prefers-reduced-motion: reduce)"
    ).matches || false;

    if (elements.reducedMotionToggle) {
      elements.reducedMotionToggle.checked =
        prefersReducedMotion;

      elements.reducedMotionToggle.addEventListener("change", () => {
        const enabled = elements.reducedMotionToggle.checked;

        NexusVisualizer?.setReducedMotion(enabled);

        showToast(
          enabled
            ? "Reduced motion enabled"
            : "Reduced motion disabled"
        );
      });
    }

    elements.storageRefreshButton?.addEventListener(
      "click",
      refreshStorageInfo
    );
  }

  function updateVolumeDisplay(value) {
    if (elements.volumeValue) {
      elements.volumeValue.textContent =
        `${Math.round(value * 100)}%`;
    }
  }

  async function refreshStorageInfo() {
    if (!elements.storageInfo) return;

    try {
      const estimate = await NexusLibrary.getStorageEstimate();

      if (!estimate.supported) {
        elements.storageInfo.textContent =
          "Storage information is not available in this browser.";

        return;
      }

      elements.storageInfo.textContent =
        `${formatBytes(estimate.usage)} used of approximately ${formatBytes(estimate.quota)} available browser storage.`;

    } catch {
      elements.storageInfo.textContent =
        "Could not read browser storage information.";
    }
  }

  /* ----------------------------------------------------------
     AUDIO ENGINE EVENTS
  ---------------------------------------------------------- */

  function setupAudioEvents() {
    state.unsubscribe.push(
      NexusAudio.on("play", () => {
        updatePlaybackButton(true);
      }),

      NexusAudio.on("playing", () => {
        updatePlaybackButton(true);
      }),

      NexusAudio.on("pause", () => {
        updatePlaybackButton(false);
      }),

      NexusAudio.on("ended", async () => {
        updatePlaybackButton(false);

        if (state.repeat === "one") {
          NexusAudio.seek(0);

          try {
            await NexusAudio.play();
          } catch (error) {
            showToast("Tap Play to resume this track.");
          }

          return;
        }

        await playNextTrack();
      }),

      NexusAudio.on("timeupdate", (audioState) => {
        updateProgress(audioState);
      }),

      NexusAudio.on("loadedmetadata", (audioState) => {
        updateProgress(audioState);
      }),

      NexusAudio.on("durationchange", (audioState) => {
        updateProgress(audioState);
      }),

      NexusAudio.on("error", (detail) => {
        updatePlaybackButton(false);

        showToast(
          detail.message || "Audio playback error."
        );
      }),

      NexusAudio.on("playerror", (detail) => {
        updatePlaybackButton(false);

        showToast(
          detail.message || "Playback could not start."
        );
      }),

      NexusAudio.on("nexttrack", playNextTrack),

      NexusAudio.on("previoustrack", playPreviousTrack)
    );
  }

  /* ----------------------------------------------------------
     INITIALIZATION
  ---------------------------------------------------------- */

  async function init() {
    if (state.initialized || state.initializing) return;

    state.initializing = true;

    try {
      cacheElements();

      if (!elements.app || !elements.audioPlayer) {
        throw new Error(
          "The main NEXUS application structure is incomplete."
        );
      }

      createSettingsScreen();

      /*
       * Initialize the visual engine first.
       */

      if (window.NexusVisualizer) {
        NexusVisualizer.init();
      }

      /*
       * Initialize audio and connect the analyser.
       */

      if (!window.NexusAudio) {
        throw new Error("NEXUS Audio Engine was not loaded.");
      }

      NexusAudio.init(elements.audioPlayer);

      if (
        window.NexusVisualizer &&
        NexusAudio.getAnalyser()
      ) {
        NexusVisualizer.connectAnalyser(
          NexusAudio.getAnalyser()
        );
      }

      if (!window.NexusLibrary) {
        throw new Error("NEXUS Music Library was not loaded.");
      }

      await NexusLibrary.init();

      /*
       * Load saved playback preferences.
       */

      state.shuffle =
        readStoredValue(STORAGE_KEYS.shuffle, "false") === "true";

      const savedRepeat =
        readStoredValue(STORAGE_KEYS.repeat, "off");

      state.repeat = ["off", "all", "one"].includes(savedRepeat)
        ? savedRepeat
        : "off";

      updateShuffleButton();
      updateRepeatButton();

      /*
       * Set up all controls and events.
       */

      setupNavigation();
      setupPlaybackControls();
      setupMusicImport();
      setupAudioEvents();
      setupSettings();

      await refreshLibrary();

      updateProgress({
        currentTime: 0,
        duration: 0
      });

      /*
       * Ask the browser to preserve local storage where
       * its storage implementation supports this.
       */

      if (
        navigator.storage &&
        typeof navigator.storage.persist === "function"
      ) {
        navigator.storage.persist().catch(() => false);
      }

      state.initialized = true;

      state.initializing = false;

      showScreen("home");

      console.info(
        "[NEXUS ECHOFORM] Application initialized successfully."
      );

      showToast("Welcome to your sound universe.");

    } catch (error) {
      state.initializing = false;

      console.error(
        "[NEXUS ECHOFORM] Initialization failed:",
        error
      );

      showToast(
        error.message || "NEXUS could not start."
      );
    }
  }

  /* ----------------------------------------------------------
     PUBLIC APP API
  ---------------------------------------------------------- */

  window.NexusApp = Object.freeze({
    init,

    showScreen,
    refreshLibrary,

    loadTrack,
    playNextTrack,
    playPreviousTrack,

    getState() {
      return {
        initialized: state.initialized,
        currentTrackId: state.currentTrackId,
        shuffle: state.shuffle,
        repeat: state.repeat,
        currentScreen: state.currentScreen,
        trackCount: state.tracks.length
      };
    }
  });

  /*
   * Initialize after the page structure is ready.
   */

  if (document.readyState === "loading") {
    document.addEventListener(
      "DOMContentLoaded",
      init,
      { once: true }
    );
  } else {
    init();
  }

})();
