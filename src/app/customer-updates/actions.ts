'use server';
import { neon } from '@neondatabase/serverless';
import { redirect } from 'next/navigation';

export async function save(f: FormData) {
  const sql = neon(process.env.DATABASE_URL!);
  const text = (k: string) => String(f.get(k) ?? '').trim();

  const sent = text('sent') ? `${text('sent')}+01:00` : null;
  if (sent && new Date(sent) > new Date())
    throw new Error('Time sent is in the future');

  const skid = text('skid') || null;
  const raw = text('standbys');
  const standbys = !raw ? null
    : /^(none|nil)$/i.test(raw) ? []
    : raw.split(',').map((s) => s.trim())
        .filter((s) => s && s !== skid);

  await sql`insert into reading (customer_id, pressure_bar,
      flow_scm_h, sent_at, skid_in_use, standby_skids, entered_by)
    values (${text('customer')}, ${text('pressure')}, ${text('flow')},
      coalesce(${sent}::timestamptz, now()), ${skid},
      ${standbys}, ${text('officer')})`;
  redirect('/');
}