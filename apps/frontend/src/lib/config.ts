const backendUrl = process.env.BACKEND_URL || "http://localhost:3001";

export const BACKEND_URL = backendUrl.replace(/\/+$/, "");
export const BACKEND_WS_URL = BACKEND_URL.replace(/^http:/, "ws:").replace(
  /^https:/,
  "wss:",
);