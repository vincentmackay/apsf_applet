// PSF computation via direct DFT - ported from backend/psf.py
// Bug fix: removed unconditional overwrite of max_sin_theta (psf.py:35)

export function computePSF(antpos, {
  nPixSide = 256,
  angleRange = 30,
  angleUnits = "deg",
  wavelength = 1.0
} = {}) {
  const N = antpos.length;

  // Compute baselines (all pairs, both +/-)
  const uvs = [];
  for (let i = 0; i < N; i++) {
    for (let j = 0; j < i; j++) {
      const dx = (antpos[i][0] - antpos[j][0]) / wavelength;
      const dy = (antpos[i][1] - antpos[j][1]) / wavelength;
      uvs.push([dx, dy]);
      uvs.push([-dx, -dy]);
    }
  }

  // Compute fov in degrees for axis labeling
  const fovDeg = angleUnits === "arcmin" ? angleRange / 60 : angleRange;

  // No baselines: return blank PSF
  if (uvs.length === 0) {
    return {
      psf: new Float64Array(nPixSide * nPixSide).fill(1),
      theta: new Float64Array(nPixSide),
      nPixSide,
      angleUnits,
      fovDeg
    };
  }

  // FIX: correctly compute max_sin_theta based on angle_units
  // (psf.py:35 had unconditional overwrite that broke arcmin mode)
  let maxSinTheta;
  if (angleUnits === "deg") {
    maxSinTheta = Math.sin(angleRange * Math.PI / 180);
  } else {
    maxSinTheta = Math.sin(angleRange / 60 * Math.PI / 180);
  }

  const B = nPixSide / 4 / (maxSinTheta + 0.05);

  // Build sin_theta grid
  const nModes = nPixSide + 1;
  const halfN = Math.floor(nModes / 2);
  const sinTheta = new Float64Array(nModes);
  for (let k = 0; k < nModes; k++) {
    const kx = k - halfN;
    sinTheta[k] = Math.max(-1, Math.min(1, kx / (2 * B)));
  }

  // Build theta array (in degrees or arcmin)
  const theta = new Float64Array(nModes);
  for (let k = 0; k < nModes; k++) {
    theta[k] = Math.asin(sinTheta[k]) * (180 / Math.PI);
    if (angleUnits === "arcmin") theta[k] *= 60;
  }

  // Build l,m grids from sinTheta
  // Direct DFT: PSF(l,m) = |sum_k exp(-2*pi*i*(u_k*l + v_k*m))|^2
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
      // Transpose + flip to match Python's psf.T[::1,::-1]
      const outIdx = ix * nModes + (nModes - 1 - iy);
      psf[outIdx] = realSum * realSum + imagSum * imagSum;
    }
  }

  // Normalize to [0, 1]
  let maxVal = 0;
  for (let i = 0; i < psf.length; i++) {
    if (psf[i] > maxVal) maxVal = psf[i];
  }
  if (maxVal > 0) {
    for (let i = 0; i < psf.length; i++) {
      psf[i] /= maxVal;
    }
  }

  return { psf, theta, nPixSide: nModes, angleUnits, fovDeg };
}
