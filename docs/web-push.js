
(function () {
  "use strict";

  const TOKEN_KEY = "m3pm_push_device_v1";
  const SYNC_KEY = "m3pm_push_registered_v1";

  window.createConferencePushClient = function ({ endpoint, publicKey, getPreferences, getOrganizerGrant, onChange }) {
    const supported = Boolean(endpoint && publicKey && "PushManager" in window && "serviceWorker" in navigator);
    let registration;
    let active = supported && localStorage.getItem(SYNC_KEY) === "yes";
    let synced;
    let queue = Promise.resolve();

    function setActive(value) {
      if (active === value) return;
      active = value;
      if (value) localStorage.setItem(SYNC_KEY, "yes");
      else localStorage.removeItem(SYNC_KEY);
      onChange();
    }

    function getToken(create = false) {
      let token = localStorage.getItem(TOKEN_KEY);
      if (!token && create) {
        token = Array.from(crypto.getRandomValues(new Uint8Array(32)), (byte) =>
          byte.toString(16).padStart(2, "0")).join("");
        localStorage.setItem(TOKEN_KEY, token);
      }
      return token;
    }

    function enqueue(callback) {
      const task = queue.then(callback);
      queue = task.catch(() => {});
      return task;
    }

    async function post(path, body) {
      const res = await fetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "text/plain;charset=utf-8" },
        body: JSON.stringify({ ...body, action: path }),
        keepalive: true,
        signal: AbortSignal.timeout(8_000)
      });
      if (!res.ok) throw new Error("The notification service did not accept the update.");
      const payload = await res.json();
      if (!payload.ok) throw new Error("The notification service did not accept the update.");
      return payload;
    }

    async function save(subscription) {
      if (!subscription || !getPreferences().enabled) {
        setActive(false);
        return null;
      }
      const token = getToken(true);
      const grant = await getOrganizerGrant(token);
      if (grant === undefined) return null;
      const prefs = getPreferences();
      if (!prefs.enabled) {
        setActive(false);
        return null;
      }
      const data = { token, subscription: subscription.toJSON(), allSessions: prefs.allSessions,
        selectedSlots: prefs.selectedSlots, grant };
      const serialized = JSON.stringify(data);
      if (active && synced?.serialized === serialized && Date.now() - synced.at < 30 * 60_000) return synced.result;
      const result = await post("web_push_subscribe", data);
      const previousOrganizerExpiry = synced?.result.organizerUntil || 0;
      synced = { serialized, at: Date.now(), result };
      if (active && result.organizerUntil !== previousOrganizerExpiry) onChange();
      setActive(true);
      return result;
    }

    function sync() {
      if (!registration) return Promise.resolve(null);
      if (!getPreferences().enabled) return active ? stop() : Promise.resolve(null);
      return enqueue(async () => save(await registration.pushManager.getSubscription())).catch(() => {
        // Retain the last known registration during a temporary outage and retry on the next sync.
        return null;
      });
    }

    async function start(readyRegistration) {
      if (!supported) return;
      registration = readyRegistration;
      return sync();
    }

    function subscribe() {
      if (!registration) return Promise.reject(new Error("Notifications are still starting. Try again in a moment."));

      // Start the permission-gated call directly from the button's click.
      const vapidBytes = Uint8Array.from(atob(publicKey.replace(/-/g, "+").replace(/_/g, "/")),
        (char) => char.charCodeAt(0));
      return registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: vapidBytes });
    }

    function finishSubscription(subscription) {
      return enqueue(() => save(subscription));
    }

    async function stop() {
      if (!supported) return true;
      return enqueue(async () => {
        const token = getToken();
        if (!token) {
          setActive(false);
          return true;
        }
        const removeFromService = post("web_push_unsubscribe", { token });
        const removeFromBrowser = registration?.pushManager.getSubscription()
          .then((subscription) => subscription ? subscription.unsubscribe() : true);
        const results = await Promise.allSettled([removeFromService, removeFromBrowser]);
        const stopped = results[0].status === "fulfilled" ||
          (results[1].status === "fulfilled" && results[1].value === true);
        if (stopped) {
          synced = undefined;
          setActive(false);
        }
        return stopped;
      });
    }

    async function getPhoneTestCode() {
      if (!active || !(await sync())) return "";
      const token = getToken();
      if (!token) return "";
      const encoder = new TextEncoder();
      const hash = async (value) => Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256", encoder.encode(value))),
        (byte) => byte.toString(16).padStart(2, "0")).join("");
      const deviceHash = await hash(token);
      const window = Math.floor(Date.now() / 300_000);
      return (await hash("m3pm-phone-test:" + deviceHash + ":" + window)).slice(0, 16);
    }

    return { supported, get active() { return active; },
      get organizerUntil() { return synced?.result.organizerUntil || 0; },
      start, subscribe, finishSubscription, sync, stop, getPhoneTestCode };
  };
})();
