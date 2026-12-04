import axios from "axios";

// Where the API lives. Development: the uvicorn server on port 8000.
// Docker / production builds set VITE_API_URL="" so calls go to the same
// address as the page, and nginx forwards /api to the backend.
const API_BASE_URL = import.meta.env.VITE_API_URL ?? "http://127.0.0.1:8000";

const client = axios.create({
  baseURL: API_BASE_URL,
});

// Free cloud servers (e.g. Render) fall asleep when idle and take up to a
// minute to wake. If a quick read (a GET) is still waiting after a few seconds,
// tell the page so it can show a "waking up the server" note. Writes (AI
// quizzes, analysis) and file downloads are skipped: they're slow by nature.
const SLOW_AFTER_MS = 4000;
const slowListeners = new Set();
const slowTimers = new Map();
let slowCount = 0;
let nextRequestId = 0;

function setSlow(delta) {
  slowCount = Math.max(0, slowCount + delta);
  slowListeners.forEach((fn) => fn(slowCount > 0));
}

export function onServerSlow(listener) {
  slowListeners.add(listener);
  return () => slowListeners.delete(listener);
}

function watchRequest(config) {
  const isQuickRead = (config.method || "get").toLowerCase() === "get" && config.responseType !== "blob";
  if (!isQuickRead) return config;
  const id = ++nextRequestId;
  config.slowWatchId = id;
  slowTimers.set(id, setTimeout(() => {
    slowTimers.set(id, "slow");
    setSlow(1);
  }, SLOW_AFTER_MS));
  return config;
}

function settleRequest(config) {
  const id = config?.slowWatchId;
  if (!id || !slowTimers.has(id)) return;
  const timer = slowTimers.get(id);
  slowTimers.delete(id);
  if (timer === "slow") setSlow(-1);
  else clearTimeout(timer);
}

client.interceptors.request.use((config) => {
  const token = localStorage.getItem("access_token");
  if (token) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  return watchRequest(config);
});

client.interceptors.response.use(
  (response) => {
    settleRequest(response.config);
    return response;
  },
  (error) => {
    settleRequest(error.config);
    if (error.response?.status === 401) {
      localStorage.removeItem("access_token");
      if (window.location.pathname !== "/login") {
        window.location.href = "/login";
      }
    }
    return Promise.reject(error);
  }
);

export default client;

// Wakes a sleeping server as soon as the site opens (also shows the note).
export function wakeServer() {
  return client.get("/api/health").catch(() => {});
}

export async function login(email, password) {
  const res = await client.post("/api/auth/login", { email, password });
  return res.data;
}

export async function requestPasswordReset(email) {
  const res = await client.post("/api/auth/forgot-password", { email });
  return res.data;
}

export async function resetPassword(token, newPassword) {
  await client.post("/api/auth/reset-password", { token, new_password: newPassword });
}

export async function register(fullName, email, password, role = "content_creator") {
  const res = await client.post("/api/auth/register", {
    full_name: fullName,
    email,
    password,
    role,
  });
  return res.data;
}

export async function uploadVideo(title, file, language) {
  const formData = new FormData();
  formData.append("title", title);
  formData.append("file", file);
  if (language) formData.append("language", language);
  const res = await client.post("/api/videos/upload", formData, {
    headers: { "Content-Type": "multipart/form-data" },
  });
  return res.data;
}

export async function getProcessingStatus(jobId) {
  const res = await client.get(`/api/processing/${jobId}`);
  return res.data;
}

export async function listVideos() {
  const res = await client.get("/api/videos/");
  return res.data;
}

export async function getVideo(videoId) {
  const res = await client.get(`/api/videos/${videoId}`);
  return res.data;
}

export async function getTranscript(videoId) {
  const res = await client.get(`/api/videos/${videoId}/transcript`);
  return res.data;
}

export async function updateTranscript(videoId, segments) {
  const res = await client.patch(`/api/videos/${videoId}/transcript`, { segments });
  return res.data;
}

export function getStreamUrl(videoId) {
  const token = localStorage.getItem("access_token");
  return `${API_BASE_URL}/api/videos/${videoId}/stream?token=${encodeURIComponent(token || "")}`;
}

export async function getCurrentUser() {
  const res = await client.get("/api/auth/me");
  return res.data;
}

export async function updateProfile(data) {
  const res = await client.patch("/api/users/me", data);
  return res.data;
}

export async function changePassword(currentPassword, newPassword) {
  await client.post("/api/users/me/change-password", {
    current_password: currentPassword,
    new_password: newPassword,
  });
}

export async function logoutAllDevices() {
  await client.post("/api/users/me/logout-all");
}

export async function deleteAccount(currentPassword) {
  await client.delete("/api/users/me", {
    data: { current_password: currentPassword },
  });
}
export async function importYoutubeVideo(url, title, language) {
  const res = await client.post("/api/videos/youtube", { url, title: title || null, language: language || null });
  return res.data;
}

export async function getVideoJob(videoId) {
  const res = await client.get(`/api/videos/${videoId}/job`);
  return res.data;
}

// ---------------------------------------------------------------- activity, platform, own videos

export async function getMyActivity(limit = 20) {
  const res = await client.get("/api/users/me/activity", { params: { limit } });
  return res.data;
}

export async function getPlatformInfo() {
  const res = await client.get("/api/platform/info");
  return res.data;
}

export async function deleteVideo(videoId) {
  await client.delete(`/api/videos/${videoId}`);
}

// ---------------------------------------------------------------- sharing

export async function listVideoShares(videoId) {
  const res = await client.get(`/api/videos/${videoId}/shares`);
  return res.data;
}

export async function shareVideo(videoId, emails, note) {
  const res = await client.post(`/api/videos/${videoId}/shares`, { emails, note: note || null });
  return res.data;
}

export async function unshareVideo(videoId, shareId) {
  await client.delete(`/api/videos/${videoId}/shares/${shareId}`);
}

export async function listSharedWithMe() {
  const res = await client.get("/api/shares/received");
  return res.data;
}

export async function removeSharedWithMe(shareId) {
  await client.delete(`/api/shares/received/${shareId}`);
}

export async function getSentShareStats() {
  const res = await client.get("/api/shares/sent");
  return res.data;
}

// ---------------------------------------------------------------- admin console

// Drops empty filters so they don't reach the API as "".
function cleanParams(params = {}) {
  return Object.fromEntries(Object.entries(params).filter(([, v]) => v !== "" && v !== null && v !== undefined));
}

export async function adminOverview() {
  const res = await client.get("/api/admin/overview");
  return res.data;
}

export async function adminListUsers(params) {
  const res = await client.get("/api/admin/users", { params: cleanParams(params) });
  return res.data;
}

export async function adminUpdateUser(userId, changes) {
  const res = await client.patch(`/api/admin/users/${userId}`, changes);
  return res.data;
}

export async function adminDeleteUser(userId) {
  await client.delete(`/api/admin/users/${userId}`);
}

export async function adminListVideos(params) {
  const res = await client.get("/api/admin/videos", { params: cleanParams(params) });
  return res.data;
}

export async function adminDeleteVideo(videoId) {
  await client.delete(`/api/admin/videos/${videoId}`);
}

export async function adminReprocessVideo(videoId) {
  const res = await client.post(`/api/admin/videos/${videoId}/reprocess`);
  return res.data;
}

export async function adminListJobs(params) {
  const res = await client.get("/api/admin/jobs", { params: cleanParams(params) });
  return res.data;
}

export async function adminMarkJobFailed(jobId) {
  const res = await client.post(`/api/admin/jobs/${jobId}/mark-failed`);
  return res.data;
}

export async function adminListAuditLogs(params) {
  const res = await client.get("/api/admin/audit-logs", { params: cleanParams(params) });
  return res.data;
}

export async function adminGetSettings() {
  const res = await client.get("/api/admin/settings");
  return res.data;
}

export async function adminUpdateSettings(changes) {
  const res = await client.put("/api/admin/settings", changes);
  return res.data;
}

// Downloads a CSV report through the authenticated client and saves it.
export async function adminDownloadCsv(path, filename, params) {
  const res = await client.get(path, { params: cleanParams(params), responseType: "blob" });
  const url = URL.createObjectURL(res.data);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

// ---------------------------------------------------------------- export

// Downloads a video's summary / key moments / transcript as pdf, docx or txt.
export async function downloadVideoExport(videoId, format, sections) {
  let res;
  try {
    res = await client.get(`/api/videos/${videoId}/export`, {
      params: { format, sections: sections.join(",") },
      responseType: "blob",
    });
  } catch (err) {
    // Error bodies arrive as a Blob too; turn them back into { detail } so callers can show them.
    const data = err.response?.data;
    if (data instanceof Blob) {
      try {
        err.response.data = JSON.parse(await data.text());
      } catch {
        // not JSON; leave as is
      }
    }
    throw err;
  }
  const disposition = res.headers["content-disposition"] || "";
  const match = disposition.match(/filename="([^"]+)"/);
  const url = URL.createObjectURL(res.data);
  const a = document.createElement("a");
  a.href = url;
  a.download = match ? match[1] : `clipmind-export.${format}`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

// ---------------------------------------------------------------- quizzes

export async function getQuiz(videoId) {
  const res = await client.get(`/api/videos/${videoId}/quiz`);
  return res.data;
}

export async function generateQuiz(videoId, count, difficulty) {
  const res = await client.post(`/api/videos/${videoId}/quiz/generate`, { count, difficulty });
  return res.data;
}

export async function updateQuiz(videoId, data) {
  const res = await client.put(`/api/videos/${videoId}/quiz`, data);
  return res.data;
}

export async function publishQuiz(videoId, published) {
  const res = await client.post(`/api/videos/${videoId}/quiz/publish`, { published });
  return res.data;
}

export async function deleteQuiz(videoId) {
  await client.delete(`/api/videos/${videoId}/quiz`);
}

export async function submitQuizAttempt(videoId, answers) {
  const res = await client.post(`/api/videos/${videoId}/quiz/attempts`, { answers });
  return res.data;
}

export async function getQuizResults(videoId) {
  const res = await client.get(`/api/videos/${videoId}/quiz/results`);
  return res.data;
}

export async function getMyQuizzes() {
  const res = await client.get("/api/quizzes/mine");
  return res.data;
}

// ---------------------------------------------------------------- chapters, highlights, tone

export async function analyseVideoInsights(videoId) {
  const res = await client.post(`/api/videos/${videoId}/insights`);
  return res.data;
}
