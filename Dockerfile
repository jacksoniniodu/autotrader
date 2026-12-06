FROM gcc:14-bookworm AS engine
WORKDIR /src
COPY engine/main.cpp .
RUN g++ -std=c++17 -O2 -Wall -Wextra -static-libstdc++ -static-libgcc main.cpp -o /replay

FROM node:22-bookworm-slim AS web
WORKDIR /src
COPY frontend/package*.json ./
RUN npm ci
COPY frontend/ ./
ENV VITE_REPLAY_SOURCE=api
RUN npm run build

FROM python:3.12-slim-bookworm
WORKDIR /app
COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt
COPY server/ server/
COPY data/ data/
COPY --from=engine /replay /app/build/replay
COPY --from=web /src/dist /app/frontend/dist
ENV PORT=8000 PYTHONDONTWRITEBYTECODE=1
USER 65534:65534
EXPOSE 8000
CMD ["sh","-c","exec python -m uvicorn server.app:app --host 0.0.0.0 --port \"$PORT\""]
