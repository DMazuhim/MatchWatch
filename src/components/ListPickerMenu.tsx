import React, { useEffect, useRef, useState } from 'react';
import { BookmarkCheck, ChevronDown, Check } from 'lucide-react';
import type { MediaItem, UserList, UserMediaItem } from '../types';

interface ListPickerMenuProps {
  item: MediaItem;
  lists: UserList[];
  userItem?: UserMediaItem;
  onToggleList: (item: MediaItem, listId: string) => Promise<void>;
  compact?: boolean;
}

export const ListPickerMenu: React.FC<ListPickerMenuProps> = ({
  item,
  lists,
  userItem,
  onToggleList,
  compact = false,
}) => {
  const [open, setOpen] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const handlePointerDown = (event: PointerEvent) => {
      if (!menuRef.current?.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener('pointerdown', handlePointerDown);
    return () => document.removeEventListener('pointerdown', handlePointerDown);
  }, [open]);

  const inAnyList = (userItem?.listIds || []).length > 0;

  const handleToggle = async (listId: string) => {
    if (busyId) return;
    setBusyId(listId);
    try {
      await onToggleList(item, listId);
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div ref={menuRef} className="relative min-w-0">
      <button
        type="button"
        onClick={(event) => {
          event.stopPropagation();
          setOpen((value) => !value);
        }}
        aria-expanded={open}
        className={`w-full rounded-lg text-xs font-medium flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap ${
          compact ? 'min-h-[36px] px-2' : 'min-h-[38px] px-2'
        } ${
          inAnyList
            ? 'bg-[#1A1D26] border border-rose-500/35 text-rose-300 hover:bg-[#232734]'
            : 'bg-[#151821] text-zinc-300 hover:bg-[#1E222E] hover:text-white'
        }`}
      >
        {inAnyList ? (
          <BookmarkCheck className="w-3.5 h-3.5 shrink-0" />
        ) : (
          <ChevronDown className="w-3.5 h-3.5 shrink-0" />
        )}
        <span className="truncate">Adicionar à lista</span>
        <ChevronDown className="w-3 h-3 shrink-0" />
      </button>

      {open && (
        <div className="absolute left-0 bottom-[calc(100%+6px)] z-50 w-[220px] max-w-[calc(100vw-32px)] rounded-xl border border-zinc-700/80 bg-[#181B24] p-1.5 shadow-2xl">
          <div className="px-2 py-1.5 text-[11px] font-medium text-zinc-500">
            Escolher lista
          </div>
          {lists.map((list) => {
            const checked = Boolean(userItem?.listIds.includes(list.id));
            return (
              <button
                key={list.id}
                type="button"
                disabled={busyId !== null}
                onClick={(event) => {
                  event.stopPropagation();
                  void handleToggle(list.id);
                }}
                className="w-full min-h-[40px] px-2.5 rounded-lg flex items-center justify-between gap-2 text-xs text-zinc-200 hover:bg-white/[0.07] disabled:opacity-50"
              >
                <span className="truncate text-left">{list.name}</span>
                {checked && <Check className="w-3.5 h-3.5 text-rose-400 shrink-0" />}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
};
