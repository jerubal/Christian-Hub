import { useRef, useState, type FormEvent } from 'react';
import { Plus, X } from 'lucide-react';
import type { AudioTrackSummary, PlaylistRecord } from '@christian-hub/shared';
import { useModalA11y } from '../../../lib/useModalA11y';

export function AddToPlaylistModal({
  track,
  playlists,
  onClose,
  onAdd,
  onCreateAndAdd,
}: {
  track: AudioTrackSummary;
  playlists: PlaylistRecord[];
  onClose: () => void;
  onAdd: (playlist: PlaylistRecord) => void;
  onCreateAndAdd: (title: string) => void;
}) {
  const ref = useRef<HTMLDivElement | null>(null);
  const [newTitle, setNewTitle] = useState('');
  useModalA11y(true, ref, onClose);

  return (
    <div
      ref={ref}
      role="dialog"
      aria-modal="true"
      aria-label="Add to playlist"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4"
    >
      <div className="w-full max-w-md space-y-4 rounded-3xl border border-border bg-surface p-5 shadow-xl">
        <div className="flex items-center justify-between gap-2">
          <h3 className="text-base font-bold text-primary">Add to playlist</h3>
          <button
            type="button"
            aria-label="Close"
            onClick={onClose}
            className="flex h-9 w-9 items-center justify-center rounded-full hover:bg-elevated"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
        <p className="truncate text-xs text-secondary">{track.title}</p>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (!newTitle.trim()) return;
            onCreateAndAdd(newTitle.trim());
            setNewTitle('');
          }}
          className="flex gap-2"
        >
          <input
            type="text"
            value={newTitle}
            onChange={(e) => setNewTitle(e.target.value)}
            placeholder="New playlist name…"
            className="flex-1 rounded-xl border border-border bg-canvas px-3 py-2 text-sm text-primary"
          />
          <button
            type="submit"
            className="inline-flex min-h-[40px] items-center gap-1 rounded-full bg-accent px-4 text-xs font-semibold text-accent-ink"
          >
            <Plus className="h-3.5 w-3.5" /> Create
          </button>
        </form>

        <div className="max-h-60 space-y-1.5 overflow-y-auto">
          {playlists.length === 0 ? (
            <p className="py-3 text-center text-xs text-secondary">
              No personal playlists yet — create one above.
            </p>
          ) : (
            playlists.map((pl) => {
              const alreadyIn = pl.track_ids.includes(track.id);
              return (
                <button
                  key={pl.id}
                  type="button"
                  onClick={() => onAdd(pl)}
                  className="flex min-h-[46px] w-full items-center justify-between gap-2 rounded-xl border border-border bg-canvas px-3.5 py-2 text-left text-sm hover:border-accent"
                >
                  <span className="truncate font-medium text-primary">{pl.title}</span>
                  <span className={`text-[11px] font-semibold ${alreadyIn ? 'text-warning' : 'text-secondary'}`}>
                    {alreadyIn ? 'Already added (duplicate)' : `${pl.track_ids.length} track(s)`}
                  </span>
                </button>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
}

export function ReportContentModal({
  title,
  onClose,
  onSubmit,
}: {
  title: string;
  onClose: () => void;
  onSubmit: (reason: 'rights' | 'audio_issue' | 'doctrine' | 'inappropriate' | 'other', notes: string) => void;
}) {
  const ref = useRef<HTMLDivElement | null>(null);
  const [reason, setReason] = useState<'rights' | 'audio_issue' | 'doctrine' | 'inappropriate' | 'other'>('audio_issue');
  const [notes, setNotes] = useState('');
  useModalA11y(true, ref, onClose);

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    onSubmit(reason, notes);
  };

  return (
    <div
      ref={ref}
      role="dialog"
      aria-modal="true"
      aria-label="Report audio content"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4"
    >
      <form
        onSubmit={handleSubmit}
        className="w-full max-w-md space-y-4 rounded-3xl border border-border bg-surface p-5 shadow-xl"
      >
        <div className="flex items-center justify-between gap-2">
          <h3 className="text-base font-bold text-primary">Report content</h3>
          <button
            type="button"
            aria-label="Close"
            onClick={onClose}
            className="flex h-9 w-9 items-center justify-center rounded-full hover:bg-elevated"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
        <p className="truncate text-xs text-secondary">{title}</p>
        <label className="block space-y-1 text-xs">
          <span className="font-medium text-secondary">Reason</span>
          <select
            value={reason}
            onChange={(e) => setReason(e.target.value as typeof reason)}
            className="w-full rounded-xl border border-border bg-canvas px-3 py-2 text-sm text-primary"
          >
            <option value="audio_issue">Audio playback or quality issue</option>
            <option value="rights">Copyright or licensing concern</option>
            <option value="doctrine">Theological / editorial review request</option>
            <option value="inappropriate">Inappropriate content</option>
            <option value="other">Other</option>
          </select>
        </label>
        <label className="block space-y-1 text-xs">
          <span className="font-medium text-secondary">Details (optional)</span>
          <textarea
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            rows={3}
            className="w-full rounded-xl border border-border bg-canvas px-3 py-2 text-sm text-primary"
          />
        </label>
        <div className="flex justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            className="min-h-[40px] rounded-full border border-border px-4 text-xs font-medium"
          >
            Cancel
          </button>
          <button
            type="submit"
            className="min-h-[40px] rounded-full bg-warning px-5 text-xs font-semibold text-white"
          >
            Submit report
          </button>
        </div>
      </form>
    </div>
  );
}
