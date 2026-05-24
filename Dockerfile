FROM python:3.12-slim

# Node.js 18
RUN apt-get update && apt-get install -y curl git && \
    curl -fsSL https://deb.nodesource.com/setup_18.x | bash - && \
    apt-get install -y nodejs && \
    rm -rf /var/lib/apt/lists/*

WORKDIR /app

# Python deps (cached layer)
COPY Odyssey/requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt

# Copy source
COPY Odyssey/ .

# Install odyssey package
RUN pip install -e .

# mineflayer npm deps
RUN cd odyssey/env/mineflayer && npm install

# mineflayer-collectblock TypeScript build
RUN cd odyssey/env/mineflayer/mineflayer-collectblock && npm install && npx tsc || true

CMD ["python", "test_mvp1.py"]
