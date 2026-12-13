'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { Trash2 } from 'lucide-react';
import {
  deleteAllDispatchMessagesAction,
  deleteDispatchMessageAction,
} from '@/actions/messages';
import { PendingButton } from '@/components/ui/pending-button';
import { useToastStore } from '@/stores/toasts';

type MessageDeletionControlProps =
  { mode: 'all' } | { mode: 'single'; messageId: string };

export function MessageDeletionControl(props: MessageDeletionControlProps) {
  const router = useRouter();
  const [isDeleting, setIsDeleting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const notify = useToastStore((state) => state.showToast);

  async function deleteMessages() {
    const isBulkDelete = props.mode === 'all';
    const confirmation = isBulkDelete
      ? 'Delete all dispatch messages from the review inbox? Any dispatches already created will remain.'
      : 'Delete this dispatch message? Any dispatch already created will remain.';

    if (!window.confirm(confirmation)) return;

    setError(null);
    setIsDeleting(true);

    try {
      if (props.mode === 'all') {
        const result = await deleteAllDispatchMessagesAction();
        if (!result.success) {
          setError(result.error.error);
          return;
        }

        notify(
          'success',
          `Deleted ${result.data.deletedCount} dispatch ${
            result.data.deletedCount === 1 ? 'message' : 'messages'
          }.`,
        );
      } else {
        const result = await deleteDispatchMessageAction({
          messageId: props.messageId,
        });
        if (!result.success) {
          setError(result.error.error);
          return;
        }

        notify(
          'success',
          result.data.deleted
            ? 'Dispatch message deleted.'
            : 'This dispatch message was already removed.',
        );
      }
      router.refresh();
    } catch (caught) {
      setError(
        caught instanceof Error
          ? caught.message
          : 'Could not delete the dispatch message.',
      );
    } finally {
      setIsDeleting(false);
    }
  }

  return (
    <div className="flex flex-col items-end gap-2">
      <PendingButton
        pending={isDeleting}
        pendingLabel="Deleting..."
        idleLabel={
          <>
            <Trash2 aria-hidden="true" size={16} />
            {props.mode === 'all' ? 'Delete all messages' : 'Delete message'}
          </>
        }
        type="button"
        className="min-h-10 w-full rounded-lg border border-[var(--critical)]/50 px-3 py-2 text-sm font-bold text-[var(--critical)] hover:bg-[var(--critical)]/5 sm:w-auto"
        onClick={() => void deleteMessages()}
      />
      {error ? (
        <p role="alert" className="max-w-full text-sm text-[var(--critical)]">
          {error}
        </p>
      ) : null}
    </div>
  );
}
