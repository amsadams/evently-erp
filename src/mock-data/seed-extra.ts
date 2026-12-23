import { addDays, format, getDay } from "date-fns";
import type {
  AttendanceRecord, RentalBooking, Credential, DB, EventFeedback, Guest, IncentiveEntry, IncentiveRule, LeadTemperature, Meeting, PermissionCode, PriceList, RunItem, Venue,
} from "@/types";
import { upgradeSettings } from "./defaults";

const today = new Date();
const d = (n: number) => format(addDays(today, n), "yyyy-MM-dd");
const at = (n: number, hh: number, mm: number) => { const x = addDays(today, n); x.setHours(hh, mm, 0, 0); return x.toISOString(); };
const R = (n: number) => Math.round(n * 100);

/** Demo password for every seeded account (shown on the demo login screen). PBKDF2-SHA256, 120k iterations. */
export const DEMO_PASSWORD = "Evently@2026";
const HASHES: Record<string, [string, string]> = {
  u1: ["41bc613d1094b969daeeebff7fa98c54", "c204ad825c56a52dec003a53022d76ab8c212aeb228e695a16384347591bc382"],
  u2: ["025f52cf446c7639af40585e8de19c9e", "82c9966acbe775653c3b8d164997020e269cfb2752959569e7d9aa3c9cf762ed"],
  u3: ["cc465c96cd4af947ef16e79d5c8eea13", "f9c5dbfcdb74d46f455e5701bfb332d5ebc426e633b8cd6045d9b496f719ac0c"],
  u4: ["5de38ccc443a19454fff5fb9b8516450", "33b19ea8116f1d582f476454876d0cd7cad5627f12215f8ffdd3022cb4fd6fab"],
  u5: ["94b68d181701bdfc961ebc7332f3d5ef", "e50115172d9d9c680f9003400068b6d611cd5dc269ba5f95cffeda406ae35304"],
  u6: ["1a1ad91d404c5b7975058b228a7e2815", "f7d00b289158d91402ab62e32ed7ab477c2df8b9d9d8dcc8d67773010303046f"],
};

const EXTRA_PERMS: Record<string, PermissionCode[]> = {
  r_admin: ["staff.manage", "attendance.manage", "incentives.manage"],
  r_manager: ["staff.manage", "attendance.manage", "incentives.manage"],
  r_finance: ["incentives.manage"],
};

const STORE_COPY: Record<string, string> = {
  in1: "Stackable gold banquet chair with a cushioned seat. Covers and sashes on request.", in2: "Seats ten. Folding legs, supplied with a white floor-length cloth.",
  in3: "Compact RGBW wash light for walls, stages and trees. Runs from a 5 A socket.", in4: "Beam and spot moving head with colour and gobo wheels. DMX controlled.",
  in5: "UHF handheld microphone with receiver. Fresh batteries included.", in6: "Freestanding gold arch, ready to dress with flowers or fabric.",
  in9: "Three-metre aluminium box truss with connectors, for lighting and banners.", in12: "Gold candle stand for aisles and tables. Candles billed separately.",
  in8: "Three-seater, two armchairs and a coffee table in neutral upholstery.", in10: "Silent diesel set with changeover panel. Fuel and operator billed separately.", in11: "Indoor P3 panel, 500 × 500 mm. Includes frames, cabling and processor.",
};

/** Adds the v2 entities (staff security, attendance, incentives, meetings, pricing, masters…) to a seed or upgraded dataset. */
export function extendSeed(db: DB): DB {
  db.settings = upgradeSettings(db.settings);
  if (!db.settings.numbering.some((n) => n.key === "incentive")) db.settings.numbering.push({ key: "incentive", label: "Incentive", prefix: "INC/2026-27/", next: 5, padding: 4 });
  for (const r of db.roles) for (const p of EXTRA_PERMS[r.id] ?? []) if (!r.permissions.includes(p)) r.permissions.push(p);
  const designations: Record<string, string> = { u1: "Founder & MD", u2: "Operations Manager", u3: "Senior Event Coordinator", u4: "Event Coordinator", u5: "Accounts Executive", u6: "Creative Associate" };
  db.users.forEach((u, i) => { u.designation ??= designations[u.id] ?? "Staff"; u.joinedOn ??= d(-400 + i * 30); });

  db.credentials ??= Object.entries(HASHES).map(([userId, [salt, hash]]): Credential => ({ userId, salt, hash, iterations: 120000, mustChange: false, failedAttempts: 0, changedAt: at(-60, 10, 0) }));

  // Leads: temperature + owner
  const temps: Record<string, [LeadTemperature, string]> = { l1: ["Hot", "u4"], l2: ["Warm", "u4"], l3: ["Warm", "u3"], l4: ["Hot", "u3"], l5: ["Cold", "u4"], l6: ["Hot", "u3"] };
  for (const l of db.leads) { const t = temps[l.id]; l.temperature ??= t?.[0] ?? "Warm"; l.ownerId ??= t?.[1] ?? "u3"; }

  // Pricing
  if (!db.priceLists) {
    const company = db.catalogue.filter((c) => c.scope === "company");
    db.priceLists = [
      { id: "pl_std", name: "Standard sales price", kind: "standard", description: "Catalogue selling rates.", adjustmentPct: 0, overrides: [], active: true },
      { id: "pl_special", name: "Special price (-8%)", kind: "special", description: "Repeat clients and referrals.", adjustmentPct: -8, overrides: [], active: true },
      { id: "pl_vip", name: "VIP wedding (-12%)", kind: "special", description: "Premium wedding packages above ₹50L.", adjustmentPct: -12, overrides: [], active: true },
      { id: "pl_corp", name: "Corporate contract", kind: "custom", description: "Negotiated annual contract rates.", adjustmentPct: 0, overrides: company.slice(0, 4).map((c, i) => ({ catalogueItemId: c.id, rate: Math.round(c.rate * (0.85 + i * 0.02)) })), active: true },
    ] satisfies PriceList[];
    const map: Record<string, string> = { c1: "pl_vip", c2: "pl_corp", c4: "pl_special", c10: "pl_corp" };
    for (const c of db.clients) c.priceListId ??= map[c.id] ?? "pl_std";
  }

  // Venues master
  db.venues ??= ([
    ["Udaipur City Palace Lawns", "Udaipur", 1200, ["Lake Lawn", "Zenana Courtyard"], 600000],
    ["Bengaluru International Convention Centre", "Bengaluru", 3000, ["Hall A", "Halls B–E"], 450000],
    ["Taj Falaknuma Courtyard", "Hyderabad", 220, ["Courtyard"], 380000],
    ["Jio World Convention Centre", "Mumbai", 5000, ["Main Hall", "Foyer", "Terrace"], 900000],
    ["The Leela Ambience", "Bengaluru", 400, ["Ballroom"], 250000],
    ["Phoenix Marketcity Atrium", "Mumbai", 3000, ["Atrium"], 120000],
    ["Rambagh Palace Lawns", "Jaipur", 900, ["Polo Lawn"], 700000],
    ["HICC Novotel", "Hyderabad", 1500, ["Convention Hall", "Ballroom"], 350000],
  ] as const).map(([name, city, capacity, halls, rate], i): Venue => ({
    id: `vn${i + 1}`, name, city, address: city, capacity, contactName: "Banquet manager", phone: `+91 98000 1${i}00${i}`, email: `events@venue${i + 1}.demo`, halls: [...halls], rate: R(rate), notes: "", active: true,
  }));
  for (const e of db.events) e.venueId ??= db.venues.find((v) => v.name === e.venue)?.id;

  // Crew
  const e1 = db.events.find((e) => e.id === "e1"); if (e1 && !e1.crew) e1.crew = [{ userId: "u3", role: "Lead coordinator", callTime: "08:00", notes: "On site D-2" }, { userId: "u6", role: "Creative lead", callTime: "10:00", notes: "" }, { userId: "u2", role: "Client servicing", callTime: "16:00", notes: "" }];
  const e2 = db.events.find((e) => e.id === "e2"); if (e2 && !e2.crew) e2.crew = [{ userId: "u4", role: "Lead coordinator", callTime: "06:30", notes: "" }, { userId: "u5", role: "Registration desk cash", callTime: "07:30", notes: "" }];

  // Incentives
  db.incentiveRules ??= [
    { id: "ir1", name: "Wedding conversion – 1% of booking", active: true, eventTypeIds: ["et_wedding", "et_dest"], basis: "percent", value: 1, minBookingValue: R(500000), cap: R(50000), trigger: "booking" },
    { id: "ir2", name: "Corporate booking – flat ₹7,500", active: true, eventTypeIds: ["et_conf", "et_launch", "et_activation"], basis: "fixed", value: R(7500), minBookingValue: R(200000), cap: 0, trigger: "booking" },
    { id: "ir3", name: "Private celebration – flat ₹2,000", active: true, eventTypeIds: ["et_private"], basis: "fixed", value: R(2000), minBookingValue: 0, cap: 0, trigger: "booking" },
  ] satisfies IncentiveRule[];
  if (!db.incentives) {
    const so = (eid: string) => db.salesOrders.find((s) => s.eventId === eid)?.total ?? 0;
    db.incentives = [
      { id: "inc1", ref: "INC/2026-27/0001", userId: "u3", eventId: "e1", ruleId: "ir1", bookingValue: so("e1"), amount: Math.min(R(50000), Math.round(so("e1") / 100)), status: "Paid", createdAt: at(-44, 12, 0), decidedBy: "u2", decidedAt: at(-40, 11, 0), paidAt: at(-30, 11, 0), note: "Converted via referral" },
      { id: "inc2", ref: "INC/2026-27/0002", userId: "u4", eventId: "e2", ruleId: "ir2", bookingValue: so("e2"), amount: R(7500), status: "Approved", createdAt: at(-24, 12, 0), decidedBy: "u2", decidedAt: at(-20, 11, 0), note: "" },
      { id: "inc3", ref: "INC/2026-27/0003", userId: "u4", eventId: "e3", ruleId: "ir3", bookingValue: so("e3"), amount: R(2000), status: "Pending", createdAt: at(-8, 12, 0), note: "" },
      { id: "inc4", ref: "INC/2026-27/0004", userId: "u4", eventId: "e10", ruleId: "ir2", bookingValue: so("e10"), amount: R(7500), status: "Paid", createdAt: at(-95, 12, 0), decidedBy: "u2", decidedAt: at(-90, 11, 0), paidAt: at(-80, 11, 0), note: "" },
    ] satisfies IncentiveEntry[];
    for (const [k, l] of [["e7", "l1"]] as const) { const lead = db.leads.find((x) => x.id === l); if (lead) lead.eventId ??= k; }
  }

  // Attendance – last 15 working days for staff
  if (!db.attendance) {
    const recs: AttendanceRecord[] = [];
    const office = db.settings.attendance.offices[0];
    let n = 0;
    for (let back = 15; back >= 1; back--) {
      const date = addDays(today, -back);
      if (getDay(date) === 0) continue;
      for (const uid of ["u2", "u3", "u4", "u5", "u6"]) {
        n++;
        const seed = (n * 37 + back * 11) % 100;
        if (seed < 5) { recs.push({ id: `at${n}`, userId: uid, date: d(-back), status: "Absent", note: "" }); continue; }
        if (seed < 9) { recs.push({ id: `at${n}`, userId: uid, date: d(-back), status: "Leave", note: "Planned leave" }); continue; }
        const late = seed > 85;
        const onSite = uid === "u3" && back % 5 === 0;
        const inM = late ? 50 + (seed % 20) : 10 + (seed % 25);
        const jitter = ((seed % 7) - 3) / 10000;
        recs.push({
          id: `at${n}`, userId: uid, date: d(-back), status: onSite ? "On site" : late ? "Late" : "Present", note: onSite ? "Venue recce" : "",
          checkIn: { at: at(-back, 9, inM), lat: onSite ? 24.5764 : office.lat + jitter, lng: onSite ? 73.6835 : office.lng - jitter, accuracy: 12 + (seed % 30), source: "gps", siteName: onSite ? "Udaipur City Palace Lawns" : office.name, withinGeofence: !onSite, distanceM: onSite ? 650000 : 20 + seed },
          checkOut: { at: at(-back, 18, 10 + (seed % 40)), lat: office.lat, lng: office.lng, accuracy: 15, source: "gps", siteName: office.name, withinGeofence: true, distanceM: 30 },
        });
      }
    }
    db.attendance = recs;
  }

  // Meetings
  db.meetings ??= ([
    ["Proposal walkthrough – Singh family", "c7", "l1", "e7", 2, "11:00", "12:00", "In person", "Evently office, Andheri", ["u4", "u2"], "Walk through décor & catering options", "Scheduled"],
    ["Menu tasting – Sharma–Kapoor", "c1", undefined, "e1", 4, "16:00", "17:30", "In person", "Spice Route kitchen, Lower Parel", ["u3"], "Final menu tasting", "Scheduled"],
    ["Branding review – Aurora", "c2", undefined, "e2", 0, "15:00", "15:45", "Video", "https://meet.example.com/aurora-review", ["u4"], "Approve booth artwork", "Scheduled"],
    ["Discovery call – Meghna Kulkarni", undefined, "l2", undefined, 1, "18:30", "19:00", "Phone", "+91 98777 11111", ["u4"], "Beach wedding in Goa – budget & dates", "Scheduled"],
    ["Concept presentation – NovaPhone", "c4", undefined, "e4", -3, "14:00", "15:00", "In person", "NovaPhone HQ, BKC", ["u3", "u2"], "Launch show concept v1", "Completed"],
    ["Settlement review – Reddy", "c5", undefined, "e5", -6, "12:00", "12:30", "Video", "https://meet.example.com/reddy", ["u5"], "Final bill walkthrough", "Completed"],
    ["Site recce – Rambagh Palace", "c7", "l1", "e7", 9, "10:00", "13:00", "In person", "Rambagh Palace, Jaipur", ["u4", "u6"], "Recce lawns and access", "Scheduled"],
  ] as const).map(([title, clientId, leadId, eventId, off, start, end, mode, location, att, agenda, status], i): Meeting => ({
    id: `mt${i + 1}`, title, clientId, leadId, eventId, date: d(off), start, end, mode, location, attendeeIds: [...att], agenda, status,
    outcome: status === "Completed" ? "Client aligned; revisions requested on stage design." : "", minutes: status === "Completed" ? "Discussed scope, timeline and budget. Next: send revised quote." : "", createdAt: at(-10, 10, 0), createdBy: "u2",
  }));

  // Guests & run of show for the destination wedding
  db.guests ??= ([
    ["Rajesh Sharma", "Bride", "Family", "Accepted", 2, "Jain", "T1", "Room 101"], ["Sunita Sharma", "Bride", "Family", "Accepted", 1, "Jain", "T1", "Room 101"],
    ["Anil Kapoor", "Groom", "Family", "Accepted", 2, "", "T2", "Room 204"], ["Meera Kapoor", "Groom", "Family", "Accepted", 1, "Vegan", "T2", "Room 204"],
    ["Rohit Malhotra", "Groom", "Friends", "Maybe", 2, "", "T7", ""], ["Divya Rao", "Bride", "Colleagues", "Pending", 1, "", "", ""],
    ["Kabir Singh", "Groom", "Friends", "Declined", 1, "", "", ""], ["Priyanka Iyer", "Bride", "Friends", "Accepted", 2, "Gluten-free", "T6", "Room 310"],
    ["Vikas Mehra", "Bride", "Extended family", "Accepted", 4, "", "T3", "Room 118"], ["Neha Arora", "Groom", "Extended family", "Pending", 3, "", "", ""],
    ["Arjun Nair", "Groom", "Colleagues", "Accepted", 1, "", "T8", ""], ["Tanvi Shah", "Bride", "Friends", "Accepted", 2, "Nut allergy", "T6", "Room 312"],
  ] as const).map(([name, side, group, rsvp, pax, dietary, table, accommodation], i): Guest => ({
    id: `g${i + 1}`, eventId: "e1", name, phone: `+91 99100 0${i}${i}${i}`, email: "", side, group, rsvp, pax, dietary, table, accommodation, notes: "",
  }));
  db.runOfShow ??= ([
    [21, "07:00", "09:00", "Décor load-in & mandap build", "u6", "v1", "Lake Lawn"], [21, "18:30", "19:00", "Guest arrivals & welcome drinks", "u3", undefined, "Lake Lawn"],
    [21, "19:00", "23:00", "Welcome dinner", "u3", "v3", "Lake Lawn"], [22, "11:00", "13:00", "Haldi ceremony", "u6", undefined, "Zenana Courtyard"],
    [22, "20:00", "23:30", "Sangeet – Sufi band + DJ", "u3", "v5", "Lake Lawn"], [23, "17:00", "18:00", "Baraat", "u2", undefined, "Palace gate"],
    [23, "18:30", "20:30", "Pheras", "u3", undefined, "Mandap"], [23, "21:00", "00:30", "Reception & dinner", "u3", "v3", "Lake Lawn"],
  ] as const).map(([off, time, endTime, title, ownerId, vendorId, location], i): RunItem => ({ id: `rs${i + 1}`, eventId: "e1", date: d(off), time, endTime, title, ownerId, vendorId, location, notes: "", done: false }));

  db.feedback ??= [
    { id: "fb1", eventId: "e5", token: "fbk-demo-reddy-2026", createdAt: at(-15, 10, 0), expiresAt: at(15, 10, 0), response: { name: "Sanjana Reddy", overall: 5, ratings: { decor: 5, catering: 4, coordination: 5, value: 4 }, nps: 9, liked: "Flawless coordination and a beautiful stage.", improve: "Dinner service started a little late.", testimonial: "Evently made our engagement stress-free!", allowPublish: true, at: at(-12, 21, 0), via: "link" } },
    { id: "fb2", eventId: "e10", token: "fbk-demo-helix-2026", createdAt: at(-35, 10, 0), expiresAt: at(-5, 10, 0) },
  ] satisfies EventFeedback[];
  db.dashboardLayouts ??= {};

  // v3: numbering, storefront copy, vendor links on tasks, structured minutes, rental bookings
  if (!db.settings.numbering.some((n) => n.key === "rental")) db.settings.numbering.push({ key: "rental", label: "Rental booking", prefix: "RB/2026-27/", next: 4, padding: 4 });
  for (const i of db.inventory) { i.description ??= STORE_COPY[i.id] ?? ""; i.storeListed ??= i.rental; }
  const firstRun = !db.rentalBookings;
  db.rentalBookings ??= !db.inventory.some((i) => i.id === "in1") ? [] : ([
    ["Blue Lotus Events", "Farah Khan", [["in1", 150], ["in2", 15]], 6, 7, "Confirmed", "Loading dock opens at 8 am."],
    ["Kala Mandir Trust", "Suresh Pillai", [["in8", 4]], 12, 13, "New", "Need ivory covers if possible."],
    ["Northgate Hospitality", "Imran Sheikh", [["in10", 1], ["in11", 12]], -9, -7, "Returned", ""],
  ] as const).map(([company, contactName, lines, from, to, status, note], i): RentalBooking => ({
    id: `rb${i + 1}`, ref: `RB/2026-27/000${i + 1}`, requestId: `seed-${i + 1}`, status, from: d(from), to: d(to), company, contactName, phone: `+91 98200 4${i}21${i}`, email: "", deliveryAddress: "Mumbai", note, staffNote: "",
    lines: lines.map(([itemId, qty]) => { const it = db.inventory.find((x) => x.id === itemId); return { itemId, qty, name: it?.name ?? "", unit: it?.unit ?? "pcs", rate: it?.rentalRate ?? 0 }; }),
    createdAt: at(from - 5, 11, 0), via: "store",
  }));
  if (firstRun) {
    // Suggest the vendor already contracted for the same event and department.
    for (const t of db.tasks) if (!t.vendorId && t.eventId && t.departmentId) t.vendorId = db.assignments.find((a) => a.eventId === t.eventId && a.departmentId === t.departmentId && a.status !== "Cancelled")?.vendorId;
    const m = db.meetings.find((x) => x.id === "mt5");
    if (m && !m.record) m.record = {
      presentIds: [...m.attendeeIds], guests: "Kunal Shah (NovaPhone), Ritika Bose (NovaPhone)", discussion: m.minutes || "Reviewed the launch show concept.",
      decisions: ["Keep the 40 ft LED backdrop", "Move the reveal to 7:30 pm"], actions: [{ id: "ma1", text: "Send revised stage design", ownerId: "u3", due: d(2) }], version: 1, updatedAt: at(-3, 16, 0), updatedBy: "u3",
    };
  }
  return db;
}
