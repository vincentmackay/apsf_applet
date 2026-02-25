// PSF canvas renderer - replaces matplotlib rendering from Python backend
import { logNormalize, applyColormap } from './colormap.js';

const CANVAS_SIZE = 400;
const PLOT_LEFT = 55;
const PLOT_TOP = 10;
const PLOT_RIGHT = 340;
const PLOT_BOTTOM = 340;
const COLORBAR_LEFT = 355;
const COLORBAR_RIGHT = 370;

function getVminVmax(psf, userVmin) {
  let vmax = 0;
  let vmin = Infinity;
  for (let i = 0; i < psf.length; i++) {
    if (psf[i] > vmax) vmax = psf[i];
    if (psf[i] > 0 && psf[i] < vmin) vmin = psf[i];
  }
  if (vmax === 0) vmax = 1;
  if (vmin >= vmax) vmin = vmax * 1e-4;
  if (userVmin !== null && userVmin !== undefined && userVmin > 0) {
    vmin = userVmin;
  }
  return { vmin, vmax };
}

export function renderPSF(canvas, psfResult, userVmin) {
  const { psf, theta, nPixSide, angleUnits, fovDeg } = psfResult;
  const usePolar = angleUnits === "deg";

  canvas.width = CANVAS_SIZE;
  canvas.height = CANVAS_SIZE;
  const ctx = canvas.getContext('2d');
  ctx.clearRect(0, 0, CANVAS_SIZE, CANVAS_SIZE);
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, CANVAS_SIZE, CANVAS_SIZE);

  const { vmin, vmax } = getVminVmax(psf, userVmin);

  if (usePolar) {
    renderPolar(ctx, psf, theta, nPixSide, fovDeg, vmin, vmax);
  } else {
    renderCartesian(ctx, psf, theta, nPixSide, angleUnits, fovDeg, vmin, vmax);
  }

  drawColorbar(ctx, vmin, vmax);
}

function renderCartesian(ctx, psf, theta, nPixSide, angleUnits, fovDeg, vmin, vmax) {
  const plotW = PLOT_RIGHT - PLOT_LEFT;
  const plotH = PLOT_BOTTOM - PLOT_TOP;

  // Create image
  const imgData = ctx.createImageData(plotW, plotH);
  const tMin = theta[0];
  const tMax = theta[nPixSide - 1];

  for (let py = 0; py < plotH; py++) {
    for (let px = 0; px < plotW; px++) {
      // Map pixel to theta indices
      const tx = tMin + (px / plotW) * (tMax - tMin);
      const ty = tMin + (py / plotH) * (tMax - tMin);

      // Find nearest grid index
      const ix = Math.round((tx - tMin) / (tMax - tMin) * (nPixSide - 1));
      const iy = Math.round((ty - tMin) / (tMax - tMin) * (nPixSide - 1));

      if (ix >= 0 && ix < nPixSide && iy >= 0 && iy < nPixSide) {
        const val = psf[iy * nPixSide + ix];
        const norm = logNormalize(val, vmin, vmax);
        const [r, g, b] = applyColormap(norm);
        const idx = (py * plotW + px) * 4;
        imgData.data[idx] = r;
        imgData.data[idx + 1] = g;
        imgData.data[idx + 2] = b;
        imgData.data[idx + 3] = 255;
      }
    }
  }

  ctx.putImageData(imgData, PLOT_LEFT, PLOT_TOP);

  // Grid lines
  ctx.strokeStyle = 'rgba(0,0,0,0.15)';
  ctx.lineWidth = 0.5;

  // Axes and labels
  ctx.strokeStyle = '#666';
  ctx.lineWidth = 1;
  ctx.strokeRect(PLOT_LEFT, PLOT_TOP, plotW, plotH);

  const unitLabel = angleUnits === "arcmin" ? "arcmin" : "deg";
  ctx.fillStyle = '#333';
  ctx.font = '12px Inter, system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'top';
  ctx.fillText(`\u03B8\u2093 [${unitLabel}]`, (PLOT_LEFT + PLOT_RIGHT) / 2, PLOT_BOTTOM + 25);

  ctx.save();
  ctx.translate(15, (PLOT_TOP + PLOT_BOTTOM) / 2);
  ctx.rotate(-Math.PI / 2);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'bottom';
  ctx.fillText(`\u03B8\u1D67 [${unitLabel}]`, 0, 0);
  ctx.restore();

  // Tick marks
  drawCartesianTicks(ctx, theta, nPixSide, plotW, plotH);
}

function drawCartesianTicks(ctx, theta, nPixSide, plotW, plotH) {
  const tMin = theta[0];
  const tMax = theta[nPixSide - 1];
  const range = tMax - tMin;

  // Choose nice tick spacing
  const rawStep = range / 5;
  const magnitude = Math.pow(10, Math.floor(Math.log10(rawStep)));
  const niceSteps = [1, 2, 5, 10];
  let step = magnitude;
  for (const ns of niceSteps) {
    if (ns * magnitude >= rawStep) { step = ns * magnitude; break; }
  }

  ctx.fillStyle = '#555';
  ctx.font = '10px Inter, system-ui, sans-serif';
  ctx.strokeStyle = '#666';
  ctx.lineWidth = 1;

  // X ticks
  ctx.textAlign = 'center';
  ctx.textBaseline = 'top';
  const xStart = Math.ceil(tMin / step) * step;
  for (let t = xStart; t <= tMax; t += step) {
    const px = PLOT_LEFT + ((t - tMin) / range) * plotW;
    ctx.beginPath();
    ctx.moveTo(px, PLOT_BOTTOM);
    ctx.lineTo(px, PLOT_BOTTOM + 5);
    ctx.stroke();
    ctx.fillText(formatTick(t), px, PLOT_BOTTOM + 7);
  }

  // Y ticks (inverted: top = max, bottom = min)
  ctx.textAlign = 'right';
  ctx.textBaseline = 'middle';
  const yStart = Math.ceil(tMin / step) * step;
  for (let t = yStart; t <= tMax; t += step) {
    const py = PLOT_TOP + ((t - tMin) / range) * plotH;
    ctx.beginPath();
    ctx.moveTo(PLOT_LEFT, py);
    ctx.lineTo(PLOT_LEFT - 5, py);
    ctx.stroke();
    ctx.fillText(formatTick(t), PLOT_LEFT - 7, py);
  }
}

function renderPolar(ctx, psf, theta, nPixSide, fovDeg, vmin, vmax) {
  const centerX = (PLOT_LEFT + PLOT_RIGHT) / 2;
  const centerY = (PLOT_TOP + PLOT_BOTTOM) / 2;
  const plotR = Math.min(PLOT_RIGHT - PLOT_LEFT, PLOT_BOTTOM - PLOT_TOP) / 2;

  const tMin = theta[0];
  const tMax = theta[nPixSide - 1];

  // Draw pixel by pixel in polar coords
  const imgData = ctx.createImageData(CANVAS_SIZE, CANVAS_SIZE);

  for (let py = 0; py < CANVAS_SIZE; py++) {
    for (let px = 0; px < CANVAS_SIZE; px++) {
      const dx = px - centerX;
      const dy = py - centerY;
      const pixR = Math.sqrt(dx * dx + dy * dy);

      if (pixR > plotR) continue;

      // Map pixel radius to radial angle in degrees
      const rDeg = (pixR / plotR) * fovDeg;

      // Map pixel angle (screen coords: north up, CW positive)
      let angle = Math.atan2(dx, -dy); // north=up, CW positive
      if (angle < 0) angle += 2 * Math.PI;

      // Convert polar (rDeg, angle) to (thetaX, thetaY) in degrees
      const thetaX = rDeg * Math.sin(angle);
      const thetaY = rDeg * Math.cos(angle);

      // Map to grid indices
      const ix = Math.round((thetaX - tMin) / (tMax - tMin) * (nPixSide - 1));
      const iy = Math.round((thetaY - tMin) / (tMax - tMin) * (nPixSide - 1));

      if (ix >= 0 && ix < nPixSide && iy >= 0 && iy < nPixSide) {
        const val = psf[iy * nPixSide + ix];
        const norm = logNormalize(val, vmin, vmax);
        const [r, g, b] = applyColormap(norm);
        const idx = (py * CANVAS_SIZE + px) * 4;
        imgData.data[idx] = r;
        imgData.data[idx + 1] = g;
        imgData.data[idx + 2] = b;
        imgData.data[idx + 3] = 255;
      }
    }
  }

  ctx.putImageData(imgData, 0, 0);

  // Polar overlay: circles and radial ticks
  ctx.strokeStyle = 'rgba(0,0,0,0.2)';
  ctx.lineWidth = 0.5;

  const nRings = 4;
  const ringStep = fovDeg / nRings;
  ctx.fillStyle = '#444';
  ctx.font = '10px Inter, system-ui, sans-serif';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';

  for (let i = 1; i <= nRings; i++) {
    const r = (i * ringStep / fovDeg) * plotR;
    ctx.beginPath();
    ctx.arc(centerX, centerY, r, 0, 2 * Math.PI);
    ctx.stroke();
    // Label on right side
    const label = formatTick(i * ringStep) + '\u00B0';
    ctx.fillText(label, centerX + r + 3, centerY);
  }

  // Outer circle
  ctx.strokeStyle = '#666';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.arc(centerX, centerY, plotR, 0, 2 * Math.PI);
  ctx.stroke();
}

function drawColorbar(ctx, vmin, vmax) {
  const barTop = PLOT_TOP;
  const barBottom = PLOT_BOTTOM;
  const barH = barBottom - barTop;

  // Draw gradient
  for (let y = 0; y < barH; y++) {
    const norm = 1 - y / barH; // top = max, bottom = min
    const [r, g, b] = applyColormap(norm);
    ctx.fillStyle = `rgb(${r},${g},${b})`;
    ctx.fillRect(COLORBAR_LEFT, barTop + y, COLORBAR_RIGHT - COLORBAR_LEFT, 1);
  }

  // Border
  ctx.strokeStyle = '#666';
  ctx.lineWidth = 1;
  ctx.strokeRect(COLORBAR_LEFT, barTop, COLORBAR_RIGHT - COLORBAR_LEFT, barH);

  // Log-scale tick labels
  ctx.fillStyle = '#444';
  ctx.font = '9px Inter, system-ui, sans-serif';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';

  const logMin = Math.log10(vmin);
  const logMax = Math.log10(vmax);
  const nTicks = 5;

  for (let i = 0; i <= nTicks; i++) {
    const frac = i / nTicks;
    const logVal = logMin + frac * (logMax - logMin);
    const y = barBottom - frac * barH;

    ctx.beginPath();
    ctx.moveTo(COLORBAR_RIGHT, y);
    ctx.lineTo(COLORBAR_RIGHT + 3, y);
    ctx.stroke();

    const label = Math.round(logVal) === logVal
      ? `10\u207B${Math.abs(Math.round(logVal))}`
      : logVal.toFixed(1);
    ctx.fillText(label, COLORBAR_RIGHT + 5, y);
  }

  // Colorbar label
  ctx.save();
  ctx.translate(CANVAS_SIZE - 5, (barTop + barBottom) / 2);
  ctx.rotate(-Math.PI / 2);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'bottom';
  ctx.font = '10px Inter, system-ui, sans-serif';
  ctx.fillText('PSF (log)', 0, 0);
  ctx.restore();
}

function formatTick(val) {
  if (Math.abs(val) < 1e-10) return '0';
  if (Math.abs(val) >= 1) return val.toFixed(1).replace(/\.0$/, '');
  return val.toPrecision(2);
}
