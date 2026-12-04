# RosterIQ — 4-Minute Demo Walkthrough Script

**Target Duration:** ~4 minutes (240 seconds)

---

### 1. Introduction & Overview Dashboard (`0:00 – 0:45`)
- **On Screen:** Open RosterIQ Overview Dashboard (`/`).
- **Narration:**
  > "Welcome to RosterIQ — an intelligent workforce scheduling and business continuity platform built for multi-brand D2C operations. On the Overview Dashboard, all metrics are computed live from our PostgreSQL database: 32 active employees across 5 operational pods, 10 client brands, and 5 processes. Notice that 8 of our 10 brands are single-employee accounts, which makes continuity planning critical."
- **Action:** Hover over the Daily Coverage Heatmap, point out the brand coverage table and single-employee dependency alerts, and toggle the Pod filter dropdown to show live metric recalculation.

### 2. People, Pods, Brands & Mixed Operating Schedules (`0:45 – 1:35`)
- **On Screen:** Navigate to **People & Pods** (`/people`), then **Brands & Processes** (`/brands`).
- **Narration:**
  > "In People & Pods, each employee has configured process skills, daily workload limits, and weekly-off preferences. Under Brands & Processes, notice how RosterIQ decouples client calendars from employee schedules. Velora Botanics runs 365 days a year with one dedicated specialist, Aura Brews operates Sundays but closes on public holidays, PulseFit Gear mixes a 365-day Customer Support queue with Mon–Sat ACC and NDR, and Apexia Tech uses two shared specialists for CS with weekday minimum staffing of two."
- **Action:** Click **Configure** on *PulseFit Gear* or *Apexia Tech* briefly to show the working rules and process overrides modal.

### 3. Availability, Leave & Monthly Roster Generation (`1:35 – 2:25`)
- **On Screen:** Navigate to **Availability & Leave** (`/availability`), then **Roster Planner** (`/roster`).
- **Narration:**
  > "In Availability & Leave, brand public holidays like Christmas Day are separated from employee leave and comp-offs—so a holiday for one brand does not pull a multi-brand specialist off a 365-day account. Moving to the Roster Planner, managers can switch across all five perspectives—Company-wide, Pod-wise, Brand-wise, Process-wise, and Employee-wise—generate drafts without overwriting published baselines, edit individual cells with live revalidation, and export to CSV or Excel."
- **Action:** Switch between Company-Wide, Brand-Wise, and Employee-Wise perspectives; click **Validate**.

### 4. Conflict Detection & Coverage Risk Center (`2:25 – 3:00`)
- **On Screen:** Navigate to **Coverage & Risk** (`/risk-center`).
- **Narration:**
  > "Whenever staffing cannot satisfy a hard constraint, RosterIQ refuses to mark the roster valid and explains exactly why. Clicking a date on the heatmap inspects required versus assigned staffing per brand and process, with actionable conflict diagnostics linking straight to the affected brand or simulator."
- **Action:** Click a date cell with a gap on the heatmap and inspect the Day Inspection table + Conflict Diagnostics list.

### 5. What-If Continuity Simulator & Resolution (`3:00 – 4:00`)
- **On Screen:** Navigate to **What-If Simulator** (`/simulator`).
- **Narration:**
  > "Finally, our What-If Simulator lets managers stress-test disruptions safely in a sandbox. Let's click the preset for Velora Botanics—where Priya Sharma handles CS, ACC, and NDR alone—becoming unavailable on December 14. Immediately, the engine shows coverage dropping, flags the affected processes, and ranks eligible pod backups who have the required skills and remaining daily workload capacity. Watch as we stage the top recommended backups: simulated coverage recovers, conflicts drop, and only once validation passes can we apply changes to the draft roster or discard the scenario cleanly."
- **Action:** Click **Demo: Velora Single-Staff Absence**, click **Stage Backup** on a candidate to show live Before/After coverage recovery, then click **Discard Scenario** (or **Apply Validated Changes**) and conclude on **Insights & Reports** (`/reports`).
