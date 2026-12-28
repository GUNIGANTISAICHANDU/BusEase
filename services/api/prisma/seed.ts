import "dotenv/config";
import { PrismaClient } from "@prisma/client";

const db = new PrismaClient();
const places = [
  ["Bengaluru", "Karnataka", "Majestic", "Hebbal"],
  ["Hyderabad", "Telangana", "Lakdikapul", "Ameerpet"],
  ["Chennai", "Tamil Nadu", "Koyambedu", "Guindy"],
  ["Mysuru", "Karnataka", "Suburban Bus Stand", "Nazarbad"],
  ["Vijayawada", "Andhra Pradesh", "Benz Circle", "Ramavarappadu"],
  ["Visakhapatnam", "Andhra Pradesh", "Dwaraka Station", "Maddilapalem"],
  ["Pune", "Maharashtra", "Shivajinagar", "Swargate"],
  ["Mumbai", "Maharashtra", "Dadar", "Sion"],
  ["Coimbatore", "Tamil Nadu", "Gandhipuram", "Peelamedu"],
  ["Tirupati", "Andhra Pradesh", "Central Bus Station", "Alipiri"],
] as const;
const operators = [
  "GreenLine Travels",
  "Deccan Breeze",
  "Mango Roadways",
  "Coastline Coaches",
  "Hillview Express",
  "Indigo Trails",
];
// Immutable line numbers keep repeat runs independent of array order.
// line, origin, destination, operator, departure IST, minutes, fare, AC, sleeper
const lines: [
  number,
  number,
  number,
  number,
  string,
  number,
  number,
  boolean,
  boolean,
][] = [
  [1, 0, 1, 0, "21:30", 480, 1299, true, true],
  [2, 0, 1, 1, "06:15", 540, 749, false, false],
  [3, 0, 1, 2, "10:30", 515, 899, true, false],
  [4, 0, 1, 3, "16:00", 565, 699, false, false],
  [5, 0, 1, 4, "19:45", 525, 999, false, true],
  [6, 0, 1, 5, "23:00", 450, 1499, true, true],
  [7, 0, 2, 2, "07:30", 365, 599, true, false],
  [8, 0, 2, 4, "22:15", 375, 949, true, true],
  [9, 0, 3, 1, "09:00", 180, 299, false, false],
  [10, 0, 3, 3, "17:30", 165, 449, true, false],
  [11, 1, 4, 3, "08:45", 320, 549, true, false],
  [12, 1, 4, 5, "21:15", 355, 799, true, true],
  [13, 1, 5, 1, "19:30", 720, 1399, true, true],
  [14, 1, 6, 4, "21:00", 600, 1199, true, true],
  [15, 6, 7, 2, "06:30", 215, 399, false, false],
  [16, 6, 7, 5, "18:30", 210, 599, true, false],
  [17, 2, 8, 0, "22:30", 490, 899, true, true],
  [18, 2, 9, 1, "08:00", 240, 349, false, false],
  [19, 0, 9, 4, "20:00", 330, 649, true, false],
  [20, 4, 5, 3, "17:15", 410, 799, true, false],
  [21, 1, 2, 5, "20:45", 675, 1199, true, true],
  [22, 0, 8, 2, "22:45", 420, 999, true, true],
];

async function main() {
  if (
    process.env.NODE_ENV === "production" ||
    !["127.0.0.1", "localhost", "[::1]"].includes(
      new URL(process.env.DATABASE_URL ?? "").hostname,
    )
  ) {
    throw new Error("Seed only a dedicated local development database.");
  }
  const cities = await Promise.all(
    places.map(([name, state]) => {
      const slug = name.toLowerCase();
      return db.city.upsert({
        where: { slug },
        create: { slug, name, state },
        update: {},
      });
    }),
  );
  const fleets = await Promise.all(
    operators.map(async (name, i) => {
      const email = i
        ? "demo.fleet" + i + "@busease.local"
        : "demo.operator@busease.local";
      const op = await db.operator.upsert({
        where: { email },
        create: { email, name, status: "APPROVED" },
        update: {},
      });
      if (
        op.status !== "APPROVED" ||
        (await db.user.count({ where: { operatorId: op.id } }))
      )
        throw new Error("Demo operator already in use.");
      return op;
    }),
  );
  const today = Math.floor((Date.now() + 19800000) / 86400000);
  let added = 0;
  for (const [
    line,
    origin,
    dest,
    fleet,
    time,
    minutes,
    baseFare,
    isAc,
    isSleeper,
  ] of lines) {
    // Paired vehicles swap terminals each day and each bus runs once per day.
    const pair = await Promise.all(
      [0, 1].map(async (n) => {
        const registrationNo =
          line === 1 && !n
            ? "KA-05-BE-2601"
            : "BE-DEMO-" + String(line).padStart(2, "0") + "-" + n;
        const operatorId = fleets[fleet].id;
        const amenities = [
          "USB charging",
          ...(isSleeper ? ["Blanket", "Reading light"] : ["Reclining seats"]),
          ...(isAc ? ["Water bottle"] : []),
          ...(fleet % 2 ? ["Wi-Fi"] : []),
        ];
        const bus = await db.bus.upsert({
          where: { registrationNo },
          create: {
            registrationNo,
            operatorId,
            isAc,
            isSleeper,
            amenities,
            model:
              (isAc ? "AC " : "Non-AC ") +
              (isSleeper ? "Sleeper" : "Seater") +
              " · 2+1",
            seats: {
              create: Array.from({ length: isSleeper ? 24 : 36 }, (_, i) => ({
                label: String(Math.floor(i / 3) + 1) + "ABC"[i % 3],
                row: Math.floor(i / 3),
                col: i % 3,
                seatType: isSleeper
                  ? ("SLEEPER" as const)
                  : ("SEATER" as const),
              })),
            },
          },
          update: {},
        });
        if (bus.operatorId !== operatorId)
          throw new Error("Demo registration already in use.");
        return bus;
      }),
    );
    for (let day = today; day < today + 7; day++) {
      const date = new Date(day * 86400000).toISOString().slice(0, 10);
      const departureAt = new Date(date + "T" + time + ":00+05:30");
      const arrivalAt = new Date(+departureAt + minutes * 60000);
      for (const reverse of [0, 1]) {
        const [a, b] = reverse ? [dest, origin] : [origin, dest];
        const id =
          line === 1 && !reverse
            ? "demo-" + date
            : "sample-" + line + "-" + reverse + "-" + date;
        const busId = pair[(day + reverse) % 2].id;
        await db.$transaction(async (tx) => {
          // Preserve existing departures, bookings, cancellations and manual fleet scheduling.
          await tx.$queryRaw`SELECT id FROM buses WHERE id=${busId} FOR UPDATE`;
          const existing = await tx.trip.findUnique({
            where: { id },
            include: { _count: { select: { stops: true } } },
          });
          if (
            existing &&
            (existing._count.stops ||
              existing.status !== "SCHEDULED" ||
              existing.fromCityId !== cities[a].id ||
              existing.toCityId !== cities[b].id ||
              !pair.some((bus) => bus.id === existing.busId))
          )
            return;
          if (!existing) {
            if (
              await tx.trip.count({
                where: {
                  busId,
                  status: "SCHEDULED",
                  departureAt: { lt: arrivalAt },
                  arrivalAt: { gt: departureAt },
                },
              })
            )
              return;
            await tx.trip.create({
              data: {
                id,
                busId,
                fromCityId: cities[a].id,
                toCityId: cities[b].id,
                baseFare,
                departureAt,
                arrivalAt,
              },
            });
            added++;
          }
          const start = existing?.departureAt ?? departureAt,
            end = existing?.arrivalAt ?? arrivalAt;
          await tx.tripStop.createMany({
            data: [
              { tripId: id, kind: "BOARD", name: places[a][2], time: start },
              {
                tripId: id,
                kind: "BOARD",
                name: places[a][3],
                time: new Date(+start + 1200000),
              },
              {
                tripId: id,
                kind: "DROP",
                name: places[b][3],
                time: new Date(+end - 1200000),
              },
              { tripId: id, kind: "DROP", name: places[b][2], time: end },
            ],
          });
        });
      }
    }
  }
  console.log(
    "Demo schedule refreshed for seven IST dates.",
    added,
    "departures added.",
  );
}
try {
  await main();
} finally {
  await db.$disconnect();
}
