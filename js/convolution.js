// Image convolution module - convolves user-selected image with PSF via FFT
import { fft2d } from './fft.js';
import { applyColormap } from './colormap.js';

const CONV_SIZE = 256; // Power of 2 for FFT
const CANVAS_SIZE = 400;

let imageCache = {};   // filename -> Float64Array (CONV_SIZE x CONV_SIZE grayscale)
let currentImage = null; // currently selected filename

/**
 * Initialize the convolution panel: populate dropdown from manifest.json
 */
export async function initConvolutionPanel() {
  const select = document.getElementById('conv-image-select');
  try {
    const resp = await fetch('images/manifest.json');
    const filenames = await resp.json();
    select.innerHTML = '';
    for (const name of filenames) {
      const opt = document.createElement('option');
      opt.value = name;
      opt.textContent = name;
      select.appendChild(opt);
    }
    currentImage = filenames[0] || null;
  } catch (err) {
    console.error('Failed to load image manifest:', err);
    select.innerHTML = '<option value="">No images found</option>';
  }
}

/**
 * Load an image file, convert to CONV_SIZE x CONV_SIZE grayscale Float64Array.
 * Returns a promise. Results are cached.
 */
function loadImageGrayscale(filename) {
  if (imageCache[filename]) return Promise.resolve(imageCache[filename]);

  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      const canvas = document.createElement('canvas');
      canvas.width = CONV_SIZE;
      canvas.height = CONV_SIZE;
      const ctx = canvas.getContext('2d');
      ctx.drawImage(img, 0, 0, CONV_SIZE, CONV_SIZE);
      const pixels = ctx.getImageData(0, 0, CONV_SIZE, CONV_SIZE).data;
      const gray = new Float64Array(CONV_SIZE * CONV_SIZE);
      for (let i = 0; i < gray.length; i++) {
        // Luminance formula
        gray[i] = (0.299 * pixels[i * 4] + 0.587 * pixels[i * 4 + 1] + 0.114 * pixels[i * 4 + 2]) / 255;
      }
      imageCache[filename] = gray;
      resolve(gray);
    };
    img.onerror = () => reject(new Error(`Failed to load image: ${filename}`));
    img.src = `images/${filename}`;
  });
}

/**
 * Resample a square grid from srcSize x srcSize to dstSize x dstSize using bilinear interpolation.
 */
function resample(src, srcSize, dstSize) {
  const dst = new Float64Array(dstSize * dstSize);
  const scale = srcSize / dstSize;
  for (let y = 0; y < dstSize; y++) {
    for (let x = 0; x < dstSize; x++) {
      const srcX = x * scale;
      const srcY = y * scale;
      const x0 = Math.floor(srcX);
      const y0 = Math.floor(srcY);
      const x1 = Math.min(x0 + 1, srcSize - 1);
      const y1 = Math.min(y0 + 1, srcSize - 1);
      const fx = srcX - x0;
      const fy = srcY - y0;
      dst[y * dstSize + x] =
        src[y0 * srcSize + x0] * (1 - fx) * (1 - fy) +
        src[y0 * srcSize + x1] * fx * (1 - fy) +
        src[y1 * srcSize + x0] * (1 - fx) * fy +
        src[y1 * srcSize + x1] * fx * fy;
    }
  }
  return dst;
}

/**
 * Convolve the currently selected image with the PSF and render the result.
 * @param {Object} psfResult - result from the PSF worker { psf, nPixSide, ... }
 */
export async function runConvolution(psfResult) {
  if (!currentImage) return;

  const canvas = document.getElementById('conv-canvas');
  if (!canvas) return;

  let imageGray;
  try {
    imageGray = await loadImageGrayscale(currentImage);
  } catch (err) {
    console.error(err);
    return;
  }

  const n = CONV_SIZE;

  // Resample PSF to CONV_SIZE x CONV_SIZE
  const psfSide = psfResult.nPixSide;
  const psfResampled = (psfSide === n) ? psfResult.psf : resample(psfResult.psf, psfSide, n);

  // Prepare FFT arrays for image
  const imgRe = new Float64Array(n * n);
  const imgIm = new Float64Array(n * n);
  imgRe.set(imageGray);

  // Prepare FFT arrays for PSF (center it via fftshift for proper convolution)
  const psfRe = new Float64Array(n * n);
  const psfIm = new Float64Array(n * n);
  // fftshift: move center of PSF to origin (top-left corner)
  const half = n >> 1;
  for (let y = 0; y < n; y++) {
    for (let x = 0; x < n; x++) {
      const srcX = (x + half) % n;
      const srcY = (y + half) % n;
      psfRe[y * n + x] = psfResampled[srcY * n + srcX];
    }
  }

  // Normalize PSF so it sums to 1 (conservation of flux)
  let psfSum = 0;
  for (let i = 0; i < n * n; i++) psfSum += psfRe[i];
  if (psfSum > 0) {
    for (let i = 0; i < n * n; i++) psfRe[i] /= psfSum;
  }

  // Forward FFT both
  fft2d(imgRe, imgIm, n, false);
  fft2d(psfRe, psfIm, n, false);

  // Pointwise complex multiply: result = img * psf
  const outRe = new Float64Array(n * n);
  const outIm = new Float64Array(n * n);
  for (let i = 0; i < n * n; i++) {
    outRe[i] = imgRe[i] * psfRe[i] - imgIm[i] * psfIm[i];
    outIm[i] = imgRe[i] * psfIm[i] + imgIm[i] * psfRe[i];
  }

  // Inverse FFT
  fft2d(outRe, outIm, n, true);

  // Take magnitude and normalize to [0, 1]
  const result = new Float64Array(n * n);
  let maxVal = 0;
  for (let i = 0; i < n * n; i++) {
    result[i] = Math.sqrt(outRe[i] * outRe[i] + outIm[i] * outIm[i]);
    if (result[i] > maxVal) maxVal = result[i];
  }
  if (maxVal > 0) {
    for (let i = 0; i < n * n; i++) result[i] /= maxVal;
  }

  // Render to canvas
  renderConvolution(canvas, result, n);
}

/**
 * Render the convolution result to a canvas using the inferno colormap (linear scale).
 */
function renderConvolution(canvas, data, n) {
  canvas.width = CANVAS_SIZE;
  canvas.height = CANVAS_SIZE;
  const ctx = canvas.getContext('2d');
  ctx.clearRect(0, 0, CANVAS_SIZE, CANVAS_SIZE);

  const imgData = ctx.createImageData(CANVAS_SIZE, CANVAS_SIZE);
  const scale = n / CANVAS_SIZE;

  for (let py = 0; py < CANVAS_SIZE; py++) {
    for (let px = 0; px < CANVAS_SIZE; px++) {
      // Nearest-neighbor sampling from n x n result
      const sx = Math.min(Math.floor(px * scale), n - 1);
      const sy = Math.min(Math.floor(py * scale), n - 1);
      const val = data[sy * n + sx];
      const [r, g, b] = applyColormap(val);
      const idx = (py * CANVAS_SIZE + px) * 4;
      imgData.data[idx] = r;
      imgData.data[idx + 1] = g;
      imgData.data[idx + 2] = b;
      imgData.data[idx + 3] = 255;
    }
  }

  ctx.putImageData(imgData, 0, 0);
}

/**
 * Set the selected image and return the filename (for external use).
 */
export function setCurrentImage(filename) {
  currentImage = filename;
}

export function getCurrentImage() {
  return currentImage;
}
