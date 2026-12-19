import type { Document } from '@/lib/types';

const inks = ['#1c5151', '#b25339', '#334963', '#88703c', '#694552', '#476550'];

export function bookTitle(title: string) {
  return title.replace(/^(\d{4})(\d{2})(\d{2}) Letter RR$/i, '$1 年 $2 月 $3 日合伙人信');
}

export function BookCover({ document }: { document: Document }) {
  const hash = [...document.title].reduce((sum, char) => (sum * 31 + char.charCodeAt(0)) >>> 0, 0);
  const motif = (hash >>> 8) % 3;
  return (
    <div
      aria-hidden
      className="book-cover"
      style={{ backgroundColor: inks[(hash >>> 4) % inks.length] }}
    >
      <span className="editorial line-clamp-2">{bookTitle(document.title)}</span>
      <svg viewBox="0 0 80 58" fill="none" stroke="currentColor" strokeWidth=".7">
        {motif === 0 ? (
          <>
            <circle cx="50" cy="15" r="9" fill="currentColor" />
            {Array.from({ length: 10 }, (_, i) => (
              <path
                key={i}
                d={`M0 ${20 + i * 3} Q20 ${12 + i * 2} 40 ${28 + i * 3} T84 ${20 + i * 3}`}
              />
            ))}
          </>
        ) : motif === 1 ? (
          <>
            {Array.from({ length: 12 }, (_, i) => (
              <circle key={i} cx="44" cy="34" r={4 + i * 2.5} />
            ))}
            <path d="M41 0V58M0 29H80" />
          </>
        ) : (
          <>
            {Array.from({ length: 12 }, (_, i) => (
              <path key={i} d={`M${i * 6} 58V${46 - i * 3}L80 5`} />
            ))}
            <circle cx="23" cy="13" r="7" fill="currentColor" />
          </>
        )}
      </svg>
    </div>
  );
}
