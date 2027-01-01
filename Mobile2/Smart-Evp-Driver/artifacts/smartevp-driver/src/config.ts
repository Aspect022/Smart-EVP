// On a phone, set EXPO_PUBLIC_BACKEND_URL to the computer that runs the backend, for example http://192.168.1.20:8080
export const BACKEND_URL = process.env.EXPO_PUBLIC_BACKEND_URL?.trim() || "http://localhost:8080";
export const POLL_INTERVAL = 1000;
