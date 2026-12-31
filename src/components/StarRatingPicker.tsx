import React, { useState } from 'react';
import { Star } from 'lucide-react';

interface StarRatingPickerProps {
  /** Rating stored on 0..10 scale in Firestore (1★=2 .. 5★=10). */
  value: number;
  onChange: (ratingOnTenScale: number) => void;
  size?: 'sm' | 'md' | 'lg';
  showLabel?: boolean;
}

const LABELS: Record<number, string> = {
  1: 'Ruim',
  2: 'Regular',
  3: 'Bom',
  4: 'Muito bom',
  5: 'Excelente',
};

export function formatStarScore(ratingOnTenScale: number | undefined): string {
  if (!ratingOnTenScale || ratingOnTenScale <= 0) return '';
  const stars = ratingOnTenScale / 2;
  return Number.isInteger(stars) ? `${stars}/5` : `${stars.toFixed(1)}/5`;
}

export const StarRatingPicker: React.FC<StarRatingPickerProps> = ({
  value,
  onChange,
  size = 'md',
  showLabel = true,
}) => {
  const [hovered, setHovered] = useState<number>(0);

  const currentStars = value > 0 ? Math.round((value / 2) * 2) / 2 : 0;
  const activeStars = hovered > 0 ? hovered : currentStars;

  const iconSize =
    size === 'lg' ? 'w-8 h-8' : size === 'sm' ? 'w-5 h-5' : 'w-6 h-6';
  const btnSize =
    size === 'lg'
      ? 'w-12 h-12'
      : size === 'sm'
      ? 'w-9 h-9'
      : 'w-11 h-11';

  return (
    <div className="flex items-center flex-wrap gap-2">
      <div
        className="inline-flex items-center gap-0.5"
        onMouseLeave={() => setHovered(0)}
        role="group"
        aria-label="Avaliação de 1 a 5 estrelas"
      >
        {[1, 2, 3, 4, 5].map((starNum) => {
          const filled = activeStars >= starNum - 0.25;
          return (
            <button
              key={starNum}
              type="button"
              onMouseEnter={() => setHovered(starNum)}
              onClick={() => onChange(starNum * 2)}
              aria-label={`Dar ${starNum} ${starNum === 1 ? 'estrela' : 'estrelas'}`}
              className={`${btnSize} rounded-xl flex items-center justify-center hover:bg-amber-500/10 active:scale-95 transition-transform focus:outline-none focus-visible:ring-2 focus-visible:ring-amber-400`}
            >
              <Star
                className={`${iconSize} transition-colors ${
                  filled
                    ? 'fill-amber-400 text-amber-400'
                    : 'text-zinc-600 hover:text-amber-300/70'
                }`}
              />
            </button>
          );
        })}
      </div>

      {showLabel && (
        <span className="text-xs font-mono tabular-nums text-zinc-300 min-w-[96px]">
          {activeStars > 0 ? (
            <>
              <strong className="text-amber-400">
                {Number.isInteger(activeStars) ? activeStars : activeStars.toFixed(1)}/5
              </strong>
              {LABELS[Math.round(activeStars)] ? ` · ${LABELS[Math.round(activeStars)]}` : ''}
            </>
          ) : (
            <span className="text-zinc-500">Toque para avaliar</span>
          )}
        </span>
      )}
    </div>
  );
};
