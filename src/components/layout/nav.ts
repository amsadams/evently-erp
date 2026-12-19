import {
  Bell, Boxes, Briefcase, CalendarDays, CheckSquare, FileText, Funnel, LayoutDashboard, Network, Receipt, Settings, ShoppingCart, Store, Users, Wallet, BarChart3, FileSignature,
  CalendarClock, MapPinCheck, Trophy, Database, BookOpen, ScrollText, MessageSquareHeart, type LucideIcon,
} from "lucide-react";

export interface NavItem { href: string; label: string; icon: LucideIcon }
export interface NavGroup { label: string; items: NavItem[] }

export const NAV: NavGroup[] = [
  { label: "Overview", items: [{ href: "/dashboard", label: "Dashboard", icon: LayoutDashboard }] },
  { label: "CRM", items: [{ href: "/leads", label: "Leads", icon: Funnel }, { href: "/clients", label: "Clients", icon: Users }, { href: "/meetings", label: "Meetings", icon: CalendarClock }] },
  {
    label: "Operations", items: [
      { href: "/events", label: "Events", icon: Briefcase }, { href: "/calendar", label: "Calendar", icon: CalendarDays }, { href: "/tasks", label: "Tasks", icon: CheckSquare },
      { href: "/departments", label: "Departments", icon: Network }, { href: "/inventory", label: "Inventory & rentals", icon: Boxes },
    ],
  },
  { label: "Vendors", items: [{ href: "/vendors", label: "Vendors", icon: Store }, { href: "/procurement", label: "Work orders", icon: ShoppingCart }] },
  { label: "Sales & finance", items: [{ href: "/quotations", label: "Quotations", icon: FileSignature }, { href: "/invoices", label: "Invoices & payments", icon: Receipt }, { href: "/finance", label: "Finance", icon: Wallet }] },
  { label: "Team", items: [{ href: "/attendance", label: "Attendance", icon: MapPinCheck }, { href: "/incentives", label: "Incentives", icon: Trophy }] },
  { label: "Records", items: [{ href: "/masters", label: "Masters", icon: Database }, { href: "/registers", label: "Registers", icon: ScrollText }, { href: "/ledgers", label: "Ledgers", icon: BookOpen }] },
  { label: "Insights", items: [{ href: "/reports", label: "Reports", icon: BarChart3 }, { href: "/feedback", label: "Client feedback", icon: MessageSquareHeart }, { href: "/documents", label: "Documents", icon: FileText }] },
  { label: "System", items: [{ href: "/notifications", label: "Notifications", icon: Bell }, { href: "/settings", label: "Settings", icon: Settings }] },
];

export const MOBILE_PRIMARY: NavItem[] = [
  { href: "/dashboard", label: "Home", icon: LayoutDashboard }, { href: "/calendar", label: "Calendar", icon: CalendarDays },
  { href: "/events", label: "Events", icon: Briefcase },
];
