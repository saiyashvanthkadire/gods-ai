import dotenv from "dotenv";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { readFileSync, existsSync } from "node:fs";
import express from "express";
import cors from "cors";
import helmet from "helmet";
import rateLimit from "express-rate-limit";
import { initializeApp, cert, getApps } from "firebase-admin/app";
import { getAuth } from "firebase-admin/auth";
import { createAiRouter } from "./ai.js";

const currentDir = path.dirname(fileURLToPath(import.meta.url));

dotenv.config({
  path: path.resolve(currentDir, "../../../.env.local")
});

const app = express();
const PORT = process.env.PORT || 3000;

app.use(helmet());

const allowedOrigins = (
  process.env.FRONTEND_URLS ||
  process.env.FRONTEND_URL ||
  "http://localhost:5173"
).split(",").map((origin) => origin.trim()).filter(Boolean);

app.use(cors({
  origin(origin, callback) {
    if (!origin || allowedOrigins.includes(origin)) {
      return callback(null, true);
    }
    return callback(new Error("Origin not allowed by CORS"));
  },
  credentials: true
}));

app.use(express.json({ limit: "1mb" }));

app.use("/api", rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 100,
  standardHeaders: "draft-7",
  legacyHeaders: false
}));

const credentialsPath = path.resolve(
  currentDir,
  "../../../firebase-service-account.json"
);

const serviceAccountJson = process.env.FIREBASE_SERVICE_ACCOUNT_JSON;

let serviceAccount = null;

if (serviceAccountJson) {
  serviceAccount = JSON.parse(serviceAccountJson);
} else if (existsSync(credentialsPath)) {
  serviceAccount = JSON.parse(readFileSync(credentialsPath, "utf8"));
}

if (serviceAccount && getApps().length === 0) {
  initializeApp({
    credential: cert(serviceAccount),
    projectId: process.env.FIREBASE_PROJECT_ID || serviceAccount.project_id
  });
}

export function requireFirebaseAuth(req, res, next) {
  const authorization = req.headers.authorization || "";
  const token = authorization.startsWith("Bearer ")
    ? authorization.slice(7)
    : null;

  if (!token) {
    return res.status(401).json({ error: "Authentication required" });
  }

  if (getApps().length === 0) {
    return res.status(503).json({ error: "Firebase Admin is not configured" });
  }

  getAuth().verifyIdToken(token)
    .then((decodedToken) => {
      req.user = decodedToken;
      next();
    })
    .catch(() => {
      res.status(401).json({ error: "Invalid or expired authentication token" });
    });
}

app.use("/api", createAiRouter(requireFirebaseAuth));

app.get("/health", (_req, res) => {
  res.json({
    status: "ok",
    service: "mother-ai-api",
    firebaseConfigured: getApps().length > 0
  });
});

app.get("/", (_req, res) => {
  res.send("MOTHER AI API is running.");
});

app.use((err, _req, res, _next) => {
  console.error("API error:", err.message);
  res.status(500).json({ error: "Internal server error" });
});

app.listen(PORT, () => {
  console.log(`MOTHER AI API listening on port ${PORT}`);
});

