import { useEffect, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { getCurrentUser, getPlatformInfo } from "../api/client";

// Order follows the design mockups: Overview, My Videos, Upload Video, ...
// Only pages that actually exist are listed — no placeholder links.
const NAV_ITEMS = [
  { to: "/dashboard", icon: "dashboard", label: "Overview", key: "dashboard" },
  { to: "/videos", icon: "video_library", label: "My Videos", short: "Videos", key: "videos" },
  { to: "/shared", icon: "group", label: "Shared with me", short: "Shared", key: "shared" },
  { to: "/", icon: "cloud_upload", label: "Upload Video", short: "Upload", key: "upload" },
  { to: "/analytics", icon: "insights", label: "Analytics", key: "analytics" },
];

const EDUCATOR_NAV_ITEM = { to: "/educator", icon: "school", label: "Educator Hub", short: "Educator", key: "educator" };

// Used for the "Studio › Page" breadcrumb in the top bar.
const PAGE_LABELS = {
  dashboard: "Overview",
  videos: "My Videos",
  shared: "Shared with me",
  upload: "Upload Video",
  analytics: "Analytics",
  educator: "Educator Hub",
  profile: "Settings",
  help: "Help",
};

const NAV_BASE =
  "flex items-center gap-space-sm px-space-md py-space-sm rounded-xl font-headline-sm text-body-sm transition-all";
const NAV_ACTIVE = "bg-primary-fixed text-on-primary-fixed font-bold shadow-[0_1px_8px_rgba(0,0,0,0.04)]";
const NAV_IDLE = "text-on-surface-variant hover:bg-surface-container-high hover:text-on-surface";

const UPLOAD_BUTTON =
  "h-9 px-space-md rounded-full bg-gradient-to-r from-primary-container to-tertiary-container hover:opacity-95 text-on-primary font-headline-sm text-body-sm flex items-center gap-1 shadow-sm transition-all";

export default function Layout({ active, children }) {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const [user, setUser] = useState(null);
  const [announcement, setAnnouncement] = useState("");
  const [hideAnnouncement, setHideAnnouncement] = useState(() => {
    try {
      return sessionStorage.getItem("hide_announcement") || "";
    } catch {
      return "";
    }
  });
  // `typed` is what the user is currently typing in the header box; while it's
  // null the box simply mirrors the library page's ?q= search.
  const [typed, setTyped] = useState(null);
  const query = typed ?? (active === "videos" ? searchParams.get("q") || "" : "");

  useEffect(() => {
    let cancelled = false;
    getCurrentUser()
      .then((data) => {
        if (!cancelled) setUser(data);
      })
      .catch(() => {
        // non-critical — layout still renders without the user's name/role
      });
    getPlatformInfo()
      .then((info) => {
        if (!cancelled) setAnnouncement(info.announcement || "");
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, []);

  function dismissAnnouncement() {
    setHideAnnouncement(announcement);
    try {
      sessionStorage.setItem("hide_announcement", announcement);
    } catch {
      // storage unavailable; dismissal lasts for this page only
    }
  }

  function handleLogout() {
    localStorage.removeItem("access_token");
    navigate("/login");
  }

  function handleSearch(e) {
    e.preventDefault();
    const q = query.trim();
    setTyped(null);
    navigate(q ? `/videos?q=${encodeURIComponent(q)}` : "/videos");
  }

  const navItems =
    user?.role === "educator" || user?.role === "administrator" ? [...NAV_ITEMS, EDUCATOR_NAV_ITEM] : NAV_ITEMS;

  const initial = user?.full_name?.charAt(0)?.toUpperCase() || "U";
  const roleLabel = user?.role?.replace("_", " ");
  const pageLabel = PAGE_LABELS[active] || "Workspace";

  return (
    <div className="bg-background bg-grid text-on-surface font-body-md min-h-screen relative overflow-x-hidden">
      <div className="light-leak-primary top-[-120px] left-[-100px] fixed" />
      <div className="light-leak-secondary bottom-[-100px] right-[10%] fixed" />

      {/* Desktop SideNav */}
      <aside className="hidden md:flex fixed left-0 top-0 h-screen w-72 flex-col justify-between bg-surface-container-lowest z-40 shadow-[0_1px_8px_rgba(0,0,0,0.04)] border-r border-outline-variant/30">
        <div className="flex flex-col">
          <Link to="/dashboard" className="h-16 px-space-md flex items-center gap-space-sm">
            <div className="w-9 h-9 rounded-xl bg-gradient-to-tr from-primary-container via-tertiary-container to-tertiary-container flex items-center justify-center text-on-primary shadow-sm">
              <span className="material-symbols-outlined text-[20px]">auto_awesome</span>
            </div>
            <div className="flex flex-col">
              <span className="font-headline-sm text-headline-sm tracking-tight text-on-surface leading-none">
                ClipMind<span className="text-primary-container">.ai</span>
              </span>
              <span className="font-label-code text-label-code text-on-surface-variant mt-space-xs uppercase">
                Video Intelligence
              </span>
            </div>
          </Link>

          <nav className="mt-space-md px-space-sm flex flex-col gap-1">
            {navItems.map((item) => {
              const isActive = active === item.key;
              return (
                <Link
                  key={item.key}
                  to={item.to}
                  aria-current={isActive ? "page" : undefined}
                  className={`${NAV_BASE} ${isActive ? NAV_ACTIVE : NAV_IDLE}`}
                >
                  <span
                    className="material-symbols-outlined text-[20px]"
                    style={isActive ? { fontVariationSettings: "'FILL' 1" } : {}}
                  >
                    {item.icon}
                  </span>
                  <span>{item.label}</span>
                </Link>
              );
            })}
          </nav>
        </div>

        <div className="px-space-sm pb-space-md flex flex-col gap-1">
          {user?.role === "administrator" && (
            <Link to="/admin" className={`${NAV_BASE} ${NAV_IDLE} border border-error/30`}>
              <span className="material-symbols-outlined text-[20px] text-error">shield_person</span>
              <span>Admin console</span>
            </Link>
          )}
          <Link
            to="/profile"
            aria-current={active === "profile" ? "page" : undefined}
            className={`${NAV_BASE} ${active === "profile" ? NAV_ACTIVE : NAV_IDLE}`}
          >
            <span className="material-symbols-outlined text-[20px]">settings</span>
            <span>Settings</span>
          </Link>
          <Link
            to="/help"
            aria-current={active === "help" ? "page" : undefined}
            className={`${NAV_BASE} ${active === "help" ? NAV_ACTIVE : NAV_IDLE}`}
          >
            <span className="material-symbols-outlined text-[20px]">help</span>
            <span>Help</span>
          </Link>

          <div className="mt-space-sm p-space-sm rounded-xl bg-surface-container-low border border-outline-variant/30 flex items-center gap-space-sm">
            <div className="w-9 h-9 shrink-0 rounded-full bg-gradient-to-tr from-primary-container to-tertiary-container flex items-center justify-center text-on-primary font-bold text-sm ring-2 ring-primary-fixed">
              {initial}
            </div>
            <div className="min-w-0 flex-1">
              <p className="font-headline-sm text-body-sm text-on-surface truncate leading-tight">
                {user?.full_name || "Your account"}
              </p>
              <p className="font-label-code text-label-code text-on-surface-variant capitalize truncate">
                {roleLabel || " "}
              </p>
            </div>
            <button
              onClick={handleLogout}
              title="Log out"
              aria-label="Log out"
              className="p-1.5 rounded-lg text-on-surface-variant hover:text-error hover:bg-error-container/50 transition-colors"
            >
              <span className="material-symbols-outlined text-[20px]">logout</span>
            </button>
          </div>
        </div>
      </aside>

      {/* Mobile TopNav */}
      <header className="md:hidden sticky top-0 z-50 flex justify-between items-center w-full px-margin-mobile py-3 bg-surface-container-lowest/90 backdrop-blur-xl border-b border-outline-variant/40">
        <Link to="/dashboard" className="flex items-center gap-space-sm">
          <div className="w-8 h-8 rounded-lg bg-gradient-to-tr from-primary-container via-tertiary-container to-tertiary-container flex items-center justify-center text-on-primary">
            <span className="material-symbols-outlined text-[18px]">auto_awesome</span>
          </div>
          <h1 className="font-headline-sm text-headline-sm text-on-surface tracking-tight">
            ClipMind<span className="text-primary-container">.ai</span>
          </h1>
        </Link>
        <div className="flex gap-3 items-center">
          {user?.role === "administrator" && (
            <Link to="/admin" aria-label="Admin console" className="w-8 h-8 rounded-full bg-error-container text-on-error-container flex items-center justify-center">
              <span className="material-symbols-outlined text-[18px]">shield_person</span>
            </Link>
          )}
          {active !== "upload" && (
            <Link to="/" aria-label="Upload video" className="w-8 h-8 rounded-full bg-gradient-to-r from-primary-container to-tertiary-container flex items-center justify-center text-on-primary shadow-sm">
              <span className="material-symbols-outlined text-[20px]">add</span>
            </Link>
          )}
          <Link
            to="/profile"
            className="w-8 h-8 rounded-full bg-gradient-to-tr from-primary-container to-tertiary-container flex items-center justify-center text-on-primary font-bold text-sm"
          >
            {initial}
          </Link>
        </div>
      </header>

      <main className="md:ml-72 min-h-screen flex flex-col relative z-10">
        {/* Desktop top bar: breadcrumb, search, quick upload, avatar */}
        <header className="hidden md:flex sticky top-0 w-full z-30 bg-surface/85 backdrop-blur-xl shadow-[0_1px_8px_rgba(0,0,0,0.04)] h-16 items-center">
          <div className="flex justify-between items-center w-full px-margin-desktop max-w-container-max mx-auto gap-space-md">
            <div className="flex items-center gap-space-lg flex-1 max-w-2xl">
              <nav
                aria-label="Breadcrumb"
                className="flex items-center gap-space-xs text-on-surface-variant font-headline-sm text-body-sm shrink-0"
              >
                <Link to="/dashboard" className="hover:text-on-surface transition-colors">
                  Studio
                </Link>
                <span className="material-symbols-outlined text-[14px]">chevron_right</span>
                <span className="text-on-surface">{pageLabel}</span>
              </nav>
              <form onSubmit={handleSearch} role="search" className="relative flex-1">
                <span className="material-symbols-outlined absolute left-3 top-1/2 -translate-y-1/2 text-on-surface-variant text-[18px]">
                  search
                </span>
                <input
                  value={query}
                  onChange={(e) => setTyped(e.target.value)}
                  aria-label="Search your videos"
                  className="w-full pl-9 pr-space-md py-1.5 bg-surface-container-lowest rounded-full font-body-sm text-body-sm text-on-surface placeholder:text-on-surface-variant shadow-[0_1px_8px_rgba(0,0,0,0.04)] focus:outline-none focus:ring-2 focus:ring-primary-container/20 border-0"
                  placeholder="Search videos by title, topic or keyword..."
                  type="text"
                />
              </form>
            </div>
            <div className="flex items-center gap-space-md">
              {active !== "upload" && (
                <Link to="/" className={UPLOAD_BUTTON}>
                  <span className="material-symbols-outlined text-[18px]">add</span>
                  <span>Upload Video</span>
                </Link>
              )}
              <Link to="/profile" className="flex items-center gap-2 group" title={user?.full_name || "Settings"}>
                <div className="w-9 h-9 rounded-full bg-gradient-to-tr from-primary-container to-tertiary-container flex items-center justify-center text-on-primary font-bold text-sm ring-2 ring-transparent group-hover:ring-primary-container/30 transition-all">
                  {initial}
                </div>
              </Link>
            </div>
          </div>
        </header>

        <div className="flex-1 p-margin-mobile md:p-margin-desktop max-w-container-max mx-auto w-full pb-24 md:pb-margin-desktop">
          {announcement && hideAnnouncement !== announcement && (
            <div role="status" className="mb-space-md rounded-xl bg-primary-fixed text-on-primary-fixed px-space-sm py-2 flex items-start gap-space-xs font-body-sm text-body-sm">
              <span className="material-symbols-outlined text-[18px]">campaign</span>
              <span className="flex-1">{announcement}</span>
              <button type="button" onClick={dismissAnnouncement} aria-label="Dismiss announcement" className="opacity-70 hover:opacity-100">
                <span className="material-symbols-outlined text-[18px]">close</span>
              </button>
            </div>
          )}
          {children}
        </div>

        <footer className="hidden md:block w-full py-6 border-t border-outline-variant/30 mt-auto">
          <div className="flex flex-col md:flex-row justify-between items-center px-margin-desktop max-w-container-max mx-auto gap-4">
            <span className="font-headline-sm text-headline-sm text-on-surface">
              ClipMind<span className="text-primary-container">.ai</span>
            </span>
            <p className="font-label-code text-label-code text-on-surface-variant">
              © 2026 ClipMind AI. Video Intelligence Platform.
            </p>
          </div>
        </footer>
      </main>

      {/* Mobile BottomNav */}
      <nav className="md:hidden fixed bottom-0 left-0 right-0 h-16 bg-surface-container-lowest border-t border-outline-variant/40 flex items-center justify-around z-50">
        {navItems.map((item) => (
          <Link
            key={item.key}
            to={item.to}
            className={`flex flex-col items-center justify-center gap-1 ${
              active === item.key ? "text-primary" : "text-on-surface-variant"
            }`}
          >
            <span
              className="material-symbols-outlined text-[22px]"
              style={active === item.key ? { fontVariationSettings: "'FILL' 1" } : {}}
            >
              {item.icon}
            </span>
            <span className="font-label-code text-[10px]">{item.short || item.label}</span>
          </Link>
        ))}
      </nav>
    </div>
  );
}