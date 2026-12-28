CREATE TABLE "assistant_threads" (
  "key" TEXT PRIMARY KEY,
  "revision" INTEGER NOT NULL DEFAULT 1,
  "state" JSONB NOT NULL,
  "expiresAt" TIMESTAMP(3) NOT NULL
);
CREATE INDEX "assistant_threads_expiresAt_idx" ON "assistant_threads" ("expiresAt");

CREATE TABLE "travel_policies" (
  "id" TEXT PRIMARY KEY,
  "title" TEXT NOT NULL,
  "passage" TEXT NOT NULL,
  "keywords" TEXT NOT NULL,
  "source" TEXT NOT NULL
);

-- Small, reviewed corpus. Issue a new migration when a booking rule changes.
INSERT INTO "travel_policies" (id, title, passage, keywords, source) VALUES
('cancellation','Cancellation and refund fees',
'Before the scheduled departure, open My bookings, select a confirmed ticket and review the quote. The fee is 10% of the discounted fare rounded up to a whole rupee. The balance is recorded as a demo refund when you confirm cancellation.',
'cancel cancellation refund penalty charge fee cost percentage money back cutoff before departure','BusEase booking rules · cancellation quote'),
('service-cancelled','When a service is cancelled',
'If the bus company or an administrator cancels the whole trip, every confirmed booking receives a full demo refund with no fee. Holds expire.',
'cancelled by operator bus company admin service disruption full refund','BusEase operations · trip cancellation'),
('hold','Seat holds and expiry',
'One customer can have one active hold per trip. A hold lasts up to 10 minutes or until the scheduled departure, whichever comes first. Confirm it in My bookings before expiry. Releasing a hold frees the seats without a refund.',
'hold block lock seat reservation expiry expires timeout timer minutes release confirm how long','BusEase booking rules · holds'),
('checkout','Passengers and seat selection',
'Sign in to book one to six distinct seats on a trip. Supply a lead passenger name, email and phone number. Choose your boarding and drop-off points if offered. The checkout screen rechecks availability.',
'passenger contact limit six group seats select book maximum boarding drop pickup details register','BusEase checkout · seat selection'),
('payments','Demo payments',
'All BusEase bookings and refunds are simulated. No money is collected or transferred. Never enter a card number, bank details, password or OTP in chat.',
'payment money charged card bank transaction simulated demo real cash','BusEase checkout · payments'),
('tickets','Tickets and booking history',
'After confirmation, open My bookings and select your ticket to see your PNR, seats, times and fare. Use Print ticket to print or save a PDF using your browser.',
'print download ticket pnr history pdf receipt view find booking','BusEase ticket help · My bookings'),
('offers','Discount codes',
'Select one eligible offer at checkout before holding your seats. The minimum applies to the seat subtotal. A percentage discount rounds down to whole rupees and is capped at the displayed limit. See Offers for current codes.',
'discount coupon promotion offer promo redeem code stack savings','BusEase checkout · offers'),
('times','Travel times',
'Search and departure dates use Indian Standard Time (IST). A journey may arrive the next day. Check the selected boarding time on your ticket.',
'time zone timezone ist schedule arrival midnight day overnight','BusEase timetable · dates and times');
