"""Generates the Stiq peg icons (app + menu bar) as SVG. Run: python3 make.py

Geometry lives in a 400x1200 box (big units keep masks crisp when rasterised)."""

# Left jaw: outer edge nearly straight, inner edge opens into a V above the spring.
JAW_L = "M 74 60 C 92 240 118 360 116 450 C 114 560 96 640 100 760 C 104 900 120 1040 132 1150 L 186 1150 L 186 470 C 176 330 164 200 156 60 Z"
CX, CY = 200, 450  # spring coil centre, on the slit
GRIP_Y = 930


def peg(fill_l, fill_r, steel, coil_w, gid):
    jaw_r = f'<path d="{JAW_L}" transform="translate(400 0) scale(-1 1)"'
    return f'''<mask id="m{gid}" maskUnits="userSpaceOnUse" x="0" y="0" width="400" height="1200">
      <rect width="400" height="1200" fill="#fff"/>
      <circle cx="{CX}" cy="{CY}" r="88" fill="#000"/>
      <circle cx="200" cy="{GRIP_Y}" r="34" fill="#000"/>
    </mask>
    <g mask="url(#m{gid})" stroke-linejoin="round" stroke-width="18">
      <path d="{JAW_L}" fill="{fill_l}" stroke="{fill_l}"/>
      {jaw_r} fill="{fill_r}" stroke="{fill_r}"/>
    </g>
    <circle cx="{CX}" cy="{CY}" r="60" fill="none" stroke="{steel}" stroke-width="{coil_w}"/>
    <circle cx="{CX}" cy="{CY}" r="15" fill="{steel}"/>'''


app = f'''<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1024 1024">
  <defs>
    <linearGradient id="bg" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#FF8A4C"/><stop offset="1" stop-color="#F0521A"/></linearGradient>
    <filter id="sh" x="-40%" y="-20%" width="180%" height="140%"><feDropShadow dx="0" dy="16" stdDeviation="18" flood-color="#6E1E00" flood-opacity="0.38"/></filter>
  </defs>
  <rect x="100" y="100" width="824" height="824" rx="185" fill="url(#bg)"/>
  <g filter="url(#sh)" transform="translate(512 515) rotate(-24) scale(0.54) translate(-200 -610)">{peg("#FFFFFF", "#F1EAE1", "#232326", 26, "a")}</g>
</svg>
'''

# Menu bar: template image (black + alpha only), 36 px = 18 pt @2x.
# A sagging rope with two cards hanging from it: the clothesline itself, as in the onboarding.
# Strokes stay >= 2.2 px (1.1 pt) so the cards do not blur into dots at 18 pt.
tray = '''<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 36 36">
  <g fill="none" stroke="#000" stroke-linecap="round" stroke-linejoin="round">
    <path d="M 2 9 Q 18 21 34 9" stroke-width="2.4"/>
    <g transform="rotate(-6 9.5 13)">
      <path d="M 9.5 12 V 18" stroke-width="2.8"/>
      <rect x="5.5" y="18" width="8" height="11" rx="2" stroke-width="2.2"/>
    </g>
    <g transform="rotate(5 26.5 13)">
      <path d="M 26.5 12 V 18" stroke-width="2.8"/>
      <rect x="22.5" y="18" width="8" height="9" rx="2" stroke-width="2.2"/>
    </g>
  </g>
</svg>
'''

import re


def x10(svg):
    """Multiply every coordinate by 10: the renderer rasterises masks per user unit."""
    body = re.sub(r"(?<![#\w])(-?\d+\.?\d*)", lambda m: f"{float(m.group(1)) * 10:g}", svg.split(">", 1)[1])
    # Angles and the mirror's unit scale are not coordinates.
    body = re.sub(r"rotate\((-?[\d.]+)([ )])", lambda m: f"rotate({float(m.group(1)) / 10:g}{m.group(2)}", body)
    body = body.replace("scale(-10 10)", "scale(-1 1)").replace("scale(7.4)", "scale(0.74)")
    return '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 360 360">' + body


tray = x10(tray)
open("app.svg", "w").write(app)
open("tray.svg", "w").write(tray)
