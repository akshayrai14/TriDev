import { useEffect, useRef } from 'react';
import { Navigation } from 'lucide-react';
import { speciesById } from '../data/catalog';
import type { SpeciesId } from '../data/catalog';
import { pathCenter, stations, stationForSpecies } from '../world/math';
import type { WorldSnapshot } from '../world/GardenEngine';

interface Props { snapshot: WorldSnapshot; discovered: SpeciesId[]; waypoint: SpeciesId | null }

export default function MiniMap({ snapshot, discovered, waypoint }: Props) {
  const canvas = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const ctx = canvas.current?.getContext('2d');
    if (!ctx) return;
    const size = 180;
    ctx.setTransform(2, 0, 0, 2, 0, 0);
    ctx.clearRect(0, 0, size, size);
    ctx.fillStyle = '#dce4c8';
    ctx.fillRect(0, 0, size, size);
    const px = (x: number) => 90 + x * 1.62;
    const py = (z: number) => (z + 77) / 154 * size;
    ctx.fillStyle = '#c5d4b3';
    [[20, 18, 31], [160, 42, 41], [151, 151, 26], [22, 158, 27], [69, 72, 18]].forEach(([x, y, r]) => {
      ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill();
    });
    ctx.fillStyle = '#9cbdb2';
    ctx.beginPath(); ctx.ellipse(px(-33), py(-44), 17, 21, -0.25, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = '#f9f4df';
    ctx.lineWidth = 9;
    ctx.lineCap = 'round';
    ctx.beginPath();
    for (let z = -83; z < 84; z += 2) {
      if (z === -83) ctx.moveTo(px(pathCenter(z)), py(z));
      else ctx.lineTo(px(pathCenter(z)), py(z));
    }
    ctx.stroke();
    for (const station of stations) {
      const species = speciesById[station.species];
      ctx.beginPath();
      ctx.arc(px(station.x), py(station.z), species.kind === 'tree' ? 3.4 : 3, 0, Math.PI * 2);
      ctx.fillStyle = discovered.includes(station.species) ? '#496e45' : species.color;
      ctx.fill();
      ctx.strokeStyle = '#f5f1e2'; ctx.lineWidth = 1; ctx.stroke();
    }
    const destination = waypoint ? stationForSpecies(waypoint) : undefined;
    if (destination) {
      ctx.setLineDash([3, 4]);
      ctx.strokeStyle = '#b89a4d'; ctx.lineWidth = 1.5;
      ctx.beginPath(); ctx.moveTo(px(snapshot.x), py(snapshot.z)); ctx.lineTo(px(destination.x), py(destination.z)); ctx.stroke();
      ctx.setLineDash([]);
      ctx.strokeStyle = '#a58843';
      ctx.beginPath(); ctx.arc(px(destination.x), py(destination.z), 6, 0, Math.PI * 2); ctx.stroke();
    }
    ctx.save();
    ctx.translate(px(snapshot.x), py(snapshot.z));
    ctx.fillStyle = 'rgba(65,92,60,.16)';
    ctx.beginPath(); ctx.arc(0, 0, 12, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#f9f7e9';
    ctx.beginPath(); ctx.arc(0, 0, 7, 0, Math.PI * 2); ctx.fill();
    ctx.rotate(-snapshot.heading + Math.PI);
    ctx.fillStyle = '#335b40';
    ctx.beginPath(); ctx.moveTo(0, -5); ctx.lineTo(4, 4); ctx.lineTo(0, 2); ctx.lineTo(-4, 4); ctx.closePath(); ctx.fill();
    ctx.restore();
  }, [snapshot, discovered, waypoint]);

  return (
    <div className="minimap" aria-label="Live map of the garden">
      <div className="minimap-heading"><span>THE GARDEN</span><span>N <Navigation size={10} /></span></div>
      <canvas ref={canvas} width={360} height={360} aria-label="Your position, the trail, and botanical collections" />
      <div className="minimap-caption"><span className="map-dot" /> You are here <span className="map-scale">20 m</span></div>
    </div>
  );
}
