// Main orchestrator - wires modules together, manages p5.js lifecycle
import {
  state, getWavelength, getDiameter, getFieldSize, getGridSize,
  getAngularRange, getFFTResolution, canvasToMeters,
  drawAntennaCanvas, handleMousePressed, handleMouseDragged,
  handleMouseReleased, addAntenna, addRandomAntennas, removeLastAntenna,
  removeAllAntennas, toggleRemoveMode, undo, redo, rescaleAntennas,
  getAntennaPositionsMeters
} from './antennaCanvas.js';
import { drawUVPlane } from './uvPlane.js';
import { renderPSF } from './psfRenderer.js';
import { initConvolutionPanel, runConvolution, setCurrentImage } from './convolution.js';

let uvCanvas;
let psfCanvas;
let psfWorker;
let computeTimer = null;
let isComputing = false;
let latestPsfResult = null;

// --- Debounce utility ---
function debounce(fn, ms) {
  let timer;
  return (...args) => {
    clearTimeout(timer);
    timer = setTimeout(() => fn(...args), ms);
  };
}

// --- PSF computation via Web Worker ---
function initWorker() {
  psfWorker = new Worker('js/psf-worker.js');
  psfWorker.onmessage = (e) => {
    isComputing = false;
    hidePSFSpinner();
    latestPsfResult = e.data;
    const vminAuto = document.getElementById("vmin-auto").checked;
    const vminManual = parseFloat(document.getElementById("vmin-manual").value);
    const userVmin = vminAuto ? null : Math.pow(10, vminManual);
    renderPSF(psfCanvas, e.data, userVmin);
    runConvolution(e.data);
  };
  psfWorker.onerror = (err) => {
    isComputing = false;
    hidePSFSpinner();
    console.error('PSF Worker error:', err);
  };
}

function requestPSFComputation() {
  const positions = getAntennaPositionsMeters();
  const { range: angleRange, units: angleUnits } = getAngularRange();
  const wavelength = getWavelength() / 100; // cm to meters
  const nPixSide = getFFTResolution();

  isComputing = true;
  showPSFSpinner();

  psfWorker.postMessage({
    antpos: positions,
    nPixSide,
    angleRange,
    angleUnits,
    wavelength
  });
}

const debouncedCompute = debounce(requestPSFComputation, 150);

function showPSFSpinner() {
  const spinner = document.getElementById('psf-spinner');
  if (spinner) spinner.style.display = 'flex';
}

function hidePSFSpinner() {
  const spinner = document.getElementById('psf-spinner');
  if (spinner) spinner.style.display = 'none';
}

// --- State change callback ---
function onStateChanged() {
  updateAntennaCount();
  window.redraw();
  debouncedCompute();
}

function updateAntennaCount() {
  const el = document.getElementById("antenna-count");
  if (el) el.textContent = `${state.antennas.length}`;
}

// --- p5.js global mode setup ---
window.setup = function() {
  const canvas = createCanvas(400, 400);
  canvas.parent("antenna-canvas");

  uvCanvas = createGraphics(400, 400);
  uvCanvas.canvas.style.display = "block";
  document.getElementById("uv-canvas").appendChild(uvCanvas.canvas);

  psfCanvas = document.getElementById("psf-canvas");

  // Default antennas
  state.antennas.push(createVector(100, 200));
  state.antennas.push(createVector(300, 200));
  state.previousFieldSize = getFieldSize();

  // Init worker
  initWorker();

  // Wire buttons
  document.getElementById("add-btn").addEventListener("click", () => addAntenna(onStateChanged));
  document.getElementById("remove-last-btn").addEventListener("click", () => removeLastAntenna(onStateChanged));
  document.getElementById("remove-all-btn").addEventListener("click", () => removeAllAntennas(onStateChanged));
  document.getElementById("add-random-btn").addEventListener("click", () => {
    const n = parseInt(document.getElementById("random-count").value) || 10;
    addRandomAntennas(n, onStateChanged);
  });
  document.getElementById("undo-btn").addEventListener("click", () => undo(onStateChanged));
  document.getElementById("redo-btn").addEventListener("click", () => redo(onStateChanged));

  const removeBtn = document.getElementById("remove-btn");
  removeBtn.addEventListener("click", () => {
    const active = toggleRemoveMode();
    removeBtn.classList.toggle("active", active);
  });

  // Vmin toggle
  document.getElementById("vmin-auto").addEventListener("change", () => {
    const wrapper = document.getElementById("vmin-manual-wrapper");
    wrapper.style.display = document.getElementById("vmin-auto").checked ? "none" : "inline-block";
    debouncedCompute();
  });
  document.getElementById("vmin-manual").addEventListener("input", debouncedCompute);

  // Parameter inputs (use "change" for select/checkbox, "input" for number)
  const paramIds = [
    "ant-diameter", "field-size", "grid-size", "grid-shape", "snap-toggle",
    "angle-range", "angle-units", "fft-res"
  ];
  paramIds.forEach(id => {
    const el = document.getElementById(id);
    const eventType = (el.tagName === "SELECT" || el.type === "checkbox") ? "change" : "input";
    el.addEventListener(eventType, () => {
      if (id === "field-size") {
        rescaleAntennas(getFieldSize());
      }
      onStateChanged();
    });
  });

  // Keyboard shortcuts
  document.addEventListener("keydown", (e) => {
    if ((e.ctrlKey || e.metaKey) && e.key === "z") {
      undo(onStateChanged);
      e.preventDefault();
    } else if ((e.ctrlKey || e.metaKey) && e.key === "y") {
      redo(onStateChanged);
      e.preventDefault();
    }
  });

  // Grid options toggle
  document.getElementById("snap-toggle").addEventListener("change", () => {
    document.getElementById("grid-options").style.display =
      document.getElementById("snap-toggle").checked ? "flex" : "none";
  });

  // Convolution panel
  initConvolutionPanel();
  document.getElementById("conv-image-select").addEventListener("change", (e) => {
    setCurrentImage(e.target.value);
    if (latestPsfResult) runConvolution(latestPsfResult);
  });

  // Use noLoop + explicit redraw for efficiency
  noLoop();
  updateAntennaCount();
  redraw();
  requestPSFComputation();
};

window.draw = function() {
  drawAntennaCanvas(window);
  drawUVPlane(uvCanvas);
};

window.mousePressed = function() {
  // Only handle if mouse is inside the antenna canvas
  if (mouseX >= 0 && mouseX <= 400 && mouseY >= 0 && mouseY <= 400) {
    handleMousePressed(window, onStateChanged);
  }
};

window.mouseDragged = function() {
  if (mouseX >= 0 && mouseX <= 400 && mouseY >= 0 && mouseY <= 400) {
    handleMouseDragged(window);
    redraw();
  }
};

window.mouseReleased = function() {
  handleMouseReleased(onStateChanged);
};

// Explicitly init p5.js since module scripts run after DOMContentLoaded
// and p5's auto-detect may have already fired
if (typeof p5 !== 'undefined' && !window._p5Instance) {
  new p5();
}
