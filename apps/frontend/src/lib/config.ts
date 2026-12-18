const fromEnv =
  typeof process !== "undefined"
    ? process.env.BACKEND_URL
    : undefined;

export const BACKEND_URL = fromEnv || "http://localhost:3001";

export const WS_URL = BACKEND_URL.replace(/^http/, "ws");