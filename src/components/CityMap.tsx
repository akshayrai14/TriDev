import { useMemo } from 'react';
import { ArrowUpRight, Navigation, X } from 'lucide-react';
import { ghats, type GhatId } from '../data/ghats';
import { citySites, cityStreets, ghatPin, type Destination, type Point } from '../world/cityRoute';
import { RING_ROAD } from '../world/edgeMath';
import type { GhatSnapshot } from '../world/GhatEngine';
import { GHAT_LENGTH, RIVER_EDGE, ROUTE_LENGTH, sandEdge, shoreX } from '../world/ghatMath';
import { BRIDGE } from '../world/navik';

const x = (value: number) => 144 + value * 0.92;
const y = (value: number) => 602 + value * 584 / ROUTE_LENGTH;
const xy = (p: Point) => `${x(p.x).toFixed(1)},${y(p.z).toFixed(1)}`;
const pins = ghats.map(ghat => ghatPin(ghat.id));
const labels = new Set(['assi', 'chet-singh', 'kedar', 'darbhanga', 'dashashwamedh', 'manikarnika',
  'panchganga', 'trilochan', 'naya', 'hanuman-garhi', 'sakka', 'raj']);
const banks = Array.from({ length: ghats.length + 1 }, (_, i) => -i * GHAT_LENGTH);
const contour = (at: (z: number) => number) => banks.map(z => xy({ x: at(z), z })).join(' ');
const road = contour(z => shoreX(z) + RING_ROAD.medianFrom);
const water = contour(z => shoreX(z) + RIVER_EDGE);
const beach = contour(sandEdge);

interface Props {
  snapshot: GhatSnapshot;
  visited: readonly GhatId[];
  onSelect: (destination: Destination | null) => void;
  onFollow: () => void;
}

export default function CityMap({ snapshot, visited, onSelect, onFollow }: Props) {
  const streets = useMemo(() => cityStreets().segments.map(([a, b]) => `M${xy(a)}L${xy(b)}`).join(''), []);
  const { destination, directions } = snapshot;
  const route = directions?.path.map(xy).join(' ');
  return <section className="city-chart" aria-label="Free Roam city map">
    <div className="chart-key"><span><i />You</span><span><i />Route</span><span><i />Visited</span><span>N <Navigation size={12} /></span></div>
    <svg viewBox="0 0 412 620" role="img" aria-label="Banaras. North is up, Ring Road on the west, Ganga and the camps to the east. Search places to route by keyboard.">
      <defs>
        <linearGradient id="ganga" x2="1" y2="0"><stop stopColor="#1f5962" /><stop offset=".68" stopColor="#103a4c" /><stop offset="1" stopColor="#29616c" /></linearGradient>
        <pattern id="sand" width="12" height="16" patternUnits="userSpaceOnUse">
          <rect width="12" height="16" fill="#594e3f" /><path d="M2 1h2m4 9h2" stroke="#c9a775" opacity=".17" />
        </pattern>
      </defs>
      <rect width="412" height="620" fill="#152628" />
      <path d={`M${water} L410,18 410,602 Z`} fill="url(#ganga)" />
      <path d={`M${beach} L412,18 412,602 Z`} fill="url(#sand)" stroke="#ac9c76" />
      <path d={`M${road}`} stroke="#937151" strokeWidth="8" fill="none" />
      <path d={`M${road}`} stroke="#eed3a1" strokeDasharray="3 3" fill="none" />
      <path d={streets} stroke="#67807b" strokeWidth=".7" fill="none" />
      <path d={`M${water}`} fill="none" stroke="#ccb98c" strokeWidth="2" />
      <path d={`M${x(-16)} ${y(BRIDGE.z)}H412`} stroke="#beaa88" strokeWidth="3" strokeDasharray="7 2" />
      <text className="chart-caption" transform="translate(22 424) rotate(-90)">RING ROAD</text>
      <text className="chart-caption" transform="translate(276 370) rotate(-90)">GANGA</text>
      <text className="chart-caption" transform="translate(392 370) rotate(-90)">SANDBANK</text>
      {pins.map((pin, i) => {
        const id = ghats[i].id;
        const label = labels.has(id);
        return <g key={id} className="chart-pin" transform={`translate(${xy(pin)})`} onClick={() => onSelect(pin)}>
          <title>{pin.name}</title>
          <rect x="-11" y="-3.45" width="24" height="6.9" fill="transparent" />
          <circle r={label ? 3.4 : 2} fill={visited.includes(id) ? '#64ebcb' : '#eadfbc'} />
          {label && <text x="23" y="4">{pin.name.replace(' Ghat', '')}</text>}
        </g>;
      })}
      {citySites.map((site, i) => <g key={site.name} className="chart-pin" transform={`translate(${xy(site)})`} onClick={() => onSelect(site)}>
        <title>{site.name}</title>
        {site.sand ? <>
          <rect x="-12" y="-14" width="54" height="28" fill="transparent" />
          <path d="M-6 4 0 -6 6 4Z" fill="#f3c77a" /><text x="11" y="4">{i - 1}</text>
        </> : <>
          <path d={`M0 0l17 ${i ? 15 : -15}`} stroke="#f4c879" />
          <circle r="3" fill="#ffa454" /><text x="20" y={i ? 20 : -12}>{i ? 'Mandir' : 'Brass Lantern'}</text>
        </>}
      </g>)}
      <g pointerEvents="none">
        {route && <polyline points={route} stroke="#051d27" strokeWidth="6" strokeLinejoin="round" fill="none" />}
        {route && <polyline points={route} stroke="#ffb350" strokeWidth="3" strokeLinejoin="round" fill="none" />}
        {destination && <circle cx={x(destination.x)} cy={y(destination.z)} r="8" stroke="#ffb350" strokeWidth="3" fill="none" />}
        <g transform={`translate(${xy(snapshot)})`}>
          <circle r="10" fill="#061d29" stroke="#fff" strokeWidth="1.5" />
          <path d="M0 -7 5 5 0 3 -5 5Z" fill="white" transform={`rotate(${180 - snapshot.heading * 180 / Math.PI})`} />
        </g>
      </g>
    </svg>
    {destination && directions ? <div className="chart-trip">
      <button onClick={onFollow}><span>{destination.name}<small>{directions.arrived ? 'You are here' : `${directions.distance} m · Follow route`}</small></span><ArrowUpRight size={18} /></button>
      <button aria-label="Clear destination" onClick={() => onSelect(null)}><X size={16} /></button>
    </div> : <div className="chart-hint">84 ghats · 14 camps · Temple &amp; bazaar</div>}
  </section>;
}
