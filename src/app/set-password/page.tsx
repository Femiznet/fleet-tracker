import { SetPasswordForm } from './SetPasswordForm';

export default function SetPasswordPage() {
  return (
    <main className="grid min-h-screen place-items-center px-4 py-10">
      <section className="w-full max-w-md rounded-3xl border border-[var(--border)] bg-[var(--card)] p-6 shadow-sm sm:p-8">
        <p className="text-xs font-bold uppercase tracking-[0.16em] text-[var(--brand)]">
          Fleet Tracker
        </p>
        <h1 className="mt-2 text-2xl font-bold tracking-tight">
          Set your password
        </h1>
        <p className="mt-2 text-sm text-[var(--muted)]">
          Choose a password for your invited Fleet Tracker account.
        </p>
        <SetPasswordForm />
      </section>
    </main>
  );
}
