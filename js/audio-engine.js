/**
 * ============================================================
 * NEXUS — ECHOFORM
 * AUDIO ENGINE
 * Version: 1.0.0
 *
 * Responsibilities:
 * - Local music playback
 * - Web Audio API connection
 * - Audio analyser for ECHOFORM visualizer
 * - Volume and seeking
 * - Playback event management
 * - iOS Media Session integration where supported
 * ============================================================
 */

(() => {
  "use strict";

  const DEFAULT_VOLUME = 0.85;

  const state = {
    audio: null,
    context: null,
    source: null,
    analyser: null,
    gain: null,

    currentTrack: null,
    volume: DEFAULT_VOLUME,
    muted: false,

    initialized: false,
    graphAvailable: false,

    listeners: new Map(),
    nativeListeners: []
  };

  /* ----------------------------------------------------------
     EVENT SYSTEM
  ---------------------------------------------------------- */

  function on(eventName, callback) {
    if (
      typeof eventName !== "string" ||
      typeof callback !== "function"
    ) {
      throw new TypeError(
        "NexusAudio.on requires an event name and callback."
      );
    }

    if (!state.listeners.has(eventName)) {
      state.listeners.set(eventName, new Set());
    }

    state.listeners.get(eventName).add(callback);

    return () => {
      state.listeners.get(eventName)?.delete(callback);
    };
  }

  function emit(eventName, detail = {}) {
    const callbacks = state.listeners.get(eventName);

    if (callbacks) {
      for (const callback of callbacks) {
        try {
          callback(detail);
        } catch (error) {
          console.error(
            `[NEXUS Audio] ${eventName} listener failed:`,
            error
          );
        }
      }
    }

    const wildcardCallbacks = state.listeners.get("*");

    if (wildcardCallbacks) {
      for (const callback of wildcardCallbacks) {
        try {
          callback({
            type: eventName,
            detail
          });
        } catch (error) {
          console.error(
            "[NEXUS Audio] Event listener failed:",
            error
          );
        }
      }
    }
  }

  /* ----------------------------------------------------------
     STATE SNAPSHOT
  ---------------------------------------------------------- */

  function getState() {
    const audio = state.audio;

    if (!audio) {
      return {
        initialized: false,
        playing: false,
        paused: true,
        currentTime: 0,
        duration: 0,
        volume: state.volume,
        muted: state.muted,
        track: null
      };
    }

    return {
      initialized: state.initialized,
      playing: !audio.paused && !audio.ended,
      paused: audio.paused,
      ended: audio.ended,

      currentTime: Number.isFinite(audio.currentTime)
        ? audio.currentTime
        : 0,

      duration: Number.isFinite(audio.duration)
        ? audio.duration
        : 0,

      volume: state.volume,
      muted: state.muted,

      playbackRate: audio.playbackRate,

      track: state.currentTrack
    };
  }

  /* ----------------------------------------------------------
     VISUALIZER CONNECTION
  ---------------------------------------------------------- */

  function connectVisualizer() {
    if (!state.analyser) return false;

    const visualizer = window.NexusVisualizer;

    if (!visualizer) return false;

    if (typeof visualizer.connectAnalyser !== "function") {
      return false;
    }

    return visualizer.connectAnalyser(state.analyser);
  }

  function updateVisualizerState() {
    const visualizer = window.NexusVisualizer;

    if (!visualizer) return;

    const playing =
      state.audio &&
      !state.audio.paused &&
      !state.audio.ended;

    visualizer.setActive(Boolean(playing));
  }

  /* ----------------------------------------------------------
     AUDIO GRAPH
  ---------------------------------------------------------- */

  function createAudioGraph() {
    if (!state.audio) return false;

    const AudioContextClass =
      window.AudioContext ||
      window.webkitAudioContext;

    if (!AudioContextClass) {
      console.warn(
        "[NEXUS Audio] Web Audio API unavailable. Using native playback."
      );

      return false;
    }

    try {
      state.context = new AudioContextClass({
        latencyHint: "playback"
      });

      /*
       * Create exactly one MediaElementAudioSourceNode
       * for this persistent audio element.
       */

      state.source =
        state.context.createMediaElementSource(state.audio);

      state.analyser =
        state.context.createAnalyser();

      state.gain =
        state.context.createGain();

      state.analyser.fftSize = 2048;

      state.analyser.smoothingTimeConstant = 0.82;

      state.gain.gain.value = state.volume;

      /*
       * Audio signal path:
       *
       * Audio Element
       *      ↓
       * Analyser
       *      ↓
       * Master Gain
       *      ↓
       * Device Speakers
       */

      state.source.connect(state.analyser);

      state.analyser.connect(state.gain);

      state.gain.connect(
        state.context.destination
      );

      state.graphAvailable = true;

      connectVisualizer();

      console.info(
        "[NEXUS Audio] Audio graph initialized."
      );

      return true;

    } catch (error) {
      console.error(
        "[NEXUS Audio] Audio graph initialization failed:",
        error
      );

      /*
       * Keep playback functional when possible.
       */

      try {
        if (
          state.source &&
          state.context
        ) {
          state.source.connect(
            state.context.destination
          );
        }
      } catch (fallbackError) {
        console.error(
          "[NEXUS Audio] Direct audio fallback failed:",
          fallbackError
        );
      }

      state.graphAvailable = false;

      emit("warning", {
        message: "Advanced audio visualization is unavailable.",
        error
      });

      return false;
    }
  }

  /* ----------------------------------------------------------
     NATIVE AUDIO EVENTS
  ---------------------------------------------------------- */

  function attachAudioEvents() {
    const audio = state.audio;

    const handlers = {
      play: () => {
        updateVisualizerState();
        emit("play", getState());
      },

      playing: () => {
        updateVisualizerState();
        emit("playing", getState());
      },

      pause: () => {
        updateVisualizerState();
        emit("pause", getState());
      },

      ended: () => {
        updateVisualizerState();
        emit("ended", getState());
      },

      timeupdate: () => {
        emit("timeupdate", getState());
      },

      loadedmetadata: () => {
        updateMediaMetadata();
        emit("loadedmetadata", getState());
      },

      durationchange: () => {
        emit("durationchange", getState());
      },

      waiting: () => {
        emit("waiting", getState());
      },

      canplay: () => {
        emit("canplay", getState());
      },

      seeking: () => {
        emit("seeking", getState());
      },

      seeked: () => {
        emit("seeked", getState());
      },

      error: () => {
        const mediaError = audio.error;

        emit("error", {
          code: mediaError?.code ?? 0,
          message:
            mediaError?.message ||
            "Unable to play this audio file.",
          state: getState()
        });
      }
    };

    for (const [eventName, handler] of Object.entries(handlers)) {
      audio.addEventListener(eventName, handler);

      state.nativeListeners.push({
        eventName,
        handler
      });
    }
  }

  /* ----------------------------------------------------------
     MEDIA SESSION INTEGRATION
  ---------------------------------------------------------- */

  function updateMediaMetadata() {
    if (
      !("mediaSession" in navigator) ||
      !window.MediaMetadata
    ) {
      return;
    }

    const track = state.currentTrack;

    if (!track) return;

    try {
      const metadata = {
        title: track.title || "Unknown Track",
        artist: track.artist || "Unknown Artist",
        album: track.album || "NEXUS ECHOFORM"
      };

      if (track.artwork) {
        metadata.artwork = [
          {
            src: track.artwork,
            sizes: "512x512",
            type: "image/png"
          }
        ];
      }

      navigator.mediaSession.metadata =
        new MediaMetadata(metadata);

    } catch (error) {
      console.warn(
        "[NEXUS Audio] Media metadata unavailable:",
        error
      );
    }
  }

  function setupMediaSession() {
    if (!("mediaSession" in navigator)) return;

    const actions = {
      play: () => {
        play().catch(console.error);
      },

      pause: () => {
        pause();
      },

      seekto: (details) => {
        if (Number.isFinite(details.seekTime)) {
          seek(details.seekTime);
        }
      },

      seekbackward: (details) => {
        skip(-(details.seekOffset || 10));
      },

      seekforward: (details) => {
        skip(details.seekOffset || 10);
      },

      previoustrack: () => {
        emit("previoustrack", getState());
      },

      nexttrack: () => {
        emit("nexttrack", getState());
      }
    };

    for (const [action, handler] of Object.entries(actions)) {
      try {
        navigator.mediaSession.setActionHandler(
          action,
          handler
        );
      } catch {
        /*
         * Some browsers do not support every action.
         */
      }
    }
  }

  /* ----------------------------------------------------------
     INITIALIZATION
  ---------------------------------------------------------- */

  function init(audioElement) {
    const element =
      audioElement ||
      document.getElementById("audioPlayer");

    if (!element) {
      console.error(
        "[NEXUS Audio] #audioPlayer element not found."
      );

      return false;
    }

    if (state.initialized) {
      if (element !== state.audio) {
        console.error(
          "[NEXUS Audio] Only one persistent audio element is supported."
        );

        return false;
      }

      return true;
    }

    state.audio = element;

    state.audio.preload = "metadata";
    state.audio.playsInline = true;

    /*
     * Keep native media volume at full level.
     * The Web Audio gain node controls app volume.
     */

    attachAudioEvents();

    createAudioGraph();

    setupMediaSession();

    state.initialized = true;

    console.info(
      "[NEXUS Audio] Engine ready."
    );

    emit("ready", getState());

    return true;
  }

  /* ----------------------------------------------------------
     LOAD MUSIC
  ---------------------------------------------------------- */

  function load(source, metadata = {}) {
    if (!init()) {
      throw new Error(
        "NEXUS Audio could not initialize."
      );
    }

    if (
      typeof source !== "string" ||
      source.trim() === ""
    ) {
      throw new TypeError(
        "A valid audio source URL is required."
      );
    }

    const audio = state.audio;

    audio.pause();

    state.currentTrack = {
      title: metadata.title || "Unknown Track",
      artist: metadata.artist || "Unknown Artist",
      album: metadata.album || "NEXUS ECHOFORM",
      artwork: metadata.artwork || null,
      ...metadata
    };

    audio.src = source;

    audio.load();

    updateMediaMetadata();

    emit("trackchange", {
      track: state.currentTrack,
      state: getState()
    });

    return true;
  }

  /* ----------------------------------------------------------
     RESUME AUDIO CONTEXT
  ---------------------------------------------------------- */

  async function resumeContext() {
    if (!state.context) return;

    if (state.context.state === "suspended") {
      await state.context.resume();
    }
  }

  /* ----------------------------------------------------------
     PLAYBACK
  ---------------------------------------------------------- */

  async function play() {
    if (!init()) {
      throw new Error(
        "Audio engine is not available."
      );
    }

    if (!state.audio.src) {
      emit("warning", {
        message: "Import music before pressing play."
      });

      return false;
    }

    try {
      /*
       * iOS Safari generally requires audio playback
       * and AudioContext resume to follow a user gesture.
       */

      await resumeContext();

      await state.audio.play();

      updateVisualizerState();

      return true;

    } catch (error) {
      console.error(
        "[NEXUS Audio] Playback failed:",
        error
      );

      emit("playerror", {
        message: error.message,
        error
      });

      throw error;
    }
  }

  function pause() {
    if (!state.audio) return;

    state.audio.pause();

    updateVisualizerState();
  }

  async function togglePlayback() {
    if (!state.audio) {
      init();
    }

    if (!state.audio) return false;

    if (state.audio.paused) {
      return play();
    }

    pause();

    return true;
  }

  /* ----------------------------------------------------------
     SEEKING
  ---------------------------------------------------------- */

  function seek(seconds) {
    if (!state.audio) return false;

    const duration = state.audio.duration;

    if (!Number.isFinite(duration) || duration <= 0) {
      return false;
    }

    const position = Math.max(
      0,
      Math.min(Number(seconds) || 0, duration)
    );

    state.audio.currentTime = position;

    emit("seek", getState());

    return true;
  }

  function skip(seconds) {
    if (!state.audio) return false;

    const current = state.audio.currentTime || 0;

    return seek(current + Number(seconds || 0));
  }

  /* ----------------------------------------------------------
     VOLUME AND MUTE
  ---------------------------------------------------------- */

  function setVolume(value) {
    const nextVolume = Math.max(
      0,
      Math.min(1, Number(value) || 0)
    );

    state.volume = nextVolume;

    if (state.gain) {
      state.gain.gain.setTargetAtTime(
        state.muted ? 0 : nextVolume,
        state.context.currentTime,
        0.025
      );
    } else if (state.audio) {
      try {
        state.audio.volume = nextVolume;
      } catch {
        // Device-controlled volume may not be writable.
      }
    }

    emit("volumechange", getState());

    return nextVolume;
  }

  function setMuted(muted) {
    state.muted = Boolean(muted);

    if (state.gain && state.context) {
      state.gain.gain.setTargetAtTime(
        state.muted ? 0 : state.volume,
        state.context.currentTime,
        0.025
      );
    } else if (state.audio) {
      state.audio.muted = state.muted;
    }

    emit("volumechange", getState());

    return state.muted;
  }

  function toggleMute() {
    return setMuted(!state.muted);
  }

  /* ----------------------------------------------------------
     PLAYBACK SPEED
  ---------------------------------------------------------- */

  function setPlaybackRate(rate) {
    if (!state.audio) return false;

    const value = Math.max(
      0.5,
      Math.min(2, Number(rate) || 1)
    );

    state.audio.playbackRate = value;

    emit("ratechange", getState());

    return value;
  }

  /* ----------------------------------------------------------
     PUBLIC API
  ---------------------------------------------------------- */

  window.NexusAudio = Object.freeze({
    init,
    on,

    load,
    play,
    pause,
    togglePlayback,

    seek,
    skip,

    setVolume,
    setMuted,
    toggleMute,

    setPlaybackRate,

    getState,

    getAnalyser() {
      return state.analyser;
    },

    getAudioElement() {
      return state.audio;
    },

    isGraphAvailable() {
      return state.graphAvailable;
    }
  });

  console.info(
    "[NEXUS Audio] Audio engine module loaded."
  );

})();
