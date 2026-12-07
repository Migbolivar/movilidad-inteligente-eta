FROM node:22-alpine
WORKDIR /app

COPY package.json package-lock.json ./
COPY frontend/package.json ./frontend/package.json
COPY backend/package.json ./backend/package.json
COPY simulator/package.json ./simulator/package.json
RUN npm ci --ignore-scripts

COPY . .
WORKDIR /app/backend
EXPOSE 3001
CMD ["npm", "run", "dev"]
