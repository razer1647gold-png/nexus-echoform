"use strict";

(() => {
  function startVisualizer() {
    const visualizer = window.NexusVisualizer;

    if (!visualizer) {
      console.error("Visualizer module missing.");
      return;
    }

    const canvas =
      document.getElementById("visualizerCanvas") ||
      document.getElementById("visualizer");

    if (!canvas) {
      console.error("Visualizer canvas missing.");
      return;
    }

    // The visualizer requires this exact ID.
    canvas.id = "visualizer";

    const initialized = visualizer.init();

    if (!initialized) {
      console.error("Visualizer initialization failed.");
      return;
    }

    console.log("NEXUS ECHOFORM visualizer ready.");
  }

  if (document.readyState === "loading") {
    document.addEventListener(
      "DOMContentLoaded",
      startVisualizer,
      { once: true }
    );
  } else {
    startVisualizer();
  }
})();
