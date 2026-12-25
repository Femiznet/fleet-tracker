import { neon } from '@neondatabase/serverless';
import { dispatchStatus } from './next-dispatch-status';

const LABEL: Record<string, string> = {
  dispatch_now: 'Dispatch now', on_time: 'On time',
  no_travel_time: 'Travel time not set', not_flowing: 'Not flowing',
};
const late = (m: number) =>
  m < 60 ? `${m} min` : `${Math.floor(m / 60)} h ${m % 60} min`;


export const dynamic = 'force-dynamic';

const HOUR = 3_600_000;

const time = (d: Date) => d.toLocaleString('en-GB', {
  timeZone: 'Africa/Lagos', day: 'numeric', month: 'short',
  hour: '2-digit', minute: '2-digit',
});

export default async function Page() {
  const sql = neon(process.env.DATABASE_URL!);
  const rows = await sql`
    select distinct on (c.id) c.id, c.name, c.reserve_bar,
      c.travel_hours, r.pressure_bar, r.flow_scm_h,
      r.sent_at, r.standby_skids
    from customer c join reading r on r.customer_id = c.id
    where c.type <> 'self_pickup'
    order by c.id, r.sent_at desc, r.id desc`;

  const now = new Date();
  const list = rows.map((x) => {
    const s = dispatchStatus(
      { pressureBar: Number(x.pressure_bar),
        flowScmH: Number(x.flow_scm_h), sentAt: new Date(x.sent_at) },
      { reserveBar: Number(x.reserve_bar),
        travelHours: x.travel_hours === null ? null : Number(x.travel_hours) },
      1, now
    );
    
    const due = s.status === "not_flowing" ? Infinity 
    : (s.dispatchBy ?? s.reserveAt)!.getTime()

    const urgent = due - now.getTime() <= 3_600_000;
    const standbys: number | null = x.standby_skids?.length ?? null;

    const expected = Math.floor((now.getTime() - HOUR/2)/HOUR) * HOUR;
    const overdue = new Date(x.sent_at).getTime() < expected;

    const sentAt = new Date(x.sent_at)

    return { id: x.id, name: x.name, s, due, urgent, standbys, overdue, sentAt };
  });

  list.sort((a, b) =>
    Number(b.urgent) - Number(a.urgent) ||
    (a.urgent ? Number(!!a.standbys) - Number(!!b.standbys) : 0) ||
    (a.due === b.due ? 0 : a.due - b.due));

  return (
    <main className="p-4">
      <h1 className="text-xl font-bold">Dispatch Priority</h1>
      {list.map(({ id, name, s, standbys, overdue, sentAt }) => (
        <div key={id} className="border-b py-3">
          <b>{name}</b> · {LABEL[s.status]}
          {s.status !== "not_flowing" && (
            <div>
              {s.dispatchBy ? `Dispatch by ${time(s.dispatchBy)}`
                : `Reserve at ${time(s.reserveAt!)}`}
              {s.lateMinutes > 0 && s.dispatchBy &&
                ` · ${late(s.lateMinutes)} late`}
            </div>
          )}
          <div>Standbys: {standbys ?? 'not reported'}</div>
          {overdue && <div>No update since {time(sentAt)}</div>}
        </div>
      ))}
    </main>
  );
}