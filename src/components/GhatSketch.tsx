import type { Ghat } from '../data/ghats';

export default function GhatSketch({ ghat, large = false }: { ghat: Ghat; large?: boolean }) {
  const palace = ['palace', 'fort', 'observatory', 'bridge', 'arcade'].includes(ghat.style);
  return (
    <svg className={`ghat-sketch ${large ? 'large' : ''}`} viewBox="0 0 240 145" aria-hidden="true" style={{ color: ghat.color }}>
      <circle cx="188" cy="39" r="22" fill="currentColor" opacity=".19" />
      <path d="M0 111 Q62 109 122 115 T240 117 V145 H0Z" fill="#799c99" opacity=".21" />
      <path d="M0 134 Q49 129 92 136 M117 129 Q157 124 217 132 M181 139 L235 139" fill="none" stroke="#799c99" strokeWidth="1" opacity=".5" />
      <g fill="currentColor" stroke="currentColor" strokeWidth="1">
        <path d="M15 107 H144 V112 H15Z M24 100 H143 V105 H24Z M33 94 H141 V98 H33Z M40 88 H140 V92 H40Z" opacity=".8" />
        {ghat.style === 'pagoda' ? <>
          <path d="M61 80V49H119V80Z" opacity=".75" />
          <path d="M48 50L90 28L133 50Z M57 31L90 11L122 31Z M72 16L90 1L107 16Z" fill="#795744" />
          <path d="M50 50H131 M59 32H121 M75 17H105" strokeWidth="3" />
          <path d="M75 79V58H85V79 M96 79V58H107V79" fill="#eee2c9" stroke="none" />
        </> : palace ? <>
          <path d="M39 85V38H137V85Z M44 33H132V38H44Z" opacity=".85" />
          {[51, 76, 101, 126].map((x, i) => <g key={x}>
            <path d={`M${x - 6} 80V67Q${x} 57 ${x + 6} 67V80Z M${x - 6} 54V45Q${x} 36 ${x + 6} 45V54Z`} fill="#eee2c9" stroke="none" />
            {i < 3 && <path d={`M${x - 8} 55H${x + 8}V58H${x - 8}Z`} fill="#a28765" stroke="none" />}
          </g>)}
          <path d="M34 39V25Q45 12 57 25V39 M119 39V25Q131 12 142 25V39" opacity=".75" />
          <path d="M45 17V9 M130 17V9" strokeWidth="2" />
        </> : <>
          <path d="M51 88V57H116V88Z" opacity=".82" />
          <path d="M57 56Q61 34 73 20L83 4L93 20Q106 35 111 56Z" opacity=".9" />
          <path d="M67 30H99 M61 43H106 M55 57H112" stroke="#ead7b2" strokeWidth="2" />
          <path d="M74 87V70Q83 58 92 70V87Z" fill="#ede1c8" stroke="none" />
          <path d="M84 8V0" strokeWidth="2" />
          {ghat.style === 'striped' && [43, 51, 59, 99, 108, 117].map(x => <path key={x} d={`M${x} 89V66`} stroke="#b66f56" strokeWidth="3" />)}
        </>}
        <path d="M7 86V62H37V86Z M124 89V62H160V89Z" opacity=".27" />
      </g>
      <g fill="none" stroke="#557c7c" strokeWidth="1.2">
        <path d="M157 116Q179 132 210 116Z" fill="#557c7c" opacity=".8" />
        <path d="M171 115V99H196V115 M166 101Q182 88 201 101Z" />
      </g>
      <path d="M168 60q4-5 8 0q4-5 8 0 M198 72q3-4 6 0q3-4 6 0" fill="none" stroke="#8f8f79" strokeWidth="1" />
    </svg>
  );
}
