/**
 * The accounts a new company starts with, and the posting purpose each one serves.
 * A proposal: an accountant must approve it before real books are kept (docs/BUSINESS_LOGIC_DOCUMENTATION.md, section 13).
 */
export const DEFAULT_ACCOUNTS: { code: string; name: string; type: "asset" | "liability" | "equity" | "income" | "expense"; mapping?: string }[] = [
  { code: "1000", name: "Cash in hand", type: "asset", mapping: "cash" },
  { code: "1010", name: "Bank", type: "asset", mapping: "bank" },
  { code: "1100", name: "Customers", type: "asset", mapping: "receivable" },
  { code: "1200", name: "Inventory", type: "asset", mapping: "inventory" },
  { code: "1300", name: "Input GST", type: "asset", mapping: "input_gst" },
  { code: "1310", name: "GST on advances", type: "asset", mapping: "gst_on_advances" },
  { code: "1320", name: "TDS receivable", type: "asset", mapping: "tds_receivable" },
  { code: "2000", name: "Vendors", type: "liability", mapping: "payable" },
  { code: "2050", name: "Goods received, not invoiced", type: "liability", mapping: "goods_received" },
  { code: "2100", name: "Customer advances", type: "liability", mapping: "customer_advances" },
  { code: "2200", name: "Output GST", type: "liability", mapping: "output_gst" },
  { code: "2210", name: "TDS payable", type: "liability", mapping: "tds_payable" },
  { code: "3000", name: "Owner's capital", type: "equity" },
  { code: "3100", name: "Opening balances", type: "equity", mapping: "opening_balance" },
  { code: "4000", name: "Event and rental income", type: "income", mapping: "sales" },
  { code: "5000", name: "Direct event costs", type: "expense", mapping: "direct_cost" },
  { code: "5100", name: "Stock losses", type: "expense", mapping: "stock_loss" },
  { code: "6000", name: "General expenses", type: "expense", mapping: "expense" },
  { code: "6900", name: "Rounding", type: "expense", mapping: "rounding" },
];
