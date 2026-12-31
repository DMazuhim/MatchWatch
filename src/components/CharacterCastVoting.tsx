import React, { useEffect, useMemo, useState } from 'react';
import { Award, ThumbsDown, Trophy, User } from 'lucide-react';
import { subscribeCharacterVotes, toggleCharacterVote } from '../lib/characterVotes';
import { getTmdbImageUrl } from '../lib/tmdbClient';
import type { CharacterVote, CharacterVoteType, PersonCredit } from '../types';

interface CharacterCastVotingProps {
  uid: string;
  itemKey: string;
  scopeKey: string;
  cast: PersonCredit[];
  emptyMessage?: string;
  onOpenPerson?: (personId: number, name: string, profilePath?: string) => void;
}

interface TallyEntry {
  personId: number;
  personName: string;
  characterName: string;
  profilePath?: string;
  count: number;
}

export const CharacterCastVoting: React.FC<CharacterCastVotingProps> = ({
  uid,
  itemKey,
  scopeKey,
  cast,
  emptyMessage = 'Elenco indisponível para este título.',
  onOpenPerson,
}) => {
  const [votes, setVotes] = useState<CharacterVote[]>([]);
  const [busyKey, setBusyKey] = useState<string | null>(null);

  useEffect(() => {
    setVotes([]);
    const unsubscribe = subscribeCharacterVotes(scopeKey, setVotes);
    return unsubscribe;
  }, [scopeKey]);

  const { bestCounts, worstCounts, myBestId, myWorstId, topBest, topWorst } = useMemo(() => {
    const bMap = new Map<number, TallyEntry>();
    const wMap = new Map<number, TallyEntry>();
    let bestMine: number | null = null;
    let worstMine: number | null = null;

    for (const v of votes) {
      if (v.voteType === 'best') {
        if (v.uid === uid) bestMine = v.personId;
        const prev = bMap.get(v.personId);
        bMap.set(v.personId, {
          personId: v.personId,
          personName: v.personName,
          characterName: v.characterName,
          profilePath: v.profilePath,
          count: (prev?.count || 0) + 1,
        });
      } else if (v.voteType === 'worst') {
        if (v.uid === uid) worstMine = v.personId;
        const prev = wMap.get(v.personId);
        wMap.set(v.personId, {
          personId: v.personId,
          personName: v.personName,
          characterName: v.characterName,
          profilePath: v.profilePath,
          count: (prev?.count || 0) + 1,
        });
      }
    }

    const sortDesc = (m: Map<number, TallyEntry>) =>
      Array.from(m.values()).sort((a, b) => b.count - a.count);

    return {
      bestCounts: bMap,
      worstCounts: wMap,
      myBestId: bestMine,
      myWorstId: worstMine,
      topBest: sortDesc(bMap)[0] || null,
      topWorst: sortDesc(wMap)[0] || null,
    };
  }, [votes, uid]);

  const handleVote = async (person: PersonCredit, voteType: CharacterVoteType) => {
    const lockKey = `${voteType}:${person.id}`;
    if (busyKey) return;
    setBusyKey(lockKey);
    try {
      await toggleCharacterVote({
        uid,
        itemKey,
        scopeKey,
        voteType,
        person,
        currentVotedPersonId: voteType === 'best' ? myBestId : myWorstId,
      });
    } finally {
      setBusyKey(null);
    }
  };

  if (cast.length === 0) {
    return <p className="text-xs text-zinc-500 py-4">{emptyMessage}</p>;
  }

  return (
    <div className="space-y-4">
      {/* Community Highlights — clean surface, zero colored borders */}
      {(topBest || topWorst) && (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pb-4 border-b border-white/[0.06]">
          {topBest && (
            <div className="flex items-center gap-3 min-w-0 p-3 rounded-xl bg-[#1A1D26]">
              {getTmdbImageUrl(topBest.profilePath, 'w185') ? (
                <img
                  src={getTmdbImageUrl(topBest.profilePath, 'w185')}
                  alt={topBest.characterName}
                  referrerPolicy="no-referrer"
                  className="w-10 h-10 rounded-full object-cover object-top shrink-0"
                />
              ) : (
                <div className="w-10 h-10 rounded-full bg-zinc-800 flex items-center justify-center text-zinc-300 shrink-0">
                  <Trophy className="w-4 h-4" />
                </div>
              )}
              <div className="min-w-0 flex-1">
                <div className="text-xs font-medium text-zinc-400 flex items-center gap-1">
                  <Award className="w-3.5 h-3.5 text-zinc-200 shrink-0" />
                  <span>Mais votado como melhor</span>
                </div>
                <div className="text-sm font-semibold text-white truncate">
                  {topBest.characterName}
                </div>
                <div className="text-xs text-zinc-400 truncate tabular-nums">
                  {topBest.personName} · {topBest.count}{' '}
                  {topBest.count === 1 ? 'voto' : 'votos'}
                </div>
              </div>
            </div>
          )}

          {topWorst && (
            <div className="flex items-center gap-3 min-w-0 p-3 rounded-xl bg-[#1A1D26]">
              {getTmdbImageUrl(topWorst.profilePath, 'w185') ? (
                <img
                  src={getTmdbImageUrl(topWorst.profilePath, 'w185')}
                  alt={topWorst.characterName}
                  referrerPolicy="no-referrer"
                  className="w-10 h-10 rounded-full object-cover object-top shrink-0"
                />
              ) : (
                <div className="w-10 h-10 rounded-full bg-zinc-800 flex items-center justify-center text-rose-400 shrink-0">
                  <ThumbsDown className="w-4 h-4" />
                </div>
              )}
              <div className="min-w-0 flex-1">
                <div className="text-xs font-medium text-zinc-400 flex items-center gap-1">
                  <ThumbsDown className="w-3.5 h-3.5 text-rose-400 shrink-0" />
                  <span>Mais votado como pior</span>
                </div>
                <div className="text-sm font-semibold text-white truncate">
                  {topWorst.characterName}
                </div>
                <div className="text-xs text-zinc-400 truncate tabular-nums">
                  {topWorst.personName} · {topWorst.count}{' '}
                  {topWorst.count === 1 ? 'voto' : 'votos'}
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      <p className="text-xs text-zinc-400 leading-relaxed">
        Use os botões abaixo de cada foto para votar no <strong className="text-zinc-200 font-medium">Melhor</strong> e no <strong className="text-zinc-200 font-medium">Pior</strong> personagem (você tem 1 voto de cada; toque novamente para desfazer).
      </p>

      {/* Cast Cards with Explicit Voting Labels */}
      <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-3">
        {cast.map((person) => {
          const imgUrl = getTmdbImageUrl(person.profilePath, 'w185');
          const initials = person.name
            .split(' ')
            .slice(0, 2)
            .map((p) => p[0])
            .join('')
            .toUpperCase();
          const bestCount = bestCounts.get(person.id)?.count || 0;
          const worstCount = worstCounts.get(person.id)?.count || 0;
          const isMyBest = myBestId === person.id;
          const isMyWorst = myWorstId === person.id;

          return (
            <div
              key={`${person.id}-${person.isGuest ? 'g' : 'r'}`}
              className="rounded-xl bg-[#1A1D26] overflow-hidden flex flex-col"
            >
              <button
                type="button"
                disabled={!onOpenPerson}
                onClick={() => onOpenPerson?.(person.id, person.name, person.profilePath)}
                className="aspect-[3/4] w-full bg-zinc-900 overflow-hidden relative block text-left disabled:cursor-default group"
              >
                {imgUrl ? (
                  <img
                    src={imgUrl}
                    alt={person.name}
                    loading="lazy"
                    referrerPolicy="no-referrer"
                    className="w-full h-full object-cover object-top group-hover:scale-[1.03] transition-transform duration-300"
                  />
                ) : (
                  <div className="w-full h-full flex flex-col items-center justify-center text-zinc-600 gap-1">
                    <User className="w-7 h-7" />
                    <span className="text-xs font-medium">{initials}</span>
                  </div>
                )}
              </button>

              <div className="p-2 flex-1 flex flex-col justify-between gap-2">
                <button
                  type="button"
                  disabled={!onOpenPerson}
                  onClick={() => onOpenPerson?.(person.id, person.name, person.profilePath)}
                  className="space-y-0.5 min-w-0 text-left disabled:cursor-default hover:opacity-85 transition-opacity"
                >
                  <div className="text-xs font-semibold text-white line-clamp-1">
                    {person.role || person.name}
                  </div>
                  <div className="text-[11px] text-zinc-400 line-clamp-1 hover:text-zinc-200">
                    {person.name}
                  </div>
                  {person.isGuest && (
                    <div className="text-[11px] text-zinc-500">
                      Participação especial
                    </div>
                  )}
                </button>

                {/* Explicit Labeled Vote Buttons */}
                <div className="space-y-1.5 pt-2 border-t border-white/[0.08]">
                  <button
                    type="button"
                    disabled={busyKey !== null}
                    onClick={() => handleVote(person, 'best')}
                    aria-pressed={isMyBest}
                    className={`w-full min-h-[34px] px-2.5 rounded-lg text-[11px] font-medium flex items-center justify-between gap-1.5 border transition-colors ${
                      isMyBest
                        ? 'bg-zinc-100 border-zinc-100 text-zinc-950'
                        : 'bg-[#252A38] border-white/[0.08] text-zinc-100 hover:bg-[#2F3547]'
                    }`}
                  >
                    <span className="inline-flex items-center gap-1.5">
                      <Trophy className="w-3 h-3 shrink-0" />
                      <span>Melhor</span>
                    </span>
                    <span className="tabular-nums opacity-85">{bestCount}</span>
                  </button>

                  <button
                    type="button"
                    disabled={busyKey !== null}
                    onClick={() => handleVote(person, 'worst')}
                    aria-pressed={isMyWorst}
                    className={`w-full min-h-[34px] px-2.5 rounded-lg text-[11px] font-medium flex items-center justify-between gap-1.5 border transition-colors ${
                      isMyWorst
                        ? 'bg-rose-600 border-rose-500 text-white'
                        : 'bg-[#252A38] border-white/[0.08] text-zinc-100 hover:bg-[#2F3547]'
                    }`}
                  >
                    <span className="inline-flex items-center gap-1.5">
                      <ThumbsDown className="w-3 h-3 shrink-0" />
                      <span>Pior</span>
                    </span>
                    <span className="tabular-nums opacity-85">{worstCount}</span>
                  </button>
                </div>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
};
