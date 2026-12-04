import { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { getCurrentUser } from "../../api/client";

const NAV = [
  { to: "/admin", key: "overview", icon: "monitoring", label: "Overview" },
  { to: "/admin/users", key: "users", icon: "group", label: "Users & Roles" },
  { to: "/admin/content", key: "content", icon: "video_library", label: "Content" },
  { to: "/admin/jobs", key: "jobs", icon: "memory", label: "AI Jobs" },
  { to: "/admin/audit", key: "audit", icon: "receipt_long", label: "Audit Logs" },
  { to: "/admin/settings", key: "settings", icon: "tune", label: "Platform Settings" },
];

const NAV_BASE = "flex items-center gap-space-sm px-space-md py-space-sm rounded-xl font-headline-sm text-body-sm transition-all";
const NAV_ACTIVE = "bg-primary-fixed text-on-primary-fixed font-bold";
const NAV_IDLE = "text-on-surface-variant hover:bg-surface-container-high hover:text-on-surface";

/** Shell for every /admin page. Access is checked earlier by AdminGuard. */
export default function AdminLayout({ active, children }) {
  const navigate = useNavigate();
  const [user, setUser] = useState(null);

  useEffect(() => {
    let cancelled = false;
    getCurrentUser()
      .then((u) => !cancelled && setUser(u))
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, []);

  const current = NAV.find((n) => n.key === active);
  const initial = user?.full_name?.charAt(0)?.toUpperCase() || "A";

  function logout() {
    localStorage.removeItem("access_token");
    navigate("/login");
  }

  return (
    <div className="bg-background bg-grid text-on-surface font-body-md min-h-screen relative overflow-x-hidden">
      <div className="light-leak-primary top-[-120px] right-[-100px] fixed" />

      {/* Sidebar */}
      <aside className="hidden lg:flex fixed left-0 top-0 h-screen w-72 flex-col justify-between bg-surface-container-lowest z-40 border-r border-outline-variant/30">
        <div className="flex flex-col">
          <Link to="/admin" className="h-16 px-space-md flex items-center gap-space-sm">
            <div className="w-9 h-9 rounded-xl bg-gradient-to-tr from-primary-container via-tertiary-container to-tertiary-container flex items-center justify-center text-on-primary shadow-sm">
              <span className="material-symbols-outlined text-[20px]">shield_person</span>
            </div>
            <div className="flex flex-col">
              <span className="font-headline-sm text-headline-sm tracking-tight text-on-surface leading-none">
                ClipMind<span className="text-primary-container">.ai</span>
              </span>
              <span className="font-label-code text-label-code text-error mt-space-xs uppercase tracking-wider">Admin console</span>
            </div>
          </Link>
          <nav className="mt-space-md px-space-sm flex flex-col gap-1" aria-label="Admin">
            {NAV.map((item) => {
              const on = item.key === active;
              return (
                <Link key={item.key} to={item.to} aria-current={on ? "page" : undefined} className={`${NAV_BASE} ${on ? NAV_ACTIVE : NAV_IDLE}`}>
                  <span className="material-symbols-outlined text-[20px]" style={on ? { fontVariationSettings: "'FILL' 1" } : {}}>
                    {item.icon}
                  </span>
                  {item.label}
                </Link>
              );
            })}
          </nav>
        </div>
        <div className="px-space-sm pb-space-md flex flex-col gap-1">
          <Link to="/dashboard" className={`${NAV_BASE} ${NAV_IDLE}`}>
            <span className="material-symbols-outlined text-[20px]">arrow_back</span>
            Back to Studio
          </Link>
          <div className="mt-space-sm p-space-sm rounded-xl bg-surface-container-low border border-outline-variant/30 flex items-center gap-space-sm">
            <div className="w-9 h-9 shrink-0 rounded-full bg-gradient-to-tr from-primary-container to-tertiary-container flex items-center justify-center text-on-primary font-bold text-sm">
              {initial}
            </div>
            <div className="min-w-0 flex-1">
              <p className="font-headline-sm text-body-sm text-on-surface truncate leading-tight">{user?.full_name}</p>
              <p className="font-label-code text-label-code text-on-surface-variant truncate">{user?.email}</p>
            </div>
            <button onClick={logout} title="Log out" aria-label="Log out" className="p-1.5 rounded-lg text-on-surface-variant hover:text-error hover:bg-error-container/50 transition-colors">
              <span className="material-symbols-outlined text-[20px]">logout</span>
            </button>
          </div>
        </div>
      </aside>

      <main className="lg:ml-72 min-h-screen flex flex-col relative z-10">
        {/* Top bar */}
        <header className="sticky top-0 z-30 bg-surface/85 backdrop-blur-xl border-b border-outline-variant/30">
          <div className="h-16 px-margin-mobile lg:px-margin-desktop flex items-center justify-between gap-space-md max-w-container-max mx-auto w-full">
            <nav aria-label="Breadcrumb" className="flex items-center gap-space-xs font-headline-sm text-body-sm text-on-surface-variant min-w-0">
              <span className="lg:hidden w-8 h-8 rounded-lg bg-gradient-to-tr from-primary-container via-tertiary-container to-tertiary-container flex items-center justify-center text-on-primary shrink-0">
                <span className="material-symbols-outlined text-[18px]">shield_person</span>
              </span>
              <Link to="/admin" className="hover:text-on-surface">
                Admin
              </Link>
              <span className="material-symbols-outlined text-[14px]">chevron_right</span>
              <span className="text-on-surface truncate">{current?.label}</span>
            </nav>
            <div className="flex items-center gap-space-xs">
              {user?.email?.endsWith("@clipmind.demo") && (
                <span
                  title="Demo admin: you can look at everything, but changes are turned off."
                  className="inline-flex items-center gap-1 px-space-sm py-1 rounded-full bg-tertiary-fixed text-on-tertiary-fixed font-label-code text-label-code"
                >
                  <span className="material-symbols-outlined text-[14px]">visibility</span>
                  View-only demo
                </span>
              )}
              <span className="hidden sm:inline-flex items-center gap-1 px-space-sm py-1 rounded-full bg-error-container text-on-error-container font-label-code text-label-code">
                <span className="material-symbols-outlined text-[14px]">shield</span>
                Administrator
              </span>
              <Link to="/dashboard" className="lg:hidden p-1.5 rounded-lg text-on-surface-variant hover:text-on-surface" aria-label="Back to Studio">
                <span className="material-symbols-outlined">home</span>
              </Link>
            </div>
          </div>
          {/* Mobile / tablet tabs */}
          <nav className="lg:hidden flex gap-1 overflow-x-auto px-margin-mobile pb-2" aria-label="Admin sections">
            {NAV.map((item) => (
              <Link
                key={item.key}
                to={item.to}
                className={`shrink-0 flex items-center gap-1 px-space-sm py-1.5 rounded-full font-headline-sm text-body-sm ${
                  item.key === active ? "bg-primary-fixed text-on-primary-fixed" : "text-on-surface-variant bg-surface-container-low"
                }`}
              >
                <span className="material-symbols-outlined text-[16px]">{item.icon}</span>
                {item.label}
              </Link>
            ))}
          </nav>
        </header>

        <div className="flex-1 p-margin-mobile lg:p-margin-desktop max-w-container-max mx-auto w-full">{children}</div>
      </main>
    </div>
  );
}