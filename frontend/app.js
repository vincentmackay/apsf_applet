let antennas = [];
let undoStack = [];
let redoStack = [];

const maxAntennas = 1000;
let selected = null;
let offsetX, offsetY;

let removeMode = false;
let antennaCountP;
let removeBtn;

let previousFieldSize = 40.0;

let uvCanvas;

function getWavelength() {
  return parseFloat(document.getElementById("wavelength").value);
}

function getDiameter() {
  return parseFloat(document.getElementById("ant-diameter").value);
}

function getFieldSize() {
  return parseFloat(document.getElementById("field-size").value);
}

function getGridSize() {
  return parseFloat(document.getElementById("grid-size").value);
}

function isSnapToGrid() {
  return document.getElementById("snap-toggle").checked;
}

function getGridShape() {
  return document.getElementById("grid-shape").value;
}

function getAngularRange() {
  const range = parseFloat(document.getElementById("angle-range").value);
  const units = document.getElementById("angle-units").value;
  return { range, units };
}

function getFFTResolution() {
  return parseInt(document.getElementById("fft-res").value);
}

function getPlotResolution() {
  return parseInt(document.getElementById("plot-res").value);
}

function metersToCanvas(m) {
  return m / getFieldSize() * width;
}

function canvasToMeters(px) {
  return px / width * getFieldSize();
}

function getRadius() {
  return metersToCanvas(getDiameter()) / 2;
}

function saveStateForUndo() {
  undoStack.push(antennas.map(v => v.copy()));
  if (undoStack.length > 100) undoStack.shift(); // optional: cap history
  redoStack = []; // Clear redo stack on new action
}

function undo() {
  if (undoStack.length === 0) return;
  redoStack.push(antennas.map(v => v.copy()));
  antennas = undoStack.pop();
  updateAntennaCount();
  sendAntennasToBackend();
}

function redo() {
  if (redoStack.length === 0) return;
  undoStack.push(antennas.map(v => v.copy()));
  antennas = redoStack.pop();
  updateAntennaCount();
  sendAntennasToBackend();
}


function snapToGrid(pos) {
  if (!isSnapToGrid()) return pos.copy();
  const gridSize = getGridSize();
  const shape = getGridShape();

  // Convert pos to meters relative to canvas center
  const center = createVector(width / 2, height / 2);
  const mpos = createVector(
    canvasToMeters(pos.x - center.x),
    canvasToMeters(pos.y - center.y)
  );

  if (shape === "square") {
    mpos.x = Math.round(mpos.x / gridSize) * gridSize;
    mpos.y = Math.round(mpos.y / gridSize) * gridSize;
  } else if (shape === "triangle") {
    const dx = gridSize;
    const dy = dx * Math.sqrt(3) / 2;
    let row = Math.round(mpos.y / dy);
    let x_offset = (Math.abs(row) % 2 === 1) ? dx / 2 : 0;
    let col = Math.round((mpos.x - x_offset) / dx);
    mpos.x = col * dx + x_offset;
    mpos.y = row * dy;
  }

  // Convert back to canvas coords
  return createVector(
    metersToCanvas(mpos.x) + center.x,
    metersToCanvas(mpos.y) + center.y
  );
}


function drawGrid() {
  stroke(180);
  noFill();
  const shape = getGridShape();
  const gridSize = getGridSize();
  const centerX = width / 2;
  const centerY = height / 2;

  if (shape === "square") {
    const step = metersToCanvas(gridSize);

    for (let dx = -Math.ceil(width / (2 * step)); dx <= Math.ceil(width / (2 * step)); dx++) {
      for (let dy = -Math.ceil(height / (2 * step)); dy <= Math.ceil(height / (2 * step)); dy++) {
        const x = centerX + dx * step;
        const y = centerY + dy * step;
        ellipse(x, y, 3);
      }
    }
  }

  else if (shape === "triangle") {
    const dx = metersToCanvas(gridSize);
    const dy = dx * Math.sqrt(3) / 2;

    for (let row = -Math.ceil(height / (2 * dy)); row <= Math.ceil(height / (2 * dy)); row++) {
      const y = centerY + row * dy;
      const xOffset = (row % 2 !== 0) ? dx / 2 : 0;

      for (let col = -Math.ceil(width / (2 * dx)); col <= Math.ceil(width / (2 * dx)); col++) {
        const x = centerX + col * dx + xOffset;
        ellipse(x, y, 3);
      }
    }
  }
}



function setup() {
  const canvas = createCanvas(400, 400);
  canvas.parent("antenna-canvas");

  uvCanvas = createGraphics(400, 400);
  uvCanvas.canvas.style.display = "block";
  document.getElementById("uv-canvas").appendChild(uvCanvas.canvas);

  antennas.push(createVector(100, 200));
  antennas.push(createVector(300, 200));

  document.getElementById("add-btn").addEventListener("click", addAntenna);
  document.getElementById("remove-last-btn").addEventListener("click", removeLastAntenna);
  document.getElementById("remove-all-btn").addEventListener("click", removeAllAntennas);

  document.getElementById("undo-btn").addEventListener("click", undo);
  document.getElementById("redo-btn").addEventListener("click", redo);

  document.getElementById("vmin-auto").addEventListener("change", () => {
    const wrapper = document.getElementById("vmin-manual-wrapper");
    wrapper.style.display = document.getElementById("vmin-auto").checked ? "none" : "inline-block";
  });



  removeBtn = document.getElementById("remove-btn");
  removeBtn.addEventListener("click", toggleRemoveMode);
  antennaCountP = document.getElementById("antenna-count");
  updateAntennaCount();

  [
    "ant-diameter", "field-size", "grid-size", "grid-shape", "snap-toggle",
    "angle-range", "angle-units", "fft-res", "plot-res"
  ].forEach(id => {
    document.getElementById(id).addEventListener("input", () => {
      if (id === "field-size") {
        const newFieldSize = getFieldSize();
        const scale = previousFieldSize / newFieldSize;
        const center = createVector(width / 2, height / 2);
        
        for (let ant of antennas) {
          ant.sub(center).mult(scale).add(center);
        }
        
        previousFieldSize = newFieldSize;
      }

      sendAntennasToBackend();
    });
  });

  previousFieldSize = getFieldSize();
  sendAntennasToBackend();
}

function draw() {
  background(250);
  drawUVPlane();

  if (isSnapToGrid()) drawGrid();

  // Draw grid axes with center as origin
  stroke(200);
  fill(0);
  textSize(12);
  textAlign(CENTER, CENTER);

  const scale = getFieldSize() / width;
  const centerX = width / 2;
  const centerY = height / 2;

  const tickPadding = 5;
  const nTicks = 4;

  // Tick spacing in meters
  const widthTickDist = Math.floor(((width - tickPadding) * scale / nTicks) / 5) * 5;
  const heightTickDist = Math.floor(((height - tickPadding) * scale / nTicks) / 5) * 5;

  // X ticks (vertical lines)
  for (let i = -nTicks; i <= nTicks; i++) {
    const dx_m = i * widthTickDist;
    const x = centerX + dx_m / scale;
    if (x >= 0 && x <= width) {
      line(x, centerY - 5, x, centerY + 5);
      text(dx_m.toFixed(1) + " m", x, centerY + 20);
    }
  }

  // Y ticks (horizontal lines)
  for (let i = -nTicks; i <= nTicks; i++) {
    const dy_m = i * heightTickDist;
    const y = centerY - dy_m / scale;
    if (y >= 0 && y <= height) {
      line(centerX - 5, y, centerX + 5, y);
      text(dy_m.toFixed(1) + " m", centerX + 35, y);
    }
  }

  // Axes
  stroke(180);
  line(0, centerY, width, centerY);
  line(centerX, 0, centerX, height);

  for (let ant of antennas) {
    fill(200);
    stroke(50, 100, 255);
    strokeWeight(2);
    ellipse(ant.x, ant.y, getRadius() * 2);
  }
}


function drawUVPlane() {
  uvCanvas.clear();
  uvCanvas.background(255);

  const wavelength_m = getWavelength() / 100; // convert cm to meters
  const scale_factor = 2 * getFieldSize() / wavelength_m;  // max uv extent in wavelengths
  const px_per_lambda = uvCanvas.width / (2 * scale_factor);  // pixels per wavelength

  const cx = uvCanvas.width / 2;
  const cy = uvCanvas.height / 2;

  // Draw axis lines
  uvCanvas.stroke(180);
  uvCanvas.strokeWeight(1);
  uvCanvas.line(0, cy, uvCanvas.width, cy);
  uvCanvas.line(cx, 0, cx, uvCanvas.height);

  // Draw axis labels
  uvCanvas.textAlign(CENTER, CENTER);
  uvCanvas.textSize(12);
  uvCanvas.fill(0);
  uvCanvas.noStroke();
  uvCanvas.text("u [λ]", uvCanvas.width - 30, cy - 10);
  uvCanvas.text("v [λ]", cx + 25, 15);

  // Draw 3 tick marks each side of zero, rounded to the nearest 5
  uvCanvas.stroke(150);
  const tickdist = Math.floor((scale_factor / 3) / 5) * 5;  // Rounded to nearest 5
  const ticks = [-3, -2, -1, 0, 1, 2, 3].map(i => i * tickdist);

  for (let l of ticks) {
    const px = cx + l * px_per_lambda;
    if (px > 0 && px < uvCanvas.width) {
      uvCanvas.line(px, cy - 5, px, cy + 5);
      uvCanvas.noStroke();
      uvCanvas.fill(100);
      uvCanvas.text(l.toFixed(0), px, cy + 15);
      uvCanvas.stroke(150);
    }
  }

  for (let l of ticks) {
    const py = cy - l * px_per_lambda;
    if (py > 0 && py < uvCanvas.height) {
      uvCanvas.line(cx - 5, py, cx + 5, py);
      uvCanvas.noStroke();
      uvCanvas.fill(100);
      uvCanvas.text(l.toFixed(0), cx - 15, py);
      uvCanvas.stroke(150);
    }
  }


  // Draw uv points (baselines)
  uvCanvas.noStroke();
  uvCanvas.fill(50, 150, 255);
  for (let i = 0; i < antennas.length; i++) {
    for (let j = 0; j < i; j++) {
      const dx = -((canvasToMeters(antennas[i].x) - canvasToMeters(antennas[j].x)) / wavelength_m);
      const dy = (canvasToMeters(antennas[i].y) - canvasToMeters(antennas[j].y)) / wavelength_m;

      uvCanvas.ellipse(cx + dx * px_per_lambda, cy - dy * px_per_lambda, 8);
      uvCanvas.ellipse(cx - dx * px_per_lambda, cy + dy * px_per_lambda, 8);  // Hermitian symmetry
    }
  }
}


function mousePressed() {
  const r = getRadius();
  for (let i = antennas.length - 1; i >= 0; i--) {
    const d = dist(mouseX, mouseY, antennas[i].x, antennas[i].y);
    if (d < r) {
      if (removeMode) {
        saveStateForUndo();
        antennas.splice(i, 1);
        updateAntennaCount();
        sendAntennasToBackend();
        return;
      }
      else {
        selected = antennas[i];
        offsetX = mouseX - selected.x;
        offsetY = mouseY - selected.y;
        break;
      }
    }
  }
}

function mouseDragged() {
  const r = getRadius();
  if (!removeMode && selected) {
    const rawX = constrain(mouseX - offsetX, r, width - r);
    const rawY = constrain(mouseY - offsetY, r, height - r);
    const rawPos = createVector(rawX, rawY);

    let snapped = snapToGrid(rawPos);
    const candidatePoints = [snapped];

    // Generate nearby snapped points
    const offsets = [];
    const steps = [-1, 0, 1];
    for (let dx of steps) {
      for (let dy of steps) {
        if (dx !== 0 || dy !== 0) {
          const offset = createVector(
            snapped.x + dx * metersToCanvas(getGridSize()),
            snapped.y + dy * metersToCanvas(getGridSize())
          );
          offsets.push(offset);
        }
      }
    }

    // Sort by distance to mouse
    offsets.sort((a, b) => p5.Vector.dist(a, rawPos) - p5.Vector.dist(b, rawPos));
    candidatePoints.push(...offsets);

    // Find first non-overlapping point
    for (let candidate of candidatePoints) {
      let overlap = false;
      for (let ant of antennas) {
        if (ant !== selected && dist(candidate.x, candidate.y, ant.x, ant.y) < 2 * r) {
          overlap = true;
          break;
        }
      }
      if (!overlap) {
        selected.x = constrain(candidate.x, r, width - r);
        selected.y = constrain(candidate.y, r, height - r);
        break;
      }
    }
  }
}


function mouseReleased() {
  if (selected && isSnapToGrid()) {
    const snapped = snapToGrid(selected);
    selected.x = constrain(snapped.x, getRadius(), width - getRadius());
    selected.y = constrain(snapped.y, getRadius(), height - getRadius());
  }
  selected = null;
  sendAntennasToBackend();
}


function addAntenna() {
  const r = getRadius();
  if (antennas.length >= maxAntennas) return;

  const center = createVector(width / 2, height / 2);
  const maxRadius = Math.min(width, height) / 2 - r;
  const step = r * 2.01;
  let angleStep = Math.PI / 6;

  for (let rad = 0; rad <= maxRadius; rad += step) {
    const circumference = 2 * Math.PI * rad;
    const numAnts = Math.floor(circumference / (2 * r));
    angleStep = 2 * Math.PI / Math.max(1, numAnts);

    for (let angle = 0; angle < 2 * Math.PI; angle += angleStep) {
      let candidate = createVector(
        center.x + rad * Math.cos(angle),
        center.y + rad * Math.sin(angle)
      );

      if (isSnapToGrid()) {
        candidate = snapToGrid(candidate);
      }

      let collision = antennas.some(ant => dist(candidate.x, candidate.y, ant.x, ant.y) < 2 * r);
      if (!collision) {
        saveStateForUndo();
        antennas.push(candidate);
        updateAntennaCount();
        sendAntennasToBackend();
        return;
      }
    }
  }

  console.warn("No space left to add new antenna!");
}


function removeLastAntenna() {
  if (antennas.length > 0) {
    saveStateForUndo();
    antennas.pop();
    updateAntennaCount();
    sendAntennasToBackend();
  }
}

function removeAllAntennas() {
  if (antennas.length > 0) {
    saveStateForUndo();
    antennas = [];
    updateAntennaCount();
    sendAntennasToBackend();
  }
}



function updateAntennaCount() {
  antennaCountP.innerHTML = `${antennas.length} / ${maxAntennas} antennas`;
}

function toggleRemoveMode() {
  removeMode = !removeMode;
  removeBtn.style.backgroundColor = removeMode ? "#f66" : "";
}

function sendAntennasToBackend() {
  const positions = antennas.map(a => [canvasToMeters(a.x), canvasToMeters(a.y)]);
  const { range: angle_range, units: angle_units } = getAngularRange();
  const wavelength = getWavelength();
  const diameter = getDiameter();
  const fft_res = getFFTResolution();
  const plot_res = getPlotResolution();

  const vminAuto = document.getElementById("vmin-auto").checked;
  const vminManual = parseFloat(document.getElementById("vmin-manual").value);


  fetch("http://localhost:5000/compute_psf", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      antpos: positions,
      angle_range,
      angle_units,
      wavelength,
      diameter,
      fft_res,
      plot_res,
      vmin: vminAuto ? null : Math.pow(10, vminManual)
    })
  })
    .then(response => {
      if (!response.ok) throw new Error("Failed to fetch PSF");
      return response.blob();
    })
    .then(blob => {
      const url = URL.createObjectURL(blob);
      document.getElementById("psf-img").src = url;
    })
    .catch(console.error);
}


document.addEventListener("keydown", (e) => {
  if (e.ctrlKey && e.key === "z") {
    undo();
    e.preventDefault();
  } else if (e.ctrlKey && e.key === "y") {
    redo();
    e.preventDefault();
  }
});

