# Maheshram Dewangan & Bros. — Pure MERN Stack (JavaScript)

## Quick Start

1. Install dependencies in both folders (or run `npm install` from root):
   ```bash
   cd server && npm install
   cd ../client && npm install
   ```
2. Start Backend (Terminal 1 — `http://localhost:5000`):
   ```bash
   cd server && npm run dev
   ```
3. Start Frontend (Terminal 2 — `http://localhost:5173`):
   ```bash
   cd client && npm run dev
   ```

- Frontend: http://localhost:5173 (proxies `/api` to `http://localhost:5000`)
- Backend API: http://localhost:5000
- MongoDB Atlas: Optional — paste your `MONGO_URI` in `server/.env` (backend starts immediately and connects in the background).
