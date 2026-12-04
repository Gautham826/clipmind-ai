import { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import {
  getCurrentUser,
  updateProfile,
  changePassword,
  listVideos,
  logoutAllDevices,
  deleteAccount,
} from "../api/client";
import Layout from "../components/Layout";
import RecentActivity from "../components/RecentActivity";

const SECURITY_TIPS = [
  "Use a password you don't reuse anywhere else.",
  "Aim for 12+ characters — longer beats just adding symbols.",
  "Never share your password, even with someone claiming to be support.",
];

function formatDate(dateString) {
  if (!dateString) return "—";
  try {
    return new Date(dateString).toLocaleDateString(undefined, {
      year: "numeric",
      month: "long",
      day: "numeric",
    });
  } catch {
    return dateString;
  }
}

function FieldIcon({ name }) {
  return (
    <span className="material-symbols-outlined absolute left-3 top-1/2 -translate-y-1/2 text-on-surface-variant/60 text-[20px] pointer-events-none">
      {name}
    </span>
  );
}

const CARD = "relative bg-surface-container-lowest rounded-xl shadow-sm p-space-md md:p-space-lg flex flex-col gap-space-md overflow-hidden";
const CARD_TITLE = "font-headline-sm text-headline-sm text-on-surface flex items-center gap-space-xs";
const LABEL = "font-headline-sm text-body-sm text-on-surface";
const INPUT =
  "w-full pl-10 pr-4 py-2.5 bg-surface-container-lowest border border-outline-variant rounded-xl text-on-surface focus:outline-none focus:ring-2 focus:ring-primary-container/30 focus:border-primary-container transition-all";
const GRADIENT_BTN =
  "px-space-lg py-2.5 bg-gradient-to-r from-primary-container via-tertiary-container to-tertiary-container text-on-primary font-headline-sm text-body-sm rounded-xl shadow-sm flex items-center gap-space-xs hover:shadow-md transition-all disabled:opacity-40 disabled:cursor-not-allowed disabled:hover:shadow-sm";
const GHOST_BTN =
  "flex items-center justify-center gap-space-xs px-space-md py-2 bg-surface-container-high hover:bg-surface-container-highest text-on-surface font-headline-sm text-body-sm rounded-xl transition-colors";

export default function ProfilePage() {
  const navigate = useNavigate();
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [profileDirty, setProfileDirty] = useState(false);
  const [profileStatus, setProfileStatus] = useState(""); // "", "saving", "saved", "error"
  const [profileError, setProfileError] = useState("");

  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showPasswords, setShowPasswords] = useState(false);
  const [passwordStatus, setPasswordStatus] = useState(""); // "", "saving", "saved", "error"
  const [passwordError, setPasswordError] = useState("");

  const [videoCount, setVideoCount] = useState(null);

  const [logoutAllStep, setLogoutAllStep] = useState("idle"); // idle | confirm | working
  const [logoutAllError, setLogoutAllError] = useState("");

  const [deleteStep, setDeleteStep] = useState("idle"); // idle | confirm | working
  const [deletePassword, setDeletePassword] = useState("");
  const [deleteError, setDeleteError] = useState("");

  useEffect(() => {
    async function load() {
      try {
        const data = await getCurrentUser();
        setUser(data);
        setFullName(data.full_name || "");
        setEmail(data.email || "");
      } catch (err) {
        setError(
          err.response?.data?.detail ? String(err.response.data.detail) : "Failed to load your profile."
        );
      } finally {
        setLoading(false);
      }
    }
    load();

    listVideos()
      .then((videos) => setVideoCount(videos.length))
      .catch(() => {
        // non-critical — sidebar stat just stays blank
      });
  }, []);

  async function handleSaveProfile(e) {
    e.preventDefault();
    setProfileStatus("saving");
    setProfileError("");
    try {
      const updated = await updateProfile({ full_name: fullName, email });
      setUser(updated);
      setFullName(updated.full_name);
      setEmail(updated.email);
      setProfileDirty(false);
      setProfileStatus("saved");
    } catch (err) {
      setProfileStatus("error");
      setProfileError(
        err.response?.data?.detail ? String(err.response.data.detail) : "Couldn't save your profile."
      );
    }
  }

  async function handleChangePassword(e) {
    e.preventDefault();
    setPasswordError("");

    if (newPassword.length < 8) {
      setPasswordStatus("error");
      setPasswordError("New password must be at least 8 characters.");
      return;
    }
    if (newPassword !== confirmPassword) {
      setPasswordStatus("error");
      setPasswordError("New password and confirmation don't match.");
      return;
    }

    setPasswordStatus("saving");
    try {
      await changePassword(currentPassword, newPassword);
      setCurrentPassword("");
      setNewPassword("");
      setConfirmPassword("");
      setPasswordStatus("saved");
    } catch (err) {
      setPasswordStatus("error");
      setPasswordError(
        err.response?.data?.detail ? String(err.response.data.detail) : "Couldn't change your password."
      );
    }
  }

  async function handleConfirmLogoutAll() {
    setLogoutAllStep("working");
    setLogoutAllError("");
    try {
      await logoutAllDevices();
      localStorage.removeItem("access_token");
      navigate("/login");
    } catch (err) {
      setLogoutAllStep("confirm");
      setLogoutAllError(
        err.response?.data?.detail ? String(err.response.data.detail) : "Couldn't log out other devices."
      );
    }
  }

  async function handleConfirmDelete(e) {
    e.preventDefault();
    setDeleteStep("working");
    setDeleteError("");
    try {
      await deleteAccount(deletePassword);
      localStorage.removeItem("access_token");
      navigate("/login");
    } catch (err) {
      setDeleteStep("confirm");
      setDeleteError(
        err.response?.data?.detail ? String(err.response.data.detail) : "Couldn't delete your account."
      );
    }
  }

  if (loading) {
    return (
      <Layout active="profile">
        <p className="text-on-surface-variant">Loading your settings…</p>
      </Layout>
    );
  }

  if (error || !user) {
    return (
      <Layout active="profile">
        <p className="text-error">{error || "Profile not available."}</p>
      </Layout>
    );
  }

  const initial = user.full_name?.charAt(0)?.toUpperCase() || "U";
  const passwordType = showPasswords ? "text" : "password";

  return (
    <Layout active="profile">
      <div className="flex flex-col gap-space-lg">
        {/* Header */}
        <header className="relative bg-surface-container-lowest rounded-xl shadow-sm p-space-md md:p-space-lg flex items-center gap-space-md overflow-hidden">
          <div className="absolute top-0 left-0 right-0 h-1 bg-gradient-to-r from-primary-container via-tertiary-container to-tertiary-container" />
          <div className="w-20 h-20 shrink-0 rounded-full bg-gradient-to-tr from-primary-container to-tertiary-container flex items-center justify-center text-on-primary font-bold text-3xl ring-4 ring-primary-fixed">
            {initial}
          </div>
          <div className="min-w-0">
            <h1 className="font-headline-lg text-headline-lg text-on-surface tracking-tight truncate">{user.full_name}</h1>
            <div className="flex flex-wrap items-center gap-space-xs mt-space-xs">
              <span className="px-space-sm py-0.5 bg-primary-fixed text-on-primary-fixed rounded-full font-label-code text-label-code flex items-center gap-1 capitalize">
                <span className="material-symbols-outlined text-[14px]">badge</span>
                {user.role?.replace("_", " ")}
              </span>
              <span
                className={`px-space-sm py-0.5 rounded-full font-label-code text-label-code flex items-center gap-1 ${
                  user.is_active ? "bg-tertiary-fixed text-on-tertiary-fixed" : "bg-error-container text-on-error-container"
                }`}
              >
                <span className="material-symbols-outlined text-[14px]">{user.is_active ? "check_circle" : "block"}</span>
                {user.is_active ? "Active" : "Deactivated"}
              </span>
              <span className="font-label-code text-label-code text-on-surface-variant">Member since {formatDate(user.created_at)}</span>
            </div>
          </div>
        </header>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-space-lg items-start">
          <div className="lg:col-span-8 flex flex-col gap-space-lg min-w-0">
            {/* Profile details */}
            <form onSubmit={handleSaveProfile} className={CARD}>
              <div className="flex items-center justify-between">
                <h2 className={CARD_TITLE}>
                  <span className="material-symbols-outlined text-primary-container">person</span>
                  Profile Details
                </h2>
                {profileStatus === "saved" && !profileDirty && (
                  <span className="font-label-code text-label-code text-tertiary flex items-center gap-1">
                    <span className="material-symbols-outlined text-[14px]">check_circle</span> Saved
                  </span>
                )}
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-space-md">
                <label className="flex flex-col gap-1.5">
                  <span className={LABEL}>Full name</span>
                  <div className="relative">
                    <FieldIcon name="badge" />
                    <input
                      type="text"
                      value={fullName}
                      onChange={(e) => {
                        setFullName(e.target.value);
                        setProfileDirty(true);
                        setProfileStatus("");
                      }}
                      required
                      minLength={2}
                      className={INPUT}
                    />
                  </div>
                </label>

                <label className="flex flex-col gap-1.5">
                  <span className={LABEL}>Email</span>
                  <div className="relative">
                    <FieldIcon name="mail" />
                    <input
                      type="email"
                      value={email}
                      onChange={(e) => {
                        setEmail(e.target.value);
                        setProfileDirty(true);
                        setProfileStatus("");
                      }}
                      required
                      className={INPUT}
                    />
                  </div>
                </label>
              </div>

              <p className="font-label-code text-label-code text-on-surface-variant -mt-space-xs">
                Role and account status are managed by an administrator.
              </p>

              {profileStatus === "error" && (
                <p role="alert" className="text-error font-body-sm text-body-sm flex items-center gap-1">
                  <span className="material-symbols-outlined text-[16px]">error</span> {profileError}
                </p>
              )}

              <div className="flex items-center gap-space-md pt-space-sm border-t border-outline-variant/30">
                <button type="submit" disabled={!profileDirty || profileStatus === "saving"} className={GRADIENT_BTN}>
                  <span className="material-symbols-outlined text-[18px]">save</span>
                  {profileStatus === "saving" ? "Saving…" : "Save changes"}
                </button>
                {profileDirty && profileStatus !== "saving" && (
                  <span className="font-label-code text-label-code text-tertiary flex items-center gap-1">
                    <span className="w-1.5 h-1.5 rounded-full bg-tertiary-container animate-pulse" /> Unsaved changes
                  </span>
                )}
              </div>
            </form>

            {/* Change password */}
            <form onSubmit={handleChangePassword} className={CARD}>
              <div className="flex items-center justify-between flex-wrap gap-space-sm">
                <h2 className={CARD_TITLE}>
                  <span className="material-symbols-outlined text-primary-container">lock</span>
                  Change Password
                </h2>
                <label className="flex items-center gap-space-xs cursor-pointer">
                  <input
                    type="checkbox"
                    checked={showPasswords}
                    onChange={(e) => setShowPasswords(e.target.checked)}
                    className="sr-only peer"
                  />
                  <span className="relative block w-10 h-6 rounded-full bg-surface-container-high peer-checked:bg-primary-container peer-focus-visible:ring-2 peer-focus-visible:ring-primary-container/40 transition-colors">
                    <span
                      className="absolute left-1 top-1 bg-white w-4 h-4 rounded-full shadow transition-transform"
                      style={{ transform: showPasswords ? "translateX(16px)" : "translateX(0)" }}
                    />
                  </span>
                  <span className="font-body-sm text-body-sm text-on-surface-variant">Show passwords</span>
                </label>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-3 gap-space-md">
                <label className="flex flex-col gap-1.5">
                  <span className={LABEL}>Current password</span>
                  <div className="relative">
                    <FieldIcon name="lock" />
                    <input
                      type={passwordType}
                      autoComplete="current-password"
                      value={currentPassword}
                      onChange={(e) => {
                        setCurrentPassword(e.target.value);
                        setPasswordStatus("");
                      }}
                      required
                      className={INPUT}
                    />
                  </div>
                </label>

                <label className="flex flex-col gap-1.5">
                  <span className={LABEL}>New password</span>
                  <div className="relative">
                    <FieldIcon name="key" />
                    <input
                      type={passwordType}
                      autoComplete="new-password"
                      value={newPassword}
                      onChange={(e) => {
                        setNewPassword(e.target.value);
                        setPasswordStatus("");
                      }}
                      required
                      minLength={8}
                      className={INPUT}
                    />
                  </div>
                </label>

                <label className="flex flex-col gap-1.5">
                  <span className={LABEL}>Confirm new password</span>
                  <div className="relative">
                    <FieldIcon name="key" />
                    <input
                      type={passwordType}
                      autoComplete="new-password"
                      value={confirmPassword}
                      onChange={(e) => {
                        setConfirmPassword(e.target.value);
                        setPasswordStatus("");
                      }}
                      required
                      minLength={8}
                      className={INPUT}
                    />
                  </div>
                </label>
              </div>

              {passwordStatus === "error" && (
                <p role="alert" className="text-error font-body-sm text-body-sm flex items-center gap-1">
                  <span className="material-symbols-outlined text-[16px]">error</span> {passwordError}
                </p>
              )}
              {passwordStatus === "saved" && (
                <p role="status" className="text-tertiary font-body-sm text-body-sm flex items-center gap-1">
                  <span className="material-symbols-outlined text-[16px]">check_circle</span> Password changed successfully.
                </p>
              )}

              <div className="pt-space-sm border-t border-outline-variant/30">
                <button type="submit" disabled={passwordStatus === "saving"} className={GRADIENT_BTN}>
                  <span className="material-symbols-outlined text-[18px]">lock_reset</span>
                  {passwordStatus === "saving" ? "Updating…" : "Update password"}
                </button>
              </div>
            </form>
          </div>

          {/* Sidebar */}
          <div className="lg:col-span-4 flex flex-col gap-space-lg min-w-0">
            <div className="bg-surface-container-lowest rounded-xl shadow-sm p-space-md flex flex-col gap-space-sm">
              <h3 className={CARD_TITLE}>
                <span className="material-symbols-outlined text-tertiary-container text-[20px]">query_stats</span>
                Account Overview
              </h3>
              <div className="flex justify-between items-center border-b border-outline-variant/30 pb-space-sm">
                <span className="font-body-sm text-body-sm text-on-surface-variant">Videos uploaded</span>
                <span className="font-headline-sm text-headline-sm text-primary">{videoCount === null ? "—" : videoCount}</span>
              </div>
              <div className="flex justify-between items-center border-b border-outline-variant/30 pb-space-sm">
                <span className="font-body-sm text-body-sm text-on-surface-variant">Role</span>
                <span className="font-headline-sm text-body-sm text-on-surface capitalize">{user.role?.replace("_", " ")}</span>
              </div>
              <div className="flex justify-between items-center">
                <span className="font-body-sm text-body-sm text-on-surface-variant">Member since</span>
                <span className="font-headline-sm text-body-sm text-on-surface">{formatDate(user.created_at)}</span>
              </div>
              <Link to="/videos" className={`${GHOST_BTN} mt-space-xs`}>
                <span className="material-symbols-outlined text-[18px]">video_library</span>
                View My Videos
              </Link>
            </div>

            <RecentActivity />

            <div className="bg-surface-container-lowest rounded-xl shadow-sm p-space-md flex flex-col gap-space-sm">
              <h3 className={CARD_TITLE}>
                <span className="material-symbols-outlined text-secondary-container text-[20px]">shield</span>
                Account Security
              </h3>
              <ul className="flex flex-col gap-space-sm">
                {SECURITY_TIPS.map((tip, i) => (
                  <li key={i} className="flex items-start gap-space-xs font-body-sm text-body-sm text-on-surface-variant leading-relaxed">
                    <span className="material-symbols-outlined text-[16px] text-tertiary mt-0.5 shrink-0">check_circle</span>
                    {tip}
                  </li>
                ))}
              </ul>
            </div>

            <div className="bg-surface-container-lowest rounded-xl shadow-sm p-space-md flex flex-col gap-space-sm border border-error/30">
              <h3 className="font-headline-sm text-headline-sm text-error flex items-center gap-space-xs">
                <span className="material-symbols-outlined text-[20px]">warning</span>
                Danger Zone
              </h3>

              {/* Log out all devices */}
              {logoutAllStep === "confirm" || logoutAllStep === "working" ? (
                <div className="flex flex-col gap-space-xs p-space-sm rounded-xl bg-surface-container-low">
                  <p className="font-body-sm text-body-sm text-on-surface-variant leading-relaxed">
                    This immediately signs out every device using this account, including this one. You'll need to log in again.
                  </p>
                  {logoutAllError && <p className="text-error font-body-sm text-body-sm">{logoutAllError}</p>}
                  <div className="flex gap-space-xs">
                    <button
                      type="button"
                      onClick={handleConfirmLogoutAll}
                      disabled={logoutAllStep === "working"}
                      className="flex-1 px-space-sm py-2 bg-on-surface text-surface font-headline-sm text-body-sm rounded-xl hover:opacity-90 transition-opacity disabled:opacity-50"
                    >
                      {logoutAllStep === "working" ? "Logging out…" : "Confirm logout"}
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setLogoutAllStep("idle");
                        setLogoutAllError("");
                      }}
                      className="px-space-sm py-2 text-on-surface-variant font-headline-sm text-body-sm rounded-xl hover:text-on-surface transition-colors"
                    >
                      Cancel
                    </button>
                  </div>
                </div>
              ) : (
                <button type="button" onClick={() => setLogoutAllStep("confirm")} className={GHOST_BTN}>
                  <span className="material-symbols-outlined text-[18px]">logout</span>
                  Log out all devices
                </button>
              )}

              {/* Delete account */}
              <div className="pt-space-sm border-t border-outline-variant/30">
                {deleteStep === "confirm" || deleteStep === "working" ? (
                  <form onSubmit={handleConfirmDelete} className="flex flex-col gap-space-xs p-space-sm rounded-xl bg-error-container/50">
                    <p className="font-body-sm text-body-sm text-on-error-container leading-relaxed">
                      This permanently deletes your account, videos, transcripts, and summaries. This cannot be undone.
                    </p>
                    <div className="relative">
                      <FieldIcon name="lock" />
                      <input
                        type="password"
                        placeholder="Enter your password to confirm"
                        aria-label="Password to confirm deletion"
                        value={deletePassword}
                        onChange={(e) => {
                          setDeletePassword(e.target.value);
                          setDeleteError("");
                        }}
                        required
                        autoFocus
                        className="w-full pl-10 pr-4 py-2 bg-surface-container-lowest border border-error/40 rounded-xl text-on-surface text-body-sm focus:outline-none focus:ring-2 focus:ring-error/30 focus:border-error transition-all"
                      />
                    </div>
                    {deleteError && <p role="alert" className="text-error font-body-sm text-body-sm">{deleteError}</p>}
                    <div className="flex gap-space-xs">
                      <button
                        type="submit"
                        disabled={deleteStep === "working" || !deletePassword}
                        className="flex-1 px-space-sm py-2 bg-error text-on-error font-headline-sm text-body-sm rounded-xl hover:opacity-90 transition-opacity disabled:opacity-40 disabled:cursor-not-allowed"
                      >
                        {deleteStep === "working" ? "Deleting…" : "Delete permanently"}
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setDeleteStep("idle");
                          setDeletePassword("");
                          setDeleteError("");
                        }}
                        disabled={deleteStep === "working"}
                        className="px-space-sm py-2 text-on-surface-variant font-headline-sm text-body-sm rounded-xl hover:text-on-surface transition-colors disabled:opacity-50"
                      >
                        Cancel
                      </button>
                    </div>
                  </form>
                ) : (
                  <button
                    type="button"
                    onClick={() => setDeleteStep("confirm")}
                    className="w-full flex items-center justify-center gap-space-xs px-space-md py-2 border border-error/40 text-error font-headline-sm text-body-sm rounded-xl hover:bg-error-container/50 transition-colors"
                  >
                    <span className="material-symbols-outlined text-[18px]">delete_forever</span>
                    Delete account
                  </button>
                )}
              </div>
            </div>
          </div>
        </div>
      </div>
    </Layout>
  );
}