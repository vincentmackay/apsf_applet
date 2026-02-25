// Antenna canvas module - placement, dragging, grid logic
// Uses p5.js globals via window

// p5.js global helpers (available after p5 init)
function createVector(x, y) { return window.createVector(x, y); }

export const state = {
  antennas: [],
  undoStack: [],
  redoStack: [],
  maxAntennas: 50,
  selected: null,
  offsetX: 0,
  offsetY: 0,
  removeMode: false,
  previousFieldSize: 100.0
};

// --- Getters ---

export function getWavelength() {
  return parseFloat(document.getElementById("wavelength").value);
}

export function getDiameter() {
  return parseFloat(document.getElementById("ant-diameter").value);
}

export function getFieldSize() {
  return parseFloat(document.getElementById("field-size").value);
}

export function getGridSize() {
  return parseFloat(document.getElementById("grid-size").value);
}

export function isSnapToGrid() {
  return document.getElementById("snap-toggle").checked;
}

export function getGridShape() {
  return document.getElementById("grid-shape").value;
}

export function getAngularRange() {
  const range = parseFloat(document.getElementById("angle-range").value);
  const units = document.getElementById("angle-units").value;
  return { range, units };
}

export function getFFTResolution() {
  return parseInt(document.getElementById("fft-res").value);
}

// --- Coordinate conversion ---

export function metersToCanvas(m) {
  return m / getFieldSize() * 400;
}

export function canvasToMeters(px) {
  return px / 400 * getFieldSize();
}

export function getRadius() {
  return metersToCanvas(getDiameter()) / 2;
}

// --- Undo/Redo ---

function saveStateForUndo() {
  state.undoStack.push(state.antennas.map(v => v.copy()));
  if (state.undoStack.length > 100) state.undoStack.shift();
  state.redoStack = [];
}

export function undo(onChanged) {
  if (state.undoStack.length === 0) return;
  state.redoStack.push(state.antennas.map(v => v.copy()));
  state.antennas = state.undoStack.pop();
  onChanged();
}

export function redo(onChanged) {
  if (state.redoStack.length === 0) return;
  state.undoStack.push(state.antennas.map(v => v.copy()));
  state.antennas = state.redoStack.pop();
  onChanged();
}

// --- Grid snapping ---

export function snapToGrid(pos) {
  if (!isSnapToGrid()) return pos.copy();
  const gridSize = getGridSize();
  const shape = getGridShape();

  const center = createVector(200, 200);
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
    let xOff = (Math.abs(row) % 2 === 1) ? dx / 2 : 0;
    let col = Math.round((mpos.x - xOff) / dx);
    mpos.x = col * dx + xOff;
    mpos.y = row * dy;
  }

  return createVector(
    metersToCanvas(mpos.x) + center.x,
    metersToCanvas(mpos.y) + center.y
  );
}

// --- Drawing ---

export function drawAntennaCanvas(p) {
  p.background(250);

  if (isSnapToGrid()) drawGrid(p);

  // Axes and ticks
  p.stroke(200);
  p.fill(0);
  p.textSize(11);
  p.textAlign(p.CENTER, p.CENTER);

  const scale = getFieldSize() / 400;
  const centerX = 200;
  const centerY = 200;
  const nTicks = 4;
  const tickPadding = 5;

  const widthTickDist = Math.floor(((400 - tickPadding) * scale / nTicks) / 5) * 5;
  const heightTickDist = Math.floor(((400 - tickPadding) * scale / nTicks) / 5) * 5;

  // X ticks
  for (let i = -nTicks; i <= nTicks; i++) {
    const dxM = i * widthTickDist;
    const x = centerX + dxM / scale;
    if (x >= 0 && x <= 400) {
      p.line(x, centerY - 5, x, centerY + 5);
      p.text(dxM.toFixed(1) + " m", x, centerY + 18);
    }
  }

  // Y ticks
  for (let i = -nTicks; i <= nTicks; i++) {
    const dyM = i * heightTickDist;
    const y = centerY - dyM / scale;
    if (y >= 0 && y <= 400) {
      p.line(centerX - 5, y, centerX + 5, y);
      p.text(dyM.toFixed(1) + " m", centerX + 35, y);
    }
  }

  // Cross-hair axes
  p.stroke(180);
  p.line(0, centerY, 400, centerY);
  p.line(centerX, 0, centerX, 400);

  // Antennas
  const r = getRadius();
  for (let ant of state.antennas) {
    p.fill(219, 234, 254);     // #dbeafe
    p.stroke(59, 130, 246);    // #3b82f6
    p.strokeWeight(2);
    p.ellipse(ant.x, ant.y, r * 2);
  }
  p.strokeWeight(1);
}

function drawGrid(p) {
  p.stroke(190);
  p.noFill();
  const shape = getGridShape();
  const gridSize = getGridSize();
  const centerX = 200;
  const centerY = 200;

  if (shape === "square") {
    const step = metersToCanvas(gridSize);
    for (let dx = -Math.ceil(200 / step); dx <= Math.ceil(200 / step); dx++) {
      for (let dy = -Math.ceil(200 / step); dy <= Math.ceil(200 / step); dy++) {
        p.ellipse(centerX + dx * step, centerY + dy * step, 3);
      }
    }
  } else if (shape === "triangle") {
    const dx = metersToCanvas(gridSize);
    const dy = dx * Math.sqrt(3) / 2;
    for (let row = -Math.ceil(200 / dy); row <= Math.ceil(200 / dy); row++) {
      const xOff = (row % 2 !== 0) ? dx / 2 : 0;
      for (let col = -Math.ceil(200 / dx); col <= Math.ceil(200 / dx); col++) {
        p.ellipse(centerX + col * dx + xOff, centerY + row * dy, 3);
      }
    }
  }
}

// --- Mouse handlers ---

export function handleMousePressed(p, onChanged) {
  const r = getRadius();
  for (let i = state.antennas.length - 1; i >= 0; i--) {
    const d = p.dist(p.mouseX, p.mouseY, state.antennas[i].x, state.antennas[i].y);
    if (d < r) {
      if (state.removeMode) {
        saveStateForUndo();
        state.antennas.splice(i, 1);
        onChanged();
        return;
      } else {
        state.selected = state.antennas[i];
        state.offsetX = p.mouseX - state.selected.x;
        state.offsetY = p.mouseY - state.selected.y;
        break;
      }
    }
  }
}

export function handleMouseDragged(p) {
  if (state.removeMode || !state.selected) return;

  const r = getRadius();
  const rawX = p.constrain(p.mouseX - state.offsetX, r, 400 - r);
  const rawY = p.constrain(p.mouseY - state.offsetY, r, 400 - r);
  const rawPos = createVector(rawX, rawY);

  let snapped = snapToGrid(rawPos);
  const candidatePoints = [snapped];

  const steps = [-1, 0, 1];
  const offsets = [];
  for (let dx of steps) {
    for (let dy of steps) {
      if (dx !== 0 || dy !== 0) {
        offsets.push(createVector(
          snapped.x + dx * metersToCanvas(getGridSize()),
          snapped.y + dy * metersToCanvas(getGridSize())
        ));
      }
    }
  }
  offsets.sort((a, b) => p5.Vector.dist(a, rawPos) - p5.Vector.dist(b, rawPos));
  candidatePoints.push(...offsets);

  for (let candidate of candidatePoints) {
    let overlap = false;
    for (let ant of state.antennas) {
      if (ant !== state.selected && p.dist(candidate.x, candidate.y, ant.x, ant.y) < 2 * r) {
        overlap = true;
        break;
      }
    }
    if (!overlap) {
      state.selected.x = p.constrain(candidate.x, r, 400 - r);
      state.selected.y = p.constrain(candidate.y, r, 400 - r);
      break;
    }
  }
}

export function handleMouseReleased(onChanged) {
  if (state.selected) {
    if (isSnapToGrid()) {
      const snapped = snapToGrid(state.selected);
      const r = getRadius();
      state.selected.x = Math.max(r, Math.min(400 - r, snapped.x));
      state.selected.y = Math.max(r, Math.min(400 - r, snapped.y));
    }
    state.selected = null;
    onChanged();
  }
}

// --- Add/Remove ---

export function addAntenna(onChanged) {
  const r = getRadius();
  if (state.antennas.length >= state.maxAntennas) return;

  const center = createVector(200, 200);
  const maxRadius = 200 - r;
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

      if (isSnapToGrid()) candidate = snapToGrid(candidate);

      let collision = state.antennas.some(ant =>
        Math.hypot(candidate.x - ant.x, candidate.y - ant.y) < 2 * r
      );
      if (!collision) {
        saveStateForUndo();
        state.antennas.push(candidate);
        onChanged();
        return;
      }
    }
  }
}

export function removeLastAntenna(onChanged) {
  if (state.antennas.length > 0) {
    saveStateForUndo();
    state.antennas.pop();
    onChanged();
  }
}

export function removeAllAntennas(onChanged) {
  if (state.antennas.length > 0) {
    saveStateForUndo();
    state.antennas = [];
    onChanged();
  }
}

export function toggleRemoveMode() {
  state.removeMode = !state.removeMode;
  return state.removeMode;
}

export function rescaleAntennas(newFieldSize) {
  const scale = state.previousFieldSize / newFieldSize;
  const center = createVector(200, 200);
  for (let ant of state.antennas) {
    ant.sub(center).mult(scale).add(center);
  }
  state.previousFieldSize = newFieldSize;
}

export function addRandomAntennas(n, onChanged) {
  const r = getRadius();
  const available = state.maxAntennas - state.antennas.length;
  n = Math.min(n, available);
  if (n <= 0) return;

  saveStateForUndo();

  let added = 0;
  for (let i = 0; i < n; i++) {
    let placed = false;
    for (let attempt = 0; attempt < 50; attempt++) {
      let candidate = createVector(
        r + Math.random() * (400 - 2 * r),
        r + Math.random() * (400 - 2 * r)
      );

      if (isSnapToGrid()) candidate = snapToGrid(candidate);

      // Clamp after snapping
      candidate.x = Math.max(r, Math.min(400 - r, candidate.x));
      candidate.y = Math.max(r, Math.min(400 - r, candidate.y));

      const collision = state.antennas.some(ant =>
        Math.hypot(candidate.x - ant.x, candidate.y - ant.y) < 2 * r
      );
      if (!collision) {
        state.antennas.push(candidate);
        added++;
        placed = true;
        break;
      }
    }
  }

  if (added > 0) onChanged();
}

export function getAntennaPositionsMeters() {
  return state.antennas.map(a => [canvasToMeters(a.x), canvasToMeters(a.y)]);
}
