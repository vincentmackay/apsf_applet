from flask import Flask, request, send_file
from flask_cors import CORS

import numpy as np
from psf import compute_psf

app = Flask(__name__)
CORS(app, resources={r"/*": {"origins": "*"}})

@app.route("/compute_psf", methods=["POST"])
def compute_psf_route():
    data = request.get_json()
    antpos = np.array(data.get("antpos"))  # shape (N, 2), in meters
    angle_range = data.get("angle_range")
    angle_units = data.get("angle_units")
    wavelength = float(data.get("wavelength", 1.0)) / 100
    n_px_side = data.get("fft_res")
    dpi = data.get("plot_res")
    vmin = data.get("vmin", None)

    buffer = compute_psf(antpos,
                         n_px_side=n_px_side,
                         angle_range = angle_range,
                         angle_units = angle_units,
                         wavelength=wavelength,
                         dpi = dpi,
                         vmin = vmin)
    return send_file(buffer, mimetype='image/png')

if __name__ == "__main__":
    app.run(debug=True)
