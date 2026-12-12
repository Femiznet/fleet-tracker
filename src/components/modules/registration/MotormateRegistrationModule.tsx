'use client';

import { useEffect, useState, useTransition, type FormEvent } from 'react';
import { Pencil, RefreshCcw, Save, Trash2, UserPlus, X } from 'lucide-react';
import { Skeleton } from '@/components/ui/skeleton';
import { showToast } from '@/lib/toasts';
import {
  listRegistrationDataAction,
  registerMotormateAction,
  updateMotormateAction,
  deleteMotormateAction,
  type RegistrationResource,
} from '@/actions/registration';

export function MotormateRegistrationModule() {
  const [motormates, setMotormates] = useState<RegistrationResource[]>([]);
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [isLoading, setIsLoading] = useState(true);
  const [pendingAction, setPendingAction] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editName, setEditName] = useState('');
  const [editPhone, setEditPhone] = useState('');
  const [deleteId, setDeleteId] = useState<string | null>(null);

  async function load() {
    setIsLoading(true);
    setError(null);
    const result = await listRegistrationDataAction();
    if (!result.success) {
      setError(result.error.error);
    } else {
      setMotormates(result.data.motormates ?? []);
    }
    setIsLoading(false);
  }

  useEffect(() => {
    let isCurrent = true;
    void listRegistrationDataAction().then((result) => {
      if (!isCurrent) return;
      if (!result.success) {
        setError(result.error.error);
      } else {
        setMotormates(result.data.motormates ?? []);
      }
      setIsLoading(false);
    });
    return () => {
      isCurrent = false;
    };
  }, []);

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setPendingAction('register');
    startTransition(async () => {
      setError(null);
      const result = await registerMotormateAction({
        name,
        phone: phone.trim() || null,
      });
      if (!result.success) {
        setError(result.error.error);
        showToast('error', result.error.error);
        return;
      }
      setMotormates((current) =>
        [...current, result.data].sort((a, b) => a.name.localeCompare(b.name)),
      );
      setName('');
      setPhone('');
      setPendingAction(null);
      showToast('success', `Motormate ${result.data.name} was registered.`);
    });
  }

  function startEdit(motormate: RegistrationResource) {
    setEditingId(motormate.id);
    setEditName(motormate.name);
    setEditPhone(motormate.phone ?? '');
    setDeleteId(null);
  }

  function saveEdit() {
    if (!editingId) return;
    setPendingAction(`edit-${editingId}`);
    startTransition(async () => {
      const result = await updateMotormateAction({
        id: editingId,
        name: editName,
        phone: editPhone.trim() || null,
      });
      if (!result.success) {
        setPendingAction(null);
        setError(result.error.error);
        showToast('error', result.error.error);
        return;
      }
      setMotormates((current) =>
        current
          .map((motormate) =>
            motormate.id === result.data.id ? result.data : motormate,
          )
          .sort((a, b) => a.name.localeCompare(b.name)),
      );
      setEditingId(null);
      setPendingAction(null);
      showToast('success', `Motormate ${result.data.name} was updated.`);
    });
  }

  function deleteMotormate(id: string) {
    setPendingAction(`delete-${id}`);
    startTransition(async () => {
      const result = await deleteMotormateAction({ id });
      if (!result.success) {
        setPendingAction(null);
        setError(result.error.error);
        showToast('error', result.error.error);
        return;
      }
      setMotormates((current) =>
        current.filter((motormate) => motormate.id !== id),
      );
      setDeleteId(null);
      setPendingAction(null);
      showToast('success', 'Motormate deleted.');
    });
  }

  if (isLoading) {
    return (
      <section className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto]">
        <Skeleton className="h-11" />
        <Skeleton className="h-11" />
        <Skeleton className="h-11" />
        <Skeleton className="h-28 sm:col-span-3" />
      </section>
    );
  }

  if (error) {
    return (
      <div
        role="alert"
        className="rounded-lg border border-[var(--critical)]/30 bg-[var(--critical)]/5 p-4"
      >
        <p className="text-sm text-[var(--muted)]">{error}</p>
        <button
          type="button"
          onClick={() => void load()}
          className="mt-3 inline-flex min-h-10 items-center gap-2 rounded-lg border border-[var(--border)] px-3 text-sm font-semibold"
        >
          <RefreshCcw aria-hidden="true" size={16} /> Retry
        </button>
      </div>
    );
  }

  return (
    <section className="rounded-lg border border-[var(--border)] bg-[var(--card)] p-4 shadow-sm sm:p-5">
      <form
        onSubmit={handleSubmit}
        className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto] sm:items-end"
      >
        <label className="grid gap-1.5 text-sm font-semibold">
          Motormate name
          <input
            required
            maxLength={255}
            value={name}
            onChange={(event) => setName(event.target.value)}
            placeholder="Full name"
            className="min-h-11 rounded-lg border border-[var(--border)] bg-[var(--card)] px-3 font-normal"
          />
        </label>
        <label className="grid gap-1.5 text-sm font-semibold">
          Phone
          <input
            maxLength={255}
            value={phone}
            onChange={(event) => setPhone(event.target.value)}
            placeholder="Phone number"
            className="min-h-11 rounded-lg border border-[var(--border)] bg-[var(--card)] px-3 font-normal"
          />
        </label>
        <button
          type="submit"
          disabled={(isPending && pendingAction === 'register') || !name.trim()}
          className="inline-flex min-h-11 items-center justify-center gap-2 rounded-lg bg-[var(--brand)] px-4 text-sm font-bold text-[var(--brand-foreground)] disabled:cursor-not-allowed disabled:opacity-50"
        >
          <UserPlus aria-hidden="true" size={16} />{' '}
          {isPending && pendingAction === 'register'
            ? 'Registering…'
            : 'Register'}
        </button>
      </form>

      {motormates.length === 0 ? (
        <p className="mt-4 rounded-md border border-dashed border-[var(--border)] p-5 text-center text-sm text-[var(--muted)]">
          No motormates registered.
        </p>
      ) : (
        <ul className="mt-4 divide-y divide-[var(--border)] border-y border-[var(--border)]">
          {motormates.map((motormate) => (
            <li key={motormate.id} className="py-3">
              {editingId === motormate.id ? (
                <div className="grid gap-2 sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto_auto] sm:items-end">
                  <label className="grid gap-1 text-xs font-semibold">
                    Name
                    <input
                      value={editName}
                      onChange={(event) => setEditName(event.target.value)}
                      className="min-h-10 rounded-lg border border-[var(--border)] bg-[var(--card)] px-3 text-sm font-normal"
                    />
                  </label>
                  <label className="grid gap-1 text-xs font-semibold">
                    Phone
                    <input
                      value={editPhone}
                      onChange={(event) => setEditPhone(event.target.value)}
                      className="min-h-10 rounded-lg border border-[var(--border)] bg-[var(--card)] px-3 text-sm font-normal"
                    />
                  </label>
                  <button
                    type="button"
                    disabled={
                      (isPending && pendingAction === `edit-${motormate.id}`) ||
                      !editName.trim()
                    }
                    onClick={saveEdit}
                    className="inline-flex min-h-10 items-center gap-2 rounded-lg bg-[var(--brand)] px-3 text-sm font-bold text-[var(--brand-foreground)]"
                  >
                    <Save size={15} /> Save
                  </button>
                  <button
                    type="button"
                    onClick={() => setEditingId(null)}
                    className="inline-flex min-h-10 items-center gap-2 rounded-lg border border-[var(--border)] px-3 text-sm font-semibold"
                  >
                    <X size={15} /> Cancel
                  </button>
                </div>
              ) : (
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <p className="text-sm font-semibold">{motormate.name}</p>
                    <p className="text-sm text-[var(--muted)]">
                      {motormate.phone ?? 'No phone'}
                    </p>
                  </div>
                  {deleteId === motormate.id ? (
                    <div className="flex items-center gap-2">
                      <span className="text-xs text-[var(--muted)]">
                        Delete?
                      </span>
                      <button
                        type="button"
                        disabled={
                          isPending &&
                          pendingAction === `delete-${motormate.id}`
                        }
                        onClick={() => deleteMotormate(motormate.id)}
                        className="inline-flex min-h-9 items-center gap-1 rounded-lg border border-[var(--critical)] px-3 text-sm font-semibold text-[var(--critical)]"
                      >
                        <Trash2 size={14} /> Delete
                      </button>
                      <button
                        type="button"
                        onClick={() => setDeleteId(null)}
                        className="inline-flex min-h-9 items-center gap-1 rounded-lg border border-[var(--border)] px-3 text-sm font-semibold"
                      >
                        <X size={14} /> Cancel
                      </button>
                    </div>
                  ) : (
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => startEdit(motormate)}
                        className="inline-flex min-h-9 items-center gap-1 rounded-lg border border-[var(--border)] px-3 text-sm font-semibold"
                      >
                        <Pencil size={14} /> Edit
                      </button>
                      <button
                        type="button"
                        onClick={() => setDeleteId(motormate.id)}
                        className="inline-flex min-h-9 items-center gap-1 rounded-lg border border-[var(--border)] px-3 text-sm font-semibold text-[var(--critical)]"
                      >
                        <Trash2 size={14} /> Delete
                      </button>
                    </div>
                  )}
                </div>
              )}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
