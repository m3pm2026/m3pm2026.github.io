/**
 * M3PM 2026 Conference Directory & Operations Backend (Google Apps Script)
 *
 * SETUP:
 * 1. Open Master Google Sheet -> Extensions -> Apps Script -> paste this file.
 * 2. Run setOpsPin() once (after changing 'CHANGE_ME_PIN') OR add Script Property
 *    VOLUNTEER_OPS_PIN in Project Settings -> Script Properties.
 * 3. Deploy -> New deployment -> Web app:
 *      Execute as: Me
 *      Who has access: Anyone
 * 4. Copy the Web app URL into docs/config.js (appsScriptUrl).
 */

function setOpsPin() {
  PropertiesService.getScriptProperties().setProperty("VOLUNTEER_OPS_PIN", "CHANGE_ME_PIN");
}

function setupMissingTabs() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();

  ensureSheetWithHeaders_(ss, "Attendees", [
    "name", "paper_id", "paper_title", "presentation_type", "registration_status",
    "department_or_affiliation", "institute", "phone", "email",
    "linkedin_url", "scholar_url", "photo_url", "public_notes", "ops_notes"
  ]);

  ensureSheetWithHeaders_(ss, "Roles_Responsibilities", [
    "person_name", "group_name", "day_or_phase", "responsibility", "notes"
  ]);

  ensureSheetWithHeaders_(ss, "Broadcasts", [
    "broadcast_id", "timestamp_utc", "audience", "title", "message",
    "sender_email", "active"
  ]);

  ensureSheetWithHeaders_(ss, "Access_Log", [
    "timestamp_utc", "email"
  ]);

  var peopleSheet = ss.getSheetByName("People");
  if (peopleSheet) {
    ensureColumns_(peopleSheet, [
      "photo_url", "linkedin_url", "scholar_url", "paper_id", "registration_status", "responsibilities"
    ]);
  }

  var venuesSheet = ss.getSheetByName("Venues_Info");
  if (venuesSheet) {
    ensureColumns_(venuesSheet, ["coordinates", "map_url"]);
    var vVals = venuesSheet.getDataRange().getValues();
    if (vVals.length >= 2) {
      var vHeaders = vVals[0].map(function (h) { return str_(h).toLowerCase(); });
      var idCol = vHeaders.indexOf("item_id");
      var coordCol = vHeaders.indexOf("coordinates");
      var mapCol = vHeaders.indexOf("map_url");
      var venueDefaults = {
        "V001": ["22.3164, 87.3106", "https://www.google.com/maps/search/?api=1&query=Kalidas+Auditorium,+IIT+Kharagpur"],
        "V002": ["22.3164, 87.3106", "https://www.google.com/maps/search/?api=1&query=Kalidas+Auditorium,+IIT+Kharagpur"],
        "V003": ["22.3164, 87.3106", "https://www.google.com/maps/search/?api=1&query=Gargi+Auditorium,+IIT+Kharagpur"],
        "V004": ["22.3164, 87.3106", "https://www.google.com/maps/search/?api=1&query=Maitreyi+Auditorium,+IIT+Kharagpur"],
        "V005": ["22.3164, 87.3106", "https://www.google.com/maps/search/?api=1&query=Vikramshila,+IIT+Kharagpur"],
        "V006": ["22.318354, 87.307487", "https://www.google.com/maps/search/?api=1&query=Radhakrishnan+Hall+of+Residence,+IIT+Kharagpur"],
        "V007": ["22.342222, 87.316778", "https://www.google.com/maps/search/?api=1&query=22.342222,87.316778"],
        "V008": ["", "https://www.google.com/maps/search/?api=1&query=Wonder+Country+Club+%26+Resort,+Kharagpur"]
      };
      if (idCol !== -1) {
        for (var r = 1; r < vVals.length; r++) {
          var vid = str_(vVals[r][idCol]).toUpperCase();
          var def = venueDefaults[vid];
          if (!def) continue;
          if (coordCol !== -1 && str_(vVals[r][coordCol]) === "" && def[0]) {
            venuesSheet.getRange(r + 1, coordCol + 1).setValue(def[0]);
          }
          if (mapCol !== -1 && str_(vVals[r][mapCol]) === "" && def[1]) {
            venuesSheet.getRange(r + 1, mapCol + 1).setValue(def[1]);
          }
        }
      }
    }
  }

  var schedSheet = ss.getSheetByName("Schedule");
  if (schedSheet) {
    var sVals = schedSheet.getDataRange().getValues();
    if (sVals.length >= 2) {
      var sHeaders = sVals[0].map(function (h) { return str_(h).toLowerCase(); });
      var titleCol = sHeaders.indexOf("session_title");
      var fmtCol = sHeaders.indexOf("format");
      var tracksCol = sHeaders.indexOf("tracks_summary");
      var grpCol = sHeaders.indexOf("linked_volunteer_groups");
      var ansysBullets = [
        "- Morning Lectures: Introduction to Ansys Fluent & Discovery, latest Fluent updates, and MSMD battery modeling.",
        "- Morning Hands-On Workshops: Geometry creation/repair in Discovery, Mixing Tee single-window workflow, and 1P3S battery cell & pack simulations.",
        "- Afternoon Sessions: Two-way FSI simulation of a hyper-elastic beam and dynamic meshing (store separation using overset approach).",
        "- Conducted By: Ansys (part of Synopsys) & infinipoint.ai (Shri. Vivek Kumar)."
      ].join("\n");

      for (var sr = 1; sr < sVals.length; sr++) {
        var titleStr = titleCol !== -1 ? str_(sVals[sr][titleCol]).toLowerCase() : "";
        var fmtStr = fmtCol !== -1 ? str_(sVals[sr][fmtCol]).toLowerCase() : "";

        if (grpCol !== -1 && (titleStr.indexOf("inaugur") !== -1 || titleStr.indexOf("plenary") !== -1 || titleStr.indexOf("cultural") !== -1 || fmtStr.indexOf("inaugur") !== -1)) {
          var existingGroups = splitPipe_(sVals[sr][grpCol]);
          var filteredGroups = existingGroups.filter(function (g) { return g !== "Guest Hospitality"; });
          if (filteredGroups.length !== existingGroups.length) {
            schedSheet.getRange(sr + 1, grpCol + 1).setValue(filteredGroups.join(" | "));
          }
        }

        if (tracksCol !== -1 && (titleStr.indexOf("ansys") !== -1 || fmtStr.indexOf("workshop") !== -1)) {
          var rawTracks = sVals[sr][tracksCol] === null || sVals[sr][tracksCol] === undefined ? "" : String(sVals[sr][tracksCol]);
          if (rawTracks.indexOf("\n- ") === -1) {
            schedSheet.getRange(sr + 1, tracksCol + 1).setValue(ansysBullets);
          }
        }
      }
    }
  }

  Logger.log("setupMissingTabs completed successfully.");
}

function ensureSheetWithHeaders_(ss, name, headers) {
  var sheet = ss.getSheetByName(name);
  if (!sheet) {
    sheet = ss.insertSheet(name);
    sheet.appendRow(headers);
    sheet.setFrozenRows(1);
    var hdrRange = sheet.getRange(1, 1, 1, headers.length);
    hdrRange.setBackground("#0f2942").setFontColor("#ffffff").setFontWeight("bold");
  }
  return sheet;
}

function ensureColumns_(sheet, extraHeaders) {
  var lastCol = sheet.getLastColumn();
  if (lastCol < 1) return;
  var firstRow = sheet.getRange(1, 1, 1, lastCol).getValues()[0];
  var existing = {};
  for (var c = 0; c < firstRow.length; c++) {
    var key = str_(firstRow[c]).toLowerCase();
    if (key) existing[key] = true;
  }
  var nextCol = lastCol + 1;
  for (var i = 0; i < extraHeaders.length; i++) {
    var colName = extraHeaders[i];
    if (!existing[colName.toLowerCase()]) {
      sheet.getRange(1, nextCol).setValue(colName).setBackground("#0f2942").setFontColor("#ffffff").setFontWeight("bold");
      existing[colName.toLowerCase()] = true;
      nextCol += 1;
    }
  }
}

function doGet(e) {
  var payload = buildDirectoryPayload_(false);
  return jsonResponse_(payload);
}

var REGISTRATION_DESK_EMAIL_ = "registrations@m3pm.iitkgp.ac.in";

function doPost(e) {
  var body = {};
  try {
    if (e && e.postData && e.postData.contents) {
      body = JSON.parse(e.postData.contents);
    }
  } catch (err) {
    return jsonResponse_({ ok: false, error: "INVALID_REQUEST_BODY" });
  }

  var action = str_(body.action).toLowerCase();
  if (["web_push_grant", "web_push_feed", "web_push_subscribe", "web_push_unsubscribe", "web_push_prune"].indexOf(action) !== -1) {
    return jsonResponse_(handleWebPush_(action, body));
  }

  if (action === "presence") {
    return jsonResponse_(updatePresence_(body.session_id));
  }

  if (action === "registration_update") {
    return jsonResponse_(updateRegistrationStatus_(body));
  }

  if (action === "forget_ops_session") {
    var token = str_(body.remember_token);
    if (isOpsRememberToken_(token)) {
      PropertiesService.getScriptProperties().deleteProperty(opsRememberKey_(token));
    }
    return jsonResponse_({ ok: true });
  }
  if (action === "broadcast_feed") {
    var includeOps = body.mode === "ops";
    if (includeOps) {
      var authFeed = verifyOpsAuth_(body, true);
      if (!authFeed.ok) return jsonResponse_(authFeed);
    }
    var feedSheet = SpreadsheetApp.getActiveSpreadsheet().getSheetByName("Broadcasts");
    return jsonResponse_({ ok: true, action: action, broadcasts: readBroadcasts_(feedSheet, includeOps) });
  }

  if (action === "broadcast") {
    var authB = verifyOpsAuth_(body, true);
    if (!authB.ok) return jsonResponse_(authB);

    var title = str_(body.title).slice(0, 120);
    var message = str_(body.message).slice(0, 600);
    var rawAudience = str_(body.audience).toLowerCase();
    var audience = rawAudience === "organizers" ? "organizers" : "all";

    if (!title || !message) {
      return jsonResponse_({
        ok: false,
        error: "MISSING_FIELDS",
        message: "Both broadcast title and message are required."
      });
    }

    var created = appendBroadcast_(audience, title, message, authB.email);
    return jsonResponse_({
      ok: true,
      action: "broadcast",
      broadcast: created.record,
      broadcasts: created.broadcasts
    });
  }

  if (action === "remove_broadcast_for_everyone" || action === "deactivate_broadcast") {
    var authD = verifyOpsAuth_(body, true);
    if (!authD.ok) return jsonResponse_(authD);

    var targetId = str_(body.broadcast_id);
    if (!targetId) {
      return jsonResponse_({
        ok: false,
        error: "MISSING_BROADCAST_ID",
        message: "Broadcast ID is required."
      });
    }

    var result = removeBroadcastForEveryone_(targetId, authD.email);
    result.action = action;
    if (result.ok && action === "deactivate_broadcast") {
      var ss = SpreadsheetApp.getActiveSpreadsheet();
      result.broadcasts = readBroadcasts_(ss.getSheetByName("Broadcasts"), true);
    }
    return jsonResponse_(result);
  }

  if (body.mode !== "ops") {
    return jsonResponse_(buildDirectoryPayload_(false));
  }

  var auth = verifyOpsAuth_(body, false);
  if (!auth.ok) return jsonResponse_(auth);

  if (auth.email && !body.silent) {
    logTeamAccess_(auth.email);
  }

  var payload = buildDirectoryPayload_(true);
  payload.ok = true;
  payload.logged_in_email = auth.email;
  if (auth.email) {
    payload.paper_payments = readPrivatePaperPayments_();
    payload.chair_phones = readPrivateChairPhones_();
  }
  payload.can_remove_any_broadcast = isConferenceOrganizer_(auth.email);
  payload.can_edit_registration = auth.email === REGISTRATION_DESK_EMAIL_ && Boolean(registrationDeskPin_());
  if (auth.email && !body.remember_token && isOpsRememberToken_(body.remember_device)) {
    payload.remember_until = saveOpsRememberedSession_(body.remember_device, auth.email);
  }
  return jsonResponse_(payload);
}

function readPrivateChairPhones_() {
  var phones = Object.create(null);
  try {
    var roster = SpreadsheetApp.openById("14X3zTkG9qRpoa8vJ_bKcLGTe0W25JbblcH2ie7h_4G8");
    roster.getSheets().filter(function (tab) {
      return [0, 351716345].indexOf(tab.getSheetId()) !== -1;
    }).forEach(function (tab) {
      tab.getDataRange().getDisplayValues().slice(2).forEach(function (row) {
        var name = String(row[1] || "").toLowerCase()
          .replace(/^(prof(?:essor)?|dr|mr|mrs|ms|miss|shri)\.?\s+/, "").replace(/[^a-z0-9]/g, "");
        var raw = String(row[4] || "").trim();
        if (!name || !/^\+?[\d\s().-]+$/.test(raw)) return;
        var digits = raw.replace(/\D/g, "");
        if (digits.length === 10 && !raw.startsWith("+")) digits = "91" + digits;
        if (!/^\d{10,15}$/.test(digits)) return;
        var phone = "+" + digits;
        phones[name] = !Object.prototype.hasOwnProperty.call(phones, name) || phones[name] === phone ? phone : "";
      });
    });
  } catch (err) {
    console.error("The chair contact roster could not be read.");
    return {};
  }
  return phones;
}

function readPrivatePaperPayments_() {
  var stored = PropertiesService.getScriptProperties().getProperty("M3PM_PRIVATE_PAPER_PAYMENTS");
  if (!stored) return {};
  try {
    var compressed = Utilities.newBlob(Utilities.base64Decode(stored.trim()), "application/gzip");
    var records = JSON.parse(Utilities.ungzip(compressed).getDataAsString("UTF-8"));
    return records && typeof records === "object" && !Array.isArray(records) ? records : {};
  } catch (err) {
    console.error("The private paper payment property could not be read.");
    return {};
  }
}

function updatePresence_(sessionId) {
  if (typeof sessionId !== "string" || !/^[a-f0-9]{32}$/.test(sessionId)) {
    return { ok: false, error: "INVALID_SESSION" };
  }
  var lock = LockService.getScriptLock();
  if (!lock.tryLock(500)) return { ok: false, error: "TRY_AGAIN" };
  try {
    var cache = CacheService.getScriptCache();
    var key = "conference_presence_v1";
    var recent = JSON.parse(cache.get(key) || "{}");
    var now = Date.now();
    Object.keys(recent).forEach(function (id) {
      if (recent[id] <= now - 120000) delete recent[id];
    });
    var count = Object.keys(recent).length;
    if (!recent[sessionId] && count >= 1000) return { ok: true, count: count, at_least: true };
    if (!recent[sessionId]) count++;
    recent[sessionId] = now;
    cache.put(key, JSON.stringify(recent), 120);
    return { ok: true, count: count };
  } finally {
    lock.releaseLock();
  }
}

function registrationDeskPin_() {
  var props = PropertiesService.getScriptProperties();
  var pin = props.getProperty("REGISTRATION_DESK_PIN") || "";
  var shared = props.getProperty("TEAM_LOGIN_PASSWORD") || props.getProperty("VOLUNTEER_OPS_PIN") || "";
  return pin.length >= 10 && pin.length <= 128 && pin.trim() !== shared.trim() ? pin : "";
}

function updateRegistrationStatus_(body) {
  var auth = verifyOpsAuth_(body, true);
  if (!auth.ok) return auth;
  if (auth.email !== REGISTRATION_DESK_EMAIL_) {
    return { ok: false, error: "REGISTRATION_DESK_ONLY", message: "Only the registration desk can change this status." };
  }

  var desired = body.registration_status;
  var expected = body.expected_status;
  var name = str_(body.attendee_name);
  if (!name || ["registered", "unregistered"].indexOf(desired) === -1 ||
      ["registered", "unregistered", "pending"].indexOf(expected) === -1) {
    return { ok: false, error: "INVALID_REGISTRATION_UPDATE", message: "Select an attendee and a valid registration status." };
  }

  var lock = LockService.getScriptLock();
  if (!lock.tryLock(3000)) {
    return { ok: false, error: "TRY_AGAIN", message: "The sheet is busy. Try again shortly." };
  }
  try {
    var pin = registrationDeskPin_();
    if (!pin) return { ok: false, error: "DESK_PIN_NOT_CONFIGURED", message: "The registration desk PIN is not configured." };
    var cache = CacheService.getScriptCache();
    var attemptKey = "registration-desk-pin-attempts";
    var attempts = Number(cache.get(attemptKey) || 0);
    if (attempts >= 8) {
      return { ok: false, error: "DESK_PIN_THROTTLED", message: "Too many attempts. Wait two minutes before trying again." };
    }
    var supplied = typeof body.desk_pin === "string" && body.desk_pin.length <= 128 ? body.desk_pin : "";
    var digest = Utilities.DigestAlgorithm.SHA_256;
    var suppliedHash = Utilities.computeDigest(digest, supplied, Utilities.Charset.UTF_8);
    var pinHash = Utilities.computeDigest(digest, pin, Utilities.Charset.UTF_8);
    var difference = 0;
    for (var i = 0; i < pinHash.length; i++) difference |= suppliedHash[i] ^ pinHash[i];
    if (difference) {
      cache.put(attemptKey, String(attempts + 1), 120);
      return { ok: false, error: "INVALID_DESK_PIN", message: "Incorrect registration desk PIN." };
    }
    cache.remove(attemptKey);

    var sheet = getAttendeesSheet_(SpreadsheetApp.getActiveSpreadsheet());
    var rows = sheet ? sheet.getDataRange().getValues() : [];
    var headers = rows.length ? rows[0].map(str_) : [];
    var nameColumn = headers.indexOf("name");
    var statusColumn = headers.indexOf("registration_status");
    if (nameColumn === -1 || statusColumn === -1) {
      return { ok: false, error: "MISSING_REGISTRATION_COLUMNS", message: "The attendee sheet needs name and registration_status columns." };
    }

    var matches = [];
    for (var row = 1; row < rows.length; row++) {
      if (canonicalName_(rows[row][nameColumn]) === canonicalName_(name)) matches.push(row);
    }
    if (matches.length !== 1 || str_(rows[matches[0]][nameColumn]) !== name) {
      return { ok: false, error: "ATTENDEE_NOT_UNIQUE", message: "The attendee could not be uniquely matched in the master sheet. Sync and check the row." };
    }
    var target = matches[0];
    var current = readRegStatus_({ registration_status: rows[target][statusColumn] }) || "pending";
    if (current === desired) return { ok: true, registration_status: current };
    if (current !== expected) {
      return { ok: false, error: "REGISTRATION_STATUS_CHANGED", message: "The status changed in the master sheet. Sync and try again." };
    }
    sheet.getRange(target + 1, statusColumn + 1).setValue(desired === "registered" ? "Registered" : "Unregistered");
    SpreadsheetApp.flush();
    return { ok: true, registration_status: desired };
  } finally {
    lock.releaseLock();
  }
}

function handleWebPush_(action, body) {
  var secret = PropertiesService.getScriptProperties().getProperty("WEB_PUSH_SHARED_SECRET");
  if (!secret || secret.length < 32) return { ok: false, error: "WEB_PUSH_NOT_CONFIGURED" };

  if (action === "web_push_subscribe" || action === "web_push_unsubscribe") {
    return updateWebPushDevice_(action, body, secret);
  }
  if (action === "web_push_feed" || action === "web_push_prune") {
    if (!sameWebPushSecret_(body.secret, secret)) return { ok: false, error: "UNAUTHORIZED" };
    if (action === "web_push_prune") return pruneWebPushDevices_(body);
    var sheet = SpreadsheetApp.getActiveSpreadsheet();
    var schedule = readObjects_(sheet.getSheetByName("Schedule")).map(function (slot) {
      return {
        slot_id: str_(slot.slot_id),
        day_key: str_(slot.day_key),
        start_time: str_(slot.start_time),
        end_time: str_(slot.end_time),
        format: str_(slot.format),
        session_title: str_(slot.session_title),
        venue_full: str_(slot.venue_full),
        paper_ids: splitComma_(slot.paper_ids)
      };
    });
    var broadcasts = readBroadcasts_(sheet.getSheetByName("Broadcasts"), true).map(function (item) {
      if (item.audience === "organizers") {
        delete item.title;
        delete item.message;
      }
      delete item.sender_email;
      return item;
    });
    var properties = PropertiesService.getScriptProperties();
    var revision = properties.getProperty("WEB_PUSH_DEVICE_REVISION") || "0";
    var response = { ok: true, mode: "web_push", schedule: schedule, broadcasts: broadcasts, revision: revision };
    if (body.device_revision !== revision) {
      var records = properties.getProperties();
      response.devices = Object.keys(records).filter(function (key) {
        return key.indexOf("WEB_PUSH_DEVICE_") === 0 && key !== "WEB_PUSH_DEVICE_REVISION";
      }).map(function (key) {
        return JSON.parse(records[key]);
      });
    }
    return response;
  }

  var auth = verifyOpsAuth_(body, true);
  if (!auth.ok || !isAuthorizedEmail_(auth.email)) return { ok: false, error: "UNAUTHORIZED" };
  var token = str_(body.device_token);
  if (!/^[a-f0-9]{64}$/.test(token)) return { ok: false, error: "INVALID_DEVICE" };
  var expires = Math.min(auth.expires || Infinity, Date.now() + 24 * 60 * 60 * 1000 - 60000);
  return { ok: true, expires: expires, signature: signWebPushGrant_(token, expires, secret) };
}

function webPushHex_(bytes) {
  return bytes.map(function (value) {
    return ("0" + ((value + 256) % 256).toString(16)).slice(-2);
  }).join("");
}

function webPushHash_(text) {
  return webPushHex_(Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, text, Utilities.Charset.UTF_8));
}

function signWebPushGrant_(token, expires, secret) {
  return webPushHex_(Utilities.computeHmacSha256Signature(token + ":" + expires, secret, Utilities.Charset.UTF_8));
}

function updateWebPushDevice_(action, body, secret) {
  var token = str_(body.token);
  if (!/^[a-f0-9]{64}$/.test(token)) return { ok: false, error: "INVALID_DEVICE" };
  var tokenHash = webPushHash_(token);
  var properties = PropertiesService.getScriptProperties();
  var lock = LockService.getScriptLock();
  if (!lock.tryLock(3000)) return { ok: false, error: "TRY_AGAIN" };

  try {
    if (action === "web_push_unsubscribe") {
      var stored = properties.getProperties();
      Object.keys(stored).filter(function (key) {
        return key.indexOf("WEB_PUSH_DEVICE_") === 0 && key !== "WEB_PUSH_DEVICE_REVISION";
      }).forEach(function (key) {
        if (JSON.parse(stored[key]).token_hash === tokenHash) properties.deleteProperty(key);
      });
      properties.setProperty("WEB_PUSH_DEVICE_REVISION", Utilities.getUuid());
      return { ok: true };
    }

    var subscription = body.subscription || {};
    var endpoint = typeof subscription.endpoint === "string" ? subscription.endpoint : "";
    var hostPattern = /^https:\/\/(?:fcm\.googleapis\.com|updates\.push\.services\.mozilla\.com|(?:[a-z0-9-]+\.)+push\.apple\.com|(?:[a-z0-9-]+\.)+notify\.windows\.com)\/[a-zA-Z0-9_!$&'()*+,;=:@/?%.~-]+$/;
    var keys = subscription.keys || {};
    if (endpoint.length > 2048 || !hostPattern.test(endpoint) ||
        typeof keys.p256dh !== "string" || !/^[A-Za-z0-9_-]{87}$/.test(keys.p256dh) ||
        typeof keys.auth !== "string" || !/^[A-Za-z0-9_-]{22}$/.test(keys.auth) ||
        !Array.isArray(body.selectedSlots) || body.selectedSlots.length > 100 ||
        body.selectedSlots.some(function (id) { return typeof id !== "string" || !id.length || id.length > 180; })) {
      return { ok: false, error: "INVALID_SUBSCRIPTION" };
    }

    var deviceKey = "WEB_PUSH_DEVICE_" + webPushHash_(endpoint);
    var existing = properties.getProperty(deviceKey);
    var previous = existing ? JSON.parse(existing) : null;
    if (previous && previous.token_hash !== tokenHash) return { ok: false, error: "SUBSCRIPTION_IN_USE" };

    var now = Date.now();
    var grant = body.grant || {};
    var expires = grant.expires;
    var authorized = Number.isSafeInteger(expires) && expires > now && expires <= now + 24 * 60 * 60 * 1000 &&
      sameWebPushSecret_(grant.signature, signWebPushGrant_(token, expires, secret));
    var row = {
      token_hash: tokenHash,
      endpoint: endpoint,
      subscription: { endpoint: endpoint, keys: { p256dh: keys.p256dh, auth: keys.auth } },
      prefs: { allSessions: body.allSessions === true, selectedSlots: Array.from(new Set(body.selectedSlots)) },
      created_at: previous ? previous.created_at : now,
      organizer_until: authorized ? expires : 0
    };
    var serialized = JSON.stringify(row);
    if (Utilities.newBlob(serialized).getBytes().length > 8500) return { ok: false, error: "SELECTION_TOO_LARGE" };
    if (serialized !== existing) {
      var changes = {};
      changes[deviceKey] = serialized;
      changes.WEB_PUSH_DEVICE_REVISION = Utilities.getUuid();
      properties.setProperties(changes);
    }
    return { ok: true, organizerUntil: row.organizer_until };
  } finally {
    lock.releaseLock();
  }
}

function pruneWebPushDevices_(body) {
  var devices = Array.isArray(body.devices) ? body.devices.slice(0, 100) : [];
  var properties = PropertiesService.getScriptProperties();
  var lock = LockService.getScriptLock();
  if (!lock.tryLock(3000)) return { ok: false, error: "TRY_AGAIN" };
  try {
    var changed = false;
    devices.forEach(function (device) {
      if (typeof device.endpoint !== "string" || !/^[a-f0-9]{64}$/.test(device.token_hash)) return;
      var key = "WEB_PUSH_DEVICE_" + webPushHash_(device.endpoint);
      var stored = properties.getProperty(key);
      if (stored && JSON.parse(stored).token_hash === device.token_hash) {
        properties.deleteProperty(key);
        changed = true;
      }
    });
    if (changed) properties.setProperty("WEB_PUSH_DEVICE_REVISION", Utilities.getUuid());
    return { ok: true };
  } finally {
    lock.releaseLock();
  }
}

function sameWebPushSecret_(candidate, expected) {
  if (typeof candidate !== "string" || candidate.length !== expected.length) return false;
  var mismatch = 0;
  for (var i = 0; i < expected.length; i++) {
    mismatch |= candidate.charCodeAt(i) ^ expected.charCodeAt(i);
  }
  return mismatch === 0;
}

var OPS_REMEMBER_PREFIX_ = "M3PM_OPS_DEVICE_";
var OPS_REMEMBER_MS_ = 7 * 24 * 60 * 60 * 1000;

function isOpsRememberToken_(value) {
  return typeof value === "string" && /^[0-9a-f]{64}$/.test(value);
}

function opsRememberKey_(token) {
  return OPS_REMEMBER_PREFIX_ + Utilities.base64EncodeWebSafe(
    Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, token, Utilities.Charset.UTF_8)
  );
}

function opsRememberProof_(token, password) {
  return Utilities.base64EncodeWebSafe(
    Utilities.computeHmacSha256Signature("m3pm-remember:" + token, password, Utilities.Charset.UTF_8)
  );
}

function saveOpsRememberedSession_(token, email) {
  var props = PropertiesService.getScriptProperties();
  var password = props.getProperty("TEAM_LOGIN_PASSWORD") || props.getProperty("VOLUNTEER_OPS_PIN");
  if (!password) return 0;
  var now = Date.now();
  var expires = now + OPS_REMEMBER_MS_;
  var lock = LockService.getScriptLock();
  try {
    if (!lock.tryLock(3000)) return 0;
    var records = props.getProperties();
    var devices = [];
    Object.keys(records).forEach(function (key) {
      if (key.indexOf(OPS_REMEMBER_PREFIX_) !== 0) return;
      var record = JSON.parse(records[key]);
      if (record.expires <= now) props.deleteProperty(key);
      else if (record.email === email) devices.push({ key: key, expires: record.expires });
    });
    devices.sort(function (a, b) { return a.expires - b.expires; });
    devices.slice(0, Math.max(0, devices.length - 4)).forEach(function (device) {
      props.deleteProperty(device.key);
    });
    props.setProperty(opsRememberKey_(token), JSON.stringify({
      email: email, expires: expires, proof: opsRememberProof_(token, String(password).trim())
    }));
    return expires;
  } catch (_) {
    return 0;
  } finally {
    if (lock.hasLock()) lock.releaseLock();
  }
}

function verifyRememberedOps_(token, password, props) {
  var rejected = { ok: false, error: "INVALID_REMEMBERED_SESSION", message: "Your saved sign-in expired. Please sign in again." };
  if (!isOpsRememberToken_(token)) return rejected;
  var key = opsRememberKey_(token);
  var stored = props.getProperty(key);
  if (!stored) return rejected;
  var session = JSON.parse(stored);
  if (session.expires <= Date.now() || session.proof !== opsRememberProof_(token, String(password).trim())) {
    props.deleteProperty(key);
    return rejected;
  }
  var strict = String(props.getProperty("STRICT_EMAIL_ALLOWLIST") || "").toLowerCase() === "true";
  if (strict && !isAuthorizedEmail_(session.email)) {
    props.deleteProperty(key);
    return rejected;
  }
  return { ok: true, email: session.email, expires: session.expires };
}

function verifyOpsAuth_(body, requireEmail) {
  var props = PropertiesService.getScriptProperties();
  var expectedPin = props.getProperty("TEAM_LOGIN_PASSWORD") || props.getProperty("VOLUNTEER_OPS_PIN");
  if (!expectedPin || expectedPin === "CHANGE_ME_PIN") {
    return {
      ok: false,
      error: "OPS_PIN_NOT_CONFIGURED",
      message: "Set VOLUNTEER_OPS_PIN or TEAM_LOGIN_PASSWORD in Apps Script Project Settings before signing in."
    };
  }

  if (body.remember_token) return verifyRememberedOps_(body.remember_token, expectedPin, props);

  var providedEmail = str_(body.email).toLowerCase();
  if (requireEmail && !providedEmail) {
    return {
      ok: false,
      error: "MISSING_EMAIL",
      message: "Please sign in with your organizer or volunteer email address first."
    };
  }
  if (providedEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(providedEmail)) {
    return {
      ok: false,
      error: "INVALID_EMAIL",
      message: "Please enter a valid organizer or volunteer email address."
    };
  }

  var providedPin = String(body.pin || body.password || "").trim();
  if (!providedPin || providedPin !== String(expectedPin).trim()) {
    return {
      ok: false,
      error: "INVALID_PIN",
      message: "Incorrect password. Please check the common team password."
    };
  }

  var strictAllowlist = String(props.getProperty("STRICT_EMAIL_ALLOWLIST") || "").toLowerCase() === "true";
  if (strictAllowlist) {
    if (!providedEmail || !isAuthorizedEmail_(providedEmail)) {
      return {
        ok: false,
        error: "EMAIL_NOT_AUTHORIZED",
        message: "This email is not on the authorized organizer or volunteer list."
      };
    }
  }

  return { ok: true, email: providedEmail };
}

function getOrCreateBroadcastsSheet_(ss) {
  var sheet = ss.getSheetByName("Broadcasts");
  if (!sheet) {
    sheet = ss.insertSheet("Broadcasts");
    sheet.appendRow(["broadcast_id", "timestamp_utc", "audience", "title", "message", "sender_email", "active"]);
    sheet.setFrozenRows(1);
  }
  return sheet;
}

function appendBroadcast_(audience, title, message, senderEmail) {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var sheet = getOrCreateBroadcastsSheet_(ss);
  var nowIso = new Date().toISOString();
  var id = "B-" + new Date().getTime();
  sheet.appendRow([id, nowIso, audience, title, message, senderEmail, "yes"]);
  return {
    record: {
      broadcast_id: id,
      timestamp_utc: nowIso,
      audience: audience,
      title: title,
      message: message,
      sender_email: senderEmail,
      active: "yes"
    },
    broadcasts: readBroadcasts_(sheet, true)
  };
}

function removeBroadcastForEveryone_(broadcastId, email) {
  var isOrganizer = isConferenceOrganizer_(email);
  var lock = LockService.getScriptLock();
  if (!lock.tryLock(3000)) {
    return { ok: false, error: "BROADCAST_BUSY", message: "Announcements are being updated. Please try again." };
  }
  try {
    var sheet = SpreadsheetApp.getActiveSpreadsheet().getSheetByName("Broadcasts");
    var rows = readObjects_(sheet, true);
    var index = rows.findIndex(function (row, i) { return broadcastId_(row, i) === broadcastId; });
    if (index === -1) {
      return { ok: false, error: "BROADCAST_NOT_FOUND", message: "This announcement could not be found." };
    }

    var row = rows[index];
    if (!isOrganizer && (!email || cleanEmail_(row.sender_email).toLowerCase() !== email)) {
      return {
        ok: false,
        error: "BROADCAST_REMOVAL_FORBIDDEN",
        message: "Only the sender or a conference organizer can remove this announcement for everyone."
      };
    }

    var headers = sheet.getRange(1, 1, 1, sheet.getLastColumn()).getValues()[0].map(str_);
    var activeColumn = headers.lastIndexOf("active") + 1;
    if (!activeColumn) {
      return { ok: false, error: "MISSING_BROADCAST_STATUS", message: "The Broadcasts sheet is missing its active column." };
    }
    if (str_(row.active).toLowerCase() !== "no") {
      sheet.getRange(row.sheetRow, activeColumn).setValue("no");
      SpreadsheetApp.flush();
    }
    return { ok: true };
  } finally {
    lock.releaseLock();
  }
}

function broadcastId_(row, index) {
  return str_(row.broadcast_id) || ("B-ROW-" + (index + 2));
}

function hasOrganizerCategory_(primary, categories) {
  return [primary].concat(categories).some(function (category) {
    return ["Chief Patron", "Convener", "Co-Convener", "Secretary", "Treasurer"].indexOf(category) !== -1;
  });
}

function isConferenceOrganizer_(email) {
  if (!email) return false;
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  return readObjects_(ss.getSheetByName("People")).some(function (person) {
    return cleanEmail_(person.email).toLowerCase() === email &&
      hasOrganizerCategory_(str_(person.primary_category), splitPipe_(person.all_categories));
  });
}

function readBroadcasts_(sheet, includeOps) {
  var rows = readObjects_(sheet);
  var out = [];
  for (var i = 0; i < rows.length; i++) {
    var row = rows[i];
    var activeRaw = str_(row.active).toLowerCase();
    var isActive = !activeRaw || ["yes", "true", "1", "active"].indexOf(activeRaw) !== -1;
    if (!isActive) continue;

    var audRaw = str_(row.audience).toLowerCase();
    var audience = (audRaw === "organizers" || audRaw === "team" || audRaw === "internal") ? "organizers" : "all";
    if (!includeOps && audience === "organizers") continue;

    var title = str_(row.title);
    var message = str_(row.message);
    if (!title && !message) continue;

    var ts = str_(row.timestamp_utc);
    var id = broadcastId_(row, i);
    var item = {
      broadcast_id: id,
      timestamp_utc: ts,
      audience: audience,
      title: title,
      message: message
    };
    if (includeOps) {
      item.sender_email = cleanEmail_(row.sender_email);
    }
    out.push(item);
  }

  out.sort(function (a, b) {
    return String(b.timestamp_utc || "").localeCompare(String(a.timestamp_utc || ""));
  });
  return out.slice(0, 25);
}

function isAuthorizedEmail_(email) {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var people = readObjects_(ss.getSheetByName("People"));
  var i;
  for (i = 0; i < people.length; i++) {
    if (cleanEmail_(people[i].email).toLowerCase() === email) return true;
  }
  var mirrorRows = readMirrorRows_(ss.getSheetByName("Volunteer_Live_Mirror"));
  for (i = 0; i < mirrorRows.length; i++) {
    if (cleanEmail_(mirrorRows[i][6]).toLowerCase() === email) return true;
  }
  var config = readConfigMap_(ss.getSheetByName("Config"));
  if (config.authorized_emails) {
    var list = splitComma_(config.authorized_emails.toLowerCase());
    if (list.indexOf(email) !== -1) return true;
  }
  return false;
}

function logTeamAccess_(email) {
  try {
    var ss = SpreadsheetApp.getActiveSpreadsheet();
    var sheet = ss.getSheetByName("Access_Log");
    if (!sheet) {
      sheet = ss.insertSheet("Access_Log");
      sheet.appendRow(["timestamp_utc", "email"]);
    }
    sheet.appendRow([new Date().toISOString(), email]);
  } catch (err) {}
}

function jsonResponse_(obj) {
  return ContentService
    .createTextOutput(JSON.stringify(obj))
    .setMimeType(ContentService.MimeType.JSON);
}

function getAttendeesSheet_(ss) {
  return ss.getSheetByName("Attendees") || ss.getSheetByName("Participants");
}

function buildDirectoryPayload_(includeOps) {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var config = readConfigMap_(ss.getSheetByName("Config"));
  var people = readObjects_(ss.getSheetByName("People"));
  var participantRows = readObjects_(getAttendeesSheet_(ss));
  var schedule = readObjects_(ss.getSheetByName("Schedule"));
  var groups = readObjects_(ss.getSheetByName("Volunteer_Groups"));
  var venues = readObjects_(ss.getSheetByName("Venues_Info"));
  var broadcasts = readBroadcasts_(ss.getSheetByName("Broadcasts"), includeOps);

  // Live-merge Volunteer_Live_Mirror (populated by =IMPORTRANGE) if active
  var mirrorRows = readMirrorRows_(ss.getSheetByName("Volunteer_Live_Mirror"));
  if (mirrorRows.length > 0) {
    var merged = mergeLiveVolunteers_(people, groups, mirrorRows);
    people = merged.people;
    groups = merged.groups;
  }

  if (includeOps && participantRows.length > 0) {
    people = mergeParticipants_(people, participantRows);
  }

  var cleanPeople = people.flatMap(function (p) {
    var categories = splitPipe_(p.all_categories);
    var roles = splitPipe_(p.roles);
    var personGroups = splitPipe_(p.groups);
    var primary = str_(p.primary_category);
    if (!includeOps) {
      var publicCategories = categories.filter(function (category) { return !isAttendeeCategory_(category); });
      if (!publicCategories.length && (categories.some(isAttendeeCategory_) || isAttendeeCategory_(primary))) return [];
      categories = publicCategories;
      if (isAttendeeCategory_(primary)) primary = categories[0] || "";
      roles = roles.filter(function (role) { return !/^(attendee|participant)(?:$|\s+\()/i.test(role); });
    }
    if (!includeOps && (categories.indexOf("Volunteer") !== -1 || categories.indexOf("Volunteer Leadership") !== -1)) {
      roles = roles.filter(function (role) {
        return !personGroups.some(function (group) {
          return role === group || role.indexOf(group + " (") === 0;
        });
      });
    }
    var item = {
      person_id: str_(p.person_id),
      name: str_(p.name),
      primary_category: primary,
      all_categories: categories,
      roles: roles,
      groups: personGroups,
      department_or_affiliation: str_(p.department_or_affiliation),
      institute: str_(p.institute),
      photo_url: str_(p.photo_url),
      linkedin_url: str_(p.linkedin_url),
      scholar_url: str_(p.scholar_url),
      paper_id: str_(p.paper_id),
      public_notes: str_(p.public_notes)
    };
    if (includeOps) {
      item.registration_status = p.registration_name ? str_(p.registration_status) : readRegStatus_(p);
      if (p.registration_name) item.registration_name = p.registration_name;
      item.responsibilities = splitLinesOrPipe_(p.responsibilities);
      item.phone = cleanPhone_(p.phone);
      item.whatsapp = str_(p.whatsapp) || (item.phone.length === 10 ? "91" + item.phone : item.phone);
      item.email = cleanEmail_(p.email);
      item.roll_id = str_(p.roll_id);
      item.ops_notes = str_(p.ops_notes);
    }
    if (!includeOps) {
      var email = cleanEmail_(p.email);
      var volunteer = categories.indexOf("Volunteer") !== -1 || categories.indexOf("Volunteer Leadership") !== -1;
      var organizer = hasOrganizerCategory_(primary, categories);
      if (isDirectoryEmail_(email) && (volunteer || (organizer && /@(?:[a-z0-9-]+\.)*iitkgp\.ac\.in$/i.test(email)))) {
        item.public_email = email;
      }
    }
    return [item];
  });

  if (!includeOps) {
    participantRows.forEach(function (row, index) {
      var name = str_(row.name);
      if (!name) return;
      var email = cleanEmail_(row.email);
      cleanPeople.push({
        person_id: "attendee-" + (index + 1),
        name: name,
        primary_category: "Attendee",
        all_categories: ["Attendee"],
        linkedin_url: str_(row.linkedin_url),
        public_email: isDirectoryEmail_(email) ? email : ""
      });
    });
  }

  var cleanSchedule = schedule.map(function (s) {
    var item = {
      slot_id: str_(s.slot_id),
      day_key: str_(s.day_key),
      day_label: str_(s.day_label),
      date: str_(s.date),
      start_time: str_(s.start_time),
      end_time: str_(s.end_time),
      format: str_(s.format),
      session_title: str_(s.session_title),
      tracks_summary: str_(s.tracks_summary),
      paper_ids: splitComma_(s.paper_ids),
      venue_code: str_(s.venue_code),
      venue_full: str_(s.venue_full),
      linked_speakers: splitPipe_(s.linked_speakers),
      linked_volunteer_groups: splitPipe_(s.linked_volunteer_groups),
      public_notes: str_(s.public_notes)
    };
    if (includeOps) {
      item.ops_notes = str_(s.ops_notes);
    }
    return item;
  });

  var cleanGroups = groups.map(function (g) {
    var item = {
      group_id: str_(g.group_id),
      group_name: str_(g.group_name),
      zone_or_venue: str_(g.zone_or_venue),
      main_volunteers: splitPipe_(g.main_volunteers),
      co_volunteers: splitPipe_(g.co_volunteers),
      filled_count: Number(g.filled_count || 0),
      reporting_time: str_(g.reporting_time)
    };
    if (includeOps) {
      item.responsibilities = str_(g.responsibilities);
      item.open_slots = Number(g.open_slots || 0);
      item.ops_notes = str_(g.ops_notes);
    }
    return item;
  });

  var cleanVenues = venues.map(function (v) {
    return {
      item_id: str_(v.item_id),
      category: str_(v.category),
      title: str_(v.title),
      location_or_code: str_(v.location_or_code),
      coordinates: str_(v.coordinates),
      map_url: str_(v.map_url),
      details: str_(v.details),
      official_contact: str_(v.official_contact),
      linked_volunteer_groups: splitPipe_(v.linked_volunteer_groups)
    };
  });

  var payload = {
    ok: true,
    mode: includeOps ? "ops" : "public",
    generated_at: new Date().toISOString(),
    conference: {
      name: config.conference_name || "M3PM 2026",
      full_title: "Platinum Jubilee International Conference on Multiphysics, Multifunctional and Multiscale Phenomena in Mechanics",
      dates: config.dates || "17-20 December 2026",
      venue: config.venue || "IIT Kharagpur, West Bengal - 721302",
      official_phone: config.official_phone || "03222-282918",
      official_email: config.official_email || "orgsecymech@mech.iitkgp.ac.in",
      website: config.website || "https://mmmpm2026.in"
    },
    people: cleanPeople,
    schedule: cleanSchedule,
    volunteer_groups: cleanGroups,
    venues_info: cleanVenues,
    broadcasts: broadcasts
  };
  if (includeOps) {
    payload.roles_responsibilities = readRolesResponsibilities_(ss.getSheetByName("Roles_Responsibilities"));
    payload.programme_operations = readObjects_(ss.getSheetByName("Programme_Operations")).map(function (row) {
      return {
        section: str_(row.section),
        subject: str_(row.subject),
        assignment: str_(row.assignment),
        status: str_(row.status),
        details: str_(row.details)
      };
    }).filter(function (row) { return row.section && row.subject; });
  }
  return payload;
}

function readConfigMap_(sheet) {
  var out = {};
  if (!sheet) return out;
  var vals = sheet.getDataRange().getValues();
  for (var i = 1; i < vals.length; i++) {
    var k = str_(vals[i][0]);
    if (k) out[k] = str_(vals[i][1]);
  }
  return out;
}

function readObjects_(sheet, includeSheetRow) {
  if (!sheet) return [];
  var vals = sheet.getDataRange().getValues();
  if (vals.length < 2) return [];
  var headers = vals[0].map(function (h) { return str_(h); });
  var rows = [];
  for (var r = 1; r < vals.length; r++) {
    var row = vals[r];
    var empty = true;
    var obj = {};
    for (var c = 0; c < headers.length; c++) {
      if (!headers[c]) continue;
      obj[headers[c]] = row[c];
      if (str_(row[c]) !== "") empty = false;
    }
    if (!empty) {
      if (includeSheetRow) obj.sheetRow = r + 1;
      rows.push(obj);
    }
  }
  return rows;
}

function readMirrorRows_(sheet) {
  if (!sheet) return [];
  var vals = sheet.getDataRange().getValues();
  var headerIdx = -1;
  for (var i = 0; i < vals.length; i++) {
    if (str_(vals[i][0]).toLowerCase().indexOf("task / committee") === 0) {
      headerIdx = i;
      break;
    }
  }
  if (headerIdx === -1) return [];
  return vals.slice(headerIdx + 1);
}

function mergeLiveVolunteers_(basePeople, baseGroups, mirrorRows) {
  var peopleByKey = {};
  var orderedKeys = [];
  var i;

  for (i = 0; i < basePeople.length; i++) {
    var p = basePeople[i];
    var key = canonicalName_(p.name);
    if (!key) continue;
    peopleByKey[key] = {
      person_id: str_(p.person_id),
      name: str_(p.name),
      primary_category: str_(p.primary_category),
      all_categories: splitPipe_(p.all_categories),
      roles: splitPipe_(p.roles),
      groups: splitPipe_(p.groups),
      department_or_affiliation: str_(p.department_or_affiliation),
      institute: str_(p.institute),
      phone: cleanPhone_(p.phone),
      whatsapp: str_(p.whatsapp),
      email: cleanEmail_(p.email),
      roll_id: str_(p.roll_id),
      photo_url: str_(p.photo_url),
      linkedin_url: str_(p.linkedin_url),
      scholar_url: str_(p.scholar_url),
      paper_id: str_(p.paper_id),
      registration_status: readRegStatus_(p),
      responsibilities: rawStr_(p.responsibilities),
      public_notes: str_(p.public_notes),
      ops_notes: str_(p.ops_notes)
    };
    orderedKeys.push(key);
  }

  var groupMetaByName = {};
  for (i = 0; i < baseGroups.length; i++) {
    groupMetaByName[str_(baseGroups[i].group_name)] = baseGroups[i];
  }

  var liveGroups = {};
  var liveGroupOrder = [];
  var leadershipTasks = {
    "Volunteer Head": true,
    "Volunteer Co-Head 1": true,
    "Volunteer Co-Head 2": true,
    "Volunteer Tech Support": true,
    "Head of Technical Sessions": true
  };

  for (i = 0; i < mirrorRows.length; i++) {
    var r = mirrorRows[i];
    var task = str_(r[0]);
    if (!task) continue;
    var role = str_(r[1]) || task;
    var nameCell = str_(r[2]);
    var rollId = str_(r[3]);
    var dept = normalizeDept_(str_(r[4]));
    var phone = cleanPhone_(r[5]);
    var email = cleanEmail_(r[6]);
    var photoRaw = str_(r[7]);
    if (photoRaw.toLowerCase().indexOf("http") !== 0) photoRaw = "";

    if (!liveGroups[task]) {
      var existingMeta = groupMetaByName[task] || {};
      liveGroups[task] = {
        group_id: str_(existingMeta.group_id) || ("VG-" + task.toLowerCase().replace(/[^a-z0-9]+/g, "-").slice(0, 40)),
        group_name: task,
        zone_or_venue: str_(existingMeta.zone_or_venue) || "Conference Venue",
        main_volunteers: [],
        co_volunteers: [],
        filled_count: 0,
        open_slots: 0,
        reporting_time: str_(existingMeta.reporting_time) || "08:30 AM (Daily Briefing)",
        responsibilities: str_(existingMeta.responsibilities) || ("Volunteer operations for " + task + "."),
        ops_notes: ""
      };
      liveGroupOrder.push(task);
    }

    var grp = liveGroups[task];
    if (!nameCell) {
      grp.open_slots += 1;
      continue;
    }

    var names = nameCell.split("+").map(str_).filter(Boolean);
    var cat = leadershipTasks[task] ? "Volunteer Leadership" : "Volunteer";

    for (var j = 0; j < names.length; j++) {
      var nm = names[j];
      var k = canonicalName_(nm);
      if (peopleByKey[k]) {
        var existingRec = peopleByKey[k];
        var phoneConflict = Boolean(names.length === 1 && phone && existingRec.phone && phone !== existingRec.phone);
        var rollConflict = Boolean(names.length === 1 && rollId && existingRec.roll_id && rollId.toLowerCase() !== existingRec.roll_id.toLowerCase());
        if (phoneConflict || rollConflict) {
          k = k + "::" + (rollId || phone);
        }
      }
      if (!peopleByKey[k]) {
        orderedKeys.push(k);
        peopleByKey[k] = {
          person_id: "P" + String(orderedKeys.length).padStart(3, "0"),
          name: nm,
          primary_category: cat,
          all_categories: [cat],
          roles: [],
          groups: [],
          department_or_affiliation: dept,
          institute: "IIT Kharagpur",
          phone: names.length === 1 ? phone : "",
          whatsapp: "",
          email: names.length === 1 ? email : "",
          roll_id: names.length === 1 ? rollId : "",
          photo_url: names.length === 1 ? photoRaw : "",
          linkedin_url: "",
          scholar_url: "",
          paper_id: "",
          registration_status: "",
          responsibilities: "",
          public_notes: "",
          ops_notes: ""
        };
      }
      var rec = peopleByKey[k];
      if (rec.all_categories.indexOf(cat) === -1) rec.all_categories.push(cat);
      var fullRole = role !== task ? (task + " (" + role + ")") : task;
      if (rec.roles.indexOf(fullRole) === -1) rec.roles.push(fullRole);
      if (rec.groups.indexOf(task) === -1) rec.groups.push(task);
      if (dept && !rec.department_or_affiliation) rec.department_or_affiliation = dept;
      if (names.length === 1) {
        if (phone && !rec.phone) rec.phone = phone;
        if (email && !rec.email) rec.email = email;
        if (rollId && !rec.roll_id) rec.roll_id = rollId;
        if (photoRaw && !rec.photo_url) rec.photo_url = photoRaw;
      }
      if (rec.phone && !rec.whatsapp) {
        rec.whatsapp = rec.phone.length === 10 ? ("91" + rec.phone) : rec.phone;
      }

      grp.filled_count += 1;
      if (role.toLowerCase().indexOf("co-volunteer") !== -1) {
        if (grp.co_volunteers.indexOf(rec.name) === -1) grp.co_volunteers.push(rec.name);
      } else {
        if (grp.main_volunteers.indexOf(rec.name) === -1) grp.main_volunteers.push(rec.name);
      }
    }
  }

  var mergedPeople = orderedKeys.map(function (k) {
    var rec = peopleByKey[k];
    return {
      person_id: rec.person_id,
      name: rec.name,
      primary_category: rec.primary_category || rec.all_categories[0] || "Volunteer",
      all_categories: rec.all_categories.join(" | "),
      roles: rec.roles.join(" | "),
      groups: rec.groups.join(" | "),
      department_or_affiliation: rec.department_or_affiliation,
      institute: rec.institute,
      phone: rec.phone,
      whatsapp: rec.whatsapp,
      email: rec.email,
      roll_id: rec.roll_id,
      photo_url: rec.photo_url,
      linkedin_url: rec.linkedin_url,
      scholar_url: rec.scholar_url,
      paper_id: rec.paper_id,
      registration_status: rec.registration_status,
      responsibilities: rec.responsibilities,
      public_notes: rec.public_notes,
      ops_notes: rec.ops_notes
    };
  });

  var mergedGroups = liveGroupOrder.map(function (gn) {
    var g = liveGroups[gn];
    if (g.open_slots > 0) {
      g.ops_notes = g.open_slots + " open co-volunteer/main slot(s) pending assignment.";
    }
    return {
      group_id: g.group_id,
      group_name: g.group_name,
      zone_or_venue: g.zone_or_venue,
      main_volunteers: g.main_volunteers.join(" | "),
      co_volunteers: g.co_volunteers.join(" | "),
      filled_count: g.filled_count,
      open_slots: g.open_slots,
      reporting_time: g.reporting_time,
      responsibilities: g.responsibilities,
      ops_notes: g.ops_notes
    };
  });

  return { people: mergedPeople, groups: mergedGroups };
}

function isAttendeeCategory_(category) {
  return /^(attendee|participant)$/i.test(category);
}

function mergeParticipants_(basePeople, participantRows) {
  var peopleByKey = {};
  var orderedKeys = [];
  var i;

  for (i = 0; i < basePeople.length; i++) {
    var p = basePeople[i];
    var k = canonicalName_(p.name);
    if (!k) continue;
    peopleByKey[k] = {
      person_id: str_(p.person_id),
      name: str_(p.name),
      primary_category: str_(p.primary_category),
      all_categories: splitPipe_(p.all_categories),
      roles: splitPipe_(p.roles),
      groups: splitPipe_(p.groups),
      department_or_affiliation: str_(p.department_or_affiliation),
      institute: str_(p.institute),
      phone: cleanPhone_(p.phone),
      whatsapp: str_(p.whatsapp),
      email: cleanEmail_(p.email),
      roll_id: str_(p.roll_id),
      photo_url: str_(p.photo_url),
      linkedin_url: str_(p.linkedin_url),
      scholar_url: str_(p.scholar_url),
      paper_id: str_(p.paper_id),
      registration_status: readRegStatus_(p),
      responsibilities: rawStr_(p.responsibilities),
      public_notes: str_(p.public_notes),
      ops_notes: str_(p.ops_notes)
    };
    orderedKeys.push(k);
  }

  for (i = 0; i < participantRows.length; i++) {
    var row = participantRows[i];
    var name = str_(row.name);
    if (!name) continue;
    var pk = canonicalName_(name);
    var paperId = str_(row.paper_id);
    var paperTitle = str_(row.paper_title);
    var pType = str_(row.presentation_type) || "Attendee";
    var dept = normalizeDept_(str_(row.department_or_affiliation));
    var inst = str_(row.institute);
    var phone = cleanPhone_(row.phone);
    var email = cleanEmail_(row.email);
    var linkedin = str_(row.linkedin_url);
    var scholar = str_(row.scholar_url);
    var photo = str_(row.photo_url);
    var pubNote = str_(row.public_notes);
    var opsNote = str_(row.ops_notes);
    var regStatus = readRegStatus_(row);

    var roleLabel = paperId ? (pType + " (" + paperId + ")") : pType;
    var noteCombined = [paperTitle, pubNote].filter(Boolean).join(" | ");

    if (!peopleByKey[pk]) {
      orderedKeys.push(pk);
      peopleByKey[pk] = {
        person_id: "P" + String(orderedKeys.length).padStart(3, "0"),
        name: name,
        primary_category: "Attendee",
        all_categories: ["Attendee"],
        roles: [roleLabel],
        groups: [],
        department_or_affiliation: dept,
        institute: inst,
        phone: phone,
        whatsapp: phone.length === 10 ? ("91" + phone) : phone,
        email: email,
        roll_id: "",
        photo_url: photo,
        linkedin_url: linkedin,
        scholar_url: scholar,
        paper_id: paperId,
        registration_status: regStatus,
        registration_name: name,
        responsibilities: "",
        public_notes: noteCombined,
        ops_notes: opsNote
      };
    } else {
      var existing = peopleByKey[pk];
      if (existing.all_categories.indexOf("Attendee") === -1) existing.all_categories.push("Attendee");
      if (existing.roles.indexOf(roleLabel) === -1) existing.roles.push(roleLabel);
      if (paperId && !existing.paper_id) existing.paper_id = paperId;
      if (!existing.registration_name) {
        existing.registration_name = name;
        existing.registration_status = regStatus;
      }
      if (photo && !existing.photo_url) existing.photo_url = photo;
      if (linkedin && !existing.linkedin_url) existing.linkedin_url = linkedin;
      if (scholar && !existing.scholar_url) existing.scholar_url = scholar;
      if (phone && !existing.phone) {
        existing.phone = phone;
        existing.whatsapp = phone.length === 10 ? ("91" + phone) : phone;
      }
      if (email && !existing.email) existing.email = email;
      if (noteCombined && existing.public_notes.indexOf(noteCombined) === -1) {
        existing.public_notes = [existing.public_notes, noteCombined].filter(Boolean).join(" | ");
      }
    }
  }

  return orderedKeys.map(function (key) {
    var rec = peopleByKey[key];
    return {
      person_id: rec.person_id,
      name: rec.name,
      primary_category: rec.primary_category,
      all_categories: rec.all_categories.join(" | "),
      roles: rec.roles.join(" | "),
      groups: rec.groups.join(" | "),
      department_or_affiliation: rec.department_or_affiliation,
      institute: rec.institute,
      phone: rec.phone,
      whatsapp: rec.whatsapp,
      email: rec.email,
      roll_id: rec.roll_id,
      photo_url: rec.photo_url,
      linkedin_url: rec.linkedin_url,
      scholar_url: rec.scholar_url,
      paper_id: rec.paper_id,
      registration_status: rec.registration_status,
      registration_name: rec.registration_name,
      responsibilities: rec.responsibilities,
      public_notes: rec.public_notes,
      ops_notes: rec.ops_notes
    };
  });
}

function readRolesResponsibilities_(sheet) {
  var rows = readObjects_(sheet);
  var out = [];
  for (var i = 0; i < rows.length; i++) {
    var row = rows[i];
    var resp = str_(row.responsibility || row.responsibilities || row.duty);
    if (!resp) continue;
    out.push({
      person_name: str_(row.person_name || row.name),
      group_name: str_(row.group_name || row.team || row.group),
      day_or_phase: str_(row.day_or_phase || row.phase || row.day),
      responsibility: resp,
      notes: str_(row.notes)
    });
  }
  return out;
}

function readRegStatus_(row) {
  if (!row) return "";
  var raw = str_(row.registration_status || row.registered || row.reg_status).toLowerCase();
  if (!raw) return "";
  if (["registered", "yes", "y", "true", "1", "r", "checked in", "paid", "confirmed"].indexOf(raw) !== -1) {
    return "registered";
  }
  if (["unregistered", "not registered", "no", "n", "false", "0", "nr", "unpaid"].indexOf(raw) !== -1) {
    return "unregistered";
  }
  return "";
}

function str_(v) {
  if (v === null || v === undefined) return "";
  return String(v).replace(/\s+/g, " ").trim();
}

function rawStr_(v) {
  if (v === null || v === undefined) return "";
  return String(v).trim();
}

function splitPipe_(v) {
  if (Array.isArray(v)) return v;
  return str_(v).split("|").map(str_).filter(Boolean);
}

function splitLinesOrPipe_(v) {
  if (Array.isArray(v)) return v;
  if (v === null || v === undefined) return [];
  return String(v).split(/\r?\n|\|/).map(str_).filter(Boolean);
}

function splitComma_(v) {
  if (Array.isArray(v)) return v;
  return str_(v).split(",").map(str_).filter(Boolean);
}

function canonicalName_(name) {
  return str_(name)
    .toLowerCase()
    .replace(/^(prof\.?|dr\.?|shri\.?|mr\.?|ms\.?|mrs\.?)\s+/, "")
    .replace(/\./g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function normalizeDept_(raw) {
  var map = {
    "me": "Mechanical Engineering",
    "mechanical engg.": "Mechanical Engineering",
    "mechanical engg": "Mechanical Engineering",
    "mechanical engineering": "Mechanical Engineering",
    "mechnaical enegineering": "Mechanical Engineering",
    "ae": "Aerospace Engineering",
    "aerospace engineering": "Aerospace Engineering",
    "ch": "Chemical Engineering",
    "chemical engineering": "Chemical Engineering",
    "ccds": "Centre for Computational and Data Sciences (CCDS)",
    "cryogenic engg centre": "Cryogenic Engineering Centre"
  };
  var key = str_(raw).toLowerCase();
  return map[key] || str_(raw);
}

function cleanPhone_(raw) {
  var digits = str_(raw).replace(/\D/g, "");
  if (digits.length === 12 && digits.indexOf("91") === 0) digits = digits.slice(2);
  if (digits.length === 11 && digits.indexOf("0") === 0) digits = digits.slice(1);
  return digits;
}

function isDirectoryEmail_(value) {
  return /^[a-z0-9._%+-]+@[a-z0-9-]+(?:\.[a-z0-9-]+)+$/i.test(value);
}

function cleanEmail_(raw) {
  var e = str_(raw);
  if (e.toLowerCase().slice(-9) === "@gmai.com") {
    e = e.slice(0, -9) + "@gmail.com";
  }
  return e;
}
