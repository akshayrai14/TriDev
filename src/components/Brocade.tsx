import type { ThreadView } from '../world/threadGame';

export function Portrait() {
  return <svg className="b2-face" role="img" aria-label="B2" viewBox="0 0 64 64">
    <circle cx="32" cy="32" r="31" fill="#103e49" stroke="#7ce9dc" strokeWidth="2" />
    <circle cx="32" cy="32" r="27" fill="#336574" />
    <path fill="#bf884b" d="M20 46Q8 42 11 25C11 11 23 3 36 6Q54 6 52 28Q54 39 43 44L25 48Z" />
    <path fill="#d9976b" d="M26 39L25 46L16 51L32 59L47 49L39 46L38 39Z" />
    <path fill="#ae5f48" d="M26 41L26 48Q34 48 39 41Z" />
    <path fill="#f5b88a" d="M18 24Q21 11 37 13Q45 15 46 27Q51 24 49 32Q48 36 45 36Q42 43 34 46Q31 47 27 44Q18 38 18 24" />
    <path fill="#845336" d="M14 34Q7 9 32 6Q48 3 50 26Q44 29 39 15C31 12 21 20 19 30Z" />
    <path fill="#ffe5ad" d="M38 8Q52 7 51 27C47 22 42 23 38 8" />
    <path fill="#623b2c" d="M20 26Q24 22 30 25L30 26.5Q25 24.5 20 26M35 25Q41 22 45 26Q40 24.5 35 26.5Z" />
    <path fill="#fff8ec" d="M21 30Q26 26 31 30Q26 35 21 30M34 30Q39 26 44 30Q39 35 34 30" />
    <g fill="#23cedb" stroke="#164866" strokeWidth=".75"><circle cx="26" cy="30.5" r="2.5" /><circle cx="39" cy="30.5" r="2.5" /></g>
    <g fill="#122136"><circle cx="26" cy="30" r="1.2" /><circle cx="39" cy="30" r="1.2" /></g>
    <path d="M19.5 28.5L21 29.5Q26 26 31 30M34 30Q39 26 44 29.5L45.5 28.5" fill="none" stroke="#281920" strokeWidth="1.3" />
    <g fill="#fff8e9"><circle cx="25" cy="29.5" r=".75" /><circle cx="38" cy="29.5" r=".75" /></g>
    <circle cx="32.5" cy="24.5" r="1.1" fill="#9b3035" />
    <path d="M32 32L31 35L33 35.5" fill="none" stroke="#b8684f" strokeLinecap="round" />
    <path fill="#973f42" d="M28 38Q33 39 37 37.5Q33 43 28 38" />
    <path fill="#fff8e8" d="M12 52Q15 49 24 48L24 44Q33 50 41 44L41 48Q49 48 53 52Q34 70 12 52" />
    <path fill="#302f3b" d="M16 55Q32 58 49 55Q32 67 16 55" />
    <path d="M16 54Q32 57 49 54M34 47V56" stroke="#b42b57" strokeWidth="1.4" fill="none" />
    <path fill="none" stroke="#eaf1f8" strokeWidth="1.45" d="M47 35C47 38 41 44 47 44S47 38 47 35ZM18 35Q13 44 18 43Q23 44 18 35Z" />
    <g fill="#fffbee"><circle cx="47" cy="35" r="1.5" /><circle cx="47" cy="41" r="1.1" /></g>
    <path fill="#f5cd83" d="M37 7C27 2 12 11 11 24Q7 41 23 46C16 38 22 36 19 29Q18 21 30 17Q37 15 37 7" />
    <path fill="#fff1c6" d="M34 8Q14 10 13 28C16 20 33 16 34 8M13 28Q16 43 21 44Q18 40 17 28" />
    <path fill="none" stroke="#fff6d8" strokeWidth="1.1" d="M37 12Q34 17 25 19M21 30C23 37 16 41 25 45M42 10Q49 16 49 22" />
  </svg>;
}

export function Brocade({ view }: { view: ThreadView }) {
  const found = new Set(view.collected);
  return <div className={'brocade ' + view.mode} role="img" aria-label={found.size + ' of ' + view.total + ' threads woven'}>
    {view.course.map((piece, i) => <span key={piece.id} className={found.has(piece.id) ? piece.sky : view.target?.id === piece.id ? 'next' : ''}>
      <i className={(Math.floor(i / 9) + i % 9) % 2 ? 'flower' : ''} />
    </span>)}
  </div>;
}
