# ZillGen Invoice Application

This project is separated into **frontend** and **backend** folders for clean architecture.

## Folder Structure

```
memo/
├── frontend/          # React + Vite app
│   ├── src/
│   │   ├── App.jsx
│   │   ├── main.jsx
│   │   ├── index.css
│   ├── package.json
│   ├── vite.config.js
│   ├── index.html
│
├── backend/           # Express + MongoDB API
│   ├── server.js
│   ├── .env
│   ├── package.json
│
├── aeddfb69-7179-4fc8-a99c-fcd9990b35d0.jpg  (shared logo)
├── the-rich-jullietta-font/                   (shared fonts)
```

## Setup Instructions

### Frontend Setup
```bash
cd frontend
npm install
npm run dev
```
The frontend will run on `http://localhost:5173`

### Backend Setup
```bash
cd backend
npm install
npm run dev
```
The backend will run on `http://localhost:5000`

## Environment Variables

**Backend (.env in `backend/` folder):**
```
MONGODB_URI=your_mongodb_connection_string
DB_NAME=memo
PORT=5000
```

**Frontend production (`frontend/.env.production`):**
```
VITE_API_URL=https://memo-backend-2wrb.onrender.com/api
```

## Render Deployment

Frontend Static Site settings:
```
Root Directory: frontend
Build Command: npm ci && npm run build
Publish Directory: dist
Environment Variable: VITE_API_URL=https://memo-backend-2wrb.onrender.com/api
```

If the Render frontend service has no Root Directory set, use these instead:
```
Build Command: cd frontend && npm ci && npm run build
Publish Directory: frontend/dist
```

For this repository, `render.yaml` also defines the frontend static site with `runtime: static`, `rootDir: frontend`,
`staticPublishPath: ./dist`, and an SPA rewrite to `/index.html`.

## Features

- Create and manage invoices
- Download invoices as PDF
- Save invoices to MongoDB (requires backend running)
- View saved invoice records
- Support for products/services with sizes and categories
- Automatic invoice number generation
- Payment details (BKash, Rocket, Nagad, EBL)

## Running Both Services

**Terminal 1 - Backend:**
```bash
cd backend && npm run dev
```

**Terminal 2 - Frontend:**
```bash
cd frontend && npm run dev
```

Then open `http://localhost:5173` in your browser.

---

**Payment Details:**
- BKash: 01869974728
- Rocket: 01869974728
- Nagad: 01869974728
- EBL: 1071260045908
# memo
