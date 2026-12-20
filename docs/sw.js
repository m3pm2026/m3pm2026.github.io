const CACHE_NAME = "m3pm-2026-v134";
const SHELL_ASSETS = [
  "./",
  "./index.html",
  "./styles.css?v=74",
  "./homepage.css?v=10",
  "./images/conference-track-2.webp",
  "./campus-map.js?v=3",
  "./venue-pins.js?v=2",
  "./config.js?v=32",
  "./reminder-schedule.js?v=36",
  "./web-push.js?v=34",
  "./app.js?v=110",
  "./manifest.webmanifest",
  "./data/public_snapshot.json",
  "./data/profiles_enrichment.json",
  "./data/verified_directory_profiles.json",
  "./data/scheduled_papers.json",
  "./data/talk_abstracts.json",
  "./data/attendee_presentations.json",
  "./data/poster_presentations.json",
  "./data/parallel_tracks.json",
  "./data/keynote_talks.json",
  "./data/speaker_bios.json",
  "./data/schedule_supplement.json",
  "./data/venue_contacts.json",
  "./icons/iitkgp-platinum-jubilee.png",
  "./icons/m3pm-2026-logo.png",
  "./icons/icon-192.png",
  "./icons/icon-512.png"
];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(SHELL_ASSETS))
  );
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(
        keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k))
      )
    )
  );
  self.clients.claim();
});

self.addEventListener("fetch", (event) => {
  const url = new URL(event.request.url);
  if (url.origin !== self.location.origin) {
    return;
  }
  event.respondWith(
    fetch(event.request, event.request.mode === "navigate" ? { cache: "no-cache" } : undefined)
      .then((res) => {
        if (event.request.method === "GET" && res.ok) {
          const clone = res.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put(event.request, clone));
        }
        return res;
      })
      .catch(() => caches.match(event.request))
  );
});

self.addEventListener("push", (event) => {
  let message;
  try {
    message = event.data?.json();
  } catch (_) {
    return;
  }
  if (!message || typeof message.title !== "string" || typeof message.body !== "string") return;
  const notification = self.registration.showNotification(message.title, {
    body: message.body,
    icon: "./icons/icon-192.png",
    badge: "./icons/icon-192.png",
    tag: message.tag,
    vibrate: [200],
    data: { view: message.view === "announcements" ? "announcements" : "reminders" }
  });
  if (message.view !== "announcements") {
    event.waitUntil(notification);
    return;
  }
  const refresh = clients.matchAll({ type: "window", includeUncontrolled: true }).then((list) => {
    for (const client of list) {
      if (client.url.startsWith(self.registration.scope)) client.postMessage({ type: "m3pm-refresh-broadcasts" });
    }
  });
  event.waitUntil(Promise.all([notification, refresh]));
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  event.waitUntil(
    clients.matchAll({ type: "window", includeUncontrolled: true }).then((list) => {
      const view = event.notification.data?.view === "announcements" ? "announcements" : "reminders";
      for (const client of list) {
        if (!client.url.startsWith(self.registration.scope) || !("focus" in client)) continue;
        client.postMessage({ type: "m3pm-open-alerts", view });
        return client.focus();
      }
      if (clients.openWindow) return clients.openWindow("./?alert=" + view);
    })
  );
});
