# Feature status

| Capability | Delivered behavior | Verification |
|---|---|---|
| Search and seats | IST date, city suggestions, remaining seat counts and interactive map | API and mobile Chrome |
| Customer accounts | Registration, login, logout, current profile and protected checkout | API and Chrome |
| Holds | One to six seats, up to ten minutes, expiry sweep, release and confirmation | PostgreSQL conflicts, expiry and resale |
| Tickets | History, lead passenger, PNR, details and browser print action | Chrome ticket and history. Print dialog untested |
| Cancellations | Quote, reason, atomic seat release and one demo refund | Concurrent API cancellation and mobile Chrome |
| Administration | Overview, application review, bookings, ticket actions, fleet and trip management | API and Chrome review flow |
| Operator | Application, approval status, isolated fleet, 2+1 layout, scheduling, manifest and trip cancellation | API tenant checks and mobile Chrome |
| Payments | Synthetic confirmation and refunds only | No payment provider |
| Search upgrades | Quick dates, swap, routes, recent searches, fare and service filters, sorting, amenities and selectable stops | API and Chrome |
| Demo offers | EASY10, TOGETHER and HOP50 with server checks and net fare refunds | Unit, PostgreSQL and Chrome |
| Extras | Tracking, notifications, custom deck editing, advanced settings and standalone PDF generation remain outside this delivery | Unimplemented |
| Hotels and flights | Excluded | Bus-only workspace |
