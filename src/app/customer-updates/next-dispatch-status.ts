const SCM_PER_BAR = 28;
const HOUR = 3_600_000;

type Reading = { pressureBar: number; flowScmH: number; sentAt: Date };
type Customer = { reserveBar: number; travelHours: number | null };
type Result =
  | { status: 'not_flowing' }
  | {
      status: 'dispatch_now' | 'on_time' | 'no_travel_time';
      reserveAt: Date;
      dispatchBy: Date | null;
      lateMinutes: number;
    };

export function dispatchStatus(
  r: Reading, c: Customer, prepHours: number, now = new Date()
):Result {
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
