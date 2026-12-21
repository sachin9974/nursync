// Stable core entry point for authentication.
// Keep the current implementation in ../auth.js until consumers are migrated
// and verified page-by-page. This facade intentionally preserves behaviour.
export { login, logout, getSession, getProfile } from "../auth.js";
