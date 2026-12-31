import React, { useState } from 'react';
import { Download, Smartphone, X } from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';

export const PWAInstallButton: React.FC<{ variant?: 'compact' | 'full' }> = ({
  variant = 'compact',
}) => {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showGuide, setShowGuide] = useState(false);

  if (isInstalled) {
    return null;
  }

  if (isInstallable) {
    return (
      <button
        type="button"
        onClick={install}
        className={
          variant === 'full'
            ? 'w-full min-h-[44px] flex items-center justify-center gap-2 rounded-xl bg-rose-600 hover:bg-rose-500 px-4 py-2.5 text-sm font-medium text-white transition-colors whitespace-nowrap shrink-0'
            : 'min-h-[40px] flex items-center gap-2 rounded-lg border border-zinc-700 bg-zinc-900 hover:bg-zinc-800 px-3 py-1.5 text-xs font-medium text-zinc-100 transition-colors whitespace-nowrap shrink-0'
        }
      >
        <Download className="w-4 h-4 shrink-0" />
        <span>Instalar App</span>
      </button>
    );
  }

  // Fallback for iOS Safari or desktop browsers where beforeinstallprompt is unavailable
  return (
    <>
      <button
        type="button"
        onClick={() => setShowGuide(true)}
        className={
          variant === 'full'
            ? 'w-full min-h-[44px] flex items-center justify-center gap-2 rounded-xl border border-zinc-700 bg-zinc-900 hover:bg-zinc-800 px-4 py-2.5 text-sm font-medium text-zinc-100 transition-colors whitespace-nowrap shrink-0'
            : 'min-h-[40px] flex items-center gap-2 rounded-lg border border-zinc-800 bg-zinc-900/70 hover:bg-zinc-800 px-3 py-1.5 text-xs font-medium text-zinc-300 transition-colors whitespace-nowrap shrink-0'
        }
      >
        <Smartphone className="w-4 h-4 shrink-0" />
        <span>{isIOS ? 'Instalar no iPhone' : 'Instalar no Android / PC'}</span>
      </button>

      {showGuide && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm p-4">
          <div className="w-full max-w-sm rounded-2xl bg-[#13151C] border border-zinc-800 p-6 space-y-4">
            <div className="flex items-center justify-between gap-4">
              <h3 className="text-lg font-semibold text-white">Instalar CineMatch</h3>
              <button
                type="button"
                onClick={() => setShowGuide(false)}
                aria-label="Fechar"
                className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-lg text-zinc-400 hover:text-white hover:bg-zinc-800 transition-colors"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            {isIOS ? (
              <ol className="text-sm text-zinc-300 space-y-2 list-decimal list-inside leading-relaxed">
                <li>Toque no botão <strong>Compartilhar</strong> na barra do Safari.</li>
                <li>Role para baixo e escolha <strong>Adicionar à Tela de Início</strong>.</li>
                <li>Toque em <strong>Adicionar</strong> para usar como aplicativo.</li>
              </ol>
            ) : (
              <ol className="text-sm text-zinc-300 space-y-2 list-decimal list-inside leading-relaxed">
                <li>No Android (Chrome), abra o menu <strong>⋮</strong> do navegador e toque em <strong>Instalar aplicativo</strong>.</li>
                <li>No computador (Chrome ou Edge), clique no ícone de instalação na barra de endereço.</li>
              </ol>
            )}
            <button
              type="button"
              onClick={() => setShowGuide(false)}
              className="w-full min-h-[44px] rounded-xl bg-zinc-800 hover:bg-zinc-700 text-sm font-medium text-white transition-colors"
            >
              Entendi
            </button>
          </div>
        </div>
      )}
    </>
  );
};
