import numpy as np
import finufft
from matplotlib.figure import Figure
from matplotlib.backends.backend_agg import FigureCanvasAgg as FigureCanvas
import matplotlib.colors as colors
import io
import warnings

def compute_psf(antpos, n_px_side=256, angle_range=30,angle_units = "deg", wavelength=1.0, dpi=300, vmin=None):
    #antpos = antpos - np.mean(antpos, axis=0)

    N = len(antpos)
    uvs = []
    for i in range(N):
        for j in range(i):
            delta = (antpos[i] - antpos[j]) / wavelength  # in wavelengths
            uvs.append(delta)
            uvs.append(-delta)
    uvs = np.array(uvs)



    if angle_units=="deg":
        fov_deg = angle_range
    elif angle_units=="arcmin":
        fov_deg = angle_range / 60

    if len(uvs) == 0:
        return render_cartesian(np.ones((n_px_side, n_px_side)), [-1, 1], [-1, 1], fov_deg,  angle_units, dpi,vmin)
  
    if angle_units=='deg':
      max_sin_theta = np.sin(angle_range * np.pi/180)
    elif angle_units=='arcmin':
      max_sin_theta = np.sin(angle_range / 60 * np.pi/180)
    max_sin_theta = np.sin(angle_range * np.pi/180)
    B = n_px_side / 4 / (max_sin_theta + 0.05) # L * res_factor            # effective domain size for resolution control
    


    u_scaled = np.pi * uvs[:, 0] / B
    v_scaled = np.pi * uvs[:, 1] / B
    c = np.ones(len(u_scaled), dtype=np.complex128)
    n_modes = int(n_px_side + 1)
    kx = np.arange(-n_modes//2, n_modes//2)
    x = np.ascontiguousarray(u_scaled)
    y = np.ascontiguousarray(v_scaled)
    eps = 1e-16
    
    try:
        image = finufft.nufft2d1(x=x,
                       y=y,
                       c=c,
                       n_modes=(n_modes, n_modes),
                       eps=eps,
                       isign=1)
    except Exception as e:
        print("NUFFT ERROR:", e)
        return render_cartesian(np.ones((n_px_side, n_px_side)), [-1, 1], [-1, 1], angle_range, angle_units)

    psf = np.abs(image.reshape((n_modes,n_modes))) ** 2
    psf /= psf.max()

    sin_theta = kx / (2 * B)
    sin_theta = np.clip(sin_theta, -1, 1)
    theta = np.degrees(np.arcsin(sin_theta))

    if angle_units=="arcmin":
        theta *= 60

    THETA_X, THETA_Y = np.meshgrid(theta, theta)
    R = np.sqrt(THETA_X**2 + THETA_Y**2)
    ANGLE = np.arctan2(THETA_Y, THETA_X)

    use_polar = angle_units=="deg"
    if use_polar:
        return render_polar(psf, R, ANGLE, fov_deg, dpi,vmin)
    else:
        return render_cartesian(psf, theta, theta, fov_deg,  angle_units, dpi,vmin)

def render_cartesian(psf, x, y, fov_deg, angle_units, dpi, vmin):
    fig = Figure(figsize=(4, 4), dpi=dpi)
    canvas = FigureCanvas(fig)
    ax = fig.add_subplot(111)

    
    im = ax.pcolormesh(x, y, psf.T[::1,::-1], cmap="inferno", norm=colors.LogNorm(vmin=vmin), shading="auto",rasterized=True)
    ax.set_aspect("equal")
    ax.set_xlabel(rf"$\theta_x$ [{angle_units}]")
    ax.set_ylabel(rf"$\theta_y$ [{angle_units}]")
    fig.colorbar(im, ax=ax, label="Normalized PSF (log scale)",shrink=0.6)
    fig.tight_layout()
    
    ax.grid(color='k',alpha=0.2)
    buf = io.BytesIO()
    canvas.print_png(buf)
    buf.seek(0)
    return buf

def render_polar(psf, R, ANGLE, fov_deg, dpi,vmin):
    fig = Figure(figsize=(4, 4), dpi=dpi)
    canvas = FigureCanvas(fig)
    ax = fig.add_subplot(111, projection="polar")
    with warnings.catch_warnings():
        warnings.simplefilter("ignore", UserWarning)
        im = ax.pcolormesh(ANGLE, R, psf[::1,::-1],
                           cmap="inferno", norm=colors.LogNorm(vmin=vmin), shading="auto", rasterized=True)
    ax.set_theta_zero_location("N")
    ax.set_theta_direction(-1)
    
    ax.set_xticks([])
        #ax.set_rlabel_position(225)
    ax.grid(color='k',alpha=0.2)
    ax.set_rlim(0, fov_deg)
    with warnings.catch_warnings():
        warnings.simplefilter("ignore", UserWarning)
        ax.set_yticklabels([label.get_text() + r"$^\circ$" for label in ax.get_yticklabels()])

    
    print(fov_deg)
    fig.colorbar(im, ax=ax, label="Normalized PSF (log scale)", shrink = 0.6)
    fig.tight_layout()
    buf = io.BytesIO()
    canvas.print_png(buf)
    buf.seek(0)
    return buf
