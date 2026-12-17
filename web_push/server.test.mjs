
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createECDH, createHmac, createHash, randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import reminderSchedule from '../docs/reminder-schedule.js';
import { createPushSender, sendPhoneTest } from './server.mjs';

const tracks = JSON.parse(readFileSync(new URL('../docs/data/parallel_tracks.json', import.meta.url), 'utf8'));
const snapshot = JSON.parse(readFileSync(new URL('../docs/data/public_snapshot.json', import.meta.url), 'utf8'));

test('schedule updates move the reminder and preserve its selection id', () => {
  const slot = snapshot.schedule.find((session) => session.slot_id === 'S002');
  const changed = reminderSchedule.applyScheduleUpdates([slot], {
    updates: { [slot.slot_id]: { start_time: '10:15', session_title: 'Revised inaugural' } }
  });
  const [selected] = reminderSchedule.upcomingReminderSessions(
    changed, { allSessions: false, selectedSlots: [slot.slot_id] }, tracks);
  assert.equal(selected.session_title, 'Revised inaugural');
  assert.equal(reminderSchedule.parseSessionWindow(selected).startMs, Date.parse('2026-12-17T10:15:00+05:30'));
  assert.notEqual(slot.start_time, selected.start_time);
});

test('startup and a failed organizer grant refresh preserve the existing push registration', async () => {
  let grant;
  const posted = [];
  const data = new Map([['m3pm_push_device_v1', 'test-token'], ['m3pm_push_registered_v1', 'yes']]);
  const window = { PushManager: {} };
  const ctx = {
    window, navigator: { serviceWorker: {} },
    localStorage: { getItem: key => data.get(key), setItem: (key, value) => data.set(key, value),
      removeItem: key => data.delete(key) },
    Date, AbortSignal,
    fetch: async (_, request) => {
      posted.push(JSON.parse(request.body));
      return { ok: true, json: async () => ({ ok: true, organizerUntil: grant?.expires || 0 }) };
    }
  };
  vm.runInNewContext(readFileSync(new URL('../docs/web-push.js', import.meta.url), 'utf8'), ctx);
  const push = window.createConferencePushClient({
    endpoint: 'https://example.org', publicKey: 'public', getPreferences: () => ({ enabled: true, allSessions: true, selectedSlots: [] }),
    getOrganizerGrant: () => grant, onChange() {}
  });
  await push.start({ pushManager: { getSubscription: async () => ({ toJSON: () => ({ endpoint: 'device' }) }) } });
  assert.equal(posted.length, 0);
  assert.equal(push.active, true);
  grant = { signature: 'test', expires: Date.now() + 60000 };
  await push.sync();
  assert.equal(posted.length, 1);
  assert.equal(push.organizerUntil, grant.expires);
  grant = undefined;
  await push.sync();
  assert.equal(posted.length, 1);
  assert.ok(push.organizerUntil > Date.now());
  grant = null;
  await push.sync();
  assert.equal(posted.length, 2);
  assert.equal(push.organizerUntil, 0);
});

test('scheduled activities reach guests and organizers without session selections', async (t) => {
  const start = Date.parse('2026-12-17T08:00:00+05:30');
  let now = start - 300_001;
  const sent = [];
  const key = createECDH('prime256v1').generateKeys().toString('base64url');
  const devices = [false, true].map((organizer, index) => {
    const endpoint = 'https://fcm.googleapis.com/fcm/send/activity-' + index;
    return {
      endpoint, token_hash: String(index).repeat(64),
      subscription: { endpoint, keys: { p256dh: key, auth: Buffer.alloc(16, index).toString('base64url') } },
      prefs: { allSessions: false, selectedSlots: organizer ? ['D1-BREAKFAST'] : [] },
      organizer_until: organizer ? start + 600_000 : 0
    };
  });
  const schedule = ['Breakfast', 'Registration', 'Workshop'].map((session_title) => ({
    day_key: snapshot.schedule[0].day_key, start_time: '08:00', venue_full: 'Foyer', session_title,
    slot_id: 'D1-' + session_title.toUpperCase()
  }));
  const sender = createPushSender({
    database: ':memory:', clock: () => now,
    loadSources: async () => ({ directory: { schedule, broadcasts: [] }, tracks, devices }),
    pruneDevices: async () => {},
    sendPush: async (subscriber, message) => sent.push([subscriber.endpoint, JSON.parse(message).body])
  });
  t.after(sender.close);
  await sender.tick();
  assert.equal(sent.length, 0);
  now += 1;
  await sender.tick();
  await sender.tick();
  assert.equal(sent.length, 4);
  for (const { endpoint } of devices) {
    assert.deepEqual(sent.filter(([to]) => to === endpoint).map(([, body]) => body).sort(),
      ['Breakfast at Foyer', 'Registration at Foyer']);
  }
});

test('sender delivers exact track reminders, separates organizer notices, and deduplicates', async (t) => {
  const slots = snapshot.schedule.filter((s) => s.slot_id === 'S004');
  const start = Date.parse('2026-12-17T' + slots[0].start_time + ':00+05:30');
  let now = start - 15 * 60_000;
  const directory = { schedule: slots, broadcasts: [] };
  const sent = [], expired = [];
  const key = createECDH('prime256v1').generateKeys().toString('base64url');
  function device(number, organizer = false, hostname = 'fcm.googleapis.com') {
    const endpoint = 'https://' + hostname + '/fcm/send/device-' + number;
    return {
      endpoint, token_hash: String(number).repeat(64),
      subscription: {endpoint, keys:{p256dh:key,auth:Buffer.alloc(16,number).toString('base64url')}},
      prefs: {allSessions:false,selectedSlots:['S004::Track 2']},
      created_at: now, organizer_until: organizer ? now + 60 * 60_000 : 0
    };
  }
  const organizer = device(1, true), attendee = device(2);
  const devices = [organizer, attendee, device(3, false, 'fcm.googleapis.com.example.org'), device(4)];
  const sender = createPushSender({
    database: ':memory:', clock: () => now,
    loadSources: async () => ({ directory, tracks, devices }),
    pruneDevices: async (invalid) => expired.push(...invalid),
    sendPush: async (subscriber, message, options) => {
      if (subscriber.endpoint.endsWith('device-4')) throw Object.assign(new Error('Expired'), {statusCode:410});
      sent.push({ endpoint: subscriber.endpoint, ...JSON.parse(message), options });
    }
  });
  t.after(sender.close);

  now = start - 5 * 60_000;
  const fresh = new Date(now - 60_000).toISOString();
  directory.broadcasts.push(
    {broadcast_id:'B-public', audience:'all', timestamp_utc:fresh, title:'Welcome', message:'Public update'},
    {broadcast_id:'B-private', audience:'organizers', timestamp_utc:fresh, title:'Private title', message:'Private contents'}
  );
  assert.equal(await sender.tick(), true);
  assert.equal(sent.length, 5);
  assert.equal(expired.length, 2);
  const privateMessage = sent.find((item) => item.title.includes('Organizer announcement'));
  assert.match(privateMessage.endpoint, /device-1$/);
  assert.doesNotMatch(JSON.stringify(sent), /Private title|Private contents/);
  const reminders = sent.filter((item) => item.view === 'reminders');
  assert.equal(reminders.length, 2);
  assert.ok(reminders.every((item) => item.body === 'Keynote (Track 2) at Maitreyi Auditorium'));
  assert.ok(reminders.every((item) => item.options.TTL === 300));

  devices.splice(2,2);
  await sender.tick();
  assert.equal(sent.length, 5);
  organizer.organizer_until = 0;
  devices.pop();
  now += 60_000;
  directory.broadcasts.push(
    {broadcast_id:'B-later-private', audience:'organizers', timestamp_utc:new Date(now).toISOString(), title:'Private again'},
    {broadcast_id:'B-later-public', audience:'all', timestamp_utc:new Date(now).toISOString(), title:'Public again'}
  );
  await sender.tick();
  assert.equal(sent.length, 6);
  assert.match(sent.at(-1).title, /Public again/);
  assert.match(sent.at(-1).endpoint, /device-1$/);
});

test('the worker displays a push with no client page and opens Alerts on click', async () => {
  const handlers = {};
  const shown = [];
  const opened = [];
  const messages = [];
  let windows = [];
  const self = { registration:{scope:'https://example.org/',showNotification:async (...args)=>shown.push(args)}, addEventListener:(name, fn)=>handlers[name]=fn };
  const clients = { matchAll:async()=>windows, openWindow:async (url)=>opened.push(url) };
  vm.runInNewContext(readFileSync(new URL('../docs/sw.js', import.meta.url),'utf8'), { self, clients });
  let completion;
  const waitUntil = (promise) => { completion = promise; };
  handlers.push({waitUntil, data:{json:()=>({title:'M3PM', body:'Update', tag:'test', view:'announcements'})}});
  await completion;
  assert.equal(shown[0][0], 'M3PM');
  assert.equal(shown[0][1].data.view, 'announcements');
  assert.deepEqual(Array.from(shown[0][1].vibrate), [200]);
  handlers.notificationclick({waitUntil, notification:{data:shown[0][1].data, close(){}}});
  await completion;
  assert.equal(opened[0], './?alert=announcements');
  windows = [{url:'https://example.org/', postMessage:(message)=>messages.push(message.type)}];
  handlers.push({waitUntil, data:{json:()=>({title:'M3PM', body:'Update', tag:'test', view:'announcements'})}});
  await completion;
  assert.deepEqual(messages, ['m3pm-refresh-broadcasts']);

  handlers.push({waitUntil, data:{json:()=>({title:'M3PM', body:'Reminder', tag:'reminder', view:'reminders'})}});
  await completion;
  assert.deepEqual(Array.from(shown.at(-1)[1].vibrate), [200]);
});



test('Apps Script enrolls private devices, binds organizer access to their token, and honors opt-out', () => {
  const secret = 'same test shared secret passed to the sender';
  const properties = {WEB_PUSH_SHARED_SECRET: secret};
  const propertyStore = {
    getProperty:key=>properties[key]??null, getProperties:()=>({...properties}),
    setProperty:(key,value)=>{properties[key]=value;}, setProperties:updates=>Object.assign(properties,updates),
    deleteProperty:key=>{delete properties[key];}
  };
  const ctx = vm.createContext({
    PropertiesService:{getScriptProperties:()=>propertyStore},
    LockService:{getScriptLock:()=>({tryLock:()=>true,releaseLock(){}})},
    Utilities:{
      Charset:{UTF_8:'utf-8'}, DigestAlgorithm:{SHA_256:'sha256'}, getUuid:randomUUID,
      computeHmacSha256Signature:(text, secret)=>[...createHmac('sha256',secret).update(text).digest()],
      computeDigest:(algorithm,text)=>[...createHash(algorithm).update(text).digest()],
      newBlob:text=>({getBytes:()=>Buffer.from(text)})
    },
    SpreadsheetApp:{getActiveSpreadsheet:()=>({getSheetByName:name=>name})}
  });
  vm.runInContext(readFileSync(new URL('../apps_script/Code.gs',import.meta.url),'utf8'),ctx);
  Object.assign(ctx,{
    verifyOpsAuth_:body=>({ok:body.pin === 'test-pin',email:body.email}),
    isAuthorizedEmail_:email=>email === 'organizer@example.org',
    readObjects_:()=>[{slot_id:'S004',paper_ids:'paper-a,paper-b'}],
    readBroadcasts_:()=>[
      {audience:'all', title:'Public title', sender_email:'test@example.org'},
      {audience:'organizers', title:'Private title', message:'Private body', sender_email:'test@example.org'}
    ]
  });

  const call = (action, body) => ctx.handleWebPush_(action,body);
  assert.equal(call('web_push_feed',{secret:'wrong'}).ok,false);
  const token = 'a'.repeat(64), other = 'b'.repeat(64);
  assert.equal(call('web_push_grant',{pin:'test-pin',email:'unknown@example.org',device_token:token}).ok,false);
  const grant = call('web_push_grant',{pin:'test-pin',email:'organizer@example.org',device_token:token});

  const enrollment = {
    token, grant, selectedSlots:['S004::Track 2'],
    subscription:{endpoint:'https://fcm.googleapis.com/fcm/send/test-a',
      keys:{p256dh:createECDH('prime256v1').generateKeys().toString('base64url'),auth:Buffer.alloc(16).toString('base64url')}}
  };
  assert.equal(call('web_push_subscribe',enrollment).organizerUntil,grant.expires);
  assert.equal(call('web_push_subscribe',{...enrollment,token:other}).error,'SUBSCRIPTION_IN_USE');
  const otherEnrollment = {...enrollment,token:other,subscription:{...enrollment.subscription,endpoint:'https://fcm.googleapis.com/fcm/send/test-b'}};
  assert.equal(call('web_push_subscribe',otherEnrollment).organizerUntil,0);
  const feed = call('web_push_feed',{secret});
  assert.equal(feed.devices.length,2);
  assert.ok(!('devices' in call('web_push_feed',{secret,device_revision:feed.revision})));
  assert.match(JSON.stringify(feed),/Public title/);
  assert.doesNotMatch(JSON.stringify(feed),/Private title|Private body|test@example.org/);
  assert.equal(call('web_push_subscribe',{...enrollment,grant:null}).organizerUntil,0);
  assert.equal(call('web_push_unsubscribe',{token}).ok,true);
  const remaining = call('web_push_feed',{secret});
  assert.equal(remaining.devices.length,1);
  assert.notEqual(remaining.revision,feed.revision);
  assert.equal(call('web_push_prune',{secret,devices:remaining.devices}).ok,true);
  assert.equal(call('web_push_feed',{secret}).devices.length,0);
});

test('announcement removal checks the sender and committee on both routes and removes the row from live feeds', () => {
  const secretary = 'secretary@example.org';
  const sender = 'sender@example.org';
  const volunteer = 'volunteer@example.org';
  const pin = 'test-team-password';
  const secret = 'test secret for the announcement push feed';
  const people = [
    ['email', 'primary_category', 'all_categories'],
    [secretary, 'Speaker', 'Speaker | Secretary'],
    [sender, 'Volunteer', 'Volunteer'],
    [volunteer, 'Volunteer Leadership', 'Volunteer Leadership']
  ];
  const rows = [
    ['broadcast_id', 'timestamp_utc', 'audience', 'title', 'message', 'sender_email', 'active'],
    ['B-public', new Date().toISOString(), 'all', 'Public update', 'Details', sender.toUpperCase(), 'yes'],
    ['', '', '', '', '', '', ''],
    ['', new Date().toISOString(), 'organizers', 'Legacy update', 'Details', '', 'yes']
  ];
  let writes = 0;
  const asSheet = (values) => ({ getDataRange: () => ({ getValues: () => values }) });
  const broadcasts = {
    ...asSheet(rows),
    getLastColumn: () => rows[0].length,
    getRange(row, col) {
      return {
        getValues: () => [rows[row - 1]],
        setValue(value) { rows[row - 1][col - 1] = value; writes++; }
      };
    }
  };
  const sheets = { People: asSheet(people), Broadcasts: broadcasts };
  const properties = { TEAM_LOGIN_PASSWORD: pin, WEB_PUSH_SHARED_SECRET: secret };
  const ctx = vm.createContext({
    PropertiesService: { getScriptProperties: () => ({ getProperty: (key) => properties[key] ?? null }) },
    SpreadsheetApp: { getActiveSpreadsheet: () => ({ getSheetByName: (name) => sheets[name] }), flush() {} },
    LockService: { getScriptLock: () => ({ tryLock: () => true, releaseLock() {} }) }
  });
  vm.runInContext(readFileSync(new URL('../apps_script/Code.gs', import.meta.url), 'utf8'), ctx);
  ctx.jsonResponse_ = (response) => response;
  ctx.buildDirectoryPayload_ = (includeOps) => ({ broadcasts: ctx.readBroadcasts_(broadcasts, includeOps) });

  const post = (body) => ctx.doPost({ postData: { contents: JSON.stringify(body) } });
  const remove = (email, id, action = 'remove_broadcast_for_everyone') => post({ action, email, pin, broadcast_id: id });
  const pushFeed = () => post({ action: 'web_push_feed', secret, device_revision: '0' }).broadcasts;
  const publicFeed = () => post({ action: 'broadcast_feed', mode: 'public' }).broadcasts;
  assert.equal(ctx.doGet().broadcasts[0].broadcast_id, 'B-public');
  assert.equal(publicFeed().length, 1);
  assert.equal('sender_email' in publicFeed()[0], false);
  assert.equal(post({ action: 'broadcast_feed', mode: 'ops', email: sender }).ok, false);
  assert.equal(post({ action: 'broadcast_feed', mode: 'ops', email: sender, pin }).broadcasts.length, 2);
  assert.equal(pushFeed().length, 2);
  assert.equal(post({ mode: 'ops', email: secretary, pin }).can_remove_any_broadcast, true);
  assert.equal(post({ mode: 'ops', email: volunteer, pin }).can_remove_any_broadcast, false);
  assert.equal(post({ action: 'remove_broadcast_for_everyone', broadcast_id: 'B-public' }).ok, false);
  assert.equal(remove(volunteer, 'B-public').error, 'BROADCAST_REMOVAL_FORBIDDEN');
  assert.equal(remove(volunteer, 'B-public', 'deactivate_broadcast').error, 'BROADCAST_REMOVAL_FORBIDDEN');
  assert.equal(writes, 0);

  assert.equal(remove(sender, 'B-public').ok, true);
  assert.equal(remove(sender, 'B-public').ok, true);
  assert.equal(writes, 1);
  assert.equal(ctx.doGet().broadcasts.length, 0);
  assert.equal(publicFeed().length, 0);
  assert.equal(pushFeed().length, 1);
  assert.equal(pushFeed()[0].broadcast_id, 'B-ROW-3');

  assert.equal(remove(secretary, 'missing').error, 'BROADCAST_NOT_FOUND');
  const legacyResult = remove(secretary, 'B-ROW-3', 'deactivate_broadcast');
  assert.equal(legacyResult.ok, true);
  assert.equal(legacyResult.broadcasts.length, 0);
  assert.equal(rows[3][6], 'no');
  assert.equal(pushFeed().length, 0);
});

test('phone test picks exactly one subscription and refuses unmatched or ambiguous codes', async () => {
  const now = 300_000 * 20;
  const key = createECDH('prime256v1').generateKeys().toString('base64url');
  const devices = ['a', 'b'].map((letter) => ({
    token_hash: letter.repeat(64),
    subscription: {
      endpoint: 'https://fcm.googleapis.com/fcm/send/' + letter,
      keys: { p256dh: key, auth: Buffer.alloc(16).toString('base64url') }
    }
  }));
  const sent = [];
  const sendPush = async (subscription, payload) => sent.push({ endpoint: subscription.endpoint, ...JSON.parse(payload) });
  const code = createHash('sha256').update('m3pm-phone-test:' + devices[1].token_hash + ':19').digest('hex').slice(0, 16);
  await sendPhoneTest({ code, devices, sendPush, now });
  assert.equal(sent.length, 1);
  assert.equal(sent[0].endpoint, devices[1].subscription.endpoint);
  await assert.rejects(sendPhoneTest({ code, devices, sendPush, now: now + 300_000 }), /No unique/);
  await assert.rejects(sendPhoneTest({ code, devices: [...devices, devices[1]], sendPush, now }), /No unique/);
  assert.equal(sent.length, 1);
});
