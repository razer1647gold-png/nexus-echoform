"use strict";

(() => {
  function start() {
    const visualizer = window.NexusVisualizer;

    const canvas =
      document.getElementById("visualizerCanvas") ||
      document.getElementById("visualizer");

    if (!visualizer || !canvas) {
      console.error("[ECHOFORM] Visualizer or canvas missing.");
      return;
    }

    canvas.id = "visualizer";

    if (!visualizer.init()) {
      console.error("[ECHOFORM] Visualizer failed to initialize.");
      return;
    }

    console.log("[ECHOFORM] Visualizer ready.");
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", start, {
      once: true
    });
  } else {
    start();
  }
})();
