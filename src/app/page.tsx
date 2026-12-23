import { neon } from '@neondatabase/serverless';
import { dispatchStatus } from '../../scripts/next-dispatch-status';

export const dynamic = 'force-dynamic';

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
    return { id: x.id, name: x.name, s, due, urgent, standbys };
  });

  list.sort((a, b) =>
    Number(b.urgent) - Number(a.urgent) ||
    (a.urgent ? Number(!!a.standbys) - Number(!!b.standbys) : 0) ||
    (a.due === b.due ? 0 : a.due - b.due));

  return (
    <main className="p-4">
      <h1 className="text-xl font-bold">Dispatch Priority</h1>
      {list.map(({ id, name, s, standbys }) => (
        <div key={id} className="border-b py-3">
          <b>{name}</b>: {s.status.replaceAll('_', ' ')}
          {'reserveAt' in s && (
            <div>
              {s.dispatchBy ? `dispatch by ${time(s.dispatchBy)}`
                : `reaches reserve ${time(s.reserveAt!)}, add travel time`}
              {s.lateMinutes! > 0 && `, ${s.lateMinutes} min late`}
            </div>
          )}
          <div>standbys: {standbys ?? 'not reported'}</div>
        </div>
      ))}
    </main>
  );
}