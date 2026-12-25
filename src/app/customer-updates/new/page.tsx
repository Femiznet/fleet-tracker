import { neon } from '@neondatabase/serverless';
import { save } from '../actions';

export default async function NewReading(
  { searchParams }: { searchParams: Promise<{ customer?: string }> }
) {
  const sql = neon(process.env.DATABASE_URL!);
  const { customer } = await searchParams;
  const customers = await sql`select id, name from customer order by name`;

  if (!customer) return (
    <main className="p-4">
      {customers.map((c) => (
        <a key={c.id} href={`/new?customer=${c.id}`}
          className="block py-2">{c.name}</a>
      ))}
    </main>
  );

  const officers = await sql`select id, name from officer order by name`;
  const [last] = await sql`select * from reading
    where customer_id = ${customer}
    order by sent_at desc, id desc limit 1`;
  const box = 'block border p-2 mb-3 w-full';
  const list = last?.standby_skids;

  return (
    <form action={save} key={customer} className="p-4">
      <h1>{customers.find((c) => String(c.id) === customer)?.name}</h1>
      <input type="hidden" name="customer" value={customer} />
      <label>Pressure (bar)<input name="pressure" type="number"
        step="any" min="0" max="300" required className={box} /></label>
      <label>Total flow (scm/h)<input name="flow" type="number"
        step="any" min="0" required className={box}
        defaultValue={last?.flow_scm_h} /></label>
      <label>Time sent (blank = now)<input name="sent"
        type="datetime-local" className={box} /></label>
      <label>Skid in use<input name="skid" className={box}
        defaultValue={last?.skid_in_use ?? ''} /></label>
      <label>Standbys (commas, or "none")<input name="standbys"
        className={box}
        defaultValue={list ? list.join(', ') || 'none' : ''} /></label>
      <label>Entered by<select name="officer" required className={box}>
        {officers.map((o) => (
          <option key={o.id} value={o.id}>{o.name}</option>
        ))}
      </select></label>
      <button className="border px-4 py-2">Save</button>
    </form>
  );
}