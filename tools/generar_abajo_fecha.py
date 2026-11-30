"""Genera una versión de abajo.jpg con otra fecha límite.
Uso: python3 generar_abajo_fecha.py <diseno_sin_textos.png> "<fecha en negrita>" <salida.jpg>
Borra 'Fecha límite: 30 de noviembre' (y 1200-1238 del diseño de 1080x1500) y escribe la nueva fecha."""
import sys
from PIL import Image, ImageDraw, ImageFont
src, fecha, out = sys.argv[1], sys.argv[2], sys.argv[3]
im = Image.open(src).convert("RGB")
px = im.load()
# Relleno horizontal: el fondo cambia sobre todo en vertical (borde del panel, degradado),
# así que se interpola cada fila entre un punto limpio a la izquierda y otro a la derecha.
Y0, Y1, X0, X1 = 1190, 1244, 292, 846
for y in range(Y0, Y1):
    a, b = px[X0 - 1, y], px[X1, y]
    for x in range(X0, X1):
        t = (x - X0 + 1) / (X1 - X0 + 1)
        px[x, y] = tuple(int(a[i] + (b[i] - a[i]) * t) for i in range(3))
d = ImageDraw.Draw(im)
CREMA = (255, 243, 204)
f1 = ImageFont.truetype("/usr/share/fonts/truetype/google-fonts/Poppins-Regular.ttf", 29)
f2 = ImageFont.truetype("/usr/share/fonts/truetype/google-fonts/Poppins-Bold.ttf", 36)
t1, t2 = "Fecha límite: ", fecha
w1 = d.textlength(t1, font=f1); w2 = d.textlength(t2, font=f2)
x = (1080 - (w1 + w2)) / 2
base = 1233  # línea base aproximada del texto original
d.text((x, base), t1, font=f1, fill=CREMA, anchor="ls")
d.text((x + w1, base), t2, font=f2, fill=CREMA, anchor="ls")
im.crop((0, 1100, 1080, 1500)).save(out, quality=86, optimize=True, progressive=True)
