import { useEffect, useRef } from "react";

// Pull the 11-character video id out of the usual YouTube link shapes:
// watch?v=, youtu.be/, /shorts/, /embed/, /live/.
function getYouTubeId(url) {
  if (!url) return null;
  try {
    const u = new URL(url);
    const host = u.hostname.replace(/^www\.|^m\./, "");
    let id = null;
    if (host === "youtu.be") id = u.pathname.slice(1).split("/")[0];
    else if (host.endsWith("youtube.com") || host.endsWith("youtube-nocookie.com")) {
      id = u.searchParams.get("v");
      if (!id) {
        const m = u.pathname.match(/^\/(?:shorts|embed|live|v)\/([^/?#]+)/);
        id = m ? m[1] : null;
      }
    }
    return id && /^[\w-]{11}$/.test(id) ? id : null;
  } catch {
    return null;
  }
}

// The IFrame API script is loaded once and shared by every player on the page.
let apiPromise = null;
function loadYouTubeApi() {
  if (window.YT?.Player) return Promise.resolve(window.YT);
  if (!apiPromise) {
    apiPromise = new Promise((resolve, reject) => {
      const previous = window.onYouTubeIframeAPIReady;
      window.onYouTubeIframeAPIReady = () => {
        previous?.();
        resolve(window.YT);
      };
      const script = document.createElement("script");
      script.src = "https://www.youtube.com/iframe_api";
      script.async = true;
      script.onerror = () => {
        apiPromise = null;
        reject(new Error("YouTube player could not be loaded"));
      };
      document.head.appendChild(script);
    });
  }
  return apiPromise;
}

/**
 * Plays an imported video straight from YouTube when ClipMind no longer has
 * its own copy of the file. Reports the playback position like the <video>
 * element does, and exposes seek() through apiRef so key moments and
 * transcript lines can still jump to a timestamp.
 */
export default function YouTubePlayer({ url, apiRef, onTime, onDuration, onError, start = 0, className = "" }) {
  const hostRef = useRef(null);
  const videoId = getYouTubeId(url);

  // Keep the latest callbacks without re-creating the player when they change.
  const handlers = useRef({ onTime, onDuration, onError });
  useEffect(() => {
    handlers.current = { onTime, onDuration, onError };
  });

  useEffect(() => {
    if (!videoId) {
      handlers.current.onError?.();
      return undefined;
    }
    let player = null;
    let timer = null;
    let cancelled = false;

    loadYouTubeApi()
      .then((YT) => {
        if (cancelled || !hostRef.current) return;
        const mount = document.createElement("div");
        hostRef.current.replaceChildren(mount);
        player = new YT.Player(mount, {
          videoId,
          width: "100%",
          height: "100%",
          playerVars: { rel: 0, modestbranding: 1, playsinline: 1, ...(start > 0 ? { start: Math.floor(start) } : {}) },
          events: {
            onReady: (e) => {
              handlers.current.onDuration?.(e.target.getDuration() || 0);
              timer = setInterval(() => {
                const t = player?.getCurrentTime?.();
                if (typeof t === "number") handlers.current.onTime?.(t);
              }, 500);
            },
            onError: () => handlers.current.onError?.(),
          },
        });
        if (apiRef) {
          apiRef.current = {
            seek(t) {
              player?.seekTo?.(t, true);
              player?.playVideo?.();
              hostRef.current?.scrollIntoView({ behavior: "smooth", block: "nearest" });
            },
          };
        }
      })
      .catch(() => {
        if (!cancelled) handlers.current.onError?.();
      });

    return () => {
      cancelled = true;
      clearInterval(timer);
      if (apiRef) apiRef.current = null;
      player?.destroy?.();
    };
  }, [videoId, apiRef, start]);

  return <div ref={hostRef} className={`[&>iframe]:w-full [&>iframe]:h-full ${className}`} />;
}
