// UV plane rendering module
import { state, getWavelength, getFieldSize, canvasToMeters } from './antennaCanvas.js';

export function drawUVPlane(uvCanvas) {
  uvCanvas.clear();
  uvCanvas.background(255);

  const wavelengthM = getWavelength() / 100;
  const scaleFactor = 2 * getFieldSize() / wavelengthM;
  const pxPerLambda = uvCanvas.width / (2 * scaleFactor);

  const cx = uvCanvas.width / 2;
  const cy = uvCanvas.height / 2;

  // Axis lines
  uvCanvas.stroke(190);
  uvCanvas.strokeWeight(1);
  uvCanvas.line(0, cy, uvCanvas.width, cy);
  uvCanvas.line(cx, 0, cx, uvCanvas.height);

  // Axis labels
  uvCanvas.textAlign(uvCanvas.CENTER, uvCanvas.CENTER);
  uvCanvas.textSize(11);
  uvCanvas.fill(80);
  uvCanvas.noStroke();
  uvCanvas.text("u [\u03BB]", uvCanvas.width - 28, cy - 10);
  uvCanvas.text("v [\u03BB]", cx + 22, 14);

  // Tick marks
  uvCanvas.stroke(160);
  const tickdist = Math.floor((scaleFactor / 3) / 5) * 5;
  const ticks = [-3, -2, -1, 0, 1, 2, 3].map(i => i * tickdist);

  for (let l of ticks) {
    const px = cx + l * pxPerLambda;
    if (px > 0 && px < uvCanvas.width) {
      uvCanvas.line(px, cy - 5, px, cy + 5);
      uvCanvas.noStroke();
      uvCanvas.fill(110);
      uvCanvas.textSize(10);
      uvCanvas.text(l.toFixed(0), px, cy + 14);
      uvCanvas.stroke(160);
    }
  }

  for (let l of ticks) {
    const py = cy - l * pxPerLambda;
    if (py > 0 && py < uvCanvas.height) {
      uvCanvas.line(cx - 5, py, cx + 5, py);
      uvCanvas.noStroke();
      uvCanvas.fill(110);
      uvCanvas.textSize(10);
      uvCanvas.text(l.toFixed(0), cx - 15, py);
      uvCanvas.stroke(160);
    }
  }

  // UV points (baselines)
  uvCanvas.noStroke();
  uvCanvas.fill(99, 102, 241); // #6366f1
  for (let i = 0; i < state.antennas.length; i++) {
    for (let j = 0; j < i; j++) {
      const dx = -((canvasToMeters(state.antennas[i].x) - canvasToMeters(state.antennas[j].x)) / wavelengthM);
      const dy = (canvasToMeters(state.antennas[i].y) - canvasToMeters(state.antennas[j].y)) / wavelengthM;

      uvCanvas.ellipse(cx + dx * pxPerLambda, cy - dy * pxPerLambda, 7);
      uvCanvas.ellipse(cx - dx * pxPerLambda, cy + dy * pxPerLambda, 7);
    }
  }
}
