/* ============================================================
   NEXUS ECHOFORM — VISUALIZER / AUDIO COMPATIBILITY BRIDGE

   The application controller initializes the audio engine.
   The audio engine supplies the analyser and calls setActive()
   whenever playback starts or stops. This bridge deliberately
   does not initialize the canvas a second time.
   ============================================================ */

(() => {
  "use strict";

  const visualizer = window.NexusVisualizer;
  if (!visualizer) {
    console.warn("[ECHOFORM] Visualizer module is unavailable.");
    return;
  }

  let active = false;

  visualizer.setActive = (shouldBeActive) => {
    const next = Boolean(shouldBeActive);
    if (next === active) return;
    active = next;

    if (!next) {
      visualizer.stop?.();
      return;
    }

    const canvas =
      document.getElementById("visualizerCanvas") ||
      document.getElementById("visualizer");

    if (!canvas) {
      console.warn("[ECHOFORM] Visualizer canvas was not found.");
      return;
    }

    const currentState = visualizer.getState?.();
    const reducedMotion = currentState?.reducedMotion;

    if (!currentState?.running) visualizer.init?.(canvas);

    /* init() refreshes the canvas and reads the system preference.
       Reapply the app preference so the Settings choice remains active. */
    if (typeof reducedMotion === "boolean") {
      visualizer.setReducedMotion?.(reducedMotion);
    }

    const analyser = window.NexusAudio?.getAnalyser?.();
    if (analyser) visualizer.connectAnalyser?.(analyser);
  };

  console.info("[ECHOFORM] Visualizer bridge ready.");
})();