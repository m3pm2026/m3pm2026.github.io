(function () {
  "use strict";

  const CACHE_PUBLIC_KEY = "m3pm_2026_public_cache_v3";
  const CACHE_OPS_KEY = "m3pm_2026_ops_session_v3";
  const CACHE_OPS_PIN_KEY = "m3pm_2026_ops_pin_v1";
  const LAST_EMAIL_KEY = "m3pm_2026_last_login_email";
  const ALERTS_PREFS_KEY = "m3pm_2026_alerts_prefs_v1";
  const FIRED_ALERTS_KEY = "m3pm_2026_fired_alerts_v1";
  const SEEN_BROADCASTS_KEY = "m3pm_2026_seen_broadcasts_v1";
  const DISMISSED_BROADCASTS_KEY = "m3pm_2026_dismissed_broadcasts_v1";
  const REMOVED_BROADCASTS_KEY = "m3pm_2026_removed_broadcasts_v1";
  const BROADCAST_REFRESH_MS = 20_000;
  const RETIRED_TEST_BROADCASTS = new Set([
    "B-1797071581398", "B-1797071673687", "B-1797072924049", "B-1797073041527", "B-1797073058514"
  ]);
  const SNAPSHOT_URL = (window.M3PM_CONFIG && window.M3PM_CONFIG.snapshotUrl) || "./data/public_snapshot.json";
  const ORGANIZING_CATS = ["Chief Patron", "Convener", "Co-Convener", "Secretary", "Treasurer"];
  const reminderSchedule = window.M3PM_REMINDER_SCHEDULE;
  const { TRACK_HALLS, getReminderId, trackReminder, parseSessionWindow, normalizeParallelSessionLabel, resolveReminderId } = reminderSchedule;
  // Keep the website programme in sync while the reminder sender still reads the live master.
  const PAPER_REVISIONS = {
    S008: [{ venue: "V3", add: "CONF-2026-00267" }],
    S012: [{ venue: "M", add: "CONF-2026-00248" }],
    S013: [{ venue: "V4", remove: "CONF-2026-00018" }],
    S016: [
      { venue: "V4", add: "CONF-2026-00208" },
      { venue: "V3", remove: "CONF-2026-00248" }
    ],
    S017: [
      { venue: "G", remove: "CONF-2026-00120" },
      { venue: "M", remove: "CONF-2026-00267" }
    ]
  };

  function revisePaperIds(ids, { add, remove }) {
    const revised = (ids || []).filter((id) => id !== remove);
    if (add && !revised.includes(add)) revised.push(add);
    return revised;
  }

  const getParallelTracks = (slot) => reminderSchedule.getParallelTracks(slot, state.parallelTracks);
  const getSelectedReminders = (slots, ids) => reminderSchedule.getSelectedReminders(slots, ids, state.parallelTracks);
  const upcomingReminderSessions = (slots, prefs) => reminderSchedule.upcomingReminderSessions(slots.filter((slot) => slot.format !== "Logistics"), prefs, state.parallelTracks);

  const SVG = {
    phone: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6 19.79 19.79 0 0 1-3.07-8.67A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72c.127.96.361 1.903.7 2.81a2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45c.907.339 1.85.573 2.81.7A2 2 0 0 1 22 16.92z" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>',
    whatsapp: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M21 11.5a8.38 8.38 0 0 1-.9 3.8 8.5 8.5 0 0 1-7.6 4.7 8.38 8.38 0 0 1-3.8-.9L3 21l1.9-5.7a8.38 8.38 0 0 1-.9-3.8 8.5 8.5 0 0 1 4.7-7.6 8.38 8.38 0 0 1 3.8-.9h.5a8.48 8.48 0 0 1 8 8v.5z" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>',
    mail: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 4h16c1.1 0 2 .9 2 2v12c0 1.1-.9 2-2 2H4c-1.1 0-2-.9-2-2V6c0-1.1.9-2 2-2z" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/><polyline points="22,6 12,13 2,6" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>',
    copy: '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="9" y="9" width="13" height="13" rx="2" ry="2" fill="none" stroke="currentColor" stroke-width="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1" fill="none" stroke="currentColor" stroke-width="2"/></svg>',
    linkedin: '<svg viewBox="0 0 24 24" aria-hidden="true" fill="currentColor"><path d="M20.45 20.45h-3.56v-5.57c0-1.33-.02-3.04-1.85-3.04-1.85 0-2.14 1.45-2.14 2.94v5.67H9.34V9h3.42v1.56h.05a3.74 3.74 0 0 1 3.37-1.85c3.61 0 4.27 2.37 4.27 5.46v6.28zM5.33 7.43a2.06 2.06 0 1 1 0-4.13 2.06 2.06 0 0 1 0 4.13zM7.11 20.45H3.55V9h3.56v11.45zM22.23 0H1.77C.79 0 0 .77 0 1.73v20.54C0 23.23.79 24 1.77 24h20.46c.98 0 1.77-.77 1.77-1.73V1.73C24 .77 23.21 0 22.23 0z"/></svg>',
    scholar: '<svg viewBox="0 0 24 24" aria-hidden="true" fill="currentColor"><path d="M5.242 13.769L0 9.5 12 0l12 9.5-5.242 4.269C17.548 11.249 14.978 9.5 12 9.5c-2.977 0-5.548 1.748-6.758 4.269zM12 10a7 7 0 1 0 0 14 7 7 0 0 0 0-14z"/></svg>',
    checkCircle: '<svg viewBox="0 0 24 24" aria-hidden="true"><polyline points="20 6 9 17 4 12" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"/></svg>',
    xCircle: '<svg viewBox="0 0 24 24" aria-hidden="true"><line x1="18" y1="6" x2="6" y2="18" stroke="currentColor" stroke-width="2.5" stroke-linecap="round"/><line x1="6" y1="6" x2="18" y2="18" stroke="currentColor" stroke-width="2.5" stroke-linecap="round"/></svg>',
    mapPin: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 0 1 18 0z" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/><circle cx="12" cy="10" r="3" fill="none" stroke="currentColor" stroke-width="2"/></svg>',
    bell: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9M13.73 21a2 2 0 0 1-3.46 0" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>',
    bellFilled: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9" fill="currentColor" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/><path d="M13.73 21a2 2 0 0 1-3.46 0" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>',
    clipboard: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 5H7a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V7a2 2 0 0 0-2-2h-2" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/><rect x="9" y="3" width="6" height="4" rx="1" fill="none" stroke="currentColor" stroke-width="2"/><line x1="9" y1="12" x2="15" y2="12" stroke="currentColor" stroke-width="2" stroke-linecap="round"/><line x1="9" y1="16" x2="13" y2="16" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>'
  };

  const TECHNICAL_LEAD_GROUP = "Head of Technical Sessions";
  const ANSYS_WORKSHOP_CONTACT = {
    nameKey: "vivek kumar",
    affiliation: "ansys (part of synopsys)",
    email: "connect@infinipoint.ai"
  };

  const CAMPUS_MAP_URL = "https://student.iitkgp.ac.in/docs/UGAdmManual2024.pdf#page=6";
  const TRACK_VENUE_IDS = { G: "V003", M: "V004", V3: "V005-V3", V4: "V005-V4" };
  const campusPins = window.M3PM_CAMPUS_VENUE_PINS;
  const VENUE_MAP_PINS = {
    V001: [campusPins.kalidas],
    V002: [campusPins.kalidas],
    V003: [campusPins.gargi],
    V004: [campusPins.maitreyi],
    V005: [campusPins.v3, campusPins.v4],
    "V005-V3": [campusPins.v3],
    "V005-V4": [campusPins.v4],
    "VIKRAMSHILA-FOYER": [campusPins.vikramshilaFoyer],
    V006: [{ label: "RK Hall", coordinates: [22.3221576, 87.3063714] }],
    // The BEE charging-station register locates the charger on the hotel property.
    V007: [{ label: "Hotel Greenland Towers", coordinates: [22.380721, 87.365968] }],
    // Coordinates from the resort's own location page.
    V008: [{ label: "Wonder Country Club & Resort", coordinates: [22.367440875673253, 87.33919412311062] }],
    V009: [{ label: "Technology Guest House", coordinates: [22.31589, 87.30401] }],
    V010: [
      { label: "Sarojini Naidu Hall", coordinates: [22.3183537, 87.3074867] },
      { label: "Indira Gandhi Hall", coordinates: [22.3177436, 87.3068611] }
    ]
  };

  const VENUE_FILTERS = [
    { id: "conference", label: "Conference halls", tone: "blue", categories: ["Venue Hall", "Conference Helpline"] },
    { id: "stay", label: "Accommodation", tone: "violet", categories: ["Student Accommodation", "Guest House", "Partner Hotel"] },
    { id: "health", label: "Health", tone: "pink", categories: ["Health"] },
    { id: "markets", label: "Markets", tone: "green", categories: ["Market"] },
    { id: "food", label: "Food", tone: "gold", categories: ["Restaurant"] }
  ];

  function venueCategory(venue) {
    return VENUE_FILTERS.find(({ categories }) => categories.includes(venue.category));
  }

  const ATTENDEE_GROUP_LABELS = {
    keynotes: "Invited keynote speakers",
    contributed: "Contributed talk presenters",
    sessionChairs: "Session chairs",
    trackChairs: "Track chairs",
    other: "Other attendees"
  };

  const CHAIR_ROLES = [
    { field: "session_chair", group: "sessionChairs", label: "Session chair" },
    { field: "track_chair", group: "trackChairs", label: "Track chair" }
  ];
  const CHAIR_NAME_ALIASES = {
    ambatipudimanikalyani: "ambatipudiamanikalyani",
    chetankumarsureshbhaimistry: "chetanmistry",
    shuvrangsudas: "shuvrangsu"
  };

  const state = {
    data: null,
    initialLoading: true,
    presenceId: "",
    lastPresenceAt: 0,
    enrichment: {},
    verifiedProfiles: {},
    scheduledPapers: {},
    attendeePresentations: new Map(),
    attendeePapers: {},
    talkAbstracts: {},
    posterPresentations: {},
    parallelTracks: {},
    venueContacts: {},
    keynoteTalks: [],
    scheduleSupplement: {},
    speakerBios: {},
    mode: "public",
    loggedInEmail: "",
    attendeeGroup: "keynotes",
    sessionPin: "",
    rememberedOps: null,
    lastPollAt: 0,
    deferredInstallPrompt: null,
    toastTimer: null,
    query: "",
    activeTab: "all",
    accommodationSection: "tgh",
    activeFilter: null
  };

  let alertSessionOptions = "";
  let organizerPushGrant;
  let reminderSyncRevision = 0;
  let refreshRequiredSetup = () => {};
  let enablingNotifications = false;
  let pushRegistrationReady = false;
  const backgroundPush = window.createConferencePushClient({
    endpoint: window.M3PM_CONFIG?.webPushEnabled ? window.M3PM_CONFIG.appsScriptUrl : "",
    publicKey: window.M3PM_CONFIG?.webPushPublicKey,
    getPreferences: getAlertsPrefs,
    getOrganizerGrant: getOrganizerPushGrant,
    onChange: () => {
      updateAlertsButtonUI();
      if (!els.alertsModal.classList.contains("hidden")) renderAlertsModal();
      refreshRequiredSetup();
    }
  });

  const els = {
    searchInput: document.getElementById("searchInput"),
    clearBtn: document.getElementById("clearBtn"),
    quickPills: document.getElementById("quickPills"),
    homeBtn: document.getElementById("homeBtn"),
    mobileSectionPicker: document.getElementById("mobileSectionPicker"),
    mobileSection: document.getElementById("mobileSection"),
    participantsPill: document.getElementById("participantsPill"),
    alertsBtn: document.getElementById("alertsBtn"),
    browserNotifyBtn: document.getElementById("browserNotifyBtn"),
    alertsStatusDot: document.getElementById("alertsStatusDot"),
    alertsModal: document.getElementById("alertsModal"),
    closeAlertsBtn: document.getElementById("closeAlertsBtn"),
    broadcastBanner: document.getElementById("broadcastBanner"),
    openBroadcastBtn: document.getElementById("openBroadcastBtn"),
    broadcastComposerBox: document.getElementById("broadcastComposerBox"),
    broadcastForm: document.getElementById("broadcastForm"),
    broadcastAudience: document.getElementById("broadcastAudience"),
    broadcastTitle: document.getElementById("broadcastTitle"),
    broadcastMessage: document.getElementById("broadcastMessage"),
    broadcastFeedback: document.getElementById("broadcastFeedback"),
    broadcastSubmitBtn: document.getElementById("broadcastSubmitBtn"),
    broadcastLoginPrompt: document.getElementById("broadcastLoginPrompt"),
    broadcastSignInLink: document.getElementById("broadcastSignInLink"),
    broadcastCount: document.getElementById("broadcastCount"),
    broadcastFeedList: document.getElementById("broadcastFeedList"),
    reminderBell: document.getElementById("reminderBell"),
    alertSessionForm: document.getElementById("alertSessionForm"),
    alertSessionPicker: document.getElementById("alertSessionPicker"),
    alertSessionAdd: document.getElementById("alertSessionAdd"),
    alertAllToggle: document.getElementById("alertAllToggle"),
    alertsPermStatus: document.getElementById("alertsPermStatus"),
    phoneTestCodeBtn: document.getElementById("phoneTestCodeBtn"),
    phoneTestCodeStatus: document.getElementById("phoneTestCodeStatus"),
    exportAllIcsBtn: document.getElementById("exportAllIcsBtn"),
    exportSelectedIcsBtn: document.getElementById("exportSelectedIcsBtn"),
    calendarDownloadStatus: document.getElementById("calendarDownloadStatus"),
    selectedAlertsCount: document.getElementById("selectedAlertsCount"),
    selectedAlertsList: document.getElementById("selectedAlertsList"),
    pushSelectionStatus: document.getElementById("pushSelectionStatus"),
    toastBanner: document.getElementById("toastBanner"),
    toastText: document.getElementById("toastText"),
    closeToastBtn: document.getElementById("closeToastBtn"),
    installAppBtn: document.getElementById("installAppBtn"),
    installModal: document.getElementById("installModal"),
    closeInstallBtn: document.getElementById("closeInstallBtn"),
    filterBar: document.getElementById("filterBar"),
    filterTabs: document.getElementById("filterTabs"),
    resultMeta: document.getElementById("resultMeta"),
    resultsContainer: document.getElementById("resultsContainer"),
    refreshBtn: document.getElementById("refreshBtn"),
    footerHelpline: document.getElementById("footerHelpline"),
    activeNow: document.getElementById("activeNow"),
    opsBtn: document.getElementById("opsBtn"),
    opsBtnText: document.getElementById("opsBtnText"),
    opsBanner: document.getElementById("opsBanner"),
    opsBannerText: document.getElementById("opsBannerText"),
    lockOpsBtn: document.getElementById("lockOpsBtn"),
    detailModal: document.getElementById("detailModal"),
    detailEyebrow: document.getElementById("detailEyebrow"),
    detailTitle: document.getElementById("detailTitle"),
    detailBody: document.getElementById("detailBody"),
    closeDetailBtn: document.getElementById("closeDetailBtn"),
    dutiesModal: document.getElementById("dutiesModal"),
    dutiesEyebrow: document.getElementById("dutiesEyebrow"),
    dutiesTitle: document.getElementById("dutiesTitle"),
    dutiesBody: document.getElementById("dutiesBody"),
    closeDutiesBtn: document.getElementById("closeDutiesBtn"),
    opsModal: document.getElementById("opsModal"),
    opsForm: document.getElementById("opsForm"),
    opsEmailInput: document.getElementById("opsEmailInput"),
    opsPinInput: document.getElementById("opsPinInput"),
    rememberOpsInput: document.getElementById("rememberOpsInput"),
    opsError: document.getElementById("opsError"),
    opsSubmitBtn: document.getElementById("opsSubmitBtn"),
    closeOpsBtn: document.getElementById("closeOpsBtn"),
    photoModal: document.getElementById("photoModal"),
    photoModalName: document.getElementById("photoModalName"),
    photoModalImg: document.getElementById("photoModalImg"),
    closePhotoBtn: document.getElementById("closePhotoBtn")
  };

  function getAppsScriptUrl() {
    return String(window.M3PM_CONFIG?.appsScriptUrl || "").trim();
  }

  function esc(str) {
    return String(str || "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function norm(str) {
    return String(str || "")
      .toLowerCase()
      .replace(/\s+/g, " ")
      .trim();
  }

  function canonicalNameKey(name) {
    return norm(name)
      .replace(/^(prof\.?|dr\.?|shri\.?|mr\.?|ms\.?|mrs\.?)\s+/, "")
      .replace(/\./g, " ")
      .replace(/\s+/g, " ")
      .trim();
  }

  const attendeeNameOrder = new Intl.Collator("en", { sensitivity: "base", numeric: true });

  function compareAttendeeNames(a, b) {
    const sortableName = (person) => canonicalNameKey(person.name).replace(/^miss\s+/, "");
    return attendeeNameOrder.compare(sortableName(a), sortableName(b));
  }

  function normalizePhotoUrl(raw) {
    const u = String(raw || "").trim();
    if (!u) return "";
    const fileMatch = u.match(/drive\.google\.com\/file\/d\/([^\/?#]+)/i);
    if (fileMatch) return `https://drive.google.com/thumbnail?id=${fileMatch[1]}&sz=w240`;
    const openMatch = u.match(/drive\.google\.com\/open\?id=([^&#]+)/i);
    if (openMatch) return `https://drive.google.com/thumbnail?id=${openMatch[1]}&sz=w240`;
    return u;
  }

  function isRoleForGroup(role, groupName) {
    return role === groupName || role.startsWith(groupName + " (");
  }

  function reconcileVolunteerAssignments(people, groups, includeOps) {
    if (!groups?.length) return people;

    const byName = new Map();
    const staffGroups = new Set(groups.map((group) => group.group_name));
    const assignments = new Map();
    const leadershipGroups = new Set([
      "Volunteer Head", "Volunteer Co-Head 1", "Volunteer Co-Head 2",
      "Volunteer Tech Support", TECHNICAL_LEAD_GROUP
    ]);
    for (const person of people) {
      const name = canonicalNameKey(person.name);
      if (!byName.has(name)) byName.set(name, []);
      byName.get(name).push(person);
    }

    for (const { group_name: group, main_volunteers: leads, co_volunteers: teammates } of groups) {
      const mainNames = new Set((leads || []).map(canonicalNameKey));
      for (const name of new Set([...(leads || []), ...(teammates || [])].map(canonicalNameKey))) {
        const candidates = byName.get(name) || [];
        const matches = candidates.length > 1
          ? candidates.filter((person) => (person.groups || []).includes(group))
          : candidates;
        if (matches.length !== 1) continue;

        const person = matches[0];
        const isLead = mainNames.has(name);
        const role = leadershipGroups.has(group) ? group : group + (isLead ? " (Main Volunteer)" : " (Co-Volunteer)");
        if (!assignments.has(person)) assignments.set(person, []);
        assignments.get(person).push({ group, role });
      }
    }

    return people.flatMap((person) => {
      const current = assignments.get(person) || [];
      const previousGroups = person.groups || [];
      const managedGroups = new Set([...staffGroups, ...(isVolunteer(person) ? previousGroups : [])]);
      const categories = (person.all_categories || []).filter((cat) => cat !== "Volunteer" && cat !== "Volunteer Leadership");
      if (!current.length && isVolunteer(person) && !categories.length) return [];

      for (const assignment of current) {
        const cat = leadershipGroups.has(assignment.group) ? "Volunteer Leadership" : "Volunteer";
        if (!categories.includes(cat)) categories.push(cat);
      }
      const roles = (person.roles || []).filter((role) => ![...managedGroups].some((group) => isRoleForGroup(role, group)));
      return [{
        ...person,
        primary_category: categories.includes(person.primary_category) ? person.primary_category : categories[0] || person.primary_category,
        all_categories: categories,
        groups: [...previousGroups.filter((group) => !managedGroups.has(group)), ...current.map(({ group }) => group)],
        roles: includeOps ? [...roles, ...current.map(({ role }) => role)] : roles
      }];
    });
  }

  function isAnsysWorkshop(slot) {
    return norm(slot.session_title).includes("ansys fluent multiphysics modeling") && norm(slot.format).includes("workshop");
  }

  function removeWorkshopEmail(text) {
    const email = ANSYS_WORKSHOP_CONTACT.email;
    return String(text || "").replace(", " + email, "").replace(" (" + email + ")", "");
  }

  function verifiedDirectoryProfile(person, attendeeCounts) {
    const nameKey = canonicalNameKey(person.name);
    const directory = state.verifiedProfiles.people;
    const team = directory?.[`${person.person_id}::${nameKey}`] || directory?.[person.person_id];
    if (team?.name_key === nameKey) return team;
    if (isAttendee(person)) {
      const attendeeKey = canonicalNameKey(person.registration_name || person.name);
      if (attendeeCounts.get(attendeeKey) === 1) return state.verifiedProfiles.attendees?.[attendeeKey] || {};
    }
    return {};
  }

  function applyEnrichment(dataset, includeOps) {
    if (!dataset) return dataset;
    dataset.broadcasts = Array.isArray(dataset.broadcasts)
      ? dataset.broadcasts.filter((broadcast) => !RETIRED_TEST_BROADCASTS.has(broadcast.broadcast_id))
      : [];
    if (!includeOps) {
      delete dataset.roles_responsibilities;
      delete dataset.programme_operations;
      delete dataset.paper_payments;
      delete dataset.chair_phones;
      delete dataset.can_edit_registration;
      for (const group of dataset.volunteer_groups || []) {
        delete group.responsibilities;
      }
      if (Array.isArray(dataset.people)) {
        dataset.people = dataset.people.flatMap((person) => {
          if (person.person_id?.startsWith("attendee-") && person.primary_category === "Attendee") {
            return [{
              person_id: person.person_id,
              name: person.name,
              primary_category: "Attendee",
              all_categories: ["Attendee"],
              linkedin_url: person.linkedin_url,
              public_email: person.public_email
            }];
          }
          const allCategories = person.all_categories || [];
          const allPublic = allCategories.filter((category) => !/^(attendee|participant)$/i.test(category));
          const attendeePrimary = /^(attendee|participant)$/i.test(person.primary_category);
          if (!allPublic.length && (allCategories.length || attendeePrimary)) return [];
          return [{
            ...person,
            primary_category: attendeePrimary ? allPublic[0] : person.primary_category,
            all_categories: allPublic,
            roles: (person.roles || []).filter((role) => !/^(attendee|participant)(?:$|\s+\()/i.test(role))
          }];
        });
      }
      for (const person of dataset.people || []) {
        delete person.responsibilities;
        delete person.registration_status;
        if (isVolunteer(person)) {
          person.roles = (person.roles || []).filter((role) =>
            !(person.groups || []).some((group) => isRoleForGroup(role, group))
          );
        }
      }
    }
    const map = state.enrichment || {};
    if (Array.isArray(dataset.people)) {
      const roster = dataset.people.filter((person) =>
        !person.person_id?.startsWith("programme-chair-") && !person.person_id?.startsWith("programme-presenter-"));
      const people = reconcileVolunteerAssignments(roster, dataset.volunteer_groups, includeOps);
      const feeStatuses = new Map();
      if (includeOps) {
        for (const row of dataset.programme_operations || []) {
          if (row.section !== REGISTRATION_FEE_SECTION) continue;
          const key = paymentNameKey(row.subject);
          if (feeStatuses.has(key) && feeStatuses.get(key) !== row.status) feeStatuses.set(key, "");
          else feeStatuses.set(key, row.status);
        }
      }
      const attendeeCounts = new Map();
      for (const person of people.filter(isAttendee)) {
        const key = canonicalNameKey(person.registration_name || person.name);
        attendeeCounts.set(key, (attendeeCounts.get(key) || 0) + 1);
      }
      dataset.people = people.map((p) => {
        const ckey = canonicalNameKey(p.name);
        const deptKey = p.department_or_affiliation ? `${ckey}::${norm(p.department_or_affiliation)}` : "";
        const enr = !includeOps && p.person_id?.startsWith("attendee-")
          ? {} : (deptKey && map[deptKey]) || map[ckey] || {};
        const reviewed = isAttendee(p) || isOrganizer(p) || isVolunteer(p) || isTechnicalCommittee(p);
        const profiles = reviewed ? verifiedDirectoryProfile(p, attendeeCounts) : {
          linkedin_url: p.linkedin_url || enr.linkedin_url,
          scholar_url: p.scholar_url || enr.scholar_url
        };
        const speakerProfile = state.verifiedProfiles.programme?.speakers?.[ckey];
        const name = isOrganizer(p) && !isVolunteer(p)
          ? "Prof. " + String(p.name || "").replace(/^prof(?:essor)?\.?\s+/i, "")
          : p.name;
        return {
          ...p,
          name,
          chairAssignments: undefined,
          programmePresenter: undefined,
          registration_fee_status: includeOps ? feeStatuses.get(paymentNameKey(p.registration_name || p.name)) : undefined,
          photo_url: normalizePhotoUrl(speakerProfile?.photo_url || profiles.photo_url || p.photo_url || enr.photo_url || ""),
          linkedin_url: speakerProfile?.linkedin_url || profiles.linkedin_url || "",
          scholar_url: speakerProfile?.scholar_url || profiles.scholar_url || "",
          public_email: (p.person_id === "P002" && canonicalNameKey(p.name) === "suman chakraborty")
            ? ""
            : (p.public_email || speakerProfile?.public_email || profiles.public_email || "")
        };
      });
    }
    if (Array.isArray(dataset.people)) {
      const names = new Set(dataset.people.map((person) => canonicalNameKey(person.name)));
      for (const talk of programmeTalks()) {
        const key = canonicalNameKey(talk.speaker);
        if (!talk.directory_affiliation || names.has(key)) continue;
        names.add(key);
        dataset.people.push({
          person_id: "programme-" + key.replace(/[^a-z0-9]+/g, "-"),
          name: talk.speaker,
          primary_category: "Speaker",
          all_categories: ["Speaker"],
          roles: ["Invited / Keynote Speaker"],
          department_or_affiliation: talk.directory_affiliation
        });
      }
    }
    if (Array.isArray(dataset.venues_info)) {
      const venues = new Map(dataset.venues_info.map((venue) => [venue.item_id, venue]));
      for (const [id, update] of Object.entries(state.venueContacts.venues || {})) {
        if (venues.has(id) || (update.title && update.category)) {
          venues.set(id, { ...venues.get(id), ...update, item_id: id });
        }
      }
      dataset.venues_info = [...venues.values()].flatMap((entry) => {
        const venue = { ...entry, details: normalizeParallelSessionLabel(entry.details) };
        if (venue.item_id !== "V005" || !/V3\s*[+/]\s*V4/i.test(venue.location_or_code)) return [venue];
        return ["V3", "V4"].map((code) => ({
          ...venue,
          item_id: "V005-" + code,
          title: TRACK_HALLS[code].label,
          location_or_code: code,
          linked_volunteer_groups: [TECHNICAL_LEAD_GROUP, TRACK_HALLS[code].group]
        }));
      });
    }
    if (Array.isArray(dataset.schedule)) {
      const slots = new Map(dataset.schedule.map((slot) => [slot.slot_id, slot]));
      for (const item of state.scheduleSupplement.sessions || []) {
        const day = dataset.schedule.find((slot) => slot.day_key === item.day_key && slot.date);
        if (day) slots.set(item.slot_id, { day_label: day.day_label, date: day.date, format: "Logistics", ...item });
      }
      dataset.schedule = reminderSchedule.applyScheduleUpdates([...slots.values()], state.scheduleSupplement).map((s) => {
        const titleLower = String(s.session_title || "").toLowerCase();
        const fmtLower = String(s.format || "").toLowerCase();
        let linkedGroups = Array.isArray(s.linked_volunteer_groups) ? [...s.linked_volunteer_groups] : [];
        let tracks = String(s.tracks_summary || "");

        const ansysWorkshop = isAnsysWorkshop(s);
        if (ansysWorkshop) {
          tracks = removeWorkshopEmail(tracks);
          linkedGroups = linkedGroups.filter((group) => !["registration desk", "volunteer tech support"].includes(norm(group)));
        }

        // Keep Inaugural / Plenary / Cultural strictly mapped to the event volunteer teams
        if (titleLower.includes("inaugur") || titleLower.includes("plenary") || titleLower.includes("cultural") || fmtLower.includes("inaugur")) {
          linkedGroups = linkedGroups.filter((g) => g !== "Guest Hospitality");
        }

        // Convert legacy single-paragraph ANSYS Workshop text from live Sheet into 4 clean bullet points
        if (ansysWorkshop && !tracks.includes("\n- ")) {
          tracks = [
            "- Morning Lectures: Introduction to Ansys Fluent & Discovery, latest Fluent updates, and MSMD battery modeling.",
            "- Morning Hands-On Workshops: Geometry creation/repair in Discovery, Mixing Tee single-window workflow, and 1P3S battery cell & pack simulations.",
            "- Afternoon Sessions: Two-way FSI simulation of a hyper-elastic beam and dynamic meshing (store separation using overset approach).",
            "- Conducted By: Ansys (part of Synopsys) & infinipoint.ai (Shri. Vivek Kumar)."
          ].join("\n");
        }

        const paperIds = (PAPER_REVISIONS[s.slot_id] || []).reduce(revisePaperIds, s.paper_ids);
        const sessionTracks = getParallelTracks({ ...s, paper_ids: paperIds });
        if (sessionTracks.length) {
          const listedHalls = new Set(Object.values(TRACK_HALLS).map((hall) => hall.group));
          const assignedHalls = new Set(sessionTracks.map((track) => TRACK_HALLS[track.venue_code]?.group));
          linkedGroups = linkedGroups.filter((group) => !listedHalls.has(group) || assignedHalls.has(group));
        }

        return {
          ...s,
          ...(s.slot_id === "S002" ? { start_time: "09:45", end_time: "11:15" } : {}),
          session_title: normalizeParallelSessionLabel(s.session_title),
          linked_volunteer_groups: linkedGroups,
          paper_ids: paperIds,
          tracks_summary: tracks,
          public_notes: ansysWorkshop ? removeWorkshopEmail(s.public_notes) : s.public_notes
        };
      }).sort((a, b) =>
        String(a.day_key || "").localeCompare(String(b.day_key || "")) ||
        String(a.start_time || "").localeCompare(String(b.start_time || "")) ||
        Number(b.slot_id === "D1-BREAKFAST") - Number(a.slot_id === "D1-BREAKFAST")
      );
    }
    if (Array.isArray(dataset.people)) {
      attachProgrammeChairs(dataset);
      attachProgrammePresenters(dataset);
    }
    return dataset;
  }

  function attachProgrammeChairs(dataset) {
    const peopleByName = new Map();
    for (const person of dataset.people) {
      const key = paymentNameKey(person.name);
      if (!peopleByName.has(key)) peopleByName.set(key, []);
      peopleByName.get(key).push(person);
    }
    for (const slot of dataset.schedule || []) {
      for (const track of getParallelTracks(slot)) {
        for (const { field, group } of CHAIR_ROLES) {
          for (const name of (track[field] || "").split("/").map((value) => value.trim())) {
            if (!name || /^to be announced$/i.test(name)) continue;
            const programmeName = paymentNameKey(name);
            const key = CHAIR_NAME_ALIASES[programmeName] || programmeName;
            const matches = peopleByName.get(key) || [];
            const attendeeMatches = matches.filter(isAttendee);
            let person = matches.length === 1 ? matches[0] : attendeeMatches.length === 1 ? attendeeMatches[0] : null;
            if (!person) {
              person = {
                person_id: "programme-chair-" + key,
                name,
                primary_category: "Programme",
                all_categories: ["Programme"],
                roles: []
              };
              peopleByName.set(key, [person]);
              dataset.people.push(person);
            }
            const profile = programmeChairProfile(name);
            person.photo_url = profile.photo_url || person.photo_url;
            person.linkedin_url = profile.linkedin_url || person.linkedin_url;
            person.scholar_url = profile.scholar_url || person.scholar_url;
            person.public_email = (person.person_id === "P002" && canonicalNameKey(person.name) === "suman chakraborty")
              ? ""
              : (person.public_email || profile.public_email);
            person.department_or_affiliation ||= profile.affiliation;
            person.chairAssignments ||= {};
            person.chairAssignments[group] ||= [];
            person.chairAssignments[group].push({
              title: track.title,
              date: slot.date,
              day: slot.day_key,
              time: slot.start_time,
              end: slot.end_time,
              venue: TRACK_HALLS[track.venue_code]?.label || slot.venue_full
            });
          }
        }
      }
    }
  }

  function attachProgrammePresenters(dataset) {
    const slots = new Map((dataset.schedule || []).map((slot) => [slot.slot_id, slot]));
    for (const [key, entries] of state.attendeePresentations) {
      const name = entries[0].attendee;
      const candidate = { name, person_id: "programme-presenter-" + key, primary_category: "Programme",
        all_categories: ["Programme"], programmePresenter: true };
      if (!contributedTalksFor(candidate, slots).length) continue;
      const matches = dataset.people.filter((person) => paymentNameKey(person.registration_name || person.name) === key);
      const attendeeMatches = matches.filter(isAttendee);
      const person = matches.length === 1 ? matches[0] : attendeeMatches.length === 1 ? attendeeMatches[0] : null;
      if (person) person.programmePresenter = true;
      else if (!matches.length) {
        const vp = verifiedPresenterProfile(name, entries[0]?.paper_id);
        dataset.people.push({
          ...candidate,
          photo_url: normalizePhotoUrl(vp.photo_url || ""),
          linkedin_url: vp.linkedin_url || "",
          scholar_url: vp.scholar_url || "",
          public_email: vp.public_email || "",
          department_or_affiliation: vp.affiliation || ""
        });
      }
    }
  }

  function renderCoauthorBadge(person) {
    const entries = state.attendeePresentations.get(paymentNameKey(person.registration_name || person.name));
    return entries?.some((entry) => entry.scheduled_presenter) ? '<span class="badge tone-blue">Co-author</span>' : "";
  }

  function renderChairBadges(person) {
    return CHAIR_ROLES.filter(({ group }) => person.chairAssignments?.[group])
      .map(({ label }) => `<span class="badge tone-blue">${label}</span>`).join("");
  }

  function getInitials(name) {
    const cleaned = String(name || "")
      .replace(/^(prof\.?|dr\.?|shri\.?|mr\.?|ms\.?|mrs\.?)\s+/i, "")
      .trim();
    const parts = cleaned.split(/\s+/).filter(Boolean);
    if (!parts.length) return "?";
    if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
    return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
  }

  function avatarToneClass(cat) {
    const c = (cat || "").toLowerCase();
    if (c.includes("chief") || c.includes("convener") || c.includes("secretary") || c.includes("treasurer")) {
      return "av-chief";
    }
    if (c.includes("speaker")) return "av-speaker";
    if (c.includes("technical")) return "av-comm";
    if (c.includes("volunteer")) return "av-vol";
    return "av-part";
  }

  function renderAvatar(person, sizeClass) {
    const initials = esc(getInitials(person.name));
    const tone = avatarToneClass(person.primary_category);
    const photo = normalizePhotoUrl(person.photo_url);
    if (photo) {
      return `
        <button type="button" class="avatar ${sizeClass} ${tone} avatar-zoomable" data-photo-src="${esc(photo)}" data-photo-name="${esc(person.name || "")}" aria-label="View profile photo of ${esc(person.name || "person")}">
          <img src="${esc(photo)}" alt="${esc(person.name)}" loading="lazy" onerror="this.style.display='none';this.nextElementSibling.style.display='flex';this.parentElement.classList.remove('avatar-zoomable');this.parentElement.removeAttribute('data-photo-src');">
          <span class="avatar-fallback" style="display:none;">${initials}</span>
        </button>
      `;
    }
    return `
      <span class="avatar ${sizeClass} ${tone}">
        <span class="avatar-fallback">${initials}</span>
      </span>
    `;
  }

  const ACCOMMODATION_SECTIONS = {
    tgh: "TGH Accommodation",
    male: "Male Accommodation",
    female: "Female Accommodation"
  };
  const ACCOMMODATION_VENUE_IDS = { tgh: "V009", male: "V006", female: "V010" };
  const REGISTRATION_FEE_SECTION = "Registration fee payments";
  const ACCOMMODATION_CONTACT_SECTION = "Accommodation contacts";

  function paymentNameKey(name) {
    return canonicalNameKey(name).replace(/^miss\s+/, "").replace(/[^\p{L}\p{N}]/gu, "");
  }

  function renderFeeStatus(status, label, iconOnly = false) {
    const paid = status === "Paid";
    const unpaid = status === "Unpaid";
    const text = label + (paid ? " paid" : unpaid ? " unpaid" : " payment not yet confirmed");
    const tone = paid ? "reg-yes" : unpaid ? "reg-no" : "reg-pending";
    const icon = paid ? SVG.checkCircle : unpaid ? SVG.xCircle : "?";
    return iconOnly
      ? `<span class="reg-badge fee-status-icon ${tone}" role="img" aria-label="${esc(text)}" title="${esc(text)}"><span aria-hidden="true">₹</span>${icon}</span>`
      : `<span class="reg-pill ${tone}">${esc(text)}</span>`;
  }

  function privatePaperPayment(paperId) {
    return state.mode === "ops" && state.loggedInEmail ? state.data?.paper_payments?.[paperId] : undefined;
  }

  function renderRegistrationFee(person, iconOnly) {
    if (state.mode !== "ops" || !state.loggedInEmail) return "";
    const entries = state.attendeePresentations.get(paymentNameKey(person.registration_name || person.name));
    if (entries?.some(({ paperId }) => {
      const payment = privatePaperPayment(paperId);
      return payment?.payer || payment?.coauthor_payment_confirmed ||
        payment?.upi_transaction_id || payment?.reference_ids?.length;
    })) {
      return renderFeeStatus("Paid", "Paper registration fee", iconOnly);
    }
    if (isScheduledKeynote(person) || person.chairAssignments?.sessionChairs) return "";
    if (!isAttendee(person)) return "";
    return renderFeeStatus(person.registration_fee_status, "Registration fee", iconOnly);
  }

  const CONTACT_PATTERN = /[a-z0-9._%+-]+@[a-z0-9-]+(?:\.[a-z0-9-]+)+|(?<![\w\d])(?:\+91[- ]?\d{10}|\(0\d{4}\)\s*\d{6}|0\d{4}-\d{6}|\d{10})(?!\d)/gi;

  function renderContactIcon(kind, target, label) {
    const prefix = { call: "tel:", wa: "https://wa.me/", mail: "mailto:" }[kind];
    const icon = { call: SVG.phone, wa: SVG.whatsapp, mail: SVG.mail }[kind];
    const external = kind === "wa" ? ' target="_blank" rel="noopener"' : "";
    return `<a class="icon-action act-${kind}" href="${esc(prefix + target)}" aria-label="${esc(label)}" title="${esc(label)}"${external}>${icon}</a>`;
  }

  function renderOfficialContact(value, label, showValues = false) {
    const contacts = [...new Set(String(value || "").match(CONTACT_PATTERN) || [])];
    const numberOfPhones = contacts.filter((entry) => !entry.includes("@")).length;
    let phoneIndex = 0;
    return contacts.map((contact) => {
      if (contact.includes("@")) {
        return showValues ? `<a href="mailto:${esc(contact)}">${esc(contact)}</a>`
          : renderContactIcon("mail", contact, "Email " + label);
      }
      const digits = contact.replace(/\D/g, "");
      phoneIndex += 1;
      const suffix = numberOfPhones > 1 ? " (" + phoneIndex + ")" : "";
      const number = digits.startsWith("0") ? digits : "+" + (digits.length === 10 ? "91" : "") + digits;
      return showValues ? `<a href="tel:${esc(number)}">${esc(contact.replace(/^\+91(?=\d)/, "+91 "))}</a>`
        : renderContactIcon("call", number, "Call " + label + suffix);
    }).join("");
  }

  function renderTextWithContactIcons(value) {
    const text = String(value || "");
    let content = "";
    let previousEnd = 0;
    for (const match of text.matchAll(CONTACT_PATTERN)) {
      content += esc(text.slice(previousEnd, match.index)) + renderOfficialContact(match[0], "contact");
      previousEnd = match.index + match[0].length;
    }
    return content + esc(text.slice(previousEnd));
  }

  function renderFooterContacts() {
    const conference = state.data?.conference || {};
    const phone = conference.official_phone || "03222-282918";
    const email = conference.official_email || "orgsecymech@mech.iitkgp.ac.in";
    els.footerHelpline.innerHTML = `<span>Official Helpline</span>
      ${renderOfficialContact(phone + " " + email, "the conference helpline")}
      <a href="https://mmmpm2026.in" target="_blank" rel="noopener">mmmpm2026.in</a>`;
  }

  function profileActionIcons(person) {
    const btns = [];
    const liUrl = String(person.linkedin_url || "").trim();
    if (/^https:\/\/(?:[a-z]{2,3}\.)?linkedin\.com\/in\/[a-z0-9_%\-]+\/?$/i.test(liUrl)) {
      btns.push(
        `<a class="icon-action act-li" href="${esc(liUrl)}" target="_blank" rel="noopener" title="LinkedIn profile" aria-label="LinkedIn profile of ${esc(person.name)}">${SVG.linkedin}</a>`
      );
    }

    const gsUrl = String(person.scholar_url || "").trim();
    if (/^https:\/\/scholar\.google\.(?:com|(?:co\.|com\.)?[a-z]{2})\/citations\?(?:[^#\s&]+&)*user=[\w-]+(?:&[^#\s]*)?$/i.test(gsUrl)) {
      btns.push(
        `<a class="icon-action act-gs" href="${esc(gsUrl)}" target="_blank" rel="noopener" title="Google Scholar profile" aria-label="Google Scholar profile of ${esc(person.name)}">${SVG.scholar}</a>`
      );
    }
    return btns;
  }

  function organizerChairPhone(name) {
    if (state.mode !== "ops" || !state.loggedInEmail) return "";
    const key = canonicalNameKey(name).replace(/[^a-z0-9]/g, "");
    const identity = CHAIR_NAME_ALIASES[key] || key;
    const matches = new Set(Object.keys(state.data?.chair_phones || {})
      .filter((candidate) => (CHAIR_NAME_ALIASES[candidate] || candidate) === identity)
      .map((candidate) => state.data.chair_phones[candidate])
      .filter((phone) => /^[+][0-9]{10,15}$/.test(phone || "")));
    return matches.size === 1 ? matches.values().next().value : "";
  }

  function renderProgrammePerson(name, role, { person, profile = {} } = {}) {
    const displayName = String(name || "").trim();
    if (!displayName) return "";
    if (/^to be announced$/i.test(displayName)) {
      return '<p class="card-sub">' + esc(role + " to be announced") + '</p>';
    }

    const publicProfile = { ...person, ...profile, name: displayName };
    const affiliation = profile.affiliation || person?.department_or_affiliation || person?.institute;
    const icons = profileActionIcons(publicProfile);
    const publicEmail = (publicProfile.person_id === "P002" && canonicalNameKey(displayName) === "suman chakraborty")
      ? ""
      : ((state.mode === "ops" && state.loggedInEmail && publicProfile.email) || publicProfile.public_email || "");
    if (/^[a-z0-9._%+-]+@[a-z0-9-]+(?:\.[a-z0-9-]+)+$/i.test(publicEmail)) {
      icons.unshift(renderContactIcon("mail", publicEmail, "Email " + displayName));
    }
    if (/^(Session|Track) chair$/i.test(role)) {
      const phone = organizerChairPhone(displayName);
      if (phone) icons.unshift(renderContactIcon("call", phone, "Call " + displayName));
    }
    return `<div class="programme-person mini-person-row">
      <div class="mini-person-top">
        <div class="person-head">
          ${renderAvatar(publicProfile, "avatar-sm")}
          <div class="person-head-text">
            <div class="programme-person-role">${esc(role)}</div>
            ${person?.person_id ? `<button type="button" class="mini-person-name programme-person-name"
              data-open-kind="person" data-open-id="${esc(person.person_id)}">${esc(displayName)}</button>`
              : `<strong class="mini-person-name">${esc(displayName)}</strong>`}
            ${affiliation ? `<div class="muted-text mini-person-sub">${esc(affiliation)}</div>` : ""}
          </div>
        </div>
      </div>
      ${icons.length ? `<div class="icon-actions">${icons.join("")}</div>` : ""}
    </div>`;
  }

  function verifiedPresenterProfile(name, paperId) {
    const key = canonicalNameKey(name);
    const unprefixed = key.replace(/^miss\s+/, "");
    const directory = state.verifiedProfiles.attendees;
    const profile = directory?.[key] || directory?.[unprefixed] || {};
    const paperProfile = state.verifiedProfiles.programme?.presenters?.[paperId];
    return paperProfile?.name_key === unprefixed ? { ...profile, ...paperProfile } : profile;
  }

  function renderActionIcons(person, options = {}) {
    const showCopy = Boolean(options.showCopy);
    const includeDuties = options.includeDuties !== false;
    const showOps = state.mode === "ops";
    const btns = [];

    if (showOps && includeDuties && isMainVolunteer(person)) {
      btns.push(
        `<button type="button" class="icon-action act-duties" data-open-duties-person="${esc(person.person_id)}" title="Roles & Responsibilities" aria-label="View Roles and Responsibilities for ${esc(person.name)}">${SVG.clipboard}</button>`
      );
    }

    const chairPhone = person.chairAssignments ? organizerChairPhone(person.name) : "";
    if (chairPhone && !person.phone) {
      btns.push(renderContactIcon("call", chairPhone, "Call " + person.name));
    }
    if (showOps && person.phone) {
      const digits = String(person.phone).replace(/\D/g, "");
      const international = digits.length === 10 ? "91" + digits : digits;
      if (international) {
        btns.push(renderContactIcon("call", "+" + international, "Call " + person.name));
        if (showCopy) {
          btns.push(`<button type="button" class="icon-action act-copy" data-copy="${esc(person.phone)}" title="Copy phone number" aria-label="Copy phone number">${SVG.copy}</button>`);
        }
        if (!isAttendee(person) || isVolunteer(person)) {
          btns.push(renderContactIcon("wa", person.whatsapp || international, "WhatsApp " + person.name));
        }
      }
    }

    const workshopEmail = options.workshopEmail;
    if (workshopEmail) {
      btns.push(renderContactIcon("mail", workshopEmail, "Email the ANSYS workshop team"));
    }
    const email = person.person_id === "P002" && canonicalNameKey(person.name) === "suman chakraborty"
      ? "" : (showOps && person.email) || person.public_email;
    if (/^[a-z0-9._%+-]+@[a-z0-9-]+(?:\.[a-z0-9-]+)+$/i.test(email || "") && norm(email) !== norm(workshopEmail)) {
      btns.push(renderContactIcon("mail", email, "Email " + person.name));
    }

    btns.push(...profileActionIcons(person));

    if (!btns.length) return "";
    return `<div class="icon-actions">${btns.join("")}</div>`;
  }

  function levenshteinMax1(a, b) {
    if (a === b) return true;
    if (Math.abs(a.length - b.length) > 1) return false;
    let i = 0;
    let j = 0;
    let diffs = 0;
    while (i < a.length && j < b.length) {
      if (a[i] === b[j]) {
        i++;
        j++;
      } else {
        diffs++;
        if (diffs > 1) return false;
        if (a.length > b.length) i++;
        else if (b.length > a.length) j++;
        else {
          i++;
          j++;
        }
      }
    }
    if (i < a.length || j < b.length) diffs++;
    return diffs <= 1;
  }

  function scoreQueryMatch(haystackText, queryStr) {
    const q = norm(queryStr);
    if (!q) return 0;
    const h = norm(haystackText);
    if (!h) return 0;
    if (h.includes(q)) return 100;

    const tokens = q.split(" ").filter(Boolean);
    if (!tokens.length) return 0;
    const hWords = h.split(/[\s,;|()\[\]\/]+/).filter(Boolean);

    let total = 0;
    for (const tok of tokens) {
      if (h.includes(tok)) {
        total += 25;
      } else if (tok.length >= 4 && !/\d/.test(tok) && hWords.some((w) => levenshteinMax1(tok, w))) {
        total += 12;
      } else {
        return 0;
      }
    }
    return total / tokens.length;
  }

  function venueAliases(venueCode, venueFull) {
    const combined = `${venueCode} ${venueFull}`.toLowerCase();
    const extra = [];
    if (/\bg\b/.test(combined) || combined.includes("gargi")) extra.push("gargi g auditorium");
    if (/\bm\b/.test(combined) || combined.includes("maitreyi")) extra.push("maitreyi m auditorium");
    if (combined.includes("v3")) extra.push("v3 hall");
    if (combined.includes("v4")) extra.push("v4 hall");
    if (combined.includes("kalidas")) extra.push("kalidas auditorium main hall");
    if (combined.includes("foyer")) extra.push("foyer poster");
    return extra.join(" ");
  }

  function keynoteSearchText(talk, person = findPersonByName(talk.speaker)) {
    const profile = state.verifiedProfiles.programme?.speakers?.[canonicalNameKey(talk.speaker)];
    return [talk.kind, talk.title, talk.speaker, talk.programme_name, talk.directory_affiliation,
      profile?.affiliation, person && personAffiliationLabel(person)].join(" ");
  }

  function personProgrammeSearchEntries(person) {
    const talks = programmeTalksForPerson(person);
    const entries = talks.map((talk) => ({ title: talk.title, text: keynoteSearchText(talk, person) }));
    if (isAttendee(person) || person.programmePresenter) {
      const presentations = state.attendeePresentations.get(paymentNameKey(person.registration_name || person.name)) || [];
      for (const { paperId } of presentations) {
        entries.push({ title: state.scheduledPapers[paperId]?.title, text: scheduledPaperSearchText(paperId) });
      }
    }
    return entries;
  }

  function personSearchBlob(p) {
    return [
      p.name,
      p.primary_category,
      ...(p.all_categories || []),
      ...(p.roles || []),
      ...(p.groups || []),
      personAffiliationLabel(p),
      p.department_or_affiliation,
      p.institute,
      p.paper_id || "",
      ...personProgrammeSearchEntries(p).map((entry) => entry.text),
      p.public_notes,
      p.phone || "",
      p.email || "",
      p.roll_id || ""
    ].join(" ");
  }

  function scheduledPaperSearchText(id) {
    const paper = state.scheduledPapers[id];
    if (!paper) return id;
    const presenter = paper.presenter || paper.applicant;
    return [id, paper.title, presenter, verifiedPresenterProfile(presenter, id).affiliation].join(" ");
  }

  function scheduleProgrammeSearchEntries(slot) {
    return [
      ...programmeTalksForSlot(slot).map((talk) => ({ title: talk.title, text: keynoteSearchText(talk) })),
      ...(slot.paper_ids || []).map((id) => ({ title: state.scheduledPapers[id]?.title, text: scheduledPaperSearchText(id) })),
      ...postersForSession(slot).map((poster) => ({ title: poster.title, text: posterSearchText(poster) }))
    ];
  }

  function scheduleSearchBlob(s) {
    return [
      s.day_label,
      s.date,
      s.start_time,
      s.end_time,
      s.format,
      s.session_title,
      s.tracks_summary,
      ...getParallelTracks(s).map((track) => track.title),
      ...scheduleProgrammeSearchEntries(s).map((entry) => entry.text),
      s.venue_code,
      s.venue_full,
      venueAliases(s.venue_code, s.venue_full),
      ...(s.linked_speakers || []),
      ...(s.linked_volunteer_groups || []),
      s.public_notes
    ].join(" ");
  }

  function groupSearchBlob(g) {
    return [
      g.group_name,
      g.zone_or_venue,
      ...(g.main_volunteers || []),
      ...(g.co_volunteers || []),
      g.reporting_time,
      g.responsibilities
    ].join(" ");
  }

  function venueSearchBlob(v) {
    return [
      v.category,
      v.title,
      v.location_or_code,
      v.details,
      v.official_contact,
      ...(v.linked_volunteer_groups || [])
    ].join(" ");
  }

  function isOrganizer(p) {
    return (p.all_categories || []).some((c) => ORGANIZING_CATS.includes(c));
  }

  function organizerRank(p) {
    for (let i = 0; i < ORGANIZING_CATS.length; i++) {
      if ((p.all_categories || []).includes(ORGANIZING_CATS[i])) return i;
    }
    return 999;
  }

  function isSpeaker(p) {
    const cats = p.all_categories || [];
    return cats.includes("Speaker") || cats.includes("Chief Guest");
  }

  function isAttendee(p) {
    const cats = p.all_categories || [];
    return cats.includes("Attendee") || cats.includes("Participant");
  }

  function isTechnicalCommittee(p) {
    return (p.all_categories || []).includes("Technical Committee");
  }

  function isVolunteer(p) {
    const cats = p.all_categories || [];
    return cats.includes("Volunteer") || cats.includes("Volunteer Leadership");
  }

  function isMainVolunteer(p) {
    if (!p) return false;
    const cats = p.all_categories || [];
    if (p.primary_category === "Volunteer Leadership" || cats.includes("Volunteer Leadership")) {
      return true;
    }
    return (p.roles || []).some((r) => /main volunteer|\blead\b|\bhead\b/i.test(r));
  }

  function renderDutiesButton(person, asPill) {
    if (state.mode !== "ops" || !isMainVolunteer(person)) return "";
    if (asPill) {
      return `
        <button type="button" class="duties-pill-btn" data-open-duties-person="${esc(person.person_id)}">
          ${SVG.clipboard}
          <span>Roles & Responsibilities</span>
        </button>
      `;
    }
    return `
      <button type="button" class="icon-action act-duties" data-open-duties-person="${esc(person.person_id)}" title="Roles & Responsibilities" aria-label="View Roles and Responsibilities for ${esc(person.name)}">
        ${SVG.clipboard}
      </button>
    `;
  }

  function categoryBadgeClass(cat) {
    const c = (cat || "").toLowerCase();
    if (c.includes("chief") || c.includes("convener") || c.includes("secretary") || c.includes("treasurer")) {
      return "cat-chief";
    }
    if (c.includes("speaker")) return "cat-speaker";
    if (c.includes("volunteer")) return "cat-vol";
    if (c.includes("participant") || c.includes("attendee")) return "cat-part";
    return "";
  }

  function setModeUI(mode, email) {
    const sessionChanged = state.mode !== mode || (email !== undefined && state.loggedInEmail !== email);
    state.mode = mode;
    if (email !== undefined) state.loggedInEmail = email;
    if (sessionChanged) {
      organizerPushGrant = undefined;
      backgroundPush.sync();
    }
    if (mode === "ops") {
      els.opsBanner.classList.remove("hidden");
      if (els.opsBannerText) {
        els.opsBannerText.textContent = "Organizer & Volunteer Mode";
      }
      els.opsBtn.classList.add("ops-unlocked");
      els.opsBtnText.textContent = "Organizer Mode";
      if (els.broadcastComposerBox) els.broadcastComposerBox.classList.remove("hidden");
      if (els.broadcastLoginPrompt) els.broadcastLoginPrompt.classList.add("hidden");
    } else {
      state.loggedInEmail = "";
      els.opsBanner.classList.add("hidden");
      els.opsBtn.classList.remove("ops-unlocked");
      els.opsBtnText.textContent = "Organizer Login";
      if (els.broadcastComposerBox) els.broadcastComposerBox.classList.add("hidden");
      if (els.broadcastLoginPrompt) els.broadcastLoginPrompt.classList.remove("hidden");
    }
    renderBroadcastBanner();
  }

  function updateAttendeeCount() {
    if (els.participantsPill && state.data && Array.isArray(state.data.people)) {
      const attendeesCount = state.data.people.filter((person) =>
        isAttendee(person) || isScheduledKeynote(person) || person.chairAssignments || person.programmePresenter).length;
      els.participantsPill.textContent = attendeesCount > 0 ? `Attendees (${attendeesCount})` : "Attendees";
    }
  }

  async function loadPublicLookup(url, options = {}) {
    try {
      const res = await fetch(url, { cache: "no-store", ...options });
      if (res.ok) return await res.json();
    } catch (_) {}
    return {};
  }

  async function refreshScheduleSupplement() {
    const supplement = await loadPublicLookup("./data/schedule_supplement.json", { signal: AbortSignal.timeout(8_000) });
    if (Array.isArray(supplement.sessions) || supplement.updates) state.scheduleSupplement = supplement;
  }

  function savedOrganizerAccess(operation, value) {
    return new Promise((resolve, reject) => {
      const request = indexedDB.open("m3pm_organizer_access", 1);
      request.onupgradeneeded = () => request.result.createObjectStore("credentials");
      request.onerror = () => reject(request.error);
      request.onsuccess = () => {
        const db = request.result;
        const tx = db.transaction("credentials", operation === "get" ? "readonly" : "readwrite");
        const store = tx.objectStore("credentials");
        const access = operation === "put" ? store.put(value, "device") : store[operation]("device");
        tx.oncomplete = () => { db.close(); resolve(access.result); };
        tx.onabort = () => { db.close(); reject(tx.error); };
      };
    });
  }

  function getOpsCredentials() {
    return state.rememberedOps ? { remember_token: state.rememberedOps.token } :
      { email: state.loggedInEmail, pin: state.sessionPin };
  }

  function hasOpsCredentials() {
    return Boolean(state.rememberedOps || state.sessionPin);
  }

  async function restoreOrganizerAccess() {
    try {
      const access = await savedOrganizerAccess("get");
      if (!access) return false;
      if (access.expires <= Date.now() || access.url !== getAppsScriptUrl()) {
        await savedOrganizerAccess("delete");
        return false;
      }
      state.rememberedOps = access;
      if (await syncOpsData(true)) return true;
    } catch (_) {}
    return false;
  }

  function applyTrackPaperRevisions(trackTable) {
    for (const [slotId, revisions] of Object.entries(PAPER_REVISIONS)) {
      for (const revision of revisions) {
        const track = trackTable[slotId]?.find((item) => item.venue_code === revision.venue);
        if (track) track.paper_ids = revisePaperIds(track.paper_ids, revision);
      }
    }
  }

  function cacheOpsDirectory() {
    const snapshot = { ...state.data };
    delete snapshot.paper_payments;
    delete snapshot.chair_phones;
    sessionStorage.setItem(CACHE_OPS_KEY, JSON.stringify(snapshot));
  }

  async function loadInitialData() {
    [state.enrichment, state.verifiedProfiles, state.scheduledPapers, state.parallelTracks, state.venueContacts, state.keynoteTalks, state.posterPresentations, state.attendeePresentations, state.talkAbstracts, state.speakerBios, state.scheduleSupplement] = await Promise.all([
      loadPublicLookup("./data/profiles_enrichment.json"),
      loadPublicLookup("./data/verified_directory_profiles.json"),
      loadPublicLookup("./data/scheduled_papers.json"),
      loadPublicLookup("./data/parallel_tracks.json").then((tracks) => {
        applyTrackPaperRevisions(tracks);
        return tracks;
      }),
      loadPublicLookup("./data/venue_contacts.json"),
      loadPublicLookup("./data/keynote_talks.json"),
      loadPublicLookup("./data/poster_presentations.json"),
      loadPublicLookup("./data/attendee_presentations.json").then((papers) => {
        state.attendeePapers = papers;
        return indexAttendeePresentations(papers);
      }),
      loadPublicLookup("./data/talk_abstracts.json"),
      loadPublicLookup("./data/speaker_bios.json"),
      loadPublicLookup("./data/schedule_supplement.json")
    ]);

    const opsSession = sessionStorage.getItem(CACHE_OPS_KEY);
    if (opsSession) {
      try {
        const parsed = JSON.parse(opsSession);
        const pin = sessionStorage.getItem(CACHE_OPS_PIN_KEY);
        if (pin && parsed?.mode === "ops" && Array.isArray(parsed.people)) {
          state.sessionPin = pin;
          delete parsed.paper_payments;
          delete parsed.chair_phones;
          state.data = applyEnrichment(parsed, true);
          cacheOpsDirectory();
          setModeUI("ops", parsed.logged_in_email || localStorage.getItem(LAST_EMAIL_KEY) || "");
          updateAttendeeCount();
          processIncomingBroadcasts(state.data.broadcasts || []);
          if (state.sessionPin) {
            syncOpsData(true);
          }
          return;
        }
      } catch (_) {}
    }

    restorePublicCache();
    if (await restoreOrganizerAccess()) return;

    const liveUrl = getAppsScriptUrl();
    const liveSync = liveUrl ? syncPublicData(liveUrl) : null;
    if (!state.data || !liveUrl) {
      const snapshot = await loadPublicLookup(SNAPSHOT_URL);
      if (!state.data || !liveUrl) applyPublicPayload(snapshot, false);
    }
    await liveSync;
  }

  async function clearRememberedOrganizer() {
    let access = state.rememberedOps;
    state.rememberedOps = null;
    try {
      access ||= await savedOrganizerAccess("get");
      await savedOrganizerAccess("delete");
    } catch (_) {}
    if (!access || access.url !== getAppsScriptUrl()) return;
    fetch(access.url, {
      method: "POST",
      headers: { "Content-Type": "text/plain;charset=utf-8" },
      body: JSON.stringify({ action: "forget_ops_session", remember_token: access.token }),
      keepalive: true
    }).catch(() => {});
  }

  async function signOutOfOps() {
    clearRememberedOrganizer();
    sessionStorage.removeItem(CACHE_OPS_KEY);
    sessionStorage.removeItem(CACHE_OPS_PIN_KEY);
    state.sessionPin = "";
    if (els.broadcastFeedback) els.broadcastFeedback.classList.add("hidden");
    state.data = null;
    els.dutiesModal.classList.add("hidden");
    els.dutiesBody.replaceChildren();
    els.detailModal.classList.add("hidden");
    els.detailBody.replaceChildren();
    hideNavigationPanels();
    navigationPanel = null;
    if (state.activeTab === "accommodation") {
      state.activeTab = "attendees";
      state.accommodationSection = "tgh";
      state.query = "";
      els.searchInput.value = "";
    }
    setModeUI("public", "");
    recordNavigation(true);
    if (!restorePublicCache()) render();
    renderBroadcastBanner();
    renderBroadcastFeed();
    if (!(await syncPublicData()) && !state.data) {
      applyPublicPayload(await loadPublicLookup(SNAPSHOT_URL), false);
    }
  }

  function restorePublicCache() {
    try {
      return applyPublicPayload(JSON.parse(localStorage.getItem(CACHE_PUBLIC_KEY)), true);
    } catch (_) {
      return false;
    }
  }

  async function syncOpsData(silent = true) {
    const appsUrl = getAppsScriptUrl();
    const { sessionPin, loggedInEmail, rememberedOps } = state;
    const request = ++broadcastRequest;
    if (!appsUrl || !hasOpsCredentials()) return false;
    if (rememberedOps && rememberedOps.expires <= Date.now()) {
      await signOutOfOps();
      return false;
    }
    try {
      const res = await fetch(appsUrl, {
        method: "POST",
        headers: { "Content-Type": "text/plain;charset=utf-8" },
        body: JSON.stringify({
          mode: "ops",
          ...getOpsCredentials(),
          silent: Boolean(silent)
        })
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const json = await res.json();
      if (state.sessionPin !== sessionPin || state.rememberedOps !== rememberedOps ||
          state.loggedInEmail !== loggedInEmail) return false;
      if (rememberedOps && json?.error === "INVALID_REMEMBERED_SESSION") {
        await signOutOfOps();
        return false;
      }
      if (json && json.ok && json.mode === "ops" && Array.isArray(json.people)) {
        json.logged_in_email = json.logged_in_email || loggedInEmail;
        state.data = applyEnrichment(reconcileDirectoryBroadcasts(json, request), true);
        if (!rememberedOps) cacheOpsDirectory();
        setModeUI("ops", json.logged_in_email);
        updateAttendeeCount();
        processIncomingBroadcasts(state.data.broadcasts || []);
        render();
        return true;
      }
    } catch (_) {}
    return false;
  }

  function applyPublicPayload(payload, saveToCache) {
    if (state.mode === "ops" || payload?.mode !== "public" || !Array.isArray(payload.people)) return false;

    state.data = applyEnrichment(payload, false);
    if (saveToCache) localStorage.setItem(CACHE_PUBLIC_KEY, JSON.stringify(state.data));
    setModeUI("public");
    updateAttendeeCount();
    processIncomingBroadcasts(state.data.broadcasts || []);
    render();
    return true;
  }

  async function syncPublicData(target = getAppsScriptUrl() || SNAPSHOT_URL) {
    const request = ++broadcastRequest;
    try {
      const res = await fetch(target, { cache: "no-store" });
      if (!res.ok) throw new Error("HTTP " + res.status);
      const payload = await res.json();
      if (state.mode === "ops" || payload?.mode !== "public" || !Array.isArray(payload.people)) return false;
      return applyPublicPayload(reconcileDirectoryBroadcasts(payload, request), true);
    } catch (_) {
      return false;
    }
  }

  function isActiveView() {
    return Boolean(state.query.trim() || state.activeFilter || state.activeTab !== "all");
  }

  function updateLayoutState() {
    const active = isActiveView();
    const showAccommodation = state.mode === "ops";
    document.querySelectorAll("[data-ops-section]").forEach((button) =>
      button.classList.toggle("hidden", !showAccommodation));
    const accommodationOption = els.mobileSection.querySelector('option[value="accommodation"]');
    if (showAccommodation && !accommodationOption) {
      els.mobileSection.querySelector('option[value="attendees"]').after(new Option("Accommodation", "accommodation"));
    } else if (!showAccommodation) {
      accommodationOption?.remove();
    }
    document.body.classList.toggle("landing-mode", !active);
    document.body.dataset.view = state.activeTab;
    els.mobileSectionPicker.classList.toggle("hidden", !active);
    els.mobileSection.value = state.activeTab;
    if (els.mobileSection.options.length) {
      els.mobileSection.options[0].textContent = state.query.trim() ? "All results" : "Home";
    }
    els.resultsContainer.classList.toggle("hidden", !active);
    els.filterBar.classList.toggle("hidden", !active);
    els.clearBtn.classList.toggle("hidden", !state.query && !state.activeFilter && state.activeTab === "all");

    els.quickPills.querySelectorAll("button.pill").forEach((btn) => {
      const act = btn.dataset.action;
      const val = btn.dataset.value;
      const isMatch =
        (state.activeFilter && state.activeFilter.type === act && state.activeFilter.value === val) ||
        ((!state.activeFilter || state.activeFilter.type === "venue") && act === "tab" && state.activeTab === val);
      btn.classList.toggle("active", Boolean(isMatch));
    });

    els.filterTabs.querySelectorAll(".tab-btn").forEach((btn) => {
      btn.classList.toggle("active", btn.dataset.tab === state.activeTab);
    });
  }

  function getFilteredResults() {
    if (!state.data) {
      return { people: [], schedule: [], groups: [], venues: [] };
    }
    const q = state.query.trim();
    const f = state.activeFilter;

    let people = state.data.people || [];
    let schedule = state.data.schedule || [];
    let groups = state.data.volunteer_groups || [];
    let venues = state.data.venues_info || [];

    if (f) {
      if (f.type === "venue") {
        venues = venues.filter((venue) => venueCategory(venue)?.id === f.value);
      } else if (f.type === "day") {
        schedule = schedule.filter((s) => s.day_key === f.value);
        people = [];
        groups = [];
        venues = [];
      } else if (f.type === "category") {
        if (f.value === "OrganizingCommittee") {
          people = people.filter(isOrganizer).sort((a, b) => organizerRank(a) - organizerRank(b));
        } else {
          people = people.filter((p) => (p.all_categories || []).includes(f.value));
        }
        schedule = [];
        groups = [];
        venues = [];
      }
    }

    if (q) {
      people = people
        .map((p) => ({ item: p, score: scoreQueryMatch(personSearchBlob(p), q) }))
        .filter((x) => x.score > 0)
        .sort((a, b) => b.score - a.score)
        .map((x) => x.item);

      schedule = schedule
        .map((s) => ({ item: s, score: scoreQueryMatch(scheduleSearchBlob(s), q) }))
        .filter((x) => x.score > 0)
        .sort((a, b) => b.score - a.score)
        .map((x) => x.item);

      groups = groups
        .map((g) => ({ item: g, score: scoreQueryMatch(groupSearchBlob(g), q) }))
        .filter((x) => x.score > 0)
        .sort((a, b) => b.score - a.score)
        .map((x) => x.item);

      venues = venues
        .map((v) => ({ item: v, score: scoreQueryMatch(venueSearchBlob(v), q) }))
        .filter((x) => x.score > 0)
        .sort((a, b) => b.score - a.score)
        .map((x) => x.item);
    }

    return { people, schedule, groups, venues };
  }

  function renderTracksSummary(text, compact) {
    const raw = String(text || "").trim();
    if (!raw) return "";
    const lines = raw.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
    const bulletLines = lines.filter((l) => l.startsWith("- "));
    if (bulletLines.length >= 2) {
      return `<ul class="bullet-list">${bulletLines.map((l) => `<li>${renderTextWithContactIcons(l.slice(2))}</li>`).join("")}</ul>`;
    }
    if (compact) {
      return `<p class="card-snippet">${esc(raw.slice(0, 220))}${raw.length > 220 ? "..." : ""}</p>`;
    }
    return `<p style="white-space: pre-line; margin:0;">${renderTextWithContactIcons(raw)}</p>`;
  }

  function dayThemeClass(dayKey) {
    const k = String(dayKey || "").toLowerCase();
    if (k === "day1" || k === "day2" || k === "day3" || k === "day4") {
      return `day-theme-${k}`;
    }
    return "day-theme-day1";
  }

  function renderScheduleCard(s) {
    const tracks = getParallelTracks(s);
    const mealBreakClass = s.format === "Logistics" &&
      /^(?:breakfast|coffee break|coffee service during the plenary|lunch|(?:gala )?dinner)$/i.test(s.session_title)
      ? " schedule-card-meal" : "";
    return `
      <article class="card schedule-card ${dayThemeClass(s.day_key)}${mealBreakClass}" ${s.format === "Logistics" ? "" : `data-kind="schedule" data-id="${esc(s.slot_id)}"`}>
        <div class="card-top">
          <div>
            <h3 class="card-title">${esc(s.session_title)}</h3>
            <p class="card-sub">${esc([s.day_label + " (" + s.date + ")", s.venue_full].filter(Boolean).join(" | "))}</p>
          </div>
          <div class="card-top-meta">
            ${tracks.length ? `
              <button type="button" class="icon-action act-bell" data-choose-track-alert="${esc(s.slot_id)}"
                title="Choose a track reminder" aria-label="Choose a track reminder for ${esc(s.session_title)}">${SVG.bell}</button>
            ` : s.format === "Logistics" ? "" : renderReminderBell(s)}
            <span class="badge cat-time">${esc(s.start_time)}${s.end_time ? " - " + esc(s.end_time) : ""}</span>
          </div>
        </div>
        ${state.query.trim() ? renderMatchedProgrammeTitle(scheduleProgrammeSearchEntries(s)) : ""}
      </article>
    `;
  }

  function renderScheduleSection(slots) {
    const dayOrder = ["day1", "day2", "day3", "day4"];
    const groups = new Map();
    slots.forEach((s) => {
      const k = s.day_key || "day1";
      if (!groups.has(k)) groups.set(k, []);
      groups.get(k).push(s);
    });

    const orderedKeys = [
      ...dayOrder.filter((k) => groups.has(k)),
      ...[...groups.keys()].filter((k) => !dayOrder.includes(k))
    ];

    const blocks = orderedKeys.map((k) => {
      const daySlots = groups.get(k);
      const first = daySlots[0];
      const theme = dayThemeClass(k);
      return `
        <section class="day-group ${theme}">
          <div class="day-divider">
            <span class="day-divider-pill">${esc(first.day_label || k)}</span>
            <span class="day-divider-date">${esc(first.date || "")}</span>
            <span class="day-divider-line" aria-hidden="true"></span>
            <span class="day-divider-count">${daySlots.length} session${daySlots.length === 1 ? "" : "s"}</span>
          </div>
          <div class="cards-grid">${daySlots.map(renderScheduleCard).join("")}</div>
        </section>
      `;
    });

    return `<div class="section-heading">Schedule (${slots.length})</div>${blocks.join("")}`;
  }

  function personToneClass(person) {
    if (isSpeaker(person)) return "tone-blue";
    if (isOrganizer(person) || isTechnicalCommittee(person)) return "tone-pink";
    if (isAttendee(person)) return "tone-violet";
    return isVolunteer(person) ? "tone-green" : "";
  }

  function personAffiliationLabel(person) {
    switch (canonicalNameKey(person.name)) {
      case "ajay kumar sood":
        return "Principal Scientific Adviser to the Government of India";
      case "suman chakraborty":
        return "Director, IIT Kharagpur";
      default:
        return [person.department_or_affiliation, person.institute].filter(Boolean).join(", ");
    }
  }

  function renderPersonCard(p, { displayName = p.name } = {}) {
    return `
      <article class="card ${personToneClass(p)}" data-kind="person" data-id="${esc(p.person_id)}">
        <div class="card-top">
          <div class="person-head">
            ${renderAvatar(p, "avatar-md")}
            <div class="person-head-text">
              <h3 class="card-title">${esc(displayName)}</h3>
              <p class="card-sub">${esc(personAffiliationLabel(p))}</p>
            </div>
          </div>
          <div class="card-top-meta">
            ${renderChairBadges(p)}
            ${renderCoauthorBadge(p)}
            ${renderRegistrationFee(p, true)}
            <span class="badge ${categoryBadgeClass(p.primary_category)}">${esc(p.primary_category)}</span>
          </div>
        </div>
        ${state.query.trim() ? renderMatchedProgrammeTitle(personProgrammeSearchEntries(p)) : ""}
        <div class="card-footer-row">
          <div class="badge-row" style="margin-top:0;">
            ${(p.roles || []).map((r) => `<span class="badge">${esc(r)}</span>`).join("")}
            ${p.paper_id ? `<span class="paper-chip">${esc(p.paper_id)}</span>` : ""}
          </div>
          ${renderActionIcons(p, { includeDuties: true })}
        </div>
      </article>
    `;
  }

  function renderGroupCard(g) {
    const openBadge = state.mode === "ops" && g.open_slots > 0
      ? `<span class="badge cat-open">${g.open_slots} Open Slot(s)</span>`
      : "";
    const hasLeads = Boolean(g.main_volunteers?.length);
    const showCoList = Boolean(hasLeads && g.co_volunteers?.length);
    const leadRows = getVolunteerRoster(g.group_name, !hasLeads).map((person) => {
      return `
        <div class="group-lead-row">
          ${renderAvatar(person, "avatar-md")}
          <div class="group-lead-text">
            <div class="group-lead-name">${esc(person.name)}</div>
            ${renderActionIcons(person, { includeDuties: false })}
          </div>
        </div>
      `;
    }).join("");

    return `
      <article class="card group-card tone-green" data-kind="group" data-id="${esc(g.group_id)}">
        <div class="card-top">
          <div class="group-leads-stack">
            ${leadRows || `<div class="group-lead-name">Volunteer Slot Open</div>`}
          </div>
          <div class="card-top-meta">
            <span class="badge cat-vol">${g.filled_count} Assigned</span>
          </div>
        </div>
        <div class="group-role-block">
          <div class="group-role-title">${esc(g.group_name)}</div>
        </div>
        ${(showCoList || openBadge) ? `
          <div class="badge-row">
            ${showCoList ? g.co_volunteers.map((c) => `<span class="badge">Co: ${esc(c)}</span>`).join("") : ""}
            ${openBadge}
          </div>
        ` : ""}
        ${state.mode === "ops" ? `
          <div class="card-footer-row">
            <button type="button" class="duties-pill-btn" data-open-duties-group="${esc(g.group_id)}">
              ${SVG.clipboard}
              <span>Roles & Responsibilities</span>
            </button>
          </div>
        ` : ""}
      </article>
    `;
  }

  function googleMapsSearchUrl(q) {
    return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(String(q || "").trim())}`;
  }

  function getVenueMapLinks(v) {
    if (!v) return [];
    // The shared pins take precedence over the legacy coordinates in the venue feed.
    const pins = VENUE_MAP_PINS[v.item_id];
    if (pins) {
      return pins.map(({ label, coordinates }) => ({
        label: label + " map",
        url: googleMapsSearchUrl(coordinates.join(",")),
        coords: coordinates.join(", ")
      }));
    }

    const customUrl = String(v.map_url || "").trim();
    const customCoords = String(v.coordinates || "").trim();
    if (customUrl.toLowerCase().startsWith("http")) {
      return [{ label: "Open in Google Maps", url: customUrl, coords: customCoords }];
    }
    if (/^-?\d+(?:\.\d+)?\s*,\s*-?\d+(?:\.\d+)?$/.test(customCoords)) {
      return [{ label: "Open in Google Maps", url: googleMapsSearchUrl(customCoords.replace(/\s+/g, "")), coords: customCoords }];
    }
    const fallbackQuery = [v.title, v.location_or_code, "IIT Kharagpur"].filter(Boolean).join(", ");
    return [{ label: "Open in Google Maps", url: googleMapsSearchUrl(fallbackQuery), coords: "" }];
  }

  function getScheduleVenueMapLinks(session) {
    if (session.venue_code === "VIKRAMSHILA-FOYER") {
      return getVenueMapLinks({ item_id: session.venue_code });
    }
    const venue = `${session.venue_code || ""} ${session.venue_full || ""}`;
    if (/kalidas/i.test(venue) || /^foyer$/i.test(session.venue_code || "")) {
      return getVenueMapLinks({ item_id: "V002" });
    }

    const codeList = String(session.venue_code || "").toUpperCase().split(/\s*\+\s*/);
    const codes = [
      ["G", /\bgargi\b/i],
      ["M", /\b(?:maitree|maitrayee|maitreyi)\b/i],
      ["V3", /\bV3\b/i],
      ["V4", /\bV4\b/i],
    ].filter(([code, match]) => codeList.includes(code) || match.test(venue));
    if (codes.length) {
      return codes.flatMap(([code]) => getVenueMapLinks({ item_id: TRACK_VENUE_IDS[code] }));
    }

    if (!venue.trim() || /^Workshop Venue$/i.test(session.venue_code || "")) {
      return [{ label: "Campus map", url: CAMPUS_MAP_URL }];
    }
    return [{
      label: "Venue map",
      url: googleMapsSearchUrl(`${session.venue_full || session.venue_code}, IIT Kharagpur`)
    }];
  }

  function venueVolunteerGroups(venue) {
    if (venue.item_id === "V002") return [["Registration Desk", "Registration"]];
    if (venue.item_id === "V006") return [["Male Participant Accommodation", "RK Hall accommodation"]];
    if (venue.item_id === "V010") return [["Female Participants Accommodation", "SNIG Hall accommodation"]];
    const hall = TRACK_HALLS[venue.location_or_code];
    return hall ? [[hall.group, "Hall volunteer"]] : [];
  }

  function renderVenueContacts(venue) {
    const groups = venueVolunteerGroups(venue);
    if (!groups.length) {
      const showValues = !venue.contact_name && Boolean(state.venueContacts.venues?.[venue.item_id]?.official_contact);
      const label = venue.contact_label || (venue.category === "Health" ? "Emergency desk" : "Contact");
      const official = renderOfficialContact(venue.official_contact, venue.contact_name || venue.title, showValues);
      return official ? `<div class="venue-contact-line"><strong>${esc(label)}</strong>
        ${venue.contact_name ? `<span>${esc(venue.contact_name)}</span>` : ""} ${official}</div>` : "";
    }

    return groups.map(([group, label]) => {
      const roster = getVolunteerRoster(group, false);
      if (!roster.length) return "";
      return `<div class="venue-contact-line"><strong>${esc(label)}</strong>
        ${roster.map((person) => {
          const listed = state.venueContacts[group]?.[canonicalNameKey(person.name)];
          const phone = String((state.mode === "ops" && person.phone) || listed || "").replace(/\D/g, "");
          const international = phone.length === 10 ? "91" + phone : phone;
          return `<span class="venue-contact-person">${esc(person.name)}
            ${international ? renderContactIcon("call", "+" + international, "Call " + person.name) : ""}
            ${international ? renderContactIcon("wa", international, "WhatsApp " + person.name) : ""}
            ${profileActionIcons(person).join("")}
          </span>`;
        }).join("")}
      </div>`;
    }).join("");
  }

  function renderVenueExplorer(activeFilter) {
    const selected = activeFilter?.type === "venue" ? activeFilter.value : "";
    const options = [{ id: "", label: "All places", tone: "blue" }, ...VENUE_FILTERS];
    return `
      <section class="venue-explorer" aria-labelledby="venueExplorerHeading">
        <div class="venue-explorer-heading">
          <h2 id="venueExplorerHeading">Venues &amp; Info</h2>
          <a class="map-link-pill" href="${esc(CAMPUS_MAP_URL)}"
            target="_blank" rel="noopener">${SVG.mapPin} Campus map</a>
        </div>
        <div class="venue-filters" role="group" aria-label="Filter places by category">
          ${options.map(({ id, label, tone }) => `
            <button type="button" class="pill tone-${tone}" data-venue-filter="${id}"
              aria-pressed="${id === selected}">${label}</button>
          `).join("")}
        </div>
      </section>
    `;
  }

  function venueDirectionsUrl(map) {
    const destination = map.coords || new URL(map.url).searchParams.get("query");
    return destination
      ? "https://www.google.com/maps/dir/?api=1&destination=" + encodeURIComponent(destination)
      : map.url;
  }

  function renderVenueCard(v) {
    const maps = getVenueMapLinks(v);
    const tone = venueCategory(v)?.tone || "gold";
    return `
      <article class="card venue-card tone-${tone}" data-kind="venue" data-id="${esc(v.item_id)}">
        <div class="card-top">
          <div>
            <h3 class="card-title">${esc(v.title)}</h3>
            <p class="card-sub">${esc(v.location_or_code)}</p>
          </div>
          <span class="badge">${esc(v.category)}</span>
        </div>
        ${v.details && v.category !== "Partner Hotel" ? `<p class="card-snippet">${renderTextWithContactIcons(v.details)}</p>` : ""}
        ${renderVenueContacts(v)}
        <div class="venue-card-actions">
          ${maps.map((map) => {
            const name = maps.length > 1 ? map.label.replace(/ map$/, "") : v.title;
            return `
              <a class="map-link-pill" href="${esc(venueDirectionsUrl(map))}" target="_blank" rel="noopener"
                aria-label="Directions to ${esc(name)}">${SVG.mapPin}
                ${maps.length > 1 ? esc(name) : "Directions"}</a>
            `;
          }).join("")}
          <button class="pill tone-${tone}" type="button" data-venue-detail="${esc(v.item_id)}"
            aria-label="Details for ${esc(v.title)}">Details</button>
        </div>
      </article>
    `;
  }

  function render() {
    if (state.activeTab === "accommodation" && state.mode !== "ops" && !state.initialLoading) {
      state.activeTab = "attendees";
      state.query = "";
      els.searchInput.value = "";
    }
    renderFooterContacts();
    if (!els.alertsModal.classList.contains("hidden")) renderAlertsModal();
    updateLayoutState();
    if (!isActiveView()) {
      els.resultsContainer.innerHTML = "";
      return;
    }

    if (!state.data) {
      els.resultMeta.textContent = "";
      const message = state.initialLoading ? "Loading the conference directory…" : "The directory is unavailable. Tap Sync to try again.";
      els.resultsContainer.innerHTML = '<p class="empty-state" role="status">' + message + '</p>';
      return;
    }

    if (state.activeTab === "accommodation") {
      els.resultMeta.textContent = "";
      if (state.mode === "ops") renderAccommodation(state.accommodationSection);
      else els.resultsContainer.replaceChildren();
      return;
    }

    const res = getFilteredResults();
    const tab = state.activeTab;
    const f = state.activeFilter;

    if (tab === "speakers") {
      const list = res.people
        .filter(isSpeaker)
        .sort((a, b) => {
          const aChief = (a.all_categories || []).includes("Chief Guest") ? 0 : 1;
          const bChief = (b.all_categories || []).includes("Chief Guest") ? 0 : 1;
          return aChief - bChief;
        });
      els.resultMeta.textContent = `${list.length} speaker(s)`;
      els.resultsContainer.innerHTML = list.length
        ? `<div class="section-heading">Speakers & Chief Guest (${list.length})</div><div class="cards-grid">${list.map(renderPersonCard).join("")}</div>`
        : `<div class="empty-state">No speakers match your current filter.</div>`;
      return;
    }

    if (tab === "organizers") {
      const list = res.people.filter(isOrganizer).sort((a, b) => organizerRank(a) - organizerRank(b));
      els.resultMeta.textContent = `${list.length} organizer(s)`;
      els.resultsContainer.innerHTML = list.length
        ? `<div class="section-heading">Organizing Committee (${list.length})</div><div class="cards-grid">${list.map(renderPersonCard).join("")}</div>`
        : `<div class="empty-state">No organizing committee members match your current filter.</div>`;
      return;
    }

    if (tab === "attendees") {
      renderAttendeeGroups(res.people);
      return;
    }

    const showSchedule = (tab === "all" || tab === "schedule") && res.schedule.length > 0;
    const showGroups = (tab === "all" || tab === "groups") && res.groups.length > 0;
    const showVenues = (tab === "all" || tab === "venues") && res.venues.length > 0;
    const showPeople = tab === "all" && res.people.length > 0;

    let peopleHtml = "";
    let peopleCount = 0;
    if (showPeople) {
      if (f && f.type === "category") {
        const titleMap = {
          "Technical Committee": "Technical Committee",
          "Speaker": "Speakers & Chief Guest",
          "OrganizingCommittee": "Organizing Committee",
          "Participant": "Attendees",
          "Attendee": "Attendees"
        };
        const title = titleMap[f.value] || f.value;
        const people = f.value === "Attendee" || f.value === "Participant"
          ? [...res.people].sort(compareAttendeeNames) : res.people;
        peopleCount = people.length;
        peopleHtml = `<div class="section-heading">${esc(title)} (${peopleCount})</div><div class="cards-grid">${people.map(renderPersonCard).join("")}</div>`;
      } else {
        const speakers = [];
        const organizers = [];
        const attendees = [];
        const techComm = [];
        const volunteers = [];
        res.people.forEach((p) => {
          if (isSpeaker(p)) speakers.push(p);
          else if (isOrganizer(p)) organizers.push(p);
          else if (isAttendee(p)) attendees.push(p);
          else if (isTechnicalCommittee(p)) techComm.push(p);
          else if (isVolunteer(p)) volunteers.push(p);
          else attendees.push(p);
        });
        const buckets = [
          ["Speakers & Chief Guest", speakers],
          ["Organizing Committee", organizers],
          ["Attendees", attendees.sort(compareAttendeeNames)],
          ["Technical Committee", techComm],
          ["Volunteers", volunteers]
        ];
        buckets.forEach(([heading, items]) => {
          if (items.length > 0) {
            peopleCount += items.length;
            peopleHtml += `<div class="section-heading">${heading} (${items.length})</div><div class="cards-grid">${items.map(renderPersonCard).join("")}</div>`;
          }
        });
      }
    }

    const totalShown =
      (showSchedule ? res.schedule.length : 0) +
      peopleCount +
      (showGroups ? res.groups.length : 0) +
      (showVenues ? res.venues.length : 0);

    els.resultMeta.textContent = `${totalShown} result(s)`;

    const venueExplorer = tab === "venues" ? renderVenueExplorer(f) : "";
    if (totalShown === 0) {
      els.resultsContainer.innerHTML = venueExplorer + (tab === "venues"
        ? '<p class="empty-state" role="status">No places match your search and category.</p>'
        : `
        <div class="empty-state">
          No matches found. Try a name, affiliation, talk or poster title, paper ID, or venue.
        </div>
      `);
      return;
    }

    let html = venueExplorer;
    if (showSchedule) {
      html += renderScheduleSection(res.schedule);
    }
    if (peopleHtml) {
      html += peopleHtml;
    }
    if (showGroups) {
      html += `<div class="section-heading">Volunteer Groups (${res.groups.length})</div><div class="cards-grid">${res.groups.map(renderGroupCard).join("")}</div>`;
    }
    if (showVenues) {
      html += `<div class="section-heading">${tab === "venues" ? "Places" : "Venues &amp; Info"} (${res.venues.length})</div><div class="cards-grid venue-grid">${res.venues.map(renderVenueCard).join("")}</div>`;
    }

    els.resultsContainer.innerHTML = html;
  }

  function indexAttendeePresentations(papers) {
    const byAttendee = new Map();
    for (const [paperId, entry] of Object.entries(papers)) {
      const name = paymentNameKey(entry.attendee);
      if (!name) continue;
      if (!byAttendee.has(name)) byAttendee.set(name, []);
      byAttendee.get(name).push({ ...entry, paperId });
    }
    return byAttendee;
  }

  function contributedTalksFor(person, slots) {
    const key = paymentNameKey(person.registration_name || person.name);
    return (state.attendeePresentations.get(key) || []).flatMap((entry) => {
      const slot = slots.get(entry.slot_id);
      const track = slot && getParallelTracks(slot).find((item) =>
        item.venue_code === entry.venue_code && item.paper_ids.includes(entry.paperId));
      if (!track || slot.day_key !== entry.day_key) return [];
      const hasTalkTime = Boolean(entry.start_time && entry.end_time);
      if (hasTalkTime && (entry.start_time < slot.start_time || entry.end_time > slot.end_time)) return [];
      return [{
        paperId: entry.paperId,
        inContributedDirectory: entry.contributed_directory !== false,
        scheduledPresenter: entry.scheduled_presenter,
        duplicateOf: entry.duplicate_of,
        presenterName: entry.scheduled_presenter || person.name,
        title: state.scheduledPapers[entry.paperId]?.title,
        day: slot.day_key,
        date: slot.date,
        time: hasTalkTime ? entry.start_time : slot.start_time,
        end: hasTalkTime ? entry.end_time : slot.end_time,
        sessionWindow: !hasTalkTime,
        venue: TRACK_HALLS[entry.venue_code]?.label,
        session: track.title
      }];
    }).sort((a, b) => a.day.localeCompare(b.day) || a.time.localeCompare(b.time));
  }

  function renderPaperPaymentNote(paperId, presenterName) {
    const paper = state.attendeePapers[paperId];
    if (!paper || paper.contributed_directory === false) return "";
    const payment = privatePaperPayment(paperId);
    if (!payment || payment.same_paper_payment_unconfirmed) return "";
    const payerIsCoauthor = payment?.payer && paper.scheduled_presenter &&
      paymentNameKey(payment.payer) === paymentNameKey(paper.attendee);
    const upiId = payment?.upi_transaction_id;
    const references = upiId ? [upiId] : payment?.reference_ids || [];
    const label = upiId ? "UPI transaction ID" : references.length === 1 ? "Payment reference ID" : "Payment reference IDs";
    return `<details class="paper-payment-note">
      <summary class="pill tone-violet">Payment note</summary>
      ${payment?.payer ? `<p>${esc(payment.payer)}${payerIsCoauthor ? " (co-author)" : ""} registered and paid the registration fee for this paper. The scheduled presenter is ${esc(presenterName)}.</p>` : ""}

      ${payment.payment_recorded_under
        ? `<p>The workbook records this payment under ${esc(payment.payment_recorded_under)}.</p>` : ""}
      <p>${references.length
        ? `<strong>${label}</strong> <span>${esc(references.join(", "))}</span>`
        : "Payment is confirmed. A reference could not be verified from the available receipt."}</p>
    </details>`;
  }

  function renderAttendeeProgramme(talks) {
    if (!talks.length) return "";
    return `<ul class="attendee-programme">
      ${talks.map((talk) => `
        <li>
          ${talk.paperId ? `<span class="paper-chip">${esc(talk.paperId)}</span>` : ""}
          ${renderAbstractTitle(talk.title, "papers", talk.paperId)}
          <span>${esc([talk.date, talk.time && ((talk.sessionWindow ? "Session window " : "") + [talk.time, talk.end].filter(Boolean).join("–") + " IST")].filter(Boolean).join(" · "))}</span>
          <span>${esc([talk.venue, talk.session].filter(Boolean).join(" · "))}</span>
          ${talk.duplicateOf ? `<span>Duplicate of paper ${esc(talk.duplicateOf)}.</span>` : ""}
          ${renderPaperPaymentNote(talk.paperId, talk.presenterName)}
          ${talk.scheduledPresenter ? `
            <span><strong>Scheduled presenter:</strong> ${esc(talk.scheduledPresenter)}.</span>` : ""}
          ${privatePaperPayment(talk.paperId)?.same_paper_payment_unconfirmed
            ? '<span>Payment for this paper ID was not confirmed in the workbook.</span>' : ""}
        </li>`).join("")}
    </ul>`;
  }

  function renderAttendeeGroups(people) {
    const slots = new Map((state.data.schedule || []).map((slot) => [slot.slot_id, slot]));
    const groups = { keynotes: [], contributed: [], sessionChairs: [], trackChairs: [], other: [] };
    const coveredPresenters = new Set([...state.attendeePresentations.values()].flat()
      .filter((entry) => entry.scheduled_presenter)
      .map((entry) => paymentNameKey(entry.scheduled_presenter)));
    for (const person of people) {
      for (const { group } of CHAIR_ROLES) {
        if (person.chairAssignments?.[group]) groups[group].push(person);
      }
      if (isScheduledKeynote(person)) {
        groups.keynotes.push(person);
      } else if (isAttendee(person) || person.programmePresenter) {
        const talks = contributedTalksFor(person, slots);
        const confirmed = talks.filter((talk) => talk.inContributedDirectory);
        const otherTalks = talks.filter((talk) => !talk.inContributedDirectory);
        const covered = coveredPresenters.has(paymentNameKey(person.registration_name || person.name));
        if (confirmed.length) groups.contributed.push(person);
        if (otherTalks.length || (!confirmed.length && !person.chairAssignments && !covered)) {
          groups.other.push(person);
        }
      }
    }
    const selected = state.attendeeGroup;
    const list = groups[selected].sort(compareAttendeeNames);
    const isChairTab = CHAIR_ROLES.some(({ group }) => group === selected);
    const entries = Object.entries(ATTENDEE_GROUP_LABELS);
    els.resultMeta.textContent = `${list.length} ${list.length === 1 ? "person" : "people"}`;
    els.resultsContainer.innerHTML = `
      <div class="track-tablist attendee-tabs" role="tablist" aria-label="Attendee groups">
        ${entries.map(([group, label]) => `
          <button type="button" class="track-tab" id="attendee-tab-${group}" role="tab"
            data-attendee-tab="${group}" aria-selected="${group === selected}"
            aria-controls="attendee-panel-${group}" tabindex="${group === selected ? 0 : -1}">${label} (${groups[group].length})</button>
        `).join("")}
      </div>
      ${entries.map(([group, label]) => `
        <section id="attendee-panel-${group}" role="tabpanel" tabindex="0" aria-labelledby="attendee-tab-${group}" ${group === selected ? "" : "hidden"}>
          ${group !== selected ? "" : list.length
            ? `<div class="cards-grid">${list.map((person) => renderPersonCard(person, {
              displayName: isChairTab ? `Prof. ${person.name.replace(/^(?:(?:dr|prof|professor)\.?\s+)+/i, "")}` : person.name,
            })).join("")}</div>`
            : `<p class="empty-state">No matching people in ${label.toLowerCase()}.</p>`}
        </section>`).join("")}
    `;
  }

  function selectAttendeeTab(tab) {
    if (state.activeTab !== "attendees") return;
    state.attendeeGroup = tab.dataset.attendeeTab;
    searchHistoryEntry = false;
    recordNavigation();
    render();
    els.resultsContainer.querySelector('[data-attendee-tab][aria-selected="true"]')?.focus();
  }

  function findPeopleByGroup(groupName) {
    return (state.data.people || []).filter((p) => (p.groups || []).includes(groupName));
  }

  function findPersonByName(name) {
    const target = canonicalNameKey(name);
    if (!target) return undefined;
    const matches = (state.data.people || []).filter((p) => canonicalNameKey(p.name) === target);
    return matches.length === 1 ? matches[0] : undefined;
  }

  function programmeTalks() {
    return Array.isArray(state.keynoteTalks) ? state.keynoteTalks : [];
  }

  function programmeTalksForPerson(person) {
    const name = canonicalNameKey(person.name);
    return programmeTalks().filter((talk) => canonicalNameKey(talk.speaker) === name);
  }

  function programmeTalksForSlot(slot) {
    return programmeTalks().filter((talk) => talk.slot_id === slot.slot_id);
  }

  function renderMatchedProgrammeTitle(entries) {
    let title = "";
    let bestScore = 0;
    for (const entry of entries) {
      if (!entry.title) continue;
      const score = scoreQueryMatch(entry.text, state.query);
      if (score > bestScore) {
        title = entry.title;
        bestScore = score;
      }
    }
    return title ? `<p class="card-snippet">${esc(title)}</p>` : "";
  }

  function isScheduledKeynote(person) {
    return isSpeaker(person) && programmeTalksForPerson(person).some((talk) => talk.kind === "Keynote");
  }

  function keynoteAbstractKey(talk) {
    return [talk.slot_id, talk.venue_code || "", canonicalNameKey(talk.speaker)].join("::");
  }

  function renderAbstractTitle(title, kind, id) {
    if (!title) return "";
    return `<button type="button" class="abstract-title-button" data-abstract-kind="${kind}"
      data-abstract-id="${esc(id)}" aria-haspopup="dialog">${esc(title)}</button>`;
  }

  function openTalkAbstract(kind, id) {
    const isPaper = kind === "papers";
    const record = isPaper
      ? state.scheduledPapers[id]
      : programmeTalks().find((talk) => keynoteAbstractKey(talk) === id);
    if (!record?.title) return;

    const abstract = state.talkAbstracts[kind]?.[id];
    const speaker = record.presenter || record.applicant || record.programme_name || record.speaker;
    els.detailEyebrow.textContent = isPaper ? "Abstract · " + id : record.kind + " abstract";
    els.detailTitle.textContent = record.title;
    els.detailBody.innerHTML = `
      ${speaker ? `<p class="card-sub">${esc(speaker)}</p>` : ""}
      <p class="talk-abstract-text">${esc(abstract?.text || "A verified abstract is not available for this talk.")}</p>
    `;
    showNavigationPanel(els.detailModal, { kind: "talk-abstract", abstractKind: kind, id });
    els.detailBody.scrollTop = 0;
    els.closeDetailBtn.focus();
  }

  function programmeTalkTime(talk, slot) {
    const range = (start, end) => [start, end].filter(Boolean).join(" – ");
    const block = range(slot?.start_time, slot?.end_time);
    const individual = range(talk.start_time, talk.end_time);
    if (talk.tentative && individual) {
      return [slot?.day_label, block, "Tentative talk time " + individual].filter(Boolean).join(" · ");
    }
    return [slot?.day_label, individual || (block && (talk.kind === "Keynote" ? "Session block " + block : block))].filter(Boolean).join(" · ");
  }

  function renderProgrammeSpeakers(slot, track) {
    const talks = programmeTalksForSlot(slot).filter((talk) =>
      (talk.venue_code || "") === (track?.venue_code || "")
    );
    if (!talks.length) return "";
    const sameKind = talks.every((talk) => talk.kind === talks[0].kind);
    const heading = sameKind ? talks[0].kind + (talks.length === 1 ? " speaker" : " speakers") : "Keynote and plenary speakers";
    return `<div class="detail-block detail-panel tone-pink">
      <h4>${esc(heading)}</h4>
      ${talks.map((talk) => {
        const person = findPersonByName(talk.speaker);
        const profile = state.verifiedProfiles.programme?.speakers?.[canonicalNameKey(talk.speaker)];
        return `<div class="mini-link-card">
          ${renderProgrammePerson(talk.programme_name || talk.speaker, talk.kind + " speaker", { person, profile })}
          ${renderAbstractTitle(talk.title, "keynotes", keynoteAbstractKey(talk))}
          ${talk.tentative ? `<div class="card-sub">${esc(programmeTalkTime(talk, slot))}</div>` : ""}
        </div>`;
      }).join("")}
    </div>`;
  }

  function renderSpeakerBio(person) {
    if (!isSpeaker(person)) return "";
    const bio = state.speakerBios[canonicalNameKey(person.name)];
    if (typeof bio !== "string" || !bio) return "";

    return `<div class="detail-block">
      <h4>Biography</h4>
      <p class="talk-abstract-text">${esc(bio)}</p>
    </div>`;
  }

  function renderKeynoteTalkDetails(person) {
    const isKeynote = (person.roles || []).some((role) => /keynote/i.test(role));
    const talks = programmeTalksForPerson(person);
    if (!talks.length) {
      if (!isKeynote) return "";
      return '<div class="detail-block"><h4>Keynote / Invited Talk</h4><p class="muted-text">Talk title and venue to be announced.</p></div>';
    }

    const schedule = state.data.schedule || [];
    const venueInfo = state.data.venues_info || [];
    return `<div class="detail-block">
      <h4>${talks.every((talk) => talk.kind === "Plenary") ? "Plenary Lecture" : "Keynote Talk"}</h4>
      ${talks.map((talk) => {
        const slot = schedule.find((session) => session.slot_id === talk.slot_id);
        const venue = talk.venue_id && venueInfo.find((item) => item.item_id === talk.venue_id);
        const venueName = venue?.title || talk.venue || "Venue to be announced";
        const mappedVenue = venue || (VENUE_MAP_PINS[talk.venue_id] ? { item_id: talk.venue_id } : null);
        const mapLink = getVenueMapLinks(mappedVenue)[0];
        const time = programmeTalkTime(talk, slot);
        const date = slot?.date && slot.date !== slot.day_label ? slot.date : "";
        return `<div class="mini-link-card">
          ${renderAbstractTitle(talk.title, "keynotes", keynoteAbstractKey(talk)) || "<strong>Talk title to be announced</strong>"}
          <div class="muted-text">${esc([date, time && time + " IST", venueName].filter(Boolean).join(" · "))}</div>
          ${talk.track_title ? `<div class="card-sub">${esc(talk.track_title)}</div>` : ""}
          ${mapLink ? `<a class="map-link-pill" href="${esc(mapLink.url)}" target="_blank" rel="noopener">${SVG.mapPin}Venue map</a>` : ""}
        </div>`;
      }).join("")}
    </div>`;
  }

  function accommodationContactIcons(name, people, supplemental) {
    const phoneNumber = (value) => {
      const raw = String(value || "").trim();
      if (!/^\+?[\d() .-]+$/.test(raw)) return "";
      const digits = raw.replace(/\D/g, "");
      if (raw.startsWith("+") && /^\d{8,15}$/.test(digits)) return "+" + digits;
      if (/^0\d{10}$/.test(digits)) return digits;
      if (/^\d{10}$/.test(digits)) return "+91" + digits;
      return /^91\d{10}$/.test(digits) ? "+" + digits : "";
    };
    const emailAddress = (value) => {
      const email = String(value || "").trim().toLowerCase();
      return /^[a-z0-9._%+-]+@[a-z0-9-]+(?:\.[a-z0-9-]+)+$/i.test(email) ? email : "";
    };
    const uniqueContact = (values) => {
      const candidates = new Set(values.filter(Boolean));
      return candidates.size === 1 ? candidates.values().next().value : "";
    };
    const phone = uniqueContact(people.map((person) => phoneNumber(person.phone)))
      || uniqueContact(supplemental.map((row) => phoneNumber(row.details)));
    const email = uniqueContact(people.map((person) => emailAddress(person.email)))
      || uniqueContact(supplemental.map((row) => emailAddress(row.assignment)));
    return (phone ? renderContactIcon("call", phone, "Call " + name) : "")
      + (email ? renderContactIcon("mail", email, "Email " + name) : "");
  }

  function renderAccommodation(section) {
    if (state.mode !== "ops") return;
    const sections = Object.entries(ACCOMMODATION_SECTIONS);
    const rows = state.data?.programme_operations || [];
    const contactRows = rows.filter((row) => row.section === ACCOMMODATION_CONTACT_SECTION);
    const people = state.data?.people || [];
    const entries = new Map(rows.filter((row) => row.section === ACCOMMODATION_SECTIONS[section])
      .map((row) => [paymentNameKey(row.subject), row]));
    if (section === "tgh") {
      for (const row of rows) {
        if (row.section === "Guest arrival and accommodation" && row.assignment === "Technology Guest House") {
          entries.set(paymentNameKey(row.subject), row);
        }
      }
    }
    const query = state.query.trim();
    const ordered = [...entries.values()]
      .filter((row) => !query || scoreQueryMatch([row.subject, row.assignment, row.details].join(" "), query))
      .sort((a, b) => a.subject.localeCompare(b.subject));
    els.resultMeta.textContent = `${ordered.length} record(s)`;
    els.resultsContainer.innerHTML = `
      <div class="track-tablist" role="tablist" aria-label="Accommodation lists">
        ${sections.map(([key, label]) => `
          <button type="button" class="track-tab" id="accommodation-tab-${key}" role="tab"
            data-accommodation-tab="${key}" aria-selected="${key === section}"
            aria-controls="accommodation-panel-${key}" tabindex="${key === section ? 0 : -1}">${esc(label)}</button>
        `).join("")}
      </div>
      ${sections.map(([key, label]) => `
        <section class="detail-block detail-panel tone-blue" id="accommodation-panel-${key}" role="tabpanel"
          aria-labelledby="accommodation-tab-${key}" ${key === section ? "" : "hidden"}>
          ${key === section ? `
            <h4>${esc(label)} (${ordered.length})</h4>
            <div class="map-links-row">
              ${getVenueMapLinks({ item_id: ACCOMMODATION_VENUE_IDS[key] }).map((map) => `
                <a class="map-link-pill" href="${esc(venueDirectionsUrl(map))}" target="_blank" rel="noopener"
                  aria-label="Directions to ${esc(map.label.replace(/ map$/, ""))}">
                  ${SVG.mapPin} ${esc(map.label)}
                </a>
              `).join("")}
            </div>
            <div class="accommodation-list">
              ${ordered.map((row) => {
                const key = paymentNameKey(row.subject);
                const icons = accommodationContactIcons(row.subject, people.filter((person) =>
                  paymentNameKey(person.registration_name || person.name) === key ||
                  paymentNameKey(person.name) === key),
                  contactRows.filter((contact) => paymentNameKey(contact.subject) === key));
                return `
                <div class="mini-link-card accommodation-entry">
                  <div>
                    <strong>${esc(row.subject)}</strong>
                    <div class="card-sub">${esc([row.assignment, row.details].filter(Boolean).join(" · "))}</div>
                  </div>
                  <div class="icon-actions">
                    ${section === "tgh"
                      ? `<span class="badge">${esc(row.status)}</span>`
                      : renderFeeStatus(row.status, "Accommodation fee")}
                    ${icons}
                  </div>
                </div>
              `;
              }).join("") || (query ? '<p class="card-sub">No accommodation records match your search.</p>'
                : '<p class="card-sub">No accommodation records available.</p>')}
            </div>` : ""}
        </section>
      `).join("")}
    `;
  }

  function selectAccommodationTab(tab) {
    if (state.mode !== "ops" || state.activeTab !== "accommodation") return;
    state.accommodationSection = tab.dataset.accommodationTab;
    searchHistoryEntry = false;
    recordNavigation();
    renderAccommodation(state.accommodationSection);
    els.resultsContainer.querySelector('[data-accommodation-tab][aria-selected="true"]')?.focus();
  }

  function openPersonDetail(personId) {
    const p = (state.data.people || []).find((x) => x.person_id === personId);
    if (!p) return;

    const pKey = canonicalNameKey(p.name);
    const linkedSlots = (state.data.schedule || []).filter((s) => {
      const spMatch = (s.linked_speakers || []).some((sp) => canonicalNameKey(sp) === pKey);
      const grpMatch = (s.linked_volunteer_groups || []).some((g) => (p.groups || []).includes(g));
      const paperMatch = Boolean(p.paper_id && (s.paper_ids || []).includes(p.paper_id));
      return spMatch || grpMatch || paperMatch;
    });

    els.detailEyebrow.textContent = (p.all_categories || [p.primary_category]).join(" | ");
    els.detailTitle.textContent = p.name;

    const showOps = state.mode === "ops";
    const slots = new Map((state.data.schedule || []).map((slot) => [slot.slot_id, slot]));
    let contributedTalks = isAttendee(p) || p.programmePresenter ? contributedTalksFor(p, slots) : [];
    const fromOtherAttendees = state.activeTab === "attendees" && state.attendeeGroup === "other";
    if (state.activeTab === "attendees" && (state.attendeeGroup === "contributed" || fromOtherAttendees)) {
      contributedTalks = contributedTalks.filter((talk) =>
        talk.inContributedDirectory === (state.attendeeGroup === "contributed"));
    }
    const actionIcons = renderActionIcons(p, { showCopy: true, includeDuties: false });
    els.detailBody.innerHTML = `
      <div class="modal-person-hero">
        ${renderAvatar(p, "avatar-lg")}
        <div>
          <p style="margin:0 0 6px;">${esc(personAffiliationLabel(p) || (isAttendee(p) || p.programmePresenter ? "M3PM 2026 Attendee" : "M3PM 2026 Team"))}</p>
          <div class="badge-row" style="margin-top:0;">
            ${renderChairBadges(p)}
            ${renderCoauthorBadge(p)}
            ${renderRegistrationFee(p, false)}
            ${(p.roles || []).map((r) => `<span class="badge">${esc(r)}</span>`).join("")}
            ${p.paper_id ? `<span class="paper-chip">${esc(p.paper_id)}</span>` : ""}
          </div>
          ${renderDutiesButton(p, true)}
        </div>
      </div>

      ${renderSpeakerBio(p)}
      ${renderKeynoteTalkDetails(p)}
      ${CHAIR_ROLES.filter(({ group }) => p.chairAssignments?.[group]).map(({ group, label }) => `
        <div class="detail-block">
          <h4>${label} assignments</h4>
          ${renderAttendeeProgramme(p.chairAssignments[group])}
        </div>`).join("")}
      ${fromOtherAttendees ? `
        <div class="detail-block">
          <h4>Why this card is under Other attendees</h4>
          <p class="muted-text">${contributedTalks.length
            ? "The programme lists a contributed talk for this attendee."
            : "The conference programme has no confirmed presenting slot under this attendee’s name."}</p>
        </div>` : ""}
      ${contributedTalks.length ? `
        <div class="detail-block">
          <h4>Contributed talk schedule</h4>
          ${renderAttendeeProgramme(contributedTalks)}
        </div>` : !fromOtherAttendees && isAttendee(p) && !isScheduledKeynote(p) && !p.chairAssignments
          ? '<div class="detail-block"><h4>Talk schedule</h4><p class="muted-text">No talk assignment confirmed in the programme.</p></div>' : ""}

      ${actionIcons || (showOps && (p.roll_id || p.ops_notes)) ? `
      <div class="detail-block">
        <h4>Quick Actions & Academic Profiles</h4>
        ${actionIcons}
        ${showOps && p.roll_id ? `<div class="ops-meta-strip"><span><strong>ID:</strong> ${esc(p.roll_id)}</span></div>` : ""}
        ${showOps && p.ops_notes ? `<p class="muted-text" style="margin-top:6px;"><strong>Ops Note:</strong> ${renderTextWithContactIcons(p.ops_notes)}</p>` : ""}
      </div>
      ` : ""}

      ${p.public_notes ? `
        <div class="detail-block">
          <h4>Notes</h4>
          <p class="muted-text" style="margin:0;">${renderTextWithContactIcons(p.public_notes)}</p>
        </div>
      ` : ""}

      ${linkedSlots.length ? `
        <div class="detail-block">
          <h4>Linked Sessions & Schedule (${linkedSlots.length})</h4>
          ${linkedSlots.map((s) => `
            <div class="mini-link-card" data-open-kind="schedule" data-open-id="${esc(s.slot_id)}">
              <strong>${esc(s.day_label)} | ${esc(s.start_time)}${s.end_time ? " - " + esc(s.end_time) : ""}</strong>
              <div>${esc(s.session_title)}</div>
              <div class="muted-text">${esc(s.venue_full)}</div>
            </div>
          `).join("")}
        </div>
      ` : ""}
    `;
    showNavigationPanel(els.detailModal, { kind: "person", id: personId });
  }

  function renderMiniPersonCard(person, { roles = person.roles || [], workshopEmail, showAffiliation = true } = {}) {
    return `
      <div class="mini-link-card ${personToneClass(person)}" data-open-kind="person" data-open-id="${esc(person.person_id)}">
        <div class="mini-person-row">
          <div class="mini-person-top">
            <div class="person-head">
              ${renderAvatar(person, "avatar-sm")}
              <div class="person-head-text">
                <strong class="mini-person-name">${esc(person.name)}</strong>
                <div class="muted-text mini-person-sub">${esc([...roles, showAffiliation && person.department_or_affiliation].filter(Boolean).join(" | "))}</div>
              </div>
            </div>
          </div>
          <div class="mini-person-actions">
            ${renderActionIcons(person, { includeDuties: true, workshopEmail })}
          </div>
        </div>
      </div>
    `;
  }

  function isPosterSession(slot) {
    return /^poster session\b/i.test(slot.format);
  }

  function assignedPostersForSession(slot) {
    const assigned = state.posterPresentations[slot.slot_id];
    return Array.isArray(assigned) && isPosterSession(slot) ? assigned : [];
  }

  function postersForSession(slot) {
    if (!isPosterSession(slot)) return [];
    const shared = state.posterPresentations.shared || state.posterPresentations.unassigned;
    return [...assignedPostersForSession(slot), ...(Array.isArray(shared) ? shared : [])];
  }

  function posterSearchText(poster) {
    const affiliations = String(poster.presenter || "").split(/\s+and\s+/i)
      .map((name) => verifiedPresenterProfile(name, poster.paper_id).affiliation);
    return [poster.paper_id, poster.title, poster.presenter, poster.board_number, ...affiliations].join(" ");
  }

  function renderPosterList(posters, query = "") {
    if (!posters.length) return '<p class="card-sub">No posters are listed yet.</p>';
    const matches = query ? posters.filter((poster) => scoreQueryMatch(posterSearchText(poster), query)) : posters;
    if (!matches.length) return '<p class="card-sub">No matching posters.</p>';
    return `<ul class="scheduled-paper-list">
      ${matches.map((poster) => `<li class="scheduled-paper">
        ${poster.paper_id ? `<span class="paper-chip">${esc(poster.paper_id)}</span>` : ""}
        <strong>${esc(poster.title)}</strong>
        ${String(poster.presenter || "").split(/\s+and\s+/i).map((name) =>
          renderProgrammePerson(name, "Poster presenter", { profile: verifiedPresenterProfile(name, poster.paper_id) })
        ).join("")}
        ${poster.board_number ? `<span class="card-sub">Board ${esc(poster.board_number)}</span>` : ""}
      </li>`).join("")}
    </ul>`;
  }

  const posterAttendanceNote = "All individual research posters and laboratory or research group posters will be presented in both sessions. Individual presenters and laboratory representatives should attend both sessions.";

  function openPosterSessions() {
    const sessions = (state.data?.schedule || []).filter(isPosterSession);
    els.detailEyebrow.textContent = "Conference schedule";
    els.detailTitle.textContent = "Poster Sessions";
    els.detailBody.innerHTML = `
      ${sessions.length ? `<p class="card-sub detail-block">${posterAttendanceNote}</p>` : ""}
      ${sessions.map((slot) => `<div class="detail-block detail-panel tone-violet">
        <h4>${esc(slot.format)}</h4>
        <p class="card-sub">${esc(slot.date)} &middot; ${esc(slot.start_time)}&ndash;${esc(slot.end_time)} IST</p>
        <p class="card-sub">${esc(slot.venue_full)}</p>
        <div class="map-links-row">
          <button type="button" class="pill tone-violet" data-poster-session="${esc(slot.slot_id)}" aria-label="Open ${esc(slot.format)}">Session details</button>
        </div>
      </div>`).join("") || '<p class="card-sub">The poster schedule is currently unavailable.</p>'}
    `;
    showNavigationPanel(els.detailModal, { kind: "posters" });
    if (!restoringNavigation) els.closeDetailBtn.focus();
  }

  function renderScheduledPapers(paperIds) {
    if (!paperIds.length) return "";

    const records = [];
    const idsOnly = [];
    paperIds.forEach((id) => {
      const paper = state.scheduledPapers[id];
      if (!paper) {
        idsOnly.push(id);
        return;
      }
      const presenter = paper.presenter || paper.applicant;
      records.push(`
        <li class="scheduled-paper">
          <span class="paper-chip">${esc(id)}</span>
          ${renderAbstractTitle(paper.title, "papers", id)}
          ${renderProgrammePerson(presenter, "Scheduled presenter", {
            profile: verifiedPresenterProfile(presenter, id)
          })}
        </li>
      `);
    });

    return `
      <div class="detail-block detail-panel tone-violet">
        <h4>Scheduled papers (${paperIds.length})</h4>
        ${records.length ? `<ul class="scheduled-paper-list">${records.join("")}</ul>` : ""}
        ${idsOnly.length ? `
          <p class="card-sub">Paper IDs without submission details</p>
          <div class="paper-chips">
            ${idsOnly.map((id) => `<span class="paper-chip">${esc(id)}</span>`).join("")}
          </div>
        ` : ""}
      </div>
    `;
  }

  function programmeChairProfile(name) {
    const key = canonicalNameKey(name);
    return {
      ...state.verifiedProfiles.attendees?.[key],
      ...state.verifiedProfiles.programme?.chairs?.[key]
    };
  }

  function renderChairs(session) {
    const cards = CHAIR_ROLES.flatMap(({ field, group, label }) =>
      String(session[field] || "").split("/").map((name) => {
        if (/^to be announced$/i.test(name.trim())) {
          return `<p class="card-sub"><strong>${esc(label)}</strong> · To be announced</p>`;
        }
        const key = paymentNameKey(name);
        const alias = CHAIR_NAME_ALIASES[key] || key;
        const matches = (state.data.people || []).filter((person) =>
          paymentNameKey(person.name) === alias && person.chairAssignments?.[group]
        );
        const person = matches.length === 1 ? matches[0] : undefined;
        const profile = programmeChairProfile(name);
        return renderProgrammePerson(name, label, { person, profile });
      })
    ).join("");
    return cards ? `<div class="detail-block detail-panel tone-blue">
      <h4>Chairs</h4>
      ${cards}
    </div>` : "";
  }

  function renderParallelTracks(slot, tracks, reminderId) {
    const keynoteOnly = slot.format === "Parallel Keynotes";
    const query = state.query.trim();
    const talks = programmeTalksForSlot(slot);
    const scores = tracks.map((track) => {
      const keynotes = talks.filter((talk) => talk.venue_code === track.venue_code).map((talk) => keynoteSearchText(talk));
      return Math.max(0, ...[track.title, ...keynotes, ...track.paper_ids.map(scheduledPaperSearchText)]
        .map((entry) => scoreQueryMatch(entry, query)));
    });
    const requestedIndex = tracks.findIndex((track) => trackReminder(slot, track).reminder_id === reminderId);
    const selectedIndex = requestedIndex >= 0 ? requestedIndex : scores.indexOf(Math.max(...scores));
    return `
      <div class="detail-block parallel-tracks">
        <h4>Parallel tracks</h4>
        <div class="track-tablist" role="tablist" aria-label="Parallel tracks">
          ${tracks.map((track, index) => {
            const hall = TRACK_HALLS[track.venue_code]?.label || "";
            return `
              <button type="button" class="track-tab" id="track-tab-${index}" role="tab"
                data-track="${esc(trackReminder(slot, track).reminder_id)}"
                aria-controls="track-panel-${index}" aria-selected="${index === selectedIndex}"
                tabindex="${index === selectedIndex ? 0 : -1}">
                <span>${esc(keynoteOnly ? hall || track.title : track.title)}</span>
                <small>${esc(keynoteOnly ? track.title : hall)}</small>
              </button>
            `;
          }).join("")}
        </div>
        ${tracks.map((track, index) => `
          <section class="track-panel" id="track-panel-${index}" role="tabpanel"
            aria-labelledby="track-tab-${index}" ${index === selectedIndex ? "" : "hidden"}>
            ${renderParallelTrackDetails(slot, track)}
          </section>
        `).join("")}
      </div>
    `;
  }

  function renderParallelTrackDetails(slot, track, contributor = false) {
    const keynoteOnly = slot.format === "Parallel Keynotes";
    const time = [slot.start_time, slot.end_time].filter(Boolean).join(" – ");
    const hall = TRACK_HALLS[track.venue_code];
    const hallMap = hall && getVenueMapLinks({ item_id: TRACK_VENUE_IDS[track.venue_code] })[0];
    const metadata = [time, hall?.label, track.keynote && !keynoteOnly ? "Includes a keynote" : "",
      track.tentative ? "Tentative track placement" : ""].filter(Boolean);
    const chairs = renderChairs(track);
    return `
      <div class="track-panel-heading">
        <h3 ${contributor ? 'id="contributorThemeTitle" tabindex="-1"' : ""}>
          ${esc(track.title)}${keynoteOnly ? " · Keynote" : ""}
        </h3>
        <p class="card-sub">${esc(metadata.join(" · "))}</p>
        <div class="map-links-row">
          ${hallMap ? `
            <a class="map-link-pill" href="${esc(hallMap.url)}" target="_blank" rel="noopener">
              ${SVG.mapPin} <span>Hall map</span>
            </a>
          ` : ""}
          ${renderReminderBell(trackReminder(slot, track))}
        </div>
      </div>
      ${contributor ? "" : chairs}
      ${renderProgrammeSpeakers(slot, track)}
      ${contributor ? chairs : ""}
      ${track.paper_ids.length
        ? renderScheduledPapers(track.paper_ids)
        : keynoteOnly ? "" : '<p class="card-sub track-no-papers">The program lists no paper IDs for this track.</p>'}
      ${hall ? renderTechnicalVolunteers(hall.group, "Volunteers") : ""}
    `;
  }

  function renderContributorThemes(slot, tracks, selectedTheme) {
    if (selectedTheme) {
      return `
        <section class="contributor-theme-detail" aria-labelledby="contributorThemeTitle">
          <button type="button" class="contributor-back" data-contributor-theme="">
            <span aria-hidden="true">←</span> All themes
          </button>
          ${renderParallelTrackDetails(slot, selectedTheme, true)}
        </section>
      `;
    }
    return `
      <section class="contributor-themes" aria-labelledby="contributorThemeTitle">
        <h3 id="contributorThemeTitle" tabindex="-1">Choose a theme</h3>
        <div class="contributor-theme-grid">
          ${tracks.map((track) => {
            const hall = TRACK_HALLS[track.venue_code]?.label;
            const paperCount = track.paper_ids.length;
            const contents = [
              hall,
              track.keynote ? "Keynote" : "",
              paperCount ? `${paperCount} ${paperCount === 1 ? "paper" : "papers"}` : ""
            ].filter(Boolean).join(" · ");
            return `
              <button type="button" class="contributor-theme" data-contributor-theme="${esc(trackReminder(slot, track).reminder_id)}">
                <span class="contributor-theme-name">${esc(track.title)}</span>
                ${contents ? `<span class="contributor-theme-count">${esc(contents)}</span>` : ""}
                <span class="contributor-theme-arrow" aria-hidden="true">›</span>
              </button>
            `;
          }).join("")}
        </div>
      </section>
    `;
  }

  function selectTrackTab(selectedTab) {
    if (navigationPanel?.kind === "schedule") {
      changePanelTab("track", selectedTab.dataset.track);
    }
    selectedTab.closest('[role="tablist"]').querySelectorAll('[role="tab"]').forEach((tab) => {
      const selected = tab === selectedTab;
      tab.setAttribute("aria-selected", String(selected));
      tab.tabIndex = selected ? 0 : -1;
      document.getElementById(tab.getAttribute("aria-controls")).hidden = !selected;
    });
  }

  function getVolunteerRoster(groupName, includeCoVolunteers) {
    const group = (state.data.volunteer_groups || []).find((item) => item.group_name === groupName);
    const names = [...new Set([...(group?.main_volunteers || []), ...(includeCoVolunteers ? group?.co_volunteers || [] : [])])];
    const people = findPeopleByGroup(groupName);
    return names.map((name) => {
      const key = canonicalNameKey(name);
      const matches = people.filter((person) => canonicalNameKey(person.name) === key);
      return matches.length === 1 ? matches[0] : { name };
    });
  }

  function renderRosterPerson(person, groups, showAffiliation = true) {
    if (!person.person_id) {
      return `<div class="mini-link-card"><strong class="mini-person-name">${esc(person.name)}</strong></div>`;
    }
    const roles = (person.roles || []).filter((role) => groups.some((group) => isRoleForGroup(role, group)));
    return renderMiniPersonCard(person, { roles, showAffiliation });
  }

  function renderTechnicalVolunteers(groupName, heading) {
    const volunteers = getVolunteerRoster(groupName, true);
    const cards = volunteers.map((person) => renderRosterPerson(person, [groupName]));
    return `
      <div class="detail-block detail-panel tone-green technical-volunteers">
        <h4>${esc(heading)} (${volunteers.length})</h4>
        ${cards.length ? cards.join("") : '<p class="card-sub">No volunteers listed.</p>'}
      </div>
    `;
  }

  function openScheduleDetail(slotId, reminderId, changingTheme = false) {
    const s = (state.data.schedule || []).find((x) => x.slot_id === slotId);
    if (!s) return;

    const tracks = getParallelTracks(s);
    const contributor = tracks.length > 0 && /\bParallel Contributor Sessions\b/i.test(s.session_title);
    const selectedTheme = contributor
      ? tracks.find((track) => trackReminder(s, track).reminder_id === reminderId)
      : undefined;
    const showBlockDetails = !contributor || Boolean(selectedTheme);
    const featuredSpeakers = new Set(programmeTalks()
      .filter((talk) => !tracks.length && talk.slot_id === s.slot_id && !talk.venue_code)
      .map((talk) => canonicalNameKey(talk.speaker)));
    const linkedSpeakers = (s.linked_speakers || []).filter((name) => !featuredSpeakers.has(canonicalNameKey(name)));
    const posters = postersForSession(s);
    const assignedVolunteers = [];
    const seenIds = new Set();
    const linkedGroups = s.linked_volunteer_groups || [];
    const detailGroups = tracks.length ? [] : linkedGroups;
    detailGroups.forEach((gName) => {
      getVolunteerRoster(gName, true).forEach((person) => {
        const key = person.person_id || gName + "::" + canonicalNameKey(person.name);
        if (seenIds.has(key)) return;
        seenIds.add(key);
        assignedVolunteers.push(person);
      });
    });

    els.detailEyebrow.textContent = `${s.day_label} (${s.date}) | ${s.start_time}${s.end_time ? " - " + s.end_time : ""}`;
    els.detailTitle.textContent = s.session_title;

    const scheduleMaps = tracks.length ? [] : getScheduleVenueMapLinks(s);
    els.detailBody.innerHTML = `
      ${contributor ? "" : `
      <div class="detail-block detail-panel tone-blue">
        <h4>Venue</h4>
        <p style="margin:0;"><strong>${esc(s.venue_full)}</strong></p>
        ${tracks.length ? "" : `
          <div class="map-links-row">
            ${scheduleMaps.map(({ url, label }) => `
              <a class="map-link-pill" href="${esc(url)}" target="_blank" rel="noopener">
                ${SVG.mapPin}
                <span>${esc(label)}</span>
              </a>
            `).join("")}
            ${renderReminderBell(s)}
          </div>
        `}
      </div>`}

      ${contributor ? renderContributorThemes(s, tracks, selectedTheme)
        : tracks.length ? renderParallelTracks(s, tracks, reminderId) : `
        <div class="detail-block detail-panel tone-gold">
          <h4>Tracks & Schedule Details</h4>
          ${renderTracksSummary(s.tracks_summary, false)}
        </div>
        ${renderChairs(s)}
        ${renderProgrammeSpeakers(s)}
        ${isPosterSession(s) ? `<div class="detail-block detail-panel tone-violet">
          <h4>Posters</h4>
          ${posters.length ? `<div class="ops-form">
            <label class="field-label" for="posterSearch">Find a poster</label>
            <input id="posterSearch" type="search" placeholder="Paper ID, title, or presenter">
          </div>` : ""}
          <p class="card-sub">${posterAttendanceNote}</p>
          <div data-poster-list="${esc(s.slot_id)}" aria-live="polite">${renderPosterList(posters)}</div>
        </div>` : renderScheduledPapers(s.paper_ids || [])}
      `}

      ${showBlockDetails && linkedSpeakers.length ? `
        <div class="detail-block detail-panel tone-pink">
          <h4>Linked Speakers / Dignitaries</h4>
          ${linkedSpeakers.map((spName) => {
            const sp = findPersonByName(spName);
            const workshopEmail = isAnsysWorkshop(s) &&
              canonicalNameKey(spName) === ANSYS_WORKSHOP_CONTACT.nameKey &&
              (!sp || norm(sp.department_or_affiliation) === ANSYS_WORKSHOP_CONTACT.affiliation)
              ? ANSYS_WORKSHOP_CONTACT.email
              : "";
            return sp ? renderMiniPersonCard(sp, { workshopEmail }) : `
              <div class="mini-link-card mini-person-row">
                <strong>${esc(spName)}</strong>
                ${workshopEmail ? renderContactIcon("mail", workshopEmail, "Email the ANSYS workshop team") : ""}
              </div>`;
          }).join("")}
        </div>
      ` : ""}

      ${showBlockDetails && tracks.length && linkedGroups.includes(TECHNICAL_LEAD_GROUP) ? renderTechnicalVolunteers(TECHNICAL_LEAD_GROUP, TECHNICAL_LEAD_GROUP) : !tracks.length ? `
        <div class="detail-block detail-panel tone-green">
          <h4>Assigned Volunteers & Leads (${assignedVolunteers.length})</h4>
          ${assignedVolunteers.length ? assignedVolunteers.map((person) => renderRosterPerson(person, detailGroups)).join("") : '<p class="muted-text">No volunteer group mapped yet.</p>'}
        </div>
      ` : ""}

      ${showBlockDetails && state.mode === "ops" && s.ops_notes ? `
        <div class="detail-block detail-panel tone-blue">
          <h4>Volunteer Ops Note</h4>
          <p class="muted-text">${renderTextWithContactIcons(s.ops_notes)}</p>
        </div>
      ` : ""}
    `;
    const selectedTrack = contributor
      ? selectedTheme && trackReminder(s, selectedTheme).reminder_id
      : els.detailBody.querySelector('.track-tab[aria-selected="true"]')?.dataset.track;
    const track = selectedTrack || "";
    if (changingTheme) {
      changePanelTab("track", track);
    } else {
      showNavigationPanel(els.detailModal, { kind: "schedule", id: slotId, track });
    }
    if (contributor) {
      els.detailBody.scrollTop = 0;
      els.detailBody.querySelector("#contributorThemeTitle").focus({ preventScroll: true });
    }
  }

  function openGroupDetail(groupId) {
    const g = (state.data.volunteer_groups || []).find((x) => x.group_id === groupId);
    if (!g) return;
    const members = getVolunteerRoster(g.group_name, true);

    els.detailEyebrow.textContent = "Volunteer Team";
    els.detailTitle.textContent = g.group_name;

    els.detailBody.innerHTML = `
      ${state.mode === "ops" ? `
        <div class="detail-block">
          <h4>Responsibilities</h4>
          ${g.responsibilities ? `<p style="margin:0 0 8px;">${renderTextWithContactIcons(g.responsibilities)}</p>` : ""}
          ${g.open_slots > 0 ? `<span class="badge cat-open">${g.open_slots} Open Slot(s) Pending Assignment</span>` : ""}
          <div>
            <button type="button" class="duties-pill-btn" data-open-duties-group="${esc(g.group_id)}">
              ${SVG.clipboard}
              <span>Roles & Responsibilities</span>
            </button>
          </div>
        </div>
      ` : ""}
      <div class="detail-block">
        <h4>Team Members (${members.length})</h4>
        ${members.map((person) => renderRosterPerson(person, [g.group_name], false)).join("")}
      </div>
    `;
    showNavigationPanel(els.detailModal, { kind: "group", id: groupId });
  }

  function openVenueDetail(itemId) {
    const v = (state.data.venues_info || []).find((x) => x.item_id === itemId);
    if (!v) return;
    const links = getVenueMapLinks(v);
    els.detailEyebrow.textContent = v.category;
    els.detailTitle.textContent = v.title;
    els.detailBody.innerHTML = `
      <div class="detail-block">
        <h4>Location / Code & Google Maps</h4>
        <p style="margin:0;">${esc(v.location_or_code)}</p>
        <div class="map-links-row">
          ${links.map((lk) => `
            <a class="map-link-pill" href="${esc(lk.url)}" target="_blank" rel="noopener">
              ${SVG.mapPin}
              <span>${esc(lk.label)}</span>
            </a>
          `).join("")}
          ${links[0] && links[0].coords ? `<span class="coord-chip">${esc(links[0].coords)}</span>` : ""}
        </div>
      </div>
      ${v.details && v.category !== "Partner Hotel" ? `
        <div class="detail-block">
          <h4>Details</h4>
          <p style="margin:0;">${renderTextWithContactIcons(v.details)}</p>
        </div>
      ` : ""}
      ${renderVenueContacts(v)}
      ${(v.linked_volunteer_groups || []).length ? `
        <div class="detail-block">
          <h4>Supporting Volunteer Teams</h4>
          <div class="badge-row">
            ${v.linked_volunteer_groups.map((gn) => `<span class="badge cat-vol">${esc(gn)}</span>`).join("")}
          </div>
        </div>
      ` : ""}
    `;
    showNavigationPanel(els.detailModal, { kind: "venue", id: itemId });
  }

  let navigationPanel = null;
  let restoringNavigation = false;
  let searchHistoryEntry = false;

  function navigationEntry() {
    return {
      tab: state.activeTab,
      filter: state.activeFilter,
      query: state.activeTab === "accommodation" ? "" : state.query,
      ...(state.activeTab === "attendees" ? { attendeeGroup: state.attendeeGroup } : {}),
      ...(state.activeTab === "accommodation" ? { accommodationSection: state.accommodationSection } : {}),
      panel: navigationPanel,
      scroll: window.scrollY
    };
  }

  function recordNavigation(replace = false) {
    if (restoringNavigation) return;
    const next = navigationEntry();
    const previous = history.state?.conferenceNavigation;
    const { scroll, ...view } = next;
    if (previous) {
      const { scroll: previousScroll, ...previousView } = previous;
      if (JSON.stringify(previousView) === JSON.stringify(view)) return;
      if (!replace) {
        history.replaceState({ ...history.state, conferenceNavigation: { ...previous, scroll } }, "");
      }
    }
    if (replace || !previous) {
      history.replaceState({ ...history.state, conferenceNavigation: next }, "");
    } else {
      history.pushState({ conferenceNavigation: next }, "");
    }
  }

  let lastPhotoTrigger = null;

  function openPhotoModal(src, name, trigger = null) {
    if (!els.photoModal || !src) return;
    lastPhotoTrigger = trigger;
    els.photoModalName.textContent = name || "Profile Photo";
    els.photoModalImg.src = src;
    els.photoModalImg.alt = name ? `${name} profile photo` : "Profile photo";
    els.photoModal.classList.remove("hidden");
    els.closePhotoBtn?.focus();
  }

  function closePhotoModal() {
    if (!els.photoModal || els.photoModal.classList.contains("hidden")) return;
    els.photoModal.classList.add("hidden");
    if (els.photoModalImg) els.photoModalImg.src = "";
    const trigger = lastPhotoTrigger;
    lastPhotoTrigger = null;
    if (trigger && trigger.isConnected) trigger.focus();
  }

  function hideNavigationPanels() {
    closePhotoModal();
    [els.detailModal, els.dutiesModal, els.opsModal, els.installModal, els.alertsModal]
      .forEach((modal) => modal?.classList.add("hidden"));
    els.opsPinInput.value = "";
  }

  function showNavigationPanel(modal, panel) {
    hideNavigationPanels();
    modal.classList.remove("hidden");
    navigationPanel = panel;
    searchHistoryEntry = false;
    recordNavigation();
  }

  function changePanelTab(key, value) {
    if (navigationPanel[key] === value) return;
    navigationPanel = { ...navigationPanel, [key]: value, steps: (navigationPanel.steps || 0) + 1 };
    recordNavigation();
  }

  function closeNavigationPanel(kind = navigationPanel?.kind) {
    if (kind && navigationPanel?.kind === kind) history.go(-1 - (navigationPanel.steps || 0));
  }

  function renderNavigation(entry) {
    restoringNavigation = true;
    try {
      navigationPanel = null;
      searchHistoryEntry = false;
      hideNavigationPanels();
      const oldAccommodation = entry.panel?.kind === "accommodation";
      state.activeTab = oldAccommodation ? "accommodation" : entry.tab;
      const section = oldAccommodation ? entry.panel.section : entry.accommodationSection;
      state.accommodationSection = Object.hasOwn(ACCOMMODATION_SECTIONS, section) ? section : "tgh";
      state.activeFilter = entry.filter;
      state.query = entry.query;
      state.attendeeGroup = Object.hasOwn(ATTENDEE_GROUP_LABELS, entry.attendeeGroup) ? entry.attendeeGroup : "keynotes";
      els.searchInput.value = entry.query;
      render();

      const panel = entry.panel;
      switch (panel?.kind) {
        case "person": if (state.data) openPersonDetail(panel.id); break;
        case "schedule": if (state.data) openScheduleDetail(panel.id, panel.track); break;
        case "group": if (state.data) openGroupDetail(panel.id); break;
        case "venue": if (state.data) openVenueDetail(panel.id); break;
        case "posters": openPosterSessions(); break;
        case "talk-abstract": openTalkAbstract(panel.abstractKind, panel.id); break;
        case "broadcast-detail": openBroadcastDetail(panel.id); break;
        case "alert-detail": openAlertDetail(panel.id); break;
        case "duties-person": openDutiesForPerson(panel.id); break;
        case "duties-group": openDutiesForGroup(panel.id); break;
        case "login": openOrganizerLogin(); break;
        case "install": showNavigationPanel(els.installModal, panel); break;
        case "alerts": openAlertsModal(panel.view, panel.step); break;
      }
      if (navigationPanel) navigationPanel = panel;
      window.scrollTo(0, entry.scroll || 0);
    } finally {
      restoringNavigation = false;
    }
  }

  function openOrganizerLogin() {
    els.opsError.classList.add("hidden");
    els.opsEmailInput.value = localStorage.getItem(LAST_EMAIL_KEY) || "";
    els.rememberOpsInput.checked = window.matchMedia("(display-mode: standalone)").matches || navigator.standalone === true;
    showNavigationPanel(els.opsModal, { kind: "login" });
    if (!restoringNavigation) (els.opsEmailInput.value ? els.opsPinInput : els.opsEmailInput).focus();
  }

  function resetSearch() {
    state.query = "";
    state.activeFilter = null;
    state.activeTab = "all";
    els.searchInput.value = "";
    searchHistoryEntry = false;
    recordNavigation();
    render();
    window.scrollTo(0, 0);
  }

  function selectSection(section) {
    if (section === "accommodation" && state.mode !== "ops") return;
    if ((state.activeTab === "accommodation") !== (section === "accommodation")) {
      state.query = "";
      els.searchInput.value = "";
    }
    state.activeFilter = null;
    state.activeTab = section;
    searchHistoryEntry = false;
    recordNavigation();
    render();
    window.scrollTo(0, 0);
  }

  function bindEvents() {
    for (const button of els.filterTabs.querySelectorAll(".tab-btn:not([data-ops-section])")) {
      els.mobileSection.add(new Option(button.textContent, button.dataset.tab));
    }

    els.homeBtn.addEventListener("click", resetSearch);
    els.mobileSection.addEventListener("change", () => {
      const section = els.mobileSection.value;
      selectSection(section);
      if (!isActiveView()) els.homeBtn.focus();
    });

    els.searchInput.addEventListener("input", () => {
      state.query = els.searchInput.value;
      if (state.query.trim() && state.activeTab !== "accommodation") {
        state.activeTab = "all";
        state.activeFilter = null;
      }
      recordNavigation(searchHistoryEntry);
      searchHistoryEntry = true;
      render();
    });
    els.searchInput.addEventListener("blur", () => { searchHistoryEntry = false; });

    els.clearBtn.addEventListener("click", () => {
      resetSearch();
      els.searchInput.focus();
    });

    els.quickPills.addEventListener("click", (e) => {
      const btn = e.target.closest("button.pill");
      if (!btn) return;
      const act = btn.dataset.action;
      const val = btn.dataset.value;
      if (act === "posters") {
        openPosterSessions();
        return;
      }
      state.query = "";
      els.searchInput.value = "";

      if (act === "tab") {
        selectSection(val);
        if (window.matchMedia("(max-width: 660px)").matches) els.mobileSection.focus();
        return;
      }

      state.activeTab = "schedule";
      state.activeFilter = { type: act, value: val };
      searchHistoryEntry = false;
      recordNavigation();
      render();
      window.scrollTo(0, 0);
    });

    els.filterTabs.addEventListener("click", (e) => {
      const btn = e.target.closest(".tab-btn");
      if (btn) selectSection(btn.dataset.tab);
    });

    els.resultsContainer.addEventListener("click", (e) => {
      const attendeeTab = e.target.closest("[data-attendee-tab]");
      if (attendeeTab) {
        selectAttendeeTab(attendeeTab);
        return;
      }
      const accommodationTab = e.target.closest("[data-accommodation-tab]");
      if (accommodationTab) {
        selectAccommodationTab(accommodationTab);
        return;
      }
      const trackAlert = e.target.closest("[data-choose-track-alert]");
      if (trackAlert) {
        openScheduleDetail(trackAlert.dataset.chooseTrackAlert);
        return;
      }
      const venueFilter = e.target.closest("[data-venue-filter]");
      if (venueFilter) {
        state.activeFilter = venueFilter.dataset.venueFilter
          ? { type: "venue", value: venueFilter.dataset.venueFilter }
          : null;
        recordNavigation();
        render();
        els.resultsContainer.querySelector('[data-venue-filter][aria-pressed="true"]')?.focus();
        return;
      }
      const venueDetail = e.target.closest("[data-venue-detail]");
      if (venueDetail) {
        openVenueDetail(venueDetail.dataset.venueDetail);
        els.closeDetailBtn.focus();
        return;
      }
      if (e.target.closest("a, button")) return;
      const card = e.target.closest(".card");
      if (!card) return;
      const kind = card.dataset.kind;
      const id = card.dataset.id;
      if (kind === "person") openPersonDetail(id);
      else if (kind === "schedule") openScheduleDetail(id);
      else if (kind === "group") openGroupDetail(id);
      else if (kind === "venue") openVenueDetail(id);
    });

    function handleTrackTabKey(e) {
      const tab = e.target.closest(".track-tab");
      if (!tab || !["ArrowLeft", "ArrowRight", "Home", "End"].includes(e.key)) return;
      const tabs = [...tab.closest('[role="tablist"]').querySelectorAll(".track-tab")];
      const index = tabs.indexOf(tab);
      const destination = {
        ArrowLeft: (index - 1 + tabs.length) % tabs.length,
        ArrowRight: (index + 1) % tabs.length,
        Home: 0,
        End: tabs.length - 1
      };
      e.preventDefault();
      const next = tabs[destination[e.key]];
      if (next.hasAttribute("data-attendee-tab")) selectAttendeeTab(next);
      else if (next.hasAttribute("data-accommodation-tab")) selectAccommodationTab(next);
      else {
        selectTrackTab(next);
        next.focus();
      }
    }
    els.detailBody.addEventListener("keydown", handleTrackTabKey);
    els.resultsContainer.addEventListener("keydown", handleTrackTabKey);

    els.detailBody.addEventListener("input", (e) => {
      if (e.target.id !== "posterSearch") return;
      const list = els.detailBody.querySelector("[data-poster-list]");
      const slot = (state.data?.schedule || []).find((session) => session.slot_id === list?.dataset.posterList);
      if (slot) list.innerHTML = renderPosterList(postersForSession(slot), e.target.value.trim());
    });

    els.detailBody.addEventListener("click", (e) => {
      const abstractButton = e.target.closest("[data-abstract-id]");
      if (abstractButton) {
        openTalkAbstract(abstractButton.dataset.abstractKind, abstractButton.dataset.abstractId);
        return;
      }
      const posterSession = e.target.closest("[data-poster-session]");
      if (posterSession) {
        openScheduleDetail(posterSession.dataset.posterSession);
        els.closeDetailBtn.focus();
        return;
      }
      const theme = e.target.closest("[data-contributor-theme]");
      if (theme && navigationPanel?.kind === "schedule") {
        const track = theme.dataset.contributorTheme;
        if (!track && navigationPanel.steps) {
          history.back();
        } else {
          openScheduleDetail(navigationPanel.id, track, true);
        }
        return;
      }
      const trackTab = e.target.closest(".track-tab");
      if (trackTab) {
        selectTrackTab(trackTab);
        return;
      }
      const copyBtn = e.target.closest("[data-copy]");
      if (copyBtn) {
        const val = copyBtn.dataset.copy;
        navigator.clipboard && navigator.clipboard.writeText(val);
        const oldTitle = copyBtn.getAttribute("title");
        copyBtn.setAttribute("title", "Copied!");
        copyBtn.style.background = "#065f46";
        copyBtn.style.color = "#ffffff";
        setTimeout(() => {
          copyBtn.setAttribute("title", oldTitle || "Copy phone number");
          copyBtn.style.background = "";
          copyBtn.style.color = "";
        }, 1200);
        return;
      }
      const linkCard = e.target.closest("[data-open-kind]");
      const control = e.target.closest("a, button");
      if (control && control !== linkCard) return;
      if (!linkCard) return;
      const kind = linkCard.dataset.openKind;
      const id = linkCard.dataset.openId;
      if (kind === "person") openPersonDetail(id);
      else if (kind === "schedule") openScheduleDetail(id);
    });

    els.closeDetailBtn.addEventListener("click", () => closeNavigationPanel());
    document.getElementById("detailSearchBtn").addEventListener("click", () => {
      hideNavigationPanels();
      navigationPanel = null;
      resetSearch();
      els.searchInput.focus();
    });
    els.detailModal.addEventListener("click", (e) => {
      if (e.target === els.detailModal) closeNavigationPanel();
    });

    if (els.closeDutiesBtn) {
      els.closeDutiesBtn.addEventListener("click", () => closeNavigationPanel());
    }
    if (els.dutiesModal) {
      els.dutiesModal.addEventListener("click", (e) => {
        if (e.target === els.dutiesModal) closeNavigationPanel();
      });
    }
    if (els.dutiesBody) {
      els.dutiesBody.addEventListener("click", (e) => {
        const linkCard = e.target.closest("[data-open-kind=\"schedule\"]");
        if (!linkCard) return;
        openScheduleDetail(linkCard.dataset.openId);
      });
    }

    els.refreshBtn.addEventListener("click", async () => {
      els.refreshBtn.disabled = true;
      els.refreshBtn.textContent = "Syncing…";
      try {
        const synced = state.mode === "ops" && hasOpsCredentials()
          ? await syncOpsData(true)
          : await syncPublicData();
        showToast(synced ? "Directory synced." : "Couldn’t sync the directory. Please try again.");
      } finally {
        els.refreshBtn.disabled = false;
        els.refreshBtn.textContent = "Sync";
      }
    });

    els.opsBtn.addEventListener("click", openOrganizerLogin);

    els.closeOpsBtn.addEventListener("click", () => closeNavigationPanel("login"));
    els.opsModal.addEventListener("click", (e) => {
      if (e.target === els.opsModal) closeNavigationPanel("login");
    });

    document.addEventListener("click", (e) => {
      const avatarBtn = e.target.closest("[data-photo-src]");
      if (!avatarBtn) return;
      const img = avatarBtn.querySelector("img");
      if (!img || img.style.display === "none") return;
      e.stopPropagation();
      openPhotoModal(avatarBtn.dataset.photoSrc, avatarBtn.dataset.photoName, avatarBtn);
    });

    if (els.closePhotoBtn) {
      els.closePhotoBtn.addEventListener("click", closePhotoModal);
    }
    if (els.photoModal) {
      els.photoModal.addEventListener("click", (e) => {
        if (!e.target.closest(".photo-lightbox-frame") && !e.target.closest(".photo-lightbox-name")) {
          closePhotoModal();
        }
      });
    }

    els.lockOpsBtn.addEventListener("click", signOutOfOps);

    if (els.openBroadcastBtn) {
      els.openBroadcastBtn.addEventListener("click", () => {
        if (els.broadcastFeedback) els.broadcastFeedback.classList.add("hidden");
        openAlertsModal("announcements");
        els.broadcastTitle.focus();
      });
    }

    if (els.broadcastSignInLink) {
      els.broadcastSignInLink.addEventListener("click", () => {
        openOrganizerLogin();
      });
    }

    if (els.broadcastBanner) {
      els.broadcastBanner.addEventListener("click", (e) => {
        const titleButton = e.target.closest("[data-open-broadcast]");
        if (titleButton) {
          openBroadcastDetail(titleButton.dataset.openBroadcast);
          return;
        }
        const dismissBtn = e.target.closest("[data-dismiss-broadcast]");
        if (dismissBtn) {
          dismissBroadcast(dismissBtn.dataset.dismissBroadcast);
          return;
        }
        if (e.target.closest("[data-view-broadcasts]")) {
          openAlertsModal("announcements");
        }
      });
    }

    if (els.broadcastFeedList) {
      els.broadcastFeedList.addEventListener("click", (e) => {
        const titleButton = e.target.closest("[data-open-broadcast]");
        if (titleButton) {
          openBroadcastDetail(titleButton.dataset.openBroadcast);
          return;
        }
        const removeBtn = e.target.closest("[data-remove-broadcast]");
        if (removeBtn) {
          addBroadcastIdToSet(REMOVED_BROADCASTS_KEY, removeBtn.dataset.removeBroadcast);
          renderBroadcastBanner();
          renderBroadcastFeed();
          updateAlertsButtonUI();
          showToast("Announcement removed on this device.");
          return;
        }
        const removeForEveryoneBtn = e.target.closest("[data-remove-broadcast-for-everyone]");
        if (removeForEveryoneBtn) {
          removeBroadcastForEveryone(removeForEveryoneBtn.dataset.removeBroadcastForEveryone, removeForEveryoneBtn);
        }
      });
    }

    if (els.broadcastForm) {
      els.broadcastForm.addEventListener("submit", handleBroadcastSubmit);
    }

    els.opsForm.addEventListener("submit", async (e) => {
      e.preventDefault();
      els.opsError.classList.add("hidden");
      const appsUrl = getAppsScriptUrl();
      if (!appsUrl) {
        els.opsError.textContent = "Organizer Login is unavailable because the conference backend is not configured.";
        els.opsError.classList.remove("hidden");
        return;
      }
      const email = els.opsEmailInput ? els.opsEmailInput.value.trim().toLowerCase() : "";
      const pin = els.opsPinInput.value.trim();
      if (!email || !pin) return;
      const token = els.rememberOpsInput.checked
        ? Array.from(crypto.getRandomValues(new Uint8Array(32)), (byte) => byte.toString(16).padStart(2, "0")).join("")
        : "";

      els.opsSubmitBtn.disabled = true;
      els.opsSubmitBtn.textContent = "Signing in...";
      try {
        const res = await fetch(appsUrl, {
          method: "POST",
          headers: { "Content-Type": "text/plain;charset=utf-8" },
          body: JSON.stringify({ mode: "ops", email, pin, remember_device: token || undefined })
        });
        const json = await res.json();
        if (!json.ok || json.mode !== "ops") {
          throw new Error(json.message || json.error || "Invalid login credentials");
        }
        localStorage.setItem(LAST_EMAIL_KEY, email);
        await clearRememberedOrganizer();
        if (token && json.remember_until > Date.now()) {
          try {
            const access = { token, url: appsUrl, expires: json.remember_until };
            await savedOrganizerAccess("put", access);
            state.rememberedOps = access;
          } catch (_) {}
        }
        if (state.rememberedOps) {
          state.sessionPin = "";
          sessionStorage.removeItem(CACHE_OPS_PIN_KEY);
          sessionStorage.removeItem(CACHE_OPS_KEY);
        } else {
          state.sessionPin = pin;
          sessionStorage.setItem(CACHE_OPS_PIN_KEY, pin);
          if (token) showToast("Signed in for this visit. This device could not save your sign-in.");
        }
        json.logged_in_email = json.logged_in_email || email;
        state.data = applyEnrichment(json, true);
        if (!state.rememberedOps) cacheOpsDirectory();
        setModeUI("ops", json.logged_in_email);
        updateAttendeeCount();
        processIncomingBroadcasts(state.data.broadcasts || []);
        closeNavigationPanel("login");
        render();
      } catch (err) {
        els.opsError.textContent = err.message || "Unable to sign in.";
        els.opsError.classList.remove("hidden");
      } finally {
        els.opsSubmitBtn.disabled = false;
        els.opsSubmitBtn.textContent = "Sign In";
      }
    });

    els.closeInstallBtn.addEventListener("click", () => closeNavigationPanel("install"));
    els.installModal.addEventListener("click", (e) => {
      if (e.target === els.installModal) closeNavigationPanel("install");
    });

    // Session Alerts & 5-minute notification bindings
    els.reminderBell.innerHTML = SVG.bell;
    els.alertsBtn.addEventListener("click", () => openAlertsModal("reminders"));
    els.alertSessionPicker.addEventListener("change", () => {
      els.alertSessionAdd.disabled = !els.alertSessionPicker.value;
    });
    els.alertSessionForm.addEventListener("submit", (e) => {
      e.preventDefault();
      const slotId = els.alertSessionPicker.value;
      if (!slotId || isSlotAlertSelected(slotId)) return;
      toggleSlotAlert(slotId);
      els.alertSessionPicker.focus();
    });
    if (els.closeAlertsBtn) {
      els.closeAlertsBtn.addEventListener("click", () => closeNavigationPanel("alerts"));
    }
    if (els.alertsModal) {
      els.alertsModal.addEventListener("click", (e) => {
        if (e.target === els.alertsModal) closeNavigationPanel("alerts");
        const button = e.target.closest("[data-alert-view], [data-alert-step]");
        if (button) {
          selectAlertsPanel(button);
          if (button.dataset.alertView) changePanelTab("view", button.dataset.alertView);
          else changePanelTab("step", button.dataset.alertStep);
        }
      });
    }
    els.browserNotifyBtn.addEventListener("click", enableBrowserNotifications);
    els.phoneTestCodeBtn.addEventListener("click", async () => {
      els.phoneTestCodeBtn.disabled = true;
      els.phoneTestCodeStatus.hidden = false;
      try {
        const code = await backgroundPush.getPhoneTestCode();
        els.phoneTestCodeStatus.textContent = code
          ? "Phone test code: " + code + ". Share it with the conference support contact within 5 minutes."
          : "The device could not sync. Check your connection and try again.";
      } catch (_) {
        els.phoneTestCodeStatus.textContent = "The device could not complete the check. Try again.";
      } finally {
        els.phoneTestCodeBtn.disabled = false;
      }
    });
    if (els.alertAllToggle) {
      els.alertAllToggle.addEventListener("change", () => {
        const prefs = getAlertsPrefs();
        prefs.allSessions = Boolean(els.alertAllToggle.checked);
        saveAlertsPrefs(prefs);
        renderAlertsModal();
        checkUpcomingAlerts();
      });
    }
    if (els.exportAllIcsBtn) {
      els.exportAllIcsBtn.addEventListener("click", () => {
        const slots = (state.data && state.data.schedule) || [];
        downloadCalendarIcs(slots, "M3PM_2026_All_Sessions_Alerts.ics");
      });
    }
    if (els.exportSelectedIcsBtn) {
      els.exportSelectedIcsBtn.addEventListener("click", () => {
        const prefs = getAlertsPrefs();
        const slots = getSelectedReminders(state.data?.schedule || [], prefs.selectedSlots);
        if (!slots.length) {
          showToast("Pick a session before downloading selected reminders.");
          return;
        }
        downloadCalendarIcs(slots, "M3PM_2026_Selected_Sessions.ics");
      });
    }
    if (els.selectedAlertsList) {
      els.selectedAlertsList.addEventListener("click", (e) => {
        if (e.target.closest("[data-toggle-alert]")) return;
        const card = e.target.closest("[data-open-slot]");
        if (card) {
          openScheduleDetail(card.dataset.openSlot, card.dataset.openReminder);
        }
      });
    }
    els.toastText?.addEventListener("click", (event) => {
      const button = event.target.closest("[data-open-alert]");
      if (!button) return;
      els.toastBanner.classList.add("hidden");
      openAlertDetail(button.dataset.openAlert);
    });
    if (els.closeToastBtn) {
      els.closeToastBtn.addEventListener("click", () => els.toastBanner.classList.add("hidden"));
    }

    document.addEventListener("click", (e) => {
      const dutiesPersonBtn = e.target.closest("[data-open-duties-person]");
      if (dutiesPersonBtn) {
        e.stopPropagation();
        openDutiesForPerson(dutiesPersonBtn.dataset.openDutiesPerson);
        return;
      }
      const dutiesGroupBtn = e.target.closest("[data-open-duties-group]");
      if (dutiesGroupBtn) {
        e.stopPropagation();
        openDutiesForGroup(dutiesGroupBtn.dataset.openDutiesGroup);
        return;
      }
      const btn = e.target.closest("[data-toggle-alert]");
      if (!btn) return;
      e.stopPropagation();
      toggleSlotAlert(btn.dataset.toggleAlert);
    });

    document.addEventListener("keydown", (e) => {
      if (e.key === "Escape" && els.photoModal && !els.photoModal.classList.contains("hidden")) {
        e.preventDefault();
        closePhotoModal();
        return;
      }
      if (e.key === "Escape" && navigationPanel) {
        e.preventDefault();
        closeNavigationPanel();
      }
    });
  }

  function renderDutiesModalContent(panel, eyebrow, title, summaryBadges, customItems, groupOverviews, linkedSlots) {
    if (!els.dutiesModal) return;
    els.dutiesEyebrow.textContent = eyebrow;
    els.dutiesTitle.textContent = title;

    const allItems = [...customItems];
    groupOverviews.forEach((go) => {
      if (!allItems.some((x) => norm(x.responsibility) === norm(go.responsibility))) {
        allItems.push(go);
      }
    });

    const hasDetailedCustom = customItems.length > 0;
    els.dutiesBody.innerHTML = `
      ${summaryBadges.length ? `<div class="badge-row" style="margin-top:0; margin-bottom:14px;">${summaryBadges.join("")}</div>` : ""}

      <div class="detail-block">
        <h4>Conference Roles & Responsibilities (${allItems.length})</h4>
        ${allItems.length ? `
          <ul class="duties-checklist">
            ${allItems.map((item) => `
              <li class="duty-item">
                <div class="duty-item-head">
                  ${item.phase ? `<span class="duty-phase-tag">${esc(item.phase)}</span>` : `<span class="duty-phase-tag">General Duty</span>`}
                  ${item.group ? `<span class="badge cat-vol">${esc(item.group)}</span>` : ""}
                </div>
                <p class="duty-item-text">${renderTextWithContactIcons(item.responsibility)}</p>
                ${item.notes ? `<p class="duty-item-note">${renderTextWithContactIcons(item.notes)}</p>` : ""}
              </li>
            `).join("")}
          </ul>
        ` : ""}
        ${!hasDetailedCustom ? `
          <div class="duties-placeholder-note">
            Detailed conference-wide duties for this role will be added soon via the Master Google Sheet (<code>Roles_Responsibilities</code> tab or the <code>responsibilities</code> column).
          </div>
        ` : ""}
      </div>

      ${linkedSlots.length ? `
        <div class="detail-block" style="margin-bottom:0;">
          <h4>Assigned Conference Sessions (${linkedSlots.length})</h4>
          ${linkedSlots.map((s) => `
            <div class="mini-link-card" data-open-kind="schedule" data-open-id="${esc(s.slot_id)}">
              <strong>${esc(s.day_label)} (${esc(s.date)}) | ${esc(s.start_time)}${s.end_time ? " - " + esc(s.end_time) : ""}</strong>
              <div>${esc(s.session_title)}</div>
              <div class="muted-text" style="margin:0;">${esc(s.venue_full)}</div>
            </div>
          `).join("")}
        </div>
      ` : ""}
    `;
    showNavigationPanel(els.dutiesModal, panel);
  }

  function openDutiesForPerson(personId) {
    if (state.mode !== "ops") return;
    const p = (state.data && state.data.people || []).find((x) => x.person_id === personId);
    if (!p) return;

    const pKey = canonicalNameKey(p.name);
    const uniqueName = (state.data.people || []).filter((person) => canonicalNameKey(person.name) === pKey).length === 1;
    const pGroups = (p.groups || []);
    const allGroups = (state.data && state.data.volunteer_groups) || [];
    const matchingGroups = allGroups.filter((g) => pGroups.includes(g.group_name));

    const sheetRows = (state.data && state.data.roles_responsibilities) || [];
    const customItems = [];

    sheetRows.forEach((row) => {
      const rPersonKey = canonicalNameKey(row.person_name);
      const personMatch = Boolean(
        rPersonKey && (norm(row.person_name) === norm(p.person_id) ||
          (rPersonKey === pKey && (row.group_name ? pGroups.includes(row.group_name) : uniqueName)))
      );
      const groupLeadMatch = Boolean(!rPersonKey && row.group_name && pGroups.includes(row.group_name));
      if (personMatch || groupLeadMatch) {
        customItems.push({
          phase: row.day_or_phase || "Conference Duty",
          group: row.group_name || "",
          responsibility: row.responsibility,
          notes: row.notes || ""
        });
      }
    });

    (p.responsibilities || []).forEach((line) => {
      customItems.push({
        phase: "Assigned Role",
        group: pGroups[0] || "",
        responsibility: line,
        notes: ""
      });
    });

    const groupOverviews = matchingGroups
      .filter((g) => g.responsibilities)
      .map((g) => ({
        phase: "Team Overview",
        group: g.group_name,
        responsibility: g.responsibilities,
        notes: [g.zone_or_venue, g.reporting_time].filter(Boolean).join(" | ")
      }));

    const linkedSlots = ((state.data && state.data.schedule) || []).filter((s) =>
      (s.linked_volunteer_groups || []).some((gn) => pGroups.includes(gn))
    );

    const summaryBadges = [
      ...(p.roles || []).map((r) => `<span class="badge cat-vol">${esc(r)}</span>`),
      ...matchingGroups.map((g) => `<span class="badge">${esc(g.zone_or_venue)} | ${esc(g.reporting_time)}</span>`)
    ];

    renderDutiesModalContent(
      { kind: "duties-person", id: personId },
      "Main Volunteer | Roles & Responsibilities",
      p.name,
      summaryBadges,
      customItems,
      groupOverviews,
      linkedSlots
    );
  }

  function openDutiesForGroup(groupId) {
    if (state.mode !== "ops") return;
    const g = (state.data && state.data.volunteer_groups || []).find((x) => x.group_id === groupId);
    if (!g) return;

    const sheetRows = (state.data && state.data.roles_responsibilities) || [];
    const customItems = [];
    sheetRows.forEach((row) => {
      if (norm(row.group_name) === norm(g.group_name)) {
        customItems.push({
          phase: row.day_or_phase || "Conference Duty",
          group: row.person_name ? `Lead: ${row.person_name}` : g.group_name,
          responsibility: row.responsibility,
          notes: row.notes || ""
        });
      }
    });

    const groupOverviews = g.responsibilities ? [{
      phase: "Team Overview",
      group: g.group_name,
      responsibility: g.responsibilities,
      notes: [g.zone_or_venue, g.reporting_time].filter(Boolean).join(" | ")
    }] : [];

    const linkedSlots = ((state.data && state.data.schedule) || []).filter((s) =>
      (s.linked_volunteer_groups || []).includes(g.group_name)
    );

    const summaryBadges = [
      ...(g.main_volunteers || []).map((m) => `<span class="badge cat-vol">Lead: ${esc(m)}</span>`),
      `<span class="badge">${esc(g.zone_or_venue)} | ${esc(g.reporting_time)}</span>`
    ];

    renderDutiesModalContent(
      { kind: "duties-group", id: groupId },
      "Team Roles & Responsibilities",
      g.group_name,
      summaryBadges,
      customItems,
      groupOverviews,
      linkedSlots
    );
  }

  function getAlertsPrefs() {
    try {
      const parsed = JSON.parse(localStorage.getItem(ALERTS_PREFS_KEY) || "{}");
      return {
        enabled: Boolean(parsed.enabled),
        allSessions: parsed.allSessions !== undefined ? Boolean(parsed.allSessions) : true,
        selectedSlots: Array.isArray(parsed.selectedSlots)
          ? [...new Set(parsed.selectedSlots.filter((id) => typeof id === "string")
            .map((id) => resolveReminderId(id, state.parallelTracks)))]
          : []
      };
    } catch (_) {
      return { enabled: false, allSessions: true, selectedSlots: [] };
    }
  }

  function saveAlertsPrefs(prefs) {
    const previous = getAlertsPrefs();
    localStorage.setItem(ALERTS_PREFS_KEY, JSON.stringify(prefs));
    updateAlertsButtonUI();
    if (!prefs.enabled) {
      reminderSyncRevision++;
      els.pushSelectionStatus.hidden = true;
      return;
    }
    const sync = backgroundPush.sync();
    if (!backgroundPush.active || !backgroundPush.supported) return;
    if (previous.allSessions === prefs.allSessions &&
        JSON.stringify(previous.selectedSlots) === JSON.stringify(prefs.selectedSlots)) return;

    const revision = ++reminderSyncRevision;
    els.pushSelectionStatus.hidden = false;
    els.pushSelectionStatus.textContent = "Saving reminders for background delivery…";
    sync.then((result) => {
      if (revision !== reminderSyncRevision) return;
      els.pushSelectionStatus.textContent = result
        ? "Reminder choices saved for background delivery."
        : "Could not sync reminder choices. Reopen the app when online to retry.";
    });
  }

  function reminderBellLabel(session, selected) {
    return selected ? "Remove reminder for " + session.session_title : "Set reminder for " + session.session_title;
  }

  function renderReminderBell(session) {
    const id = getReminderId(session);
    const selected = isSlotAlertSelected(id);
    const label = reminderBellLabel(session, selected);
    return `<button type="button" class="icon-action act-bell${selected ? " is-selected" : ""}"
      data-toggle-alert="${esc(id)}" data-reminder-title="${esc(session.session_title)}"
      title="${esc(label)}" aria-label="${esc(label)}" aria-pressed="${selected}">${selected ? SVG.bellFilled : SVG.bell}</button>`;
  }

  function isSlotAlertSelected(slotId) {
    return getAlertsPrefs().selectedSlots.includes(slotId);
  }

  function toggleSlotAlert(slotId) {
    const prefs = getAlertsPrefs();
    const idx = prefs.selectedSlots.indexOf(slotId);
    let added = false;
    if (idx === -1) {
      prefs.selectedSlots.push(slotId);
      added = true;
    } else {
      prefs.selectedSlots.splice(idx, 1);
    }
    saveAlertsPrefs(prefs);
    render();
    const openDetailTitle = els.detailTitle && !els.detailModal.classList.contains("hidden");
    if (openDetailTitle) {
      els.detailBody.querySelectorAll("[data-reminder-title]").forEach((button) => {
        if (button.dataset.toggleAlert !== slotId) return;
        const label = reminderBellLabel({ session_title: button.dataset.reminderTitle }, added);
        button.classList.toggle("is-selected", added);
        button.setAttribute("aria-pressed", String(added));
        button.setAttribute("aria-label", label);
        button.title = label;
        button.innerHTML = added ? SVG.bellFilled : SVG.bell;
      });
    }
    if (els.alertsModal.classList.contains("hidden")) {
      showToast(added ? "Session selected." : "Session removed.");
    }
  }

  let broadcastRequest = 0;
  let latestBroadcastUpdate = 0;
  let broadcastRefresh = null;
  const broadcastChanges = typeof BroadcastChannel === "function" ? new BroadcastChannel("m3pm-broadcasts") : null;

  function reconcileDirectoryBroadcasts(payload, request) {
    if (request < latestBroadcastUpdate && state.data) {
      payload.broadcasts = state.data.broadcasts;
    } else {
      latestBroadcastUpdate = request;
    }
    return payload;
  }

  function refreshBroadcasts() {
    if (broadcastRefresh) return broadcastRefresh;
    const appsUrl = getAppsScriptUrl();
    if (!appsUrl || !state.data) return;
    const { mode, loggedInEmail, sessionPin, rememberedOps } = state;
    if (mode === "ops" && !hasOpsCredentials()) return;
    const request = ++broadcastRequest;
    const credentials = mode === "ops" ? getOpsCredentials() : {};
    broadcastRefresh = fetch(appsUrl, {
      method: "POST",
      headers: { "Content-Type": "text/plain;charset=utf-8" },
      body: JSON.stringify({ action: "broadcast_feed", mode, ...credentials })
    }).then(async (response) => {
      if (!response.ok) return;
      const json = await response.json();
      if (!json.ok || json.action !== "broadcast_feed" || !Array.isArray(json.broadcasts) ||
          request < latestBroadcastUpdate || !state.data || state.mode !== mode ||
          state.loggedInEmail !== loggedInEmail || state.sessionPin !== sessionPin ||
          state.rememberedOps !== rememberedOps) return;
      latestBroadcastUpdate = request;
      const broadcasts = json.broadcasts.filter((item) => !RETIRED_TEST_BROADCASTS.has(item.broadcast_id));
      if (JSON.stringify(state.data.broadcasts) === JSON.stringify(broadcasts)) return;
      state.data.broadcasts = broadcasts;
      if (mode === "ops" && !rememberedOps) {
        cacheOpsDirectory();
      }
      processIncomingBroadcasts(broadcasts);
    }).catch(() => {}).finally(() => { broadcastRefresh = null; });
    return broadcastRefresh;
  }

  function getVisibleBroadcasts() {
    const raw = (state.data && Array.isArray(state.data.broadcasts)) ? state.data.broadcasts : [];
    const removed = getBroadcastIdSet(REMOVED_BROADCASTS_KEY);
    return raw.filter((b) => (state.mode === "ops" || b.audience !== "organizers") && !removed.includes(b.broadcast_id));
  }

  function getBroadcastIdSet(key) {
    try {
      const arr = JSON.parse(localStorage.getItem(key) || "[]");
      return Array.isArray(arr) ? arr : [];
    } catch (_) {
      return [];
    }
  }

  function addBroadcastIdToSet(key, id) {
    if (!id) return;
    const list = getBroadcastIdSet(key);
    if (!list.includes(id)) {
      list.push(id);
      localStorage.setItem(key, JSON.stringify(list.slice(-100)));
    }
  }

  function formatBroadcastTime(iso) {
    if (!iso) return "Just now";
    const ms = Date.parse(iso);
    if (Number.isNaN(ms)) return String(iso);
    try {
      return new Intl.DateTimeFormat("en-IN", {
        timeZone: "Asia/Kolkata",
        day: "2-digit",
        month: "short",
        hour: "2-digit",
        minute: "2-digit",
        hour12: true
      }).format(new Date(ms));
    } catch (_) {
      return new Date(ms).toLocaleString();
    }
  }

  function dismissBroadcast(id) {
    addBroadcastIdToSet(DISMISSED_BROADCASTS_KEY, id);
    renderBroadcastBanner();
    updateAlertsButtonUI();
  }

  function processIncomingBroadcasts(list) {
    const visible = (Array.isArray(list) ? list : []).filter(
      (b) => state.mode === "ops" || b.audience !== "organizers"
    );
    const seen = getBroadcastIdSet(SEEN_BROADCASTS_KEY);
    const removed = getBroadcastIdSet(REMOVED_BROADCASTS_KEY);
    const unseen = visible.filter((b) => b.broadcast_id && !seen.includes(b.broadcast_id) && !removed.includes(b.broadcast_id));
    if (unseen.length) {
      unseen.forEach((b) => addBroadcastIdToSet(SEEN_BROADCASTS_KEY, b.broadcast_id));
      const now = Date.now();
      const recent = unseen.filter((b) => {
        const ms = Date.parse(b.timestamp_utc || "");
        return Number.isNaN(ms) || (now - ms) <= 12 * 60 * 60 * 1000;
      });
      if (recent.length) {
        const newest = recent[0];
        const audTag = newest.audience === "organizers" ? "Organizers Broadcast" : "Live Announcement";
        dispatchSessionNotification(
          `M3PM 2026 | ${audTag}`,
          `${newest.title}: ${newest.message}`,
          newest.broadcast_id,
          { privateAnnouncement: newest.audience === "organizers", broadcastId: newest.broadcast_id, previewTitle: newest.title }
        );
      }
    }
    renderBroadcastBanner();
    updateAlertsButtonUI();
    if (els.alertsModal && !els.alertsModal.classList.contains("hidden")) {
      renderBroadcastFeed();
    }
  }

  function renderBroadcastBanner() {
    if (!els.broadcastBanner) return;
    const dismissed = getBroadcastIdSet(DISMISSED_BROADCASTS_KEY);
    const items = getVisibleBroadcasts().filter((b) => !dismissed.includes(b.broadcast_id));
    if (!items.length) {
      els.broadcastBanner.classList.add("hidden");
      els.broadcastBanner.innerHTML = "";
      return;
    }
    const latest = items[0];
    const isOrg = latest.audience === "organizers";
    els.broadcastBanner.className = `broadcast-banner ${isOrg ? "audience-organizers" : "audience-all"}`;
    els.broadcastBanner.innerHTML = `
      <div class="broadcast-banner-head">
        <button type="button" class="abstract-title-button broadcast-banner-title" data-open-broadcast="${esc(latest.broadcast_id)}" aria-haspopup="dialog">${esc(latest.title)}</button>
        <div class="broadcast-banner-actions">
          <button type="button" class="link-btn" data-view-broadcasts="1">All (${items.length})</button>
          <button type="button" class="icon-btn" data-dismiss-broadcast="${esc(latest.broadcast_id)}" title="Dismiss banner" aria-label="Dismiss announcement" style="min-width:28px;min-height:28px;">
            <svg viewBox="0 0 24 24" width="15" height="15"><path d="M18 6L6 18M6 6l12 12" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>
          </button>
        </div>
      </div>
    `;
  }

  function openBroadcastDetail(id) {
    const broadcast = getVisibleBroadcasts().find((item) => item.broadcast_id === id);
    if (!broadcast) return;

    const audience = broadcast.audience === "organizers" ? "Organizers & volunteers only" : "Announcement";
    els.detailEyebrow.textContent = [audience, formatBroadcastTime(broadcast.timestamp_utc)].filter(Boolean).join(" · ");
    els.detailTitle.textContent = broadcast.title;
    els.detailBody.innerHTML = `<p class="talk-abstract-text" style="white-space:pre-wrap">${renderTextWithContactIcons(broadcast.message)}</p>`;
    showNavigationPanel(els.detailModal, { kind: "broadcast-detail", id });
    els.closeDetailBtn.focus();
  }

  function canRemoveBroadcastForEveryone(broadcast) {
    return state.mode === "ops" && Boolean(state.loggedInEmail) && (
      state.data?.can_remove_any_broadcast === true ||
      broadcast.sender_email?.trim().toLowerCase() === state.loggedInEmail.toLowerCase()
    );
  }

  function renderBroadcastFeed() {
    if (!els.broadcastFeedList) return;
    if (els.broadcastComposerBox) {
      els.broadcastComposerBox.classList.toggle("hidden", state.mode !== "ops");
    }
    if (els.broadcastLoginPrompt) {
      els.broadcastLoginPrompt.classList.toggle("hidden", state.mode === "ops");
    }
    const items = getVisibleBroadcasts();
    if (els.broadcastCount) els.broadcastCount.textContent = String(items.length);
    if (!items.length) {
      els.broadcastFeedList.innerHTML = `<div class="alerts-empty tone-pink">
        <span aria-hidden="true">!</span><p>No live announcements yet.</p>
      </div>`;
      return;
    }
    els.broadcastFeedList.innerHTML = items.map((b) => {
      const isOrg = b.audience === "organizers";
      return `
        <div class="broadcast-card ${isOrg ? "audience-organizers" : "audience-all"}">
          <div class="broadcast-card-head">
            <button type="button" class="abstract-title-button broadcast-card-title" data-open-broadcast="${esc(b.broadcast_id)}" aria-haspopup="dialog">${esc(b.title)}</button>
            <div class="broadcast-banner-actions">
              <button type="button" class="link-btn" data-remove-broadcast="${esc(b.broadcast_id)}"
                aria-label="Remove announcement on this device">Remove</button>
              ${canRemoveBroadcastForEveryone(b) ? `<button type="button" class="link-btn" data-remove-broadcast-for-everyone="${esc(b.broadcast_id)}">Remove for everyone</button>` : ""}
            </div>
          </div>
        </div>
      `;
    }).join("");
  }

  function showBroadcastFeedback(msg, isSuccess) {
    if (!els.broadcastFeedback) return;
    els.broadcastFeedback.className = isSuccess ? "form-success" : "form-error";
    els.broadcastFeedback.textContent = msg;
    els.broadcastFeedback.classList.remove("hidden");
  }

  async function handleBroadcastSubmit(e) {
    e.preventDefault();
    if (els.broadcastFeedback) els.broadcastFeedback.classList.add("hidden");
    const appsUrl = getAppsScriptUrl();
    if (!appsUrl) {
      showBroadcastFeedback("Apps Script Web App URL is not configured.", false);
      return;
    }
    if (state.mode !== "ops" || !state.loggedInEmail || !hasOpsCredentials()) {
      showBroadcastFeedback("Please sign out and sign back in via Organizer Login to send a live broadcast.", false);
      return;
    }

    const audience = els.broadcastAudience ? els.broadcastAudience.value : "all";
    const title = els.broadcastTitle ? els.broadcastTitle.value.trim() : "";
    const message = els.broadcastMessage ? els.broadcastMessage.value.trim() : "";
    if (!title || !message) {
      showBroadcastFeedback("Please enter both a title and a message.", false);
      return;
    }

    els.broadcastSubmitBtn.disabled = true;
    els.broadcastSubmitBtn.textContent = "Sending...";
    try {
      const res = await fetch(appsUrl, {
        method: "POST",
        headers: { "Content-Type": "text/plain;charset=utf-8" },
        body: JSON.stringify({
          action: "broadcast",
          ...getOpsCredentials(),
          audience,
          title,
          message
        })
      });
      const json = await res.json();
      if (json.action !== "broadcast") {
        throw new Error("Broadcast backend is not deployed yet. Paste the updated apps_script/Code.gs into Apps Script and deploy a New version (see SETUP_GUIDE.md).");
      }
      if (!json.ok) {
        throw new Error(json.message || json.error || "Unable to send broadcast.");
      }

      latestBroadcastUpdate = ++broadcastRequest;
      broadcastChanges?.postMessage("changed");
      if (json.broadcast && json.broadcast.broadcast_id) {
        addBroadcastIdToSet(SEEN_BROADCASTS_KEY, json.broadcast.broadcast_id);
      }
      if (state.data) {
        state.data.broadcasts = Array.isArray(json.broadcasts) ? json.broadcasts : [];
        if (!state.rememberedOps) cacheOpsDirectory();
      }
      if (els.broadcastTitle) els.broadcastTitle.value = "";
      if (els.broadcastMessage) els.broadcastMessage.value = "";
      renderBroadcastBanner();
      renderBroadcastFeed();
      updateAlertsButtonUI();
      showBroadcastFeedback(
        audience === "organizers"
          ? "Live broadcast sent to Organizers & Volunteers Only."
          : "Live broadcast sent to Everyone.",
        true
      );
    } catch (err) {
      showBroadcastFeedback(err.message || "Failed to send broadcast.", false);
    } finally {
      els.broadcastSubmitBtn.disabled = false;
      els.broadcastSubmitBtn.textContent = "Send announcement";
    }
  }

  async function removeBroadcastForEveryone(broadcastId, button) {
    const broadcast = getVisibleBroadcasts().find((item) => item.broadcast_id === broadcastId);
    const appsUrl = getAppsScriptUrl();
    if (!appsUrl || !hasOpsCredentials() || !broadcast || !canRemoveBroadcastForEveryone(broadcast)) return;
    if (!window.confirm("Remove this announcement for everyone? It will disappear from other devices when they sync.")) return;

    button.disabled = true;
    button.textContent = "Removing…";
    try {
      const res = await fetch(appsUrl, {
        method: "POST",
        headers: { "Content-Type": "text/plain;charset=utf-8" },
        body: JSON.stringify({
          action: "remove_broadcast_for_everyone",
          ...getOpsCredentials(),
          broadcast_id: broadcastId
        })
      });
      const json = await res.json();
      if (!json.ok || json.action !== "remove_broadcast_for_everyone") {
        throw new Error(json.message || "Could not remove the announcement for everyone.");
      }
      latestBroadcastUpdate = ++broadcastRequest;
      broadcastChanges?.postMessage("changed");
      addBroadcastIdToSet(REMOVED_BROADCASTS_KEY, broadcastId);
      if (state.mode === "ops" && state.data) {
        state.data.broadcasts = state.data.broadcasts.filter((item) => item.broadcast_id !== broadcastId);
        if (!state.rememberedOps) cacheOpsDirectory();
      }
      renderBroadcastBanner();
      renderBroadcastFeed();
      updateAlertsButtonUI();
      showToast("Announcement removed for everyone.");
    } catch (err) {
      showToast(err.message || "Unable to remove the announcement for everyone.");
    } finally {
      button.disabled = false;
      button.textContent = "Remove for everyone";
    }
  }

  function bindAppSetup() {
    const dialog = document.getElementById("appSetupDialog");
    const installButton = document.getElementById("setupInstallBtn");
    const notifyButton = document.getElementById("setupNotifyBtn");
    const message = document.getElementById("appSetupMessage");
    const status = document.getElementById("appSetupStatus");
    const standalone = window.matchMedia("(display-mode: standalone)");
    const appleMobile = /iPhone|iPad|iPod/.test(navigator.userAgent) ||
      (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
    let installed = standalone.matches || navigator.standalone === true;
    let nextAutoEnableAt = 0;
    let setupDismissed = false;

    function refreshSetup({ tryGranted = false } = {}) {
      const permission = browserNotificationPermission();
      const notificationsReady = browserNotificationsEnabled() &&
        (!backgroundPush.supported || backgroundPush.active);

      els.installAppBtn.classList.toggle("hidden", installed);
      if (installed && notificationsReady) {
        nextAutoEnableAt = 0;
        if (dialog.open) dialog.close();
        return;
      }

      installButton.hidden = installed;
      notifyButton.hidden = !installed || permission === "denied" || permission === "unavailable";
      notifyButton.disabled = enablingNotifications;
      if (!installed) {
        message.textContent = "Please pin the app to the home screen to receive notifications.";
      } else if (permission === "denied") {
        message.textContent = "Notifications are blocked. Allow notifications for M3PM in your device or browser settings, then return here.";
      } else if (permission === "unavailable") {
        message.textContent = "This browser cannot enable notifications. Open M3PM as an installed app from a browser that supports notifications.";
      } else {
        message.textContent = "Allow notifications to continue and receive conference announcements and reminders.";
      }

      if (!dialog.open && !setupDismissed) dialog.showModal();
      if (permission !== "granted") nextAutoEnableAt = 0;
      if (tryGranted && installed && permission === "granted" && Date.now() >= nextAutoEnableAt &&
          !enablingNotifications && (!backgroundPush.supported || pushRegistrationReady)) {
        nextAutoEnableAt = Date.now() + 30_000;
        enableBrowserNotifications({ automatic: true });
      }
    }

    async function checkInstallation() {
      installed ||= standalone.matches || navigator.standalone === true;
      if (!installed && typeof navigator.getInstalledRelatedApps === "function") {
        try {
          const apps = await navigator.getInstalledRelatedApps();
          installed ||= apps.some((app) => app.platform === "webapp");
        } catch (_) {}
      }
      if (installed && !installButton.hidden) status.textContent = "";
      refreshSetup();
    }

    async function requestInstall() {
      const prompt = state.deferredInstallPrompt;
      if (prompt) {
        state.deferredInstallPrompt = null;
        try {
          await prompt.prompt();
          await prompt.userChoice;
          await checkSetupOnReturn();
          return;
        } catch (_) {}
      }
      status.textContent = appleMobile
        ? "In Safari, tap Share, choose Add to Home Screen, then open M3PM from your Home Screen."
        : "Open your browser menu, choose Install app or Add to Home screen, then open M3PM.";
    }

    async function checkSetupOnReturn() {
      await checkInstallation();
      refreshSetup({ tryGranted: true });
    }

    refreshRequiredSetup = refreshSetup;
    dialog.addEventListener("cancel", (event) => event.preventDefault());
    document.getElementById("closeSetupBtn").addEventListener("click", () => {
      setupDismissed = true;
      dialog.close();
    });
    dialog.addEventListener("keydown", (event) => {
      if (event.key === "Escape") event.preventDefault();
    });
    window.addEventListener("beforeinstallprompt", (event) => {
      event.preventDefault();
      state.deferredInstallPrompt = event;
      refreshSetup();
    });
    window.addEventListener("appinstalled", () => {
      installed = true;
      state.deferredInstallPrompt = null;
      status.textContent = "";
      refreshSetup({ tryGranted: true });
    });
    standalone.addEventListener("change", checkSetupOnReturn);
    window.addEventListener("online", () => refreshSetup({ tryGranted: true }));
    document.addEventListener("visibilitychange", () => {
      if (!document.hidden) checkSetupOnReturn();
    });
    navigator.permissions?.query({ name: "notifications" }).then((permission) => {
      permission.addEventListener("change", () => refreshSetup({ tryGranted: true }));
    }).catch(() => {});

    els.installAppBtn.addEventListener("click", requestInstall);
    installButton.addEventListener("click", requestInstall);
    notifyButton.addEventListener("click", async () => {
      status.textContent = "";
      await enableBrowserNotifications();
      if (dialog.open && !notifyButton.hidden) {
        status.textContent = "Notifications are still off. Allow them in the browser prompt, or try again when connected.";
      }
    });

    refreshSetup();
    checkSetupOnReturn();
  }

  function browserNotificationPermission() {
    return "Notification" in window ? Notification.permission : "unavailable";
  }

  function browserNotificationsEnabled(prefs = getAlertsPrefs()) {
    return prefs.enabled && browserNotificationPermission() === "granted";
  }

  function updateBrowserNotificationButton(prefs) {
    const active = browserNotificationsEnabled(prefs);
    const button = els.browserNotifyBtn;
    button.classList.toggle("is-active", active);
    button.setAttribute("aria-pressed", String(active));
    const ready = active && (!backgroundPush.supported || backgroundPush.active);
    button.disabled = enablingNotifications || ready;
    button.querySelector("span").textContent = ready ? "Notifications on" : "Allow notifications";
    button.title = ready ? "Notifications on" : "Enable browser notifications";
  }

  async function getOrganizerPushGrant(token) {
    const { mode, sessionPin, loggedInEmail, rememberedOps } = state;
    const url = getAppsScriptUrl();
    if (state.initialLoading || (mode !== "ops" && rememberedOps)) return undefined;
    if (mode !== "ops" || !url || url !== window.M3PM_CONFIG?.appsScriptUrl ||
        !hasOpsCredentials() || !loggedInEmail || (rememberedOps && rememberedOps.expires <= Date.now())) return null;
    if (organizerPushGrant?.token === token && organizerPushGrant.expires > Date.now() + 15 * 60_000) {
      return organizerPushGrant;
    }

    try {
      const res = await fetch(url, {
        method: "POST",
        headers: { "Content-Type": "text/plain;charset=utf-8" },
        body: JSON.stringify({ action: "web_push_grant", device_token: token, ...getOpsCredentials() }),
        signal: AbortSignal.timeout(8_000)
      });
      if (!res.ok) return undefined;
      const grant = await res.json();
      if (grant.ok && grant.signature && state.mode === "ops" &&
          state.sessionPin === sessionPin && state.rememberedOps === rememberedOps && state.loggedInEmail === loggedInEmail) {
        organizerPushGrant = { token, expires: grant.expires, signature: grant.signature };
        return organizerPushGrant;
      }
      return grant.error === "UNAUTHORIZED" ? null : undefined;
    } catch (_) {
      return undefined;
    }
  }

  async function enableBrowserNotifications({ automatic = false } = {}) {
    const permission = browserNotificationPermission();
    if (enablingNotifications || (automatic && permission !== "granted")) return;
    enablingNotifications = true;
    updateBrowserNotificationButton(getAlertsPrefs());
    refreshRequiredSetup();
    try {
      if (backgroundPush.supported && (permission === "granted" || permission === "default")) {
        const subscription = await backgroundPush.subscribe();
        saveAlertsPrefs({ ...getAlertsPrefs(), enabled: true });
        await backgroundPush.finishSubscription(subscription);
        if (!automatic) {
          await dispatchSessionNotification("M3PM 2026 | Notifications on",
            "Announcements and reminders can arrive while the app is closed.", "m3pm-notifications-enabled",
            { localOnly: true });
        }
      } else {
        const granted = permission === "default" ? await Notification.requestPermission() : permission;
        if (granted !== "granted") {
          const messages = {
            denied: "Notifications are blocked. Allow them in your browser's site settings.",
            unavailable: "This browser cannot enable notifications. On iPhone or iPad, open the app from your Home Screen.",
            default: "Allow notifications in the browser prompt to turn them on."
          };
          showToast(messages[granted]);
          return;
        }
        saveAlertsPrefs({ ...getAlertsPrefs(), enabled: true });
        if (!automatic) {
          await dispatchSessionNotification("M3PM 2026 | Notifications on",
            "You'll receive announcements and reminders while the conference app is open.", "m3pm-notifications-enabled");
        }
      }

      checkUpcomingAlerts();
      pollLiveUpdates();
    } catch (_) {
      const currentPermission = browserNotificationPermission();
      if (!automatic) {
        showToast(currentPermission === "denied"
          ? "Notifications are blocked. Allow them in your browser's site settings."
          : "Background notifications are unavailable right now. Please try again.");
      }
    } finally {
      enablingNotifications = false;
      updateAlertsButtonUI();
      refreshRequiredSetup();
    }
  }

  function updateAlertsButtonUI() {
    if (!els.alertsBtn) return;
    const prefs = getAlertsPrefs();
    updateBrowserNotificationButton(prefs);
    const count = prefs.selectedSlots.length;
    const dismissed = getBroadcastIdSet(DISMISSED_BROADCASTS_KEY);
    const activeBroadcasts = getVisibleBroadcasts().filter((b) => !dismissed.includes(b.broadcast_id));
    els.alertsBtn.classList.toggle("is-active", prefs.enabled || count > 0);
    els.alertsBtn.classList.toggle("has-unread", activeBroadcasts.length > 0);
    const labelSpan = els.alertsBtn.querySelector("span:not(.alerts-dot)");
    if (labelSpan) {
      const badgeTotal = count + activeBroadcasts.length;
      labelSpan.textContent = badgeTotal > 0 ? `Alerts (${badgeTotal})` : "Alerts";
    }
  }

  function selectAlertsPanel(activeButton) {
    activeButton.parentElement.querySelectorAll("button[aria-controls]").forEach((button) => {
      const active = button === activeButton;
      button.setAttribute("aria-pressed", String(active));
      document.getElementById(button.getAttribute("aria-controls")).hidden = !active;
    });
  }

  function openAlertsModal(view, step = "sessions") {
    els.calendarDownloadStatus.classList.add("hidden");
    selectAlertsPanel(els.alertsModal.querySelector(`[data-alert-view="${view}"]`));
    selectAlertsPanel(els.alertsModal.querySelector(`[data-alert-step="${step}"]`));
    renderAlertsModal();
    showNavigationPanel(els.alertsModal, { kind: "alerts", view, step });
  }

  function renderAlertSessionPicker(slots, selectedIds) {
    const grouped = new Map();
    for (const slot of slots) {
      if (slot.format === "Logistics") continue;
      const tracks = getParallelTracks(slot);
      const choices = tracks.length ? tracks.map((track) => trackReminder(slot, track)) : [slot];
      for (const session of choices) {
        const id = getReminderId(session);
        if (selectedIds.includes(id)) continue;
        const day = session.day_label || session.date || "Schedule";
        if (!grouped.has(day)) grouped.set(day, []);
        const label = [session.start_time, session.session_title].filter(Boolean).join(" · ") +
          (session.reminder_id ? " — " + session.venue_full : "");
        grouped.get(day).push(`<option value="${esc(id)}">${esc(label)}</option>`);
      }
    }

    let prompt = "Choose a session";
    if (!slots.length) {
      prompt = state.initialLoading ? "Loading sessions…" : "Schedule unavailable";
    } else if (!grouped.size) {
      prompt = "All sessions selected";
    }
    const options = [`<option value="">${prompt}</option>`,
      ...[...grouped].map(([day, entries]) => `<optgroup label="${esc(day)}">${entries.join("")}</optgroup>`)
    ].join("");
    if (options !== alertSessionOptions) {
      const previous = els.alertSessionPicker.value;
      els.alertSessionPicker.innerHTML = options;
      els.alertSessionPicker.value = [...els.alertSessionPicker.options].some((option) => option.value === previous)
        ? previous : "";
      alertSessionOptions = options;
    }
    els.alertSessionPicker.disabled = !grouped.size;
    els.alertSessionAdd.disabled = !els.alertSessionPicker.value || els.alertSessionPicker.disabled;
  }

  function renderAlertsModal() {
    renderBroadcastFeed();
    const prefs = getAlertsPrefs();
    const slots = state.data?.schedule || [];
    const selected = getSelectedReminders(slots, prefs.selectedSlots);
    renderAlertSessionPicker(slots, prefs.selectedSlots);
    els.alertAllToggle.checked = prefs.allSessions;
    els.selectedAlertsCount.textContent = String(selected.length);
    els.exportAllIcsBtn.disabled = !slots.length;
    els.exportSelectedIcsBtn.disabled = !selected.length;

    const permission = browserNotificationPermission();
    const notifyStatus = {
      denied: "Notifications blocked by browser",
      unavailable: "This browser supports in-app alerts only"
    };
    let status = notifyStatus[permission] || (browserNotificationsEnabled(prefs)
      ? (prefs.allSessions ? "Reminders on · all sessions" : "Reminders on · selected sessions")
      : "Turn on browser notifications from the top bar.");
    if (browserNotificationsEnabled(prefs) && backgroundPush.active) {
      status += " · Background delivery on";
      if (state.mode === "ops") {
        status += backgroundPush.organizerUntil > Date.now() ? " · Organizer announcements on" : " · Organizer push not authorized";
      }
    }
    els.alertsPermStatus.textContent = status;
    els.phoneTestCodeBtn.hidden = !backgroundPush.active || !browserNotificationsEnabled(prefs);
    if (els.phoneTestCodeBtn.hidden) els.phoneTestCodeStatus.hidden = true;

    els.selectedAlertsList.innerHTML = selected.map((s) => `
      <div class="mini-link-card" data-open-slot="${esc(s.slot_id)}" data-open-reminder="${esc(s.reminder_id || "")}">
        <div class="mini-person-row">
          <div>
            <button type="button" class="abstract-title-button" aria-haspopup="dialog">${esc(s.session_title)}</button>
          </div>
          <button type="button" class="link-btn" data-toggle-alert="${esc(getReminderId(s))}"
            aria-label="Delete reminder for ${esc(s.session_title)}">Delete reminder</button>
        </div>
      </div>
    `).join("");
  }

  let activeAlertPreview;

  function openAlertDetail(id) {
    const preview = activeAlertPreview;
    if (!preview || preview.id !== id) return;
    if (preview.broadcastId) {
      openBroadcastDetail(preview.broadcastId);
      return;
    }
    els.detailEyebrow.textContent = "Alert";
    els.detailTitle.textContent = preview.title;
    els.detailBody.innerHTML = `<p class="talk-abstract-text">${renderTextWithContactIcons(preview.body)}</p>`;
    showNavigationPanel(els.detailModal, { kind: "alert-detail", id });
    els.closeDetailBtn.focus();
  }

  function showToast(msg, alertId) {
    if (!els.toastBanner || !els.toastText) return;
    els.toastText.innerHTML = alertId
      ? `<button type="button" class="abstract-title-button" style="color:inherit" data-open-alert="${esc(alertId)}" aria-haspopup="dialog">${esc(msg)}</button>`
      : renderTextWithContactIcons(msg);
    els.toastBanner.classList.remove("hidden");
    if (state.toastTimer) clearTimeout(state.toastTimer);
    state.toastTimer = setTimeout(() => {
      els.toastBanner.classList.add("hidden");
    }, 5500);
  }

  async function dispatchSessionNotification(title, body, tag, { localOnly, privateAnnouncement, broadcastId, previewTitle } = {}) {
    const id = tag || "conference-alert";
    activeAlertPreview = { id, title: previewTitle || title, body: broadcastId ? "" : body, broadcastId };
    showToast(activeAlertPreview.title, id);
    const deliveredByPush = backgroundPush.active &&
      (!privateAnnouncement || backgroundPush.organizerUntil > Date.now());
    if (!browserNotificationsEnabled() || (!localOnly && deliveredByPush)) return;
    if (privateAnnouncement) {
      title = "M3PM 2026 | Organizer announcement";
      body = "Open the conference app and sign in to read it.";
    }
    try {
      if ("serviceWorker" in navigator) {
        const reg = await navigator.serviceWorker.getRegistration();
        if (reg?.active && reg.showNotification) {
          await reg.showNotification(title, {
            body,
            icon: "./icons/icon-192.png",
            badge: "./icons/icon-192.png",
            tag: tag || "m3pm-2026-alert",
            renotify: true,
            vibrate: [200]
          });
          return;
        }
      }
      new Notification(title, {
        body, icon: "./icons/icon-192.png", tag,
        vibrate: [200]
      });
    } catch (_) {}
  }

  function checkUpcomingAlerts() {
    const prefs = getAlertsPrefs();
    if (!prefs.enabled || !state.data || !Array.isArray(state.data.schedule)) return;

    let fired = {};
    try { fired = JSON.parse(localStorage.getItem(FIRED_ALERTS_KEY) || "{}"); } catch (_) {}

    const now = Date.now();
    const fiveMinMs = 5 * 60 * 1000;
    let changed = false;

    upcomingReminderSessions(state.data.schedule, prefs).forEach((s) => {
      const win = parseSessionWindow(s);
      if (!win) return;
      const diff = win.startMs - now;
      if (diff > 0 && diff <= fiveMinMs) {
        const fireKey = `${getReminderId(s)}:${win.startMs}`;
        if (!fired[fireKey]) {
          fired[fireKey] = now;
          changed = true;
          const minsLeft = Math.max(1, Math.ceil(diff / 60000));
          dispatchSessionNotification(
            `M3PM 2026 | Starts in ${minsLeft} min`,
            `${s.session_title} at ${s.venue_full}`,
            fireKey,
            { previewTitle: s.session_title }
          );
        }
      }
    });

    if (changed) {
      localStorage.setItem(FIRED_ALERTS_KEY, JSON.stringify(fired));
    }
  }

  function toIcsUtc(ms) {
    const d = new Date(ms);
    const pad = (n) => String(n).padStart(2, "0");
    return (
      d.getUTCFullYear() +
      pad(d.getUTCMonth() + 1) +
      pad(d.getUTCDate()) + "T" +
      pad(d.getUTCHours()) +
      pad(d.getUTCMinutes()) +
      pad(d.getUTCSeconds()) + "Z"
    );
  }

  function escapeIcsText(str) {
    return String(str || "")
      .replace(/\\/g, "\\\\")
      .replace(/;/g, "\\;")
      .replace(/,/g, "\\,")
      .replace(/\r?\n/g, "\\n");
  }

  function buildIcsContent(slots) {
    const nowStamp = toIcsUtc(Date.now());
    const lines = [
      "BEGIN:VCALENDAR",
      "VERSION:2.0",
      "PRODID:-//M3PM 2026//Conference Directory//EN",
      "CALSCALE:GREGORIAN",
      "X-WR-CALNAME:M3PM 2026 Schedule"
    ];
    slots.forEach((s) => {
      const win = parseSessionWindow(s);
      if (!win) return;
      lines.push(
        "BEGIN:VEVENT",
        `UID:${encodeURIComponent(getReminderId(s))}@m3pm2026.github.io`,
        `DTSTAMP:${nowStamp}`,
        `DTSTART:${toIcsUtc(win.startMs)}`,
        `DTEND:${toIcsUtc(win.endMs)}`,
        `SUMMARY:${escapeIcsText("M3PM 2026: " + s.session_title + (!s.reminder_id && s.format ? " (" + s.format + ")" : ""))}`,
        `LOCATION:${escapeIcsText(`${s.venue_full}, IIT Kharagpur`)}`,
        `DESCRIPTION:${escapeIcsText(s.tracks_summary || s.session_title)}`,
        "BEGIN:VALARM",
        "ACTION:DISPLAY",
        `DESCRIPTION:${escapeIcsText(`${s.session_title} starts in 5 minutes at ${s.venue_full}`)}`,
        "TRIGGER:-PT5M",
        "END:VALARM",
        "END:VEVENT"
      );
    });
    lines.push("END:VCALENDAR");
    return lines.join("\r\n");
  }

  function downloadCalendarIcs(slots, filename) {
    const ics = buildIcsContent(slots);
    const blob = new Blob([ics], { type: "text/calendar;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    els.calendarDownloadStatus.textContent = "Download started. Open the file in Calendar to import.";
    els.calendarDownloadStatus.classList.remove("hidden");
  }

  function registerServiceWorker() {
    if ("serviceWorker" in navigator) {
      navigator.serviceWorker.register("./sw.js")
        .then(() => backgroundPush.supported ? navigator.serviceWorker.ready : null)
        .then((registration) => {
          if (!registration) return;
          pushRegistrationReady = true;
          return backgroundPush.start(registration);
        })
        .then(() => refreshRequiredSetup({ tryGranted: true }))
        .catch(() => {});
      navigator.serviceWorker.addEventListener("message", (e) => {
        if (e.data?.type === "m3pm-refresh-broadcasts") refreshBroadcasts();
        if (e.data?.type === "m3pm-open-alerts") {
          const announcements = e.data.view === "announcements";
          if (announcements) refreshBroadcasts();
          openAlertsModal(announcements ? "announcements" : "reminders");
        }
      });
    }
  }

  async function updateActiveNow() {
    const url = window.M3PM_CONFIG?.appsScriptUrl;
    const now = Date.now();
    if (!url || document.hidden || !window.crypto?.randomUUID || now - state.lastPresenceAt < 30_000) return;
    state.lastPresenceAt = now;
    if (!state.presenceId) {
      const key = "m3pm_presence_session";
      state.presenceId = crypto.randomUUID().replaceAll("-", "");
      try {
        const saved = sessionStorage.getItem(key);
        if (/^[a-f0-9]{32}$/.test(saved || "")) state.presenceId = saved;
        sessionStorage.setItem(key, state.presenceId);
      } catch (_) {}
    }
    try {
      const response = await fetch(url, {
        method: "POST",
        headers: { "Content-Type": "text/plain;charset=utf-8" },
        credentials: "omit",
        body: JSON.stringify({ action: "presence", session_id: state.presenceId })
      });
      const data = await response.json();
      if (!data.ok || !Number.isInteger(data.count) || data.count < 1) throw new Error("Presence unavailable");
      els.activeNow.textContent = `${data.count}${data.at_least ? "+" : ""} active now`;
      els.activeNow.classList.remove("hidden");
    } catch (_) {
      els.activeNow.classList.add("hidden");
    }
  }

  function pollLiveUpdates() {
    if (!getAppsScriptUrl() || (document.hidden && !browserNotificationsEnabled())) return;
    const now = Date.now();
    if (now - state.lastPollAt < 20000) return;
    state.lastPollAt = now;
    refreshScheduleSupplement().then(() => {
      if (hasOpsCredentials()) syncOpsData(true);
      else syncPublicData();
    });
  }

  bindEvents();
  updateAlertsButtonUI();
  history.scrollRestoration = "manual";
  if (!history.state?.conferenceNavigation) {
    recordNavigation();
    const linkedAlertView = new URLSearchParams(window.location.search).get("alert");
    if (linkedAlertView === "announcements" || linkedAlertView === "reminders") openAlertsModal(linkedAlertView);
  } else {
    renderNavigation(history.state.conferenceNavigation);
  }
  window.addEventListener("popstate", ({ state: entry }) => {
    if (entry?.conferenceNavigation) renderNavigation(entry.conferenceNavigation);
  });
  loadInitialData().finally(() => {
    state.initialLoading = false;
    backgroundPush.sync();
    const entry = history.state.conferenceNavigation;
    if (entry.panel && !navigationPanel) renderNavigation(entry);
    else render();
    renderBroadcastBanner();
    checkUpcomingAlerts();
  });
  setInterval(checkUpcomingAlerts, 30000);
  updateActiveNow();
  setInterval(updateActiveNow, 60000);
  setInterval(pollLiveUpdates, 60000);
  setInterval(() => {
    if (!document.hidden) refreshBroadcasts();
  }, BROADCAST_REFRESH_MS);
  broadcastChanges?.addEventListener("message", () => refreshBroadcasts());
  if (backgroundPush.supported) setInterval(async () => {
    await backgroundPush.sync();
    if (!document.hidden) refreshRequiredSetup({ tryGranted: true });
  }, 120_000);
  document.addEventListener("visibilitychange", () => {
    if (!document.hidden) {
      updateActiveNow();
      backgroundPush.sync();
      updateAlertsButtonUI();
      if (!els.alertsModal.classList.contains("hidden")) renderAlertsModal();
      checkUpcomingAlerts();
      refreshBroadcasts();
      pollLiveUpdates();
    }
  });
  registerServiceWorker();
  bindAppSetup();
})();
