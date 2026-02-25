// Web Worker for PSF computation - keeps UI responsive
// Cannot use ES module imports in workers (broad compat), so inline the computation

self.onmessage = function(e) {
  const { antpos, nPixSide, angleRange, angleUnits, wavelength } = e.data;
  const N = antpos.length;

  // Compute baselines
  const uvs = [];
  for (let i = 0; i < N; i++) {
    for (let j = 0; j < i; j++) {
      const dx = (antpos[i][0] - antpos[j][0]) / wavelength;
      const dy = (antpos[i][1] - antpos[j][1]) / wavelength;
      uvs.push([dx, dy]);
      uvs.push([-dx, -dy]);
    }
  }

  const fovDeg = angleUnits === "arcmin" ? angleRange / 60 : angleRange;

  if (uvs.length === 0) {
    const psf = new Float64Array(nPixSide * nPixSide).fill(1);
    const theta = new Float64Array(nPixSide);
    self.postMessage({ psf, theta, nPixSide, angleUnits, fovDeg });
    return;
  }

  // FIX: correct max_sin_theta for arcmin
  let maxSinTheta;
  if (angleUnits === "deg") {
    maxSinTheta = Math.sin(angleRange * Math.PI / 180);
  } else {
    maxSinTheta = Math.sin(angleRange / 60 * Math.PI / 180);
  }

  const B = nPixSide / 4 / (maxSinTheta + 0.05);

  const nModes = nPixSide + 1;
  const halfN = Math.floor(nModes / 2);
  const sinTheta = new Float64Array(nModes);
  for (let k = 0; k < nModes; k++) {
    sinTheta[k] = Math.max(-1, Math.min(1, (k - halfN) / (2 * B)));
  }

  const theta = new Float64Array(nModes);
  for (let k = 0; k < nModes; k++) {
    theta[k] = Math.asin(sinTheta[k]) * (180 / Math.PI);
    if (angleUnits === "arcmin") theta[k] *= 60;
  }

  // Direct DFT
  const psf = new Float64Array(nModes * nModes);
  const nUV = uvs.length;

  for (let iy = 0; iy < nModes; iy++) {
    const m = sinTheta[iy];
    for (let ix = 0; ix < nModes; ix++) {
      const l = sinTheta[ix];
      let realSum = 0;
      let imagSum = 0;
      for (let k = 0; k < nUV; k++) {
        const phase = -2 * Math.PI * (uvs[k][0] * l + uvs[k][1] * m);
        realSum += Math.cos(phase);
        imagSum += Math.sin(phase);
      }
      const outIdx = ix * nModes + (nModes - 1 - iy);
      psf[outIdx] = realSum * realSum + imagSum * imagSum;
    }
  }

  // Normalize
  let maxVal = 0;
  for (let i = 0; i < psf.length; i++) {
    if (psf[i] > maxVal) maxVal = psf[i];
  }
  if (maxVal > 0) {
    for (let i = 0; i < psf.length; i++) psf[i] /= maxVal;
  }

  self.postMessage({
    psf,
    theta,
    nPixSide: nModes,
    angleUnits,
    fovDeg
  });
};
