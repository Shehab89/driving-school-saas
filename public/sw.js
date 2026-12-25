/* Drivolt service worker: shows lesson reminders in the browser versions of the apps
   (Drivolt Student and Drivolt Instructor). It caches nothing, so the apps always show
   live data, and an offline phone gets the browser's own offline page. */
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (event) => event.waitUntil(self.clients.claim()));
// A fetch handler makes the browser offer "Install app"; requests go straight to the network.
self.addEventListener("fetch", () => {});

self.addEventListener("push", (event) => {
  let data = {};
  try { data = event.data ? event.data.json() : {}; } catch { data = { body: event.data && event.data.text() }; }
  const app = data.app === "instructor" || data.app === "school" ? data.app : "student";
  event.waitUntil(
    self.registration.showNotification(data.title || "Drivolt", {
      body: data.body || "",
      tag: data.tag || undefined,
      renotify: Boolean(data.tag),
      icon: `/app-icons/${app}-192.png`,
      badge: `/app-icons/${app}-192.png`,
      data: { path: typeof data.path === "string" && data.path.startsWith("/") ? data.path : "/" + app },
    }),
  );
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const url = new URL(event.notification.data && event.notification.data.path || "/", self.location.origin).href;
  event.waitUntil((async () => {
    const open = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
    for (const c of open) {
      if (new URL(c.url).origin === self.location.origin && "focus" in c) {
        await c.focus();
        if ("navigate" in c) await c.navigate(url).catch(() => {});
        return;
      }
    }
    await self.clients.openWindow(url);
  })());
});

// When the browser replaces a subscription, the app sends the new one the next time it is
// opened (see src/components/web-app-card.tsx), so nothing is needed here.
