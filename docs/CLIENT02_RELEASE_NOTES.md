# iSysware Trading ERP — Client02 (v1.0.4) Release Notes

- **Application Identity**: `iSysware Trading ERP - Client02` (`com.isysware.tradingerp.client02`)
- **Offline Desktop Architecture**: React + Vite + Express + Prisma + SQLite + Electron (100% offline, local Windows storage).
- **What's New in v1.0.4**:
  - Canonical **User Privileges** catalog excluding removed technical accounting routes and protected owner utilities, with **Assign Privileges Now** directly after creating a user, module-wise Select All / Clear controls, active/inactive status badge, permission count badge, and unsaved changes indicator.
  - Sensitive **Add Own Cash (Owner Cash Contribution)** capability (`purchaseAddOwnCash`) separated from standard `purchase` access (default-deny for non-owner users unless explicitly granted).
  - Context-aware **Receive Money** / **Pay Money** authorization on Customer, Supplier, and Party Ledgers with role-scoped ledger directory loading.
  - Clear immediate **Insufficient Stock** validation messages showing product name, available quantity, requested quantity, unit, and shortage on Paid Sale and Credit Sale.
  - Clean default **Summary Balance Sheet** (As-of Date, Account Name, Closing Balance, grouped by Assets / Liabilities / Owner Equity) with optional **Show Details** toggle and matching PDF, Excel (.xlsx), and CSV exports.
- **v1.0.3 Retained Capabilities**:
  - Clean first-run Owner Setup (no inherited users or business data).
  - Simplified Purchase Entry with negative physical cash deficit tracking.
  - Individual Bill & Oldest-First ledger payment allocations, Sales & Purchase Returns with 80mm / A5 / A4 Return Invoice printing, Product & Category FIFO Gross Margin, and cross-client backup protection (`client02`).
