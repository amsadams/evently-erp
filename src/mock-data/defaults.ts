import type { AttendanceSettings, CompanySettings, DocTemplate, DocTemplates, ReminderSettings, SecuritySettings, StoreSettings } from "@/types";

/** Defaults for settings added after the first release. Also used to upgrade data saved by older versions. */
export const DEFAULT_DOC_TEMPLATE: DocTemplate = {
  accent: "#6D4AFF", headerStyle: "band", font: "helvetica", tableStyle: "striped", density: "comfortable", paper: "a4",
  showLogo: true, showCompanyDetails: true, showBank: true, showTerms: true, showSignatures: true, showTaxBreakdown: true, showDisclaimer: true, showPageNumbers: true,
  titleOverride: "", footerText: "Thank you for your business.", watermark: "", sectionOrder: ["parties", "meta", "items", "totals", "notes", "signatures"],
  headerColor: "", headerTextColor: "", tableHeadColor: "", tableHeadTextColor: "", textColor: "", titleAlign: "auto", bodyAlign: "auto", fontScale: "normal", margins: "normal", orientation: "portrait", hiddenColumns: [],
};
export const DEFAULT_DOC_TEMPLATES: DocTemplates = { base: DEFAULT_DOC_TEMPLATE, overrides: {} };

export const DEFAULT_ATTENDANCE: AttendanceSettings = {
  workStart: "09:30", workEnd: "18:30", graceMinutes: 15, halfDayHours: 4, requireLocation: true,
  offices: [{ id: "off1", name: "Mumbai HQ – Andheri East", lat: 19.1136, lng: 72.8697, radiusM: 300 }, { id: "off2", name: "Bengaluru studio – Whitefield", lat: 12.9698, lng: 77.75, radiusM: 400 }],
};
export const DEFAULT_SECURITY: SecuritySettings = { sessionTimeoutMin: 30, passwordMinLength: 8, maxFailedAttempts: 5, lockMinutes: 15 };
export const DEFAULT_SHARING: CompanySettings["sharing"] = { quoteValidityDays: 15, feedbackValidityDays: 30, publicBaseUrl: "" };

export const DEFAULT_REMINDERS: ReminderSettings = { meetingLeadMins: [1440, 60, 15], followUpLeadMins: [60, 0], defaultFollowUpTime: "10:00" };
export const DEFAULT_STORE: StoreSettings = {
  enabled: true, title: "The Stock House", tagline: "Furniture, lighting, staging and décor for hire, straight from our warehouses.", showAvailability: true, showPrices: true,
  minNoticeDays: 2, maxDays: 30, terms: "Rates are per unit per day, before tax and transport. We confirm every request by phone; a booking is final only after confirmation.", accent: "#0F5C4D", token: "",
};

/** Fill in any settings keys that an older saved dataset is missing. */
export function upgradeSettings(s: CompanySettings): CompanySettings {
  return {
    ...s,
    docTemplates: { base: { ...DEFAULT_DOC_TEMPLATE, ...(s.docTemplates?.base ?? {}), accent: s.docTemplates?.base?.accent ?? (s.primary || DEFAULT_DOC_TEMPLATE.accent) }, overrides: s.docTemplates?.overrides ?? {} },
    attendance: { ...DEFAULT_ATTENDANCE, ...(s.attendance ?? {}) },
    security: { ...DEFAULT_SECURITY, ...(s.security ?? {}) },
    reminders: { ...DEFAULT_REMINDERS, ...(s.reminders ?? {}) },
    store: { ...DEFAULT_STORE, ...(s.store ?? {}) },
    sharing: { ...DEFAULT_SHARING, ...(s.sharing ?? {}) },
    notificationPrefs: { ...s.notificationPrefs, meeting: s.notificationPrefs?.meeting ?? true, attendance: s.notificationPrefs?.attendance ?? true, feedback: s.notificationPrefs?.feedback ?? true, rental: s.notificationPrefs?.rental ?? true },
  };
}
