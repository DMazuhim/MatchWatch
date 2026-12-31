import React, { useState } from 'react';
import {
  Bell,
  BellRing,
  CheckCheck,
  Flame,
  MessageSquare,
  Send,
  Trash2,
  UserCheck,
  UserPlus,
  X,
} from 'lucide-react';
import {
  canUseBrowserNotifications,
  deleteNotification,
  markAllNotificationsRead,
  markNotificationRead,
  requestBrowserNotificationPermission,
} from '../lib/notifications';
import type { NotificationItem } from '../types';

interface NotificationsDrawerProps {
  notifications: NotificationItem[];
  onClose: () => void;
  onNavigate: (item: NotificationItem) => void;
}

function formatTimeAgo(ts?: { seconds: number; nanoseconds: number } | null): string {
  if (!ts?.seconds) return 'Agora';
  const diff = Math.max(0, Math.floor(Date.now() / 1000 - ts.seconds));
  if (diff < 60) return 'Agora';
  if (diff < 3600) return `${Math.floor(diff / 60)}m`;
  if (diff < 86400) return `${Math.floor(diff / 3600)}h`;
  return new Date(ts.seconds * 1000).toLocaleDateString('pt-BR', {
    day: '2-digit',
    month: 'short',
  });
}

function iconForType(type: NotificationItem['type']) {
  switch (type) {
    case 'recommendation':
      return Send;
    case 'friend_request':
      return UserPlus;
    case 'friend_accepted':
      return UserCheck;
    case 'forum_reply':
      return MessageSquare;
    case 'match_found':
    case 'match_join':
      return Flame;
    default:
      return Bell;
  }
}

export const NotificationsDrawer: React.FC<NotificationsDrawerProps> = ({
  notifications,
  onClose,
  onNavigate,
}) => {
  const [pushStatus, setPushStatus] = useState<NotificationPermission | 'unsupported'>(
    canUseBrowserNotifications() ? Notification.permission : 'unsupported'
  );
  const unreadCount = notifications.filter((n) => !n.read).length;

  const handleEnablePush = async () => {
    const result = await requestBrowserNotificationPermission();
    setPushStatus(result);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-black/60 backdrop-blur-xs"
      onClick={onClose}
    >
      <aside
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-md h-full bg-[#13151C] border-l border-white/[0.08] flex flex-col shadow-2xl"
      >
        <div className="px-5 py-4 border-b border-white/[0.08] flex items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <Bell className="w-4 h-4 text-rose-400" />
            <h2 className="text-base font-bold text-white">Notificações</h2>
            {unreadCount > 0 && (
              <span className="text-xs font-medium text-rose-400 tabular-nums">
                ({unreadCount})
              </span>
            )}
          </div>
          <div className="flex items-center gap-1.5">
            {unreadCount > 0 && (
              <button
                type="button"
                onClick={() => markAllNotificationsRead(notifications)}
                className="min-h-[36px] px-2.5 rounded-lg bg-[#1A1D26] hover:bg-[#232734] text-xs font-medium text-zinc-200 inline-flex items-center gap-1"
              >
                <CheckCheck className="w-3.5 h-3.5" />
                <span>Ler tudo</span>
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              aria-label="Fechar notificações"
              className="min-h-[38px] min-w-[38px] rounded-full hover:bg-white/[0.08] text-zinc-400 hover:text-white flex items-center justify-center"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Browser / PWA Push Opt-in */}
        {pushStatus !== 'unsupported' && pushStatus !== 'granted' && (
          <div className="px-5 py-3 bg-[#171A23] border-b border-white/[0.06] flex items-center justify-between gap-3">
            <div className="min-w-0">
              <div className="text-xs font-semibold text-white inline-flex items-center gap-1.5">
                <BellRing className="w-3.5 h-3.5 text-rose-400 shrink-0" />
                <span>Avisos no dispositivo</span>
              </div>
              <p className="text-[11px] text-zinc-400 leading-snug mt-0.5">
                {pushStatus === 'denied'
                  ? 'Bloqueado no navegador. Ative nas configurações do site.'
                  : 'Receba alertas de indicações e Matches em segundo plano.'}
              </p>
            </div>
            {pushStatus === 'default' && (
              <button
                type="button"
                onClick={handleEnablePush}
                className="min-h-[34px] px-3 rounded-lg bg-rose-600 hover:bg-rose-500 text-xs font-medium text-white shrink-0"
              >
                Ativar
              </button>
            )}
          </div>
        )}

        <div className="flex-1 overflow-y-auto divide-y divide-white/[0.05]">
          {notifications.length === 0 ? (
            <div className="p-10 text-center space-y-2">
              <Bell className="w-7 h-7 text-zinc-600 mx-auto" />
              <p className="text-sm font-medium text-zinc-300">
                Tudo tranquilo por aqui
              </p>
              <p className="text-xs text-zinc-500">
                Indicações, convites, respostas no fórum e Matches vão aparecer aqui.
              </p>
            </div>
          ) : (
            notifications.map((n) => {
              const Icon = iconForType(n.type);
              return (
                <div
                  key={n.id}
                  className={`px-5 py-3.5 flex items-start gap-3 transition-colors ${
                    n.read ? 'bg-transparent' : 'bg-rose-500/[0.05]'
                  }`}
                >
                  <div
                    className={`w-9 h-9 rounded-full flex items-center justify-center shrink-0 mt-0.5 ${
                      n.read ? 'bg-[#1A1D26] text-zinc-400' : 'bg-rose-600/20 text-rose-400'
                    }`}
                  >
                    <Icon className="w-4 h-4" />
                  </div>
                  <button
                    type="button"
                    onClick={async () => {
                      if (!n.read) await markNotificationRead(n.id);
                      onNavigate(n);
                    }}
                    className="flex-1 min-w-0 text-left space-y-0.5"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <span
                        className={`text-xs leading-snug ${
                          n.read ? 'text-zinc-200 font-medium' : 'text-white font-semibold'
                        }`}
                      >
                        {n.title}
                      </span>
                      <span className="text-[11px] text-zinc-500 shrink-0 tabular-nums">
                        {formatTimeAgo(n.createdAt)}
                      </span>
                    </div>
                    {n.body && (
                      <p className="text-xs text-zinc-400 line-clamp-2 leading-relaxed">
                        {n.body}
                      </p>
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={() => deleteNotification(n.id)}
                    aria-label="Excluir notificação"
                    className="min-h-[32px] min-w-[32px] rounded-lg hover:bg-white/[0.06] text-zinc-500 hover:text-rose-400 flex items-center justify-center shrink-0"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              );
            })
          )}
        </div>
      </aside>
    </div>
  );
};
