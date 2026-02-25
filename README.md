# Antenna PSF Applet

Interactive tool for placing antennas and visualizing the resulting Point Spread Function (PSF).

Runs entirely in the browser — no backend needed.

## Usage

Serve the root directory over HTTP:

```bash
python3 -m http.server 8000
```

Then open [http://localhost:8000](http://localhost:8000).

## Deployment

Push to GitHub and enable Pages from the `main` branch root. The `.nojekyll` file ensures proper static serving.
