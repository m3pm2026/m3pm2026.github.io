(function () {
  "use strict";

  const DAY_DATE_MAP = {
    day1: "2026-12-17",
    day2: "2026-12-18",
    day3: "2026-12-19",
    day4: "2026-12-20"
  };

  const TRACK_HALLS = {
    G: { label: "Gargi Auditorium", group: "Session (Keynote + Paper) (Gargi)" },
    M: { label: "Maitreyi Auditorium", group: "Session (Keynote + Paper) (Maitreyi)" },
    V3: { label: "V3 Hall", group: "Session (Keynote + Paper) (V3)" },
    V4: { label: "V4 Hall", group: "Session (Keynote + Paper) (V4)" }
  };
  function getParallelTracks(slot, trackTable) {
    const tracks = trackTable[slot.slot_id] || [];
    const ids = new Set(slot.paper_ids || []);
    const trackIds = new Set(tracks.flatMap((track) => track.paper_ids));
    return ids.size === trackIds.size && [...ids].every((id) => trackIds.has(id)) ? tracks : [];
  }

  function normalizeParallelSessionLabel(text) {
    const label = "Parallel Contributor Sessions";
    if (!text) return text;
    return text
      .replace(/\bParallel Keynote, Technical(?: & |, and )Contributed Sessions\b/gi, "Parallel Keynotes and " + label)
      .replace(/\bParallel (?:Technical(?: and Contributed)?|Contributed) Sessions\b/gi, label);
  }

  function applyScheduleUpdates(slots, supplement) {
    return slots.map((slot) => ({ ...slot, ...supplement?.updates?.[slot.slot_id] }));
  }

  function getReminderId(session) {
    return session.reminder_id || session.slot_id;
  }

  function trackReminder(slot, track) {
    const hall = TRACK_HALLS[track.venue_code];
    const title = slot.format === "Parallel Keynotes" ? "Keynote (" + track.title + ")" : track.title;
    return {
      slot_id: slot.slot_id,
      reminder_id: slot.slot_id + "::" + track.title,
      day_key: slot.day_key,
      day_label: slot.day_label,
      date: slot.date,
      start_time: slot.start_time,
      end_time: slot.end_time,
      session_title: title,
      venue_full: hall?.label || slot.venue_full,
      tracks_summary: track.keynote && slot.format !== "Parallel Keynotes" ? title + " · Includes a keynote" : title
    };
  }

  function resolveReminderId(id, trackTable) {
    const [previousSlot, title] = id.split("::", 2);
    if (!title) return id;
    const replacement = Object.entries(trackTable).find(([, tracks]) =>
      tracks.some((track) => track.previous_slot_id === previousSlot && track.title === title)
    );
    return replacement ? replacement[0] + "::" + title : id;
  }

  function getSelectedReminders(slots, ids, trackTable) {
    const selectedIds = new Set(ids.map((id) => resolveReminderId(id, trackTable)));
    return slots.flatMap((slot) => {
      const tracks = getParallelTracks(slot, trackTable).map((track) => trackReminder(slot, track));
      return [slot, ...tracks].filter((session) => selectedIds.has(getReminderId(session)));
    });
  }

  function upcomingReminderSessions(slots, prefs, trackTable) {
    const selected = getSelectedReminders(slots, prefs.selectedSlots, trackTable);
    const specificBlocks = new Set(selected.filter((session) => session.reminder_id).map((session) => session.slot_id));
    const matching = selected.filter((session) => session.reminder_id || !specificBlocks.has(session.slot_id));
    if (!prefs.allSessions) return matching;
    const selectedBlocks = new Set(matching.map((session) => session.slot_id));
    return [...slots.filter((slot) => !selectedBlocks.has(slot.slot_id)), ...matching];
  }

  function parseSessionWindow(s) {
    const dateStr = DAY_DATE_MAP[s.day_key];
    const mStart = String(s.start_time || "").match(/^(\d{1,2}):(\d{2})$/);
    if (!dateStr || !mStart) return null;
    const hh = mStart[1].padStart(2, "0");
    const mm = mStart[2];
    const startMs = Date.parse(`${dateStr}T${hh}:${mm}:00+05:30`);
    if (Number.isNaN(startMs)) return null;

    let endMs = startMs + 90 * 60 * 1000;
    const mEnd = String(s.end_time || "").match(/^(\d{1,2}):(\d{2})$/);
    if (mEnd) {
      const eh = mEnd[1].padStart(2, "0");
      const em = mEnd[2];
      const parsedEnd = Date.parse(`${dateStr}T${eh}:${em}:00+05:30`);
      if (!Number.isNaN(parsedEnd) && parsedEnd > startMs) {
        endMs = parsedEnd;
      }
    }
    return { startMs, endMs };
  }

  const schedule = { DAY_DATE_MAP, TRACK_HALLS, getParallelTracks, getReminderId, normalizeParallelSessionLabel, resolveReminderId,
    applyScheduleUpdates, trackReminder, getSelectedReminders, upcomingReminderSessions, parseSessionWindow };
  if (typeof module === "object" && module.exports) module.exports = schedule;
  else window.M3PM_REMINDER_SCHEDULE = schedule;
})();
