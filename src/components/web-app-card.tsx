"use client";

import { useEffect, useState } from "react";
import { usePathname } from "next/navigation";

export interface WebAppTexts {
  installTitle: string;
  installBody: string;
  installButton: string;
  iosSteps: string;
  iosPushNote: string;
  pushTitle: string;
  pushBody: string;
  pushButton: string;
  pushOn: string;
  pushOff: string;
  pushBlocked: string;
  pushFailed: string;
  later: string;
}

interface InstallPrompt extends Event {
  prompt(): Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
}

type Push = "unsupported" | "off" | "on" | "blocked" | "busy" | "failed";

const LATER_KEY = "drivolt.webapp.later";
const LATER_DAYS = 14;

function keyBytes(base64url: string) {
  const b64 = (base64url + "=".repeat((4 - (base64url.length % 4)) % 4)).replace(/-/g, "+").replace(/_/g, "/");
  return Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
}

function setPushCookie(endpoint: string | null) {
  const secure = location.protocol === "https:" ? "; secure" : "";
  document.cookie = endpoint
    ? `push_token=${encodeURIComponent(endpoint)}; path=/; max-age=31536000; samesite=lax${secure}`
    : `push_token=; path=/; max-age=0; samesite=lax${secure}`;
}

async function saveSubscription(app: string, sub: PushSubscription) {
  const j = sub.toJSON();
  const res = await fetch("/api/push/devices", {
    method: "POST",
    credentials: "same-origin",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ platform: "web", appId: `web.${app}`, endpoint: j.endpoint, keys: j.keys }),
  });
  if (!res.ok) throw new Error(`push register ${res.status}`);
  setPushCookie(sub.endpoint);
}

/**
 * The browser versions of Drivolt Student and Drivolt Instructor: offers "Install app"
 * (Android/desktop Chrome) or the Add to Home Screen steps (iPhone), and turns on lesson
 * reminders as Web Push. Shows on the home and profile pages only, and never inside the
 * phone apps, which have their own push.
 */
export function WebAppCard({ app, appName, vapidKey, texts }: { app: "student" | "instructor"; appName: string; vapidKey: string | null; texts: WebAppTexts }) {
  const path = usePathname();
  const [ready, setReady] = useState(false);
  const [native, setNative] = useState(false);
  const [standalone, setStandalone] = useState(false);
  const [ios, setIos] = useState(false);
  const [prompt, setPrompt] = useState<InstallPrompt | null>(null);
  const [push, setPush] = useState<Push>("unsupported");
  const [later, setLater] = useState(false);

  const onProfile = path === `/${app}/profile`;
  const onHome = path === `/${app}`;

  useEffect(() => {
    const ua = navigator.userAgent;
    if (/DriveDeskAndroid|DriveDeskiOS/.test(ua)) {
      setNative(true);
      setReady(true);
      return;
    }
    setIos(/iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1));
    setStandalone(matchMedia("(display-mode: standalone)").matches || (navigator as { standalone?: boolean }).standalone === true);
    const t = Number(localStorage.getItem(LATER_KEY) ?? 0);
    setLater(Date.now() - t < LATER_DAYS * 86_400_000);

    const onPrompt = (e: Event) => {
      e.preventDefault();
      setPrompt(e as InstallPrompt);
    };
    const onInstalled = () => setPrompt(null);
    addEventListener("beforeinstallprompt", onPrompt);
    addEventListener("appinstalled", onInstalled);

    (async () => {
      if (!("serviceWorker" in navigator)) return;
      const reg = await navigator.serviceWorker.register("/sw.js", { scope: "/" }).catch(() => null);
      if (!reg || !vapidKey || !("PushManager" in window) || !("Notification" in window)) return;
      if (Notification.permission === "denied") return setPush("blocked");
      const sub = await reg.pushManager.getSubscription();
      if (sub && Notification.permission === "granted") {
        setPush("on");
        // Keep the server's copy fresh (the browser can replace a subscription) once per visit.
        if (!sessionStorage.getItem("drivolt.push.synced")) {
          sessionStorage.setItem("drivolt.push.synced", "1");
          saveSubscription(app, sub).catch(() => {});
        }
      } else setPush("off");
    })().finally(() => setReady(true));

    return () => {
      removeEventListener("beforeinstallprompt", onPrompt);
      removeEventListener("appinstalled", onInstalled);
    };
  }, [app, vapidKey]);

  if (!ready || native || !(onHome || onProfile)) return null;

  const showInstall = !standalone && (prompt !== null || ios);
  const showPush = push !== "unsupported" && !(onHome && push === "on");
  if (!showInstall && !showPush) return null;
  if (onHome && later && push !== "failed") return null;

  async function turnOn() {
    setPush("busy");
    try {
      const permission = await Notification.requestPermission();
      if (permission !== "granted") return setPush(permission === "denied" ? "blocked" : "off");
      const reg = await navigator.serviceWorker.ready;
      const sub = (await reg.pushManager.getSubscription()) ?? (await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: keyBytes(vapidKey!) }));
      await saveSubscription(app, sub);
      sessionStorage.setItem("drivolt.push.synced", "1");
      setPush("on");
    } catch {
      setPush("failed");
    }
  }

  async function turnOff() {
    setPush("busy");
    try {
      const reg = await navigator.serviceWorker.ready;
      const sub = await reg.pushManager.getSubscription();
      if (sub) {
        await fetch("/api/push/devices", { method: "DELETE", credentials: "same-origin", headers: { "content-type": "application/json" }, body: JSON.stringify({ token: sub.endpoint }) });
        await sub.unsubscribe();
      }
      setPushCookie(null);
      setPush("off");
    } catch {
      setPush("failed");
    }
  }

  async function install() {
    if (!prompt) return;
    await prompt.prompt();
    await prompt.userChoice.catch(() => null);
    setPrompt(null);
  }

  function notNow() {
    localStorage.setItem(LATER_KEY, String(Date.now()));
    setLater(true);
  }

  return (
    <section className="card web-app-card" data-testid="web-app-card" aria-label={appName}>
      {showInstall && (
        <div className="stack">
          <h2 style={{ fontSize: "1.05rem", margin: 0 }}>{texts.installTitle.replace("{app}", appName)}</h2>
          <p className="sub" style={{ margin: 0 }}>{texts.installBody}</p>
          {prompt ? (
            <button type="button" className="primary" onClick={install} data-testid="install-app">{texts.installButton}</button>
          ) : (
            <>
              <p style={{ margin: 0 }} data-testid="ios-steps">{texts.iosSteps}</p>
              {push === "unsupported" && <p className="sub" style={{ margin: 0 }}>{texts.iosPushNote}</p>}
            </>
          )}
        </div>
      )}
      {showPush && (
        <div className="stack" style={showInstall ? { marginTop: 14 } : undefined}>
          <h2 style={{ fontSize: "1.05rem", margin: 0 }}>{texts.pushTitle}</h2>
          {push === "on" ? (
            <div className="spread">
              <span data-testid="push-on">{texts.pushOn}</span>
              <button type="button" className="sm" onClick={turnOff}>{texts.pushOff}</button>
            </div>
          ) : push === "blocked" ? (
            <p className="sub" style={{ margin: 0 }}>{texts.pushBlocked}</p>
          ) : (
            <>
              <p className="sub" style={{ margin: 0 }}>{texts.pushBody}</p>
              {push === "failed" && <p role="alert" style={{ margin: 0 }}>{texts.pushFailed}</p>}
              <button type="button" className="primary" onClick={turnOn} disabled={push === "busy"} data-testid="push-turn-on">{texts.pushButton}</button>
            </>
          )}
        </div>
      )}
      {onHome && (
        <div className="row" style={{ marginTop: 10 }}>
          <button type="button" className="ghost sm" onClick={notNow}>{texts.later}</button>
        </div>
      )}
    </section>
  );
}
