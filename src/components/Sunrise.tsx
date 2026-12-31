function Glints() {
  return <svg className="glints" viewBox="0 0 200 200" preserveAspectRatio="none">
    {[0, 1, 2].map(layer => <g key={layer}>
      {Array.from({ length: 19 }, (_, i) => {
        const depth = (i + layer / 3) / 19;
        return <ellipse key={i} cx={96 + (18 + 56 * depth) * Math.sin(35 * i + layer * 5)}
          cy={depth * 200} rx={2 + 13 * depth} ry={0.36 + depth * 0.46} />;
      })}
    </g>)}
  </svg>;
}

function Gulls() {
  return <svg className="gulls" viewBox="0 0 240 68">
    <path d="M6 23q9-1 14 7 6-8 13-6-9 1-13 9-6-9-14-10 M87 32q6 0 10 5 4-5 11-4-6 1-11 6-4-6-10-7
      M164 10q4 0 7 4 3-4 8-3-4 0-8 5-4-5-7-6 M196 50q9-3 16 5 4-9 15-10-10 4-14 13-8-9-17-8" />
  </svg>;
}

export function Sunrise() {
  return <div className="ghat-dawn" aria-hidden="true">
    <div className="dawn-plate"><Glints /></div>
    <Gulls />
    <svg className="skiff" viewBox="-95 -55 210 85">
      <defs>
        <g id="oarsman">
          <path d="M-87-17Q-58-9 28-11Q63-11 84-20L76-11Q68-3 48 0H-49Q-75-3-87-17" />
          <path d="M-30-10L-23-25Q-26-31-22-34Q-15-37-14-31L-15-26L-9-19L0-20L0-17L-10-14L-17-18L-17-13L-9-9Z" />
          <path fill="none" stroke="currentColor" strokeWidth="1.4" d="M-70-10V-23M-71-20L-53-14M13-11L53-14" />
          <path className="oar" d="M-12-22L22-2L33 2L30 6L20 0L-13-20Z" />
        </g>
      </defs>
      <path d="M-76 1Q-55 4 101 3Q68 4 31 6Q33 7 73 9Q2 10-77 4" fill="#fff7bb" opacity=".36" />
      <use href="#oarsman" transform="scale(1 -.58)" opacity=".48" />
      <use href="#oarsman" />
      <path fill="#cf8d4d" d="M-74-12Q-18-5 70-14Q-5-3-74-12" />
    </svg>
    <div className="sun-dust" />
  </div>;
}

// Each crop includes a narrow apron of water around the hull and its reflection.
// The moorings stay registered to the same 960 x 640 plate at every aspect ratio.
export function Moorings() {
  return <div className="moorings" aria-hidden="true">
    <div className="river-plate">
      <i className="moored red" /><i className="moored blue" />
      <i className="moored yellow" /><i className="moored bow" />
      <Glints />
    </div>
    <Gulls />
  </div>;
}

export function TriDevTitle() {
  return <h1 aria-label="TriDev">
    <svg className="thread-crest" viewBox="0 0 270 46" aria-hidden="true" fill="none" stroke="currentColor">
      <path d="M0 32H84l4-3 4 3h19v-5h6v-5h6m24 0h6v5h6v5h19l4-3 4 3h84M110 37h50m-35 5h20" />
      <path d="M116 18a21 21 0 0 1 38 0M123 32l12-24 12 24-12-8Z" />
      <path d="M135 8v16l-6 4 6-20m-23 14h-9m64 0h-9m-47-6-7-2m55 2 7-2m-51-4-6-4m46 4 6-4" />
    </svg>
    <svg className="game-lettering" viewBox="0 0 640 137" aria-hidden="true">
      <defs>
        <linearGradient id="beaten-gold" x2="0" y2="1">
          <stop stopColor="#cf883e" /><stop offset=".17" stopColor="#fff0b1" />
          <stop offset=".46" stopColor="#fff8db" /><stop offset=".75" stopColor="#e7a04d" /><stop offset="1" stopColor="#ffdf94" />
        </linearGradient>
      </defs>
      <text x="320" y="122" textAnchor="middle" fontFamily="Georgia, 'Times New Roman', serif"
        fontSize="158" letterSpacing="4" textLength="525" lengthAdjust="spacingAndGlyphs"
        fill="url(#beaten-gold)" stroke="#ffe2a1" strokeWidth=".65">TriDev</text>
    </svg>
    <em>A Thread Home</em>
  </h1>;
}
