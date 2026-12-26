/**
 * ============================================================
 * NEXUS — ECHOFORM
 * LOCAL MUSIC LIBRARY
 * Version: 1.0.0
 *
 * Features:
 * - Import music from the iPhone Files app
 * - Store audio files in IndexedDB
 * - Restore the library after reopening the app
 * - Detect likely duplicate imports
 * - Read, delete and manage tracks
 * - Create temporary audio URLs
 * - Inspect browser storage availability
 *
 * Music files are stored locally in the browser.
 * No music is uploaded to a server.
 * ============================================================
 */

(() => {
  "use strict";

  const CONFIG = Object.freeze({
    databaseName: "NEXUS_ECHOFORM_LIBRARY",
    databaseVersion: 1,
    storeName: "tracks",
    maxTitleLength: 180
  });

  const SUPPORTED_EXTENSIONS = new Set([
    "mp3",
    "m4a",
    "m4b",
    "mp4",
    "aac",
    "wav",
    "wave",
    "flac",
    "ogg",
    "oga",
    "opus",
    "aif",
    "aiff",
    "caf",
    "mid",
    "midi"
  ]);

  const state = {
    database: null,
    databasePromise: null,
    initialized: false,
    listeners: new Map(),
    objectURLs: new Map()
  };

  /* ----------------------------------------------------------
     EVENTS
  ---------------------------------------------------------- */

  function on(eventName, callback) {
    if (
      typeof eventName !== "string" ||
      typeof callback !== "function"
    ) {
      throw new TypeError(
        "NexusLibrary.on requires an event name and callback."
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

    if (!callbacks) return;

    for (const callback of callbacks) {
      try {
        callback(detail);
      } catch (error) {
        console.error(
          `[NEXUS Library] ${eventName} listener failed:`,
          error
        );
      }
    }
  }

  /* ----------------------------------------------------------
     HELPERS
  ---------------------------------------------------------- */

  function createId() {
    if (
      window.crypto &&
      typeof window.crypto.randomUUID === "function"
    ) {
      return window.crypto.randomUUID();
    }

    return [
      Date.now().toString(36),
      Math.random().toString(36).slice(2),
      Math.random().toString(36).slice(2)
    ].join("-");
  }

  function getExtension(filename) {
    const parts = String(filename || "").split(".");
    return parts.length > 1
      ? parts.pop().toLowerCase()
      : "";
  }

  function isAudioFile(file) {
    if (!file || typeof file.name !== "string") {
      return false;
    }

    const extension = getExtension(file.name);

    return (
      file.type?.toLowerCase().startsWith("audio/") ||
      SUPPORTED_EXTENSIONS.has(extension)
    );
  }

  function makeFingerprint(file) {
    /*
     * This is a lightweight duplicate check,
     * not a cryptographic content hash.
     */

    return [
      file.name.toLowerCase(),
      file.size,
      file.lastModified
    ].join("|");
  }

  function cleanFilename(filename) {
    const withoutExtension = filename.replace(/\.[^.]+$/, "");

    return withoutExtension
      .replace(/[_]+/g, " ")
      .trim()
      .slice(0, CONFIG.maxTitleLength) || "Unknown Track";
  }

  function parseFilename(filename) {
    const cleaned = cleanFilename(filename);
    const parts = cleaned.split(" - ");

    if (parts.length >= 2) {
      return {
        artist: parts[0].trim() || "Unknown Artist",
        title: parts.slice(1).join(" - ").trim() || cleaned
      };
    }

    return {
      title: cleaned,
      artist: "Unknown Artist"
    };
  }

  function toPublicTrack(record) {
    if (!record) return null;

    const {
      blob,
      fingerprint,
      ...metadata
    } = record;

    return { ...metadata };
  }

  function makeReadableError(error) {
    if (error?.name === "QuotaExceededError") {
      return new Error(
        "Your browser storage is full. Free some device storage and try again."
      );
    }

    if (
      error?.name === "SecurityError" ||
      error?.name === "NotAllowedError"
    ) {
      return new Error(
        "Browser storage is blocked. Check your Safari website settings."
      );
    }

    return new Error(
      error?.message || "The music library operation failed."
    );
  }

  function requestToPromise(request) {
    return new Promise((resolve, reject) => {
      request.onsuccess = () => resolve(request.result);

      request.onerror = () => {
        reject(
          request.error ||
          new Error("IndexedDB request failed.")
        );
      };
    });
  }

  /* ----------------------------------------------------------
     DATABASE INITIALIZATION
  ---------------------------------------------------------- */

  function openDatabase() {
    if (state.database) {
      return Promise.resolve(state.database);
    }

    if (state.databasePromise) {
      return state.databasePromise;
    }

    if (!("indexedDB" in window)) {
      return Promise.reject(
        new Error(
          "IndexedDB is unavailable. This browser cannot save your music library."
        )
      );
    }

    state.databasePromise = new Promise((resolve, reject) => {
      let request;

      try {
        request = indexedDB.open(
          CONFIG.databaseName,
          CONFIG.databaseVersion
        );
      } catch (error) {
        reject(error);
        return;
      }

      request.onupgradeneeded = (event) => {
        const database = event.target.result;

        let store;

        if (!database.objectStoreNames.contains(CONFIG.storeName)) {
          store = database.createObjectStore(
            CONFIG.storeName,
            { keyPath: "id" }
          );
        } else {
          store = event.target.transaction.objectStore(
            CONFIG.storeName
          );
        }

        if (!store.indexNames.contains("importedAt")) {
          store.createIndex(
            "importedAt",
            "importedAt",
            { unique: false }
          );
        }

        if (!store.indexNames.contains("fingerprint")) {
          store.createIndex(
            "fingerprint",
            "fingerprint",
            { unique: false }
          );
        }

        if (!store.indexNames.contains("title")) {
          store.createIndex(
            "title",
            "title",
            { unique: false }
          );
        }
      };

      request.onblocked = () => {
        emit("warning", {
          message:
            "The music library database is blocked by another open app tab."
        });
      };

      request.onerror = () => {
        reject(
          request.error ||
          new Error("Could not open the music library database.")
        );
      };

      request.onsuccess = () => {
        const database = request.result;

        database.onversionchange = () => {
          database.close();
          state.database = null;
          state.databasePromise = null;
          state.initialized = false;
        };

        state.database = database;
        state.initialized = true;

        emit("ready", {
          databaseName: CONFIG.databaseName
        });

        resolve(database);
      };
    }).catch((error) => {
      state.databasePromise = null;
      throw error;
    });

    return state.databasePromise;
  }

  async function init() {
    await openDatabase();
    return true;
  }

  /* ----------------------------------------------------------
     SAVE ONE FILE
  ---------------------------------------------------------- */

  async function saveFile(file) {
    if (!isAudioFile(file)) {
      throw new Error(
        `${file?.name || "File"} is not a recognized audio file.`
      );
    }

    if (!file.size) {
      throw new Error(
        `${file.name} is empty.`
      );
    }

    const database = await openDatabase();

    const parsed = parseFilename(file.name);
    const fingerprint = makeFingerprint(file);

    const record = {
      id: createId(),

      title: parsed.title,
      artist: parsed.artist,
      album: "Unknown Album",

      filename: file.name,
      mimeType: file.type || "application/octet-stream",

      size: file.size,
      lastModified: file.lastModified || 0,

      importedAt: Date.now(),

      duration: null,
      artwork: null,

      fingerprint,
      blob: file
    };

    return new Promise((resolve, reject) => {
      let result = null;

      let transaction;

      try {
        transaction = database.transaction(
          CONFIG.storeName,
          "readwrite"
        );
      } catch (error) {
        reject(error);
        return;
      }

      const store = transaction.objectStore(
        CONFIG.storeName
      );

      const lookup = store.index("fingerprint").get(
        fingerprint
      );

      lookup.onsuccess = () => {
        if (lookup.result) {
          result = {
            status: "duplicate",
            track: toPublicTrack(lookup.result)
          };

          return;
        }

        const addRequest = store.add(record);

        addRequest.onsuccess = () => {
          result = {
            status: "imported",
            track: toPublicTrack(record)
          };
        };

        addRequest.onerror = () => {
          try {
            transaction.abort();
          } catch {
            // Transaction may already have ended.
          }
        };
      };

      lookup.onerror = () => {
        try {
          transaction.abort();
        } catch {
          // Transaction may already have ended.
        }
      };

      transaction.oncomplete = () => {
        resolve(result);
      };

      transaction.onerror = () => {
        reject(
          makeReadableError(
            transaction.error ||
            new Error("Could not save the audio file.")
          )
        );
      };

      transaction.onabort = () => {
        reject(
          makeReadableError(
            transaction.error ||
            new Error("The audio import was cancelled.")
          )
        );
      };
    });
  }

  /* ----------------------------------------------------------
     IMPORT FILES
  ---------------------------------------------------------- */

  async function importFiles(fileList) {
    await init();

    const files = Array.from(fileList || []);

    if (!files.length) {
      return {
        imported: [],
        duplicates: [],
        errors: [],
        total: 0
      };
    }

    const result = {
      imported: [],
      duplicates: [],
      errors: [],
      total: files.length
    };

    emit("importstart", {
      total: files.length
    });

    for (let index = 0; index < files.length; index++) {
      const file = files[index];

      emit("importprogress", {
        current: index + 1,
        total: files.length,
        filename: file.name
      });

      try {
        const outcome = await saveFile(file);

        if (outcome.status === "imported") {
          result.imported.push(outcome.track);
        } else if (outcome.status === "duplicate") {
          result.duplicates.push(outcome.track);
        }
      } catch (error) {
        result.errors.push({
          filename: file.name,
          message: error.message
        });

        console.error(
          "[NEXUS Library] Import failed:",
          file.name,
          error
        );
      }
    }

    emit("importcomplete", result);

    if (result.imported.length) {
      emit("change", {
        type: "import",
        tracks: result.imported
      });
    }

    return result;
  }

  /* ----------------------------------------------------------
     GET ALL TRACKS
  ---------------------------------------------------------- */

  async function getAll() {
    const database = await openDatabase();

    const transaction = database.transaction(
      CONFIG.storeName,
      "readonly"
    );

    const store = transaction.objectStore(
      CONFIG.storeName
    );

    const records = await requestToPromise(
      store.getAll()
    );

    return records
      .sort((a, b) => b.importedAt - a.importedAt)
      .map(toPublicTrack);
  }

  /* ----------------------------------------------------------
     GET ONE TRACK INCLUDING ITS AUDIO BLOB
  ---------------------------------------------------------- */

  async function getTrack(id) {
    if (!id) return null;

    const database = await openDatabase();

    const transaction = database.transaction(
      CONFIG.storeName,
      "readonly"
    );

    const store = transaction.objectStore(
      CONFIG.storeName
    );

    const record = await requestToPromise(
      store.get(id)
    );

    return record || null;
  }

  /* ----------------------------------------------------------
     AUDIO URL MANAGEMENT
  ---------------------------------------------------------- */

  async function getAudioURL(id) {
    if (state.objectURLs.has(id)) {
      return state.objectURLs.get(id);
    }

    const track = await getTrack(id);

    if (!track || !track.blob) {
      throw new Error(
        "The audio file could not be found in your library."
      );
    }

    const url = URL.createObjectURL(track.blob);

    state.objectURLs.set(id, url);

    return url;
  }

  function revokeAudioURL(id) {
    const url = state.objectURLs.get(id);

    if (!url) return;

    URL.revokeObjectURL(url);

    state.objectURLs.delete(id);
  }

  function revokeAllAudioURLs() {
    for (const url of state.objectURLs.values()) {
      URL.revokeObjectURL(url);
    }

    state.objectURLs.clear();
  }

  /* ----------------------------------------------------------
     DELETE A TRACK
  ---------------------------------------------------------- */

  async function deleteTrack(id) {
    if (!id) return false;

    const database = await openDatabase();

    await new Promise((resolve, reject) => {
      const transaction = database.transaction(
        CONFIG.storeName,
        "readwrite"
      );

      transaction.objectStore(CONFIG.storeName).delete(id);

      transaction.oncomplete = resolve;

      transaction.onerror = () => {
        reject(
          makeReadableError(transaction.error)
        );
      };

      transaction.onabort = () => {
        reject(
          makeReadableError(transaction.error)
        );
      };
    });

    revokeAudioURL(id);

    emit("change", {
      type: "delete",
      id
    });

    return true;
  }

  /* ----------------------------------------------------------
     CLEAR THE LIBRARY
  ---------------------------------------------------------- */

  async function clear() {
    const database = await openDatabase();

    await new Promise((resolve, reject) => {
      const transaction = database.transaction(
        CONFIG.storeName,
        "readwrite"
      );

      transaction.objectStore(CONFIG.storeName).clear();

      transaction.oncomplete = resolve;

      transaction.onerror = () => {
        reject(
          makeReadableError(transaction.error)
        );
      };

      transaction.onabort = () => {
        reject(
          makeReadableError(transaction.error)
        );
      };
    });

    revokeAllAudioURLs();

    emit("change", {
      type: "clear"
    });

    return true;
  }

  /* ----------------------------------------------------------
     STORAGE INFORMATION
  ---------------------------------------------------------- */

  async function getStorageEstimate() {
    if (
      !navigator.storage ||
      typeof navigator.storage.estimate !== "function"
    ) {
      return {
        supported: false,
        usage: null,
        quota: null,
        usagePercent: null
      };
    }

    try {
      const estimate = await navigator.storage.estimate();

      const usage = estimate.usage ?? 0;
      const quota = estimate.quota ?? 0;

      return {
        supported: true,
        usage,
        quota,

        usagePercent: quota > 0
          ? Math.round((usage / quota) * 100)
          : null
      };
    } catch (error) {
      console.warn(
        "[NEXUS Library] Storage estimate unavailable:",
        error
      );

      return {
        supported: false,
        usage: null,
        quota: null,
        usagePercent: null
      };
    }
  }

  async function requestPersistence() {
    if (
      !navigator.storage ||
      typeof navigator.storage.persist !== "function"
    ) {
      return false;
    }

    try {
      return await navigator.storage.persist();
    } catch {
      return false;
    }
  }

  /* ----------------------------------------------------------
     PUBLIC API
  ---------------------------------------------------------- */

  window.NexusLibrary = Object.freeze({
    init,
    on,

    importFiles,

    getAll,
    getTrack,

    getAudioURL,

    deleteTrack,
    clear,

    getStorageEstimate,
    requestPersistence,

    revokeAudioURL,
    revokeAllAudioURLs,

    isInitialized() {
      return state.initialized;
    }
  });

  console.info(
    "[NEXUS Library] Library module loaded."
  );

})();
