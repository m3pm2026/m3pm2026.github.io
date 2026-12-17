
import { createHash, ECDH } from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';
import { fileURLToPath } from 'node:url';
import { resolve } from 'node:path';
import webPush from 'web-push';
import reminderSchedule from '../docs/reminder-schedule.js';

const INTERVAL_MS = 20_000;
const REMINDER_MS = 5 * 60_000;
const ANNOUNCEMENT_MS = 12 * 60 * 60_000;
const digest = (value) => createHash('sha256').update(value).digest('hex');

const allowedPushHost = /^(?:fcm\.googleapis\.com|updates\.push\.services\.mozilla\.com|(?:[a-z0-9-]+\.)+push\.apple\.com|(?:[a-z0-9-]+\.)+notify\.windows\.com)$/;

function validateKey(value, size) {
  if (typeof value !== 'string' || !/^[A-Za-z0-9_-]+$/.test(value)) throw new Error('Invalid push key');
  const bytes = Buffer.from(value, 'base64url');
  if (bytes.length !== size || bytes.toString('base64url') !== value) throw new Error('Invalid push key');
  return bytes;
}

function validateSubscription(value) {
  if (typeof value?.endpoint !== 'string' || value.endpoint.length > 2048) throw new Error('Invalid push endpoint');
  const url = new URL(value.endpoint);
  if (url.protocol !== 'https:' || url.port || url.username || url.password || url.hash ||
      !allowedPushHost.test(url.hostname) || url.pathname.length < 2) throw new Error('Unsupported push endpoint');

  const key = validateKey(value.keys?.p256dh, 65);
  if (key[0] !== 4) throw new Error('Invalid push key');
  ECDH.convertKey(key, 'prime256v1');
  validateKey(value.keys?.auth, 16);
  return { endpoint: url.href, keys: { p256dh: value.keys.p256dh, auth: value.keys.auth } };
}

export async function sendPhoneTest({ code, devices, sendPush, now = Date.now() }) {
  if (typeof code !== 'string' || !/^[a-f0-9]{16}$/.test(code)) throw new Error('Invalid phone test code');
  const window = Math.floor(now / 300_000);
  const matched = devices.filter((device) => [window, window - 1].some((interval) =>
    digest('m3pm-phone-test:' + device.token_hash + ':' + interval).slice(0, 16) === code));
  if (matched.length !== 1) throw new Error('No unique current subscription matches this test code');
  const subscription = validateSubscription(matched[0].subscription);
  const message = {
    title: 'M3PM 2026 | Phone notification test',
    body: 'If you saw this while the app was closed, background delivery is working on this phone.',
    tag: 'm3pm-phone-test',
    view: 'reminders'
  };
  try {
    await sendPush(subscription, JSON.stringify(message), { TTL: 180, urgency: 'high', timeout: 8_000 });
  } catch (error) {
    throw new Error('The push provider did not accept the test' + (error.statusCode ? ' (HTTP ' + error.statusCode + ')' : ''));
  }
}

function notificationsFor(device, directory, tracks, now) {
  const items = [];
  for (const broadcast of directory.broadcasts) {
    const posted = Date.parse(broadcast.timestamp_utc);
    if (!broadcast.broadcast_id || !Number.isFinite(posted) || posted <= device.created_at ||
        posted > now || posted + ANNOUNCEMENT_MS <= now) continue;

    const privateBroadcast = broadcast.audience === 'organizers';
    if (broadcast.audience !== 'all' && !privateBroadcast) continue;
    if (privateBroadcast && device.organizer_until <= now) continue;

    items.push({
      id: 'broadcast:' + broadcast.broadcast_id,
      privateBroadcast,
      expires: posted + ANNOUNCEMENT_MS,
      view: 'announcements',
      title: privateBroadcast ? 'M3PM 2026 | Organizer announcement' : 'M3PM 2026 | ' + broadcast.title,
      body: privateBroadcast ? 'Open the conference app and sign in to read it.' : broadcast.message
    });
  }

  const automaticActivities = directory.schedule.filter((session) =>
    session.slot_id && /^(registration|breakfast|coffee break|coffee service during the plenary|lunch|(?:gala )?dinner)$/i
      .test(String(session.session_title || '').trim())
  );
  const automaticIds = new Set(automaticActivities.map(reminderSchedule.getReminderId));
  const personalized = reminderSchedule.upcomingReminderSessions(directory.schedule, device.prefs, tracks);
  const reminders = [
    ...automaticActivities,
    ...personalized.filter((session) => !automaticIds.has(reminderSchedule.getReminderId(session)))
  ];
  for (const session of reminders) {
    const start = reminderSchedule.parseSessionWindow(session)?.startMs;
    if (!start || start <= now || start - now > REMINDER_MS) continue;
    items.push({
      id: reminderSchedule.getReminderId(session) + ':' + start,
      expires: start,
      view: 'reminders',
      title: 'M3PM 2026 | Starts in ' + Math.ceil((start - now) / 60_000) + ' min',
      body: reminderSchedule.normalizeParallelSessionLabel(session.session_title) + (session.venue_full ? ' at ' + session.venue_full : '')
    });
  }
  return items;
}

async function getJSON(url, options) {
  const response = await fetch(url, { ...options, signal: AbortSignal.timeout(8_000) });
  if (!response.ok) throw new Error('Source returned ' + response.status);
  return response.json();
}


function createSources({ directoryUrl, tracksUrl, sharedSecret }) {
  let trackTable;
  let trackLoadedAt = 0;
  let scheduleSupplement;
  const supplementUrl = new URL('schedule_supplement.json', tracksUrl);
  let devices;
  let revision;
  function broker(action, data) {
    return getJSON(directoryUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify({ action, secret: sharedSecret, ...data })
    });
  }

  return {
    async loadSources(now) {
      if (!trackTable || now - trackLoadedAt >= 5 * 60_000) {
        try {
          const table = await getJSON(tracksUrl);
          if (!table || typeof table !== 'object' || Array.isArray(table)) throw new Error('Invalid track data');
          trackTable = table;
          trackLoadedAt = now;
        } catch (error) {
          if (!trackTable) throw error;
        }
      }
      const currentSupplementUrl = new URL(supplementUrl);
      currentSupplementUrl.searchParams.set('revision', String(Math.floor(now / INTERVAL_MS)));
      const [result, supplement] = await Promise.all([
        broker('web_push_feed', { device_revision: revision }),
        getJSON(currentSupplementUrl).catch(() => null)
      ]);
      if (supplement && typeof supplement === 'object' && !Array.isArray(supplement)) {
        scheduleSupplement = supplement;
      }
      if (!result.ok || result.mode !== 'web_push' || !Array.isArray(result.schedule) ||
          !Array.isArray(result.broadcasts)) throw new Error(result.error || 'Invalid Apps Script sender feed');
      if (Array.isArray(result.devices)) {
        devices = result.devices;
        revision = result.revision;
      }
      if (!devices) throw new Error('Apps Script sender feed did not include a device snapshot');
      const schedule = reminderSchedule.applyScheduleUpdates(result.schedule, scheduleSupplement);
      return { directory: { ...result, schedule }, tracks: trackTable, devices };
    },
    async pruneDevices(devices) {
      const result = await broker('web_push_prune', { devices });
      if (!result.ok) throw new Error(result.error || 'Apps Script could not remove expired subscriptions');
    }
  };
}

export function createPushSender({ database, loadSources, pruneDevices, sendPush, clock = Date.now, logger = console }) {
  const db = new DatabaseSync(database);
  db.exec('PRAGMA journal_mode = WAL');
  db.exec('CREATE TABLE IF NOT EXISTS sent_push (device TEXT NOT NULL, tag TEXT NOT NULL, expires INTEGER NOT NULL, retry_at INTEGER, PRIMARY KEY(device,tag))');
  const lookup = db.prepare('SELECT retry_at FROM sent_push WHERE device = ? AND tag = ?');
  const record = db.prepare('INSERT OR REPLACE INTO sent_push VALUES (?, ?, ?, ?)');
  const prune = db.prepare('DELETE FROM sent_push WHERE expires <= ?');
  let polling = false;

  async function deliver(device, directory, tracks, expired) {
    // Validate the endpoint again at the sender's outbound network boundary.
    let subscription;
    try {
      subscription = validateSubscription(device.subscription);
    } catch {
      expired.push({ endpoint: device.endpoint, token_hash: device.token_hash });
      return;
    }
    const id = digest(device.token_hash + ':' + device.endpoint);
    const now = clock();
    for (const item of notificationsFor(device, directory, tracks, now)) {
      if (item.view === 'announcements' && item.privateBroadcast && device.organizer_until <= clock()) continue;
      const previous = lookup.get(id, item.id);
      if (previous && (previous.retry_at === null || previous.retry_at > now)) continue;
      const ttl = Math.ceil((item.expires - clock()) / 1000);
      if (ttl <= 0) continue;
      const message = { title: item.title.slice(0, 160), body: String(item.body || '').slice(0, 600),
        tag: digest(item.id).slice(0, 32), view: item.view };
      try {
        await sendPush(subscription, JSON.stringify(message), {
          TTL: ttl, urgency: 'high', topic: message.tag, timeout: 8_000
        });
        record.run(id, item.id, item.expires, null);
      } catch (error) {
        if (error.statusCode === 404 || error.statusCode === 410) {
          expired.push({ endpoint: device.endpoint, token_hash: device.token_hash });
          return;
        }
        record.run(id, item.id, item.expires, clock() + (error.statusCode === 429 ? 120_000 : INTERVAL_MS));
        logger.warn('Web Push delivery failed', error.statusCode || 'network');
      }
    }
  }

  async function tick() {
    if (polling) return false;
    polling = true;
    try {
      prune.run(clock());
      const { directory, tracks, devices } = await loadSources(clock());
      const expired = [];
      let next = 0;
      await Promise.all(Array.from({length: Math.min(16, devices.length)}, async () => {
        while (next < devices.length) await deliver(devices[next++], directory, tracks, expired);
      }));
      for (let i = 0; i < expired.length; i += 100) await pruneDevices(expired.slice(i, i + 100));
      return true;
    } catch (error) {
      logger.warn('Web Push polling failed', error.message || error.name);
      return false;
    } finally {
      polling = false;
    }
  }

  return { tick, close: () => db.close() };
}

if (process.argv[1] && fileURLToPath(import.meta.url) === resolve(process.argv[1])) {
  const { WEB_PUSH_SHARED_SECRET, VAPID_SUBJECT, VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY, PUBLIC_DIRECTORY_URL } = process.env;
  if (!WEB_PUSH_SHARED_SECRET || WEB_PUSH_SHARED_SECRET.length < 32) throw new Error('WEB_PUSH_SHARED_SECRET must be at least 32 characters');
  const directoryUrl = new URL(PUBLIC_DIRECTORY_URL);
  const tracksUrl = new URL(process.env.WEB_PUSH_TRACKS_URL || 'https://m3pm2026.github.io/data/parallel_tracks.json');
  webPush.setVapidDetails(VAPID_SUBJECT, VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY);
  const sources = createSources({ directoryUrl, tracksUrl, sharedSecret: WEB_PUSH_SHARED_SECRET });
  const phoneTestIndex = process.argv.indexOf('--test-code');
  if (phoneTestIndex !== -1) {
    const { devices } = await sources.loadSources(Date.now());
    await sendPhoneTest({
      code: process.argv[phoneTestIndex + 1],
      devices,
      sendPush: (...args) => webPush.sendNotification(...args)
    });
    console.log('Push provider accepted the test for exactly one device');
  } else if (process.argv.includes('--check')) {
    await sources.loadSources(Date.now());
    console.log('Authenticated Apps Script push feed is available');
  } else {
    const sender = createPushSender({
      database: process.env.WEB_PUSH_DB || 'web_push.sqlite',
      ...sources,
      sendPush: (...args) => webPush.sendNotification(...args)
    });
    console.log('M3PM Web Push sender started');
    await sender.tick();
    setInterval(sender.tick, INTERVAL_MS);
  }
}
