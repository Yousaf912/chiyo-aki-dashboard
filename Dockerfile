FROM node:20-alpine AS build
WORKDIR /app
COPY package.json ./
RUN npm install
COPY . .
RUN npm run build

# Debian (not Alpine) so FFmpeg and the free Piper voice work for the "Car video" menu.
FROM node:20-bookworm-slim
WORKDIR /app
ENV NODE_ENV=production PORT=3000 DATA_DIR=/app/data PIPER_BIN=/opt/piper/piper PIPER_MODEL=/opt/piper/voices/en_US-ryan-high.onnx FONT_FILE=/usr/share/fonts/truetype/liberation/LiberationSans-Bold.ttf
RUN apt-get update && apt-get install -y --no-install-recommends ffmpeg fonts-liberation fonts-dejavu-core ca-certificates curl \
 && rm -rf /var/lib/apt/lists/*
# English voice (Piper, free, runs on this computer). Download problems never break the build:
# without the voice you can still make videos with the voiceover switched off.
# Headline font (Anton), also non-fatal.
RUN mkdir -p /opt/fonts && ( curl -fsSL --retry 3 -o /opt/fonts/Anton-Regular.ttf https://raw.githubusercontent.com/google/fonts/main/ofl/anton/Anton-Regular.ttf || rm -f /opt/fonts/Anton-Regular.ttf ) || true
# Design 2 font (Poppins), also non-fatal.
RUN ( curl -fsSL --retry 3 -o /opt/fonts/Poppins-ExtraBold.ttf https://raw.githubusercontent.com/google/fonts/main/ofl/poppins/Poppins-ExtraBold.ttf || rm -f /opt/fonts/Poppins-ExtraBold.ttf ) || true
RUN mkdir -p /opt/piper/voices && ( \
    ARCH=$(uname -m); case "$ARCH" in aarch64|arm64) P=piper_linux_aarch64.tar.gz;; *) P=piper_linux_x86_64.tar.gz;; esac; \
    curl -fsSL --retry 3 -o /tmp/piper.tgz "https://github.com/rhasspy/piper/releases/download/2023.11.14-2/$P" \
    && tar -xzf /tmp/piper.tgz -C /opt && rm -f /tmp/piper.tgz \
    && curl -fsSL --retry 3 -o /opt/piper/voices/en_US-ryan-high.onnx "https://huggingface.co/rhasspy/piper-voices/resolve/main/en/en_US/ryan/high/en_US-ryan-high.onnx" \
    && curl -fsSL --retry 3 -o /opt/piper/voices/en_US-ryan-high.onnx.json "https://huggingface.co/rhasspy/piper-voices/resolve/main/en/en_US/ryan/high/en_US-ryan-high.onnx.json" \
  ) || echo "Piper voice not installed (no internet during build). Car videos can still be made without voiceover."
COPY --from=build /app/dist ./dist
COPY server ./server
COPY package.json ./
EXPOSE 3000
CMD ["node", "server/index.js"]
