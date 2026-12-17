# Free "photo studio" for the Car video screen: cuts the car out of your own pictures (rembg, free and open source),
# fixes light and colour, puts your logo on the number plate and places the car on a studio background.
FROM python:3.11-slim
WORKDIR /app
RUN apt-get update && apt-get install -y --no-install-recommends libglib2.0-0 fonts-dejavu-core && rm -rf /var/lib/apt/lists/*
# Fonts for the car poster (Poppins), non-fatal: without them a plain bold font is used.
RUN mkdir -p /opt/fonts && for f in Poppins-ExtraBoldItalic Poppins-BoldItalic Poppins-Bold Poppins-Medium; do ( python -c "import urllib.request as u;u.urlretrieve('https://raw.githubusercontent.com/google/fonts/main/ofl/poppins/$f.ttf','/opt/fonts/$f.ttf')" || rm -f /opt/fonts/$f.ttf ) || true; done
COPY requirements.txt ./
RUN pip install --no-cache-dir -r requirements.txt
# Download the cut-out model once while building, so it works offline afterwards. A download problem never breaks the build:
# without it the studio uses a basic cut-out and says so.
ENV U2NET_HOME=/opt/u2net
RUN python -c "from rembg import new_session; new_session('isnet-general-use')" || echo "rembg model not downloaded; the basic cut-out will be used"
COPY engine.py poster.py pdesigns.py server.py ./
ENV PORT=8000
EXPOSE 8000
CMD ["python", "server.py"]
