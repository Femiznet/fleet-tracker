const SCM_PER_BAR = 28;
const HOUR = 3_600_000;

type Reading = { pressureBar: number; flowScmH: number; sentAt: Date };
type Customer = { reserveBar: number; travelHours: number | null };

export function dispatchStatus(
  r: Reading, c: Customer, prepHours: number, now = new Date()
) {
  if (r.flowScmH === 0) return { status: 'not_flowing' };

  const usableBar = Math.max(r.pressureBar - c.reserveBar, 0);
  const hours = (usableBar * SCM_PER_BAR) / r.flowScmH;
  const reserveAt = new Date(r.sentAt.getTime() + hours * HOUR);

  const dispatchBy = c.travelHours === null ? null
    : new Date(reserveAt.getTime() - (c.travelHours + prepHours) * HOUR);

  const deadline = dispatchBy ?? reserveAt;
  const lateMs = now.getTime() - deadline.getTime();

  const status = lateMs >= 0 ? 'dispatch_now'
    : dispatchBy ? 'on_time' : 'no_travel_time';

  return {
    status, reserveAt, dispatchBy,
    lateMinutes: Math.max(Math.floor(lateMs / 60_000), 0),
  };
}

// test: your Peopl numbers
const sent = new Date('2026-12-23T03:13:00+01:00');
for (const pressureBar of [150]) {
  console.log(dispatchStatus(
    { pressureBar, flowScmH: 1500, sentAt: sent },
    { reserveBar: 25, travelHours: 1.5 }, 1
  ));
}