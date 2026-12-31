import { useEffect, useRef } from 'react';
import { Navigation } from 'lucide-react';
import { ghats } from '../data/ghats';
import type { GhatId } from '../data/ghats';
import { ghatCenter, shoreX, spawnAt } from '../world/ghatMath';
import { RING_ROAD } from '../world/edgeMath';
import { galiPlan } from '../world/galiMath';
import { citySites } from '../world/cityRoute';
import type { GhatSnapshot } from '../world/GhatEngine';
import { sandEdge } from '../world/waterMath';

interface Props { snapshot: GhatSnapshot; visited: readonly GhatId[]; onOpen: () => void }

export default function RiverMap({ snapshot, visited, onOpen }: Props) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const inland = !snapshot.threads && snapshot.x - shoreX(snapshot.z) < -19;
  useEffect(() => {
    const ctx = canvas.current?.getContext('2d');
    if (!ctx) return;
    ctx.setTransform(2, 0, 0, 2, 0, 0);
    ctx.clearRect(0, 0, 184, 159);
    ctx.fillStyle = '#e7ddc7';
    ctx.fillRect(0, 0, 184, 159);
    const origin = shoreX(snapshot.z);
    const sand = snapshot.region === 'sand';
    const afloat = snapshot.region === 'river' || sand || snapshot.x > origin + 28;
    const scaleX = sand ? 0.55 : afloat ? 0.71 : inland ? 1.95 : snapshot.threads ? 0.99 : 1.65;
    const scaleZ = sand ? 0.62 : afloat ? 0.44 : inland && !snapshot.car ? 1.95 : snapshot.car ? 0.8 : 1.22;
    const center = inland ? snapshot.x : origin;
    const px = (x: number) => (inland ? 92 : sand ? 12 : afloat ? 28 : snapshot.threads ? 124 : 100) + (x - center) * scaleX;
    const py = (z: number) => 80 + (z - snapshot.z) * scaleZ;
    ctx.fillStyle = '#9ab4af';
    ctx.beginPath();
    ctx.moveTo(184, 0);
    for (let y = 0; y <= 160; y += 4) {
      const z = snapshot.z + (y - 80) / scaleZ;
      ctx.lineTo(px(shoreX(z) + 13.8), y);
    }
    ctx.lineTo(184, 160);
    ctx.fill();
    if (afloat) {
      ctx.fillStyle = '#d7c59f';
      ctx.beginPath();
      ctx.moveTo(184, 0);
      for (let y = 0; y <= 160; y += 4) ctx.lineTo(px(sandEdge(snapshot.z + (y - 80) / scaleZ)), y);
      ctx.lineTo(184, 160);
      ctx.fill();
    }
    ctx.strokeStyle = '#6b979533';
    ctx.lineWidth = 0.7;
    for (let i = 0; i < 9 && !inland; i++) {
      ctx.beginPath();
      ctx.moveTo(145 + i % 2 * 5, 10 + i * 18);
      ctx.quadraticCurveTo(161, 7 + i * 18, 181, 12 + i * 18);
      ctx.stroke();
    }
    if (!afloat) {
      ctx.strokeStyle = '#fff8e9';
      ctx.lineWidth = 3;
      ctx.beginPath();
      for (const ghat of ghats) {
        if (Math.abs(py(ghatCenter(ghat)) - 80) > 114) continue;
        for (const lane of galiPlan(ghat.index).lanes) {
          ctx.moveTo(px(lane.x1), py(lane.z1));
          ctx.lineTo(px(lane.x2), py(lane.z2));
        }
      }
      ctx.stroke();
      if (inland) {
        for (const bank of [RING_ROAD.medianFrom, RING_ROAD.medianTo]) {
          ctx.strokeStyle = '#928a7e';
          ctx.lineWidth = 7 * scaleX;
          ctx.beginPath();
          for (let y = -4; y <= 164; y += 4) {
            const z = snapshot.z + (y - 80) / scaleZ;
            ctx.lineTo(px(shoreX(z) + bank + (bank === RING_ROAD.medianFrom ? 3.5 : -3.5)), y);
          }
          ctx.stroke();
        }
        ctx.fillStyle = '#844926';
        for (const site of citySites) if (!site.sand) ctx.fillRect(px(site.x) - 2, py(site.z) - 2, 4, 4);
      }
    }
    ctx.strokeStyle = '#f8f0dc';
    ctx.lineWidth = afloat ? 3 : 6;
    ctx.beginPath();
    for (let y = -4; y <= 164; y += 4) {
      const x = px(shoreX(snapshot.z + (y - 80) / scaleZ) - 0.7);
      if (y === -4) ctx.moveTo(x, y); else ctx.lineTo(x, y);
    }
    ctx.stroke();
    for (const ghat of ghats) {
      const { z } = spawnAt(ghat.id);
      const y = py(z);
      if (y < 6 || y > 152) continue;
      const x = px(shoreX(z) - 0.7);
      ctx.fillStyle = visited.includes(ghat.id) ? '#527975' : '#b5976e';
      ctx.beginPath(); ctx.arc(x, y, 3.0, 0, Math.PI * 2); ctx.fill();
      ctx.textAlign = 'right';
      ctx.font = ghat.id === snapshot.location ? '600 8px Segoe UI' : '8px Segoe UI';
      ctx.fillStyle = ghat.id === snapshot.location ? '#634e36' : '#8d7e64';
      const name = ghat.name.replace(' Ghat', '').replace(' (South)', ' S.').replace(' (North)', ' N.');
      if (x < 184) ctx.fillText(afloat ? String(ghat.index + 1).padStart(2, '0') : name.length > 17 ? `${name.slice(0, 15)}...` : name, x - (afloat ? 6 : 10), y + 3);
    }
    ctx.save();
    ctx.translate(afloat ? 89 : 163, 83);
    ctx.rotate(-Math.PI / 2);
    ctx.textAlign = 'center';
    ctx.font = '9px Georgia';
    ctx.fillStyle = '#547c7a';
    if (!inland) ctx.fillText('G A N G A', 0, 0);
    ctx.restore();
    for (const boat of snapshot.riverTraffic) {
      const x = px(boat.x);
      const y = py(boat.z);
      if (x < 3 || x > 181 || y < 3 || y > 156) continue;
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(Math.PI - boat.yaw);
      const [color, w, l]: [string, number, number] = boat.kind === 'galleon' ? ['#1c1a19', 5, 13]
        : boat.kind === 'cruise' ? ['#627170', 4.4, 12] : ['#87775a', 2.2, 4.6];
      ctx.fillStyle = color;
      ctx.fillRect(-w / 2, -l / 2, w, l);
      ctx.restore();
    }
    if (afloat) for (const animal of snapshot.animals) {
      const x = px(animal.x);
      const y = py(animal.z);
      if (x < 4 || x > 178 || y < 5 || y > 153) continue;
      ctx.fillStyle = animal.kind === 'horse' ? '#795540' : '#b38045';
      ctx.beginPath(); ctx.arc(x, y, 4.4, 0, Math.PI * 2); ctx.fill();
      ctx.font = '600 6px Segoe UI';
      ctx.textAlign = 'center';
      ctx.fillStyle = '#fff7dd';
      ctx.fillText(animal.kind === 'horse' ? 'H' : 'C', x, y + 2);
    }
    if (snapshot.returnBoat) {
      const x = px(snapshot.returnBoat.x);
      const y = Math.min(152, Math.max(7, py(snapshot.returnBoat.z)));
      ctx.strokeStyle = '#b17232';
      ctx.lineWidth = 1.8;
      ctx.beginPath(); ctx.arc(x, y, 6.0, 0, Math.PI * 2); ctx.stroke();
      ctx.fillStyle = '#8c602e';
      ctx.font = '600 7px Segoe UI';
      ctx.textAlign = 'right';
      ctx.fillText('BOAT', x - 8, y + 2);
    }
    if (snapshot.threads) {
      for (const piece of snapshot.threads.gate ? [snapshot.threads.gate] : snapshot.threads.course) {
        if (Math.abs(piece.z - snapshot.z) > 80 || visited.includes(piece.id)) continue;
        const x = px(piece.x), y = py(piece.z);
        ctx.fillStyle = piece.sky === 'dawn' ? '#ffb32d' : '#41efe8';
        ctx.strokeStyle = '#05232f';
        ctx.lineWidth = 1.5;
        ctx.beginPath(); ctx.moveTo(x, y - 6); ctx.lineTo(x + 5, y); ctx.lineTo(x, y + 6); ctx.lineTo(x - 5, y); ctx.closePath();
        ctx.fill(); ctx.stroke();
      }
    }
    if (snapshot.directions) {
      ctx.beginPath();
      for (const point of snapshot.directions.path) ctx.lineTo(px(point.x), py(point.z));
      ctx.lineJoin = 'round';
      ctx.strokeStyle = '#3c3935'; ctx.lineWidth = 4.2; ctx.stroke();
      ctx.strokeStyle = '#ffaf3e'; ctx.lineWidth = 2.3; ctx.stroke();
    }
    if (snapshot.destination) {
      ctx.strokeStyle = '#a75326'; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.arc(px(snapshot.destination.x), py(snapshot.destination.z), 5, 0, Math.PI * 2); ctx.stroke();
    }
    ctx.save();
    ctx.translate(px(snapshot.x), py(snapshot.z));
    ctx.fillStyle = '#c1894130';
    ctx.beginPath(); ctx.arc(0, 0, 12, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#fff6df';
    ctx.beginPath(); ctx.arc(0, 0, 6.8, 0, Math.PI * 2); ctx.fill();
    ctx.rotate(-(snapshot.ride?.heading ?? snapshot.mount?.heading ?? snapshot.heading) + Math.PI);
    ctx.fillStyle = '#9b6138';
    ctx.beginPath(); ctx.moveTo(0, -5); ctx.lineTo(4, 4); ctx.lineTo(0, 2); ctx.lineTo(-4, 4); ctx.closePath(); ctx.fill();
    ctx.restore();
  }, [snapshot, visited, inland]);

  return (
    <button className="river-map" onClick={onOpen} aria-label="Open riverfront map">
      <span className="map-heading"><span>{inland ? snapshot.car ? 'RING ROAD' : 'THE OLD CITY' : snapshot.region === 'sand' ? 'THE OPPOSITE BANK' : snapshot.ride ? 'THE RIVER & ITS BOATS' : 'THE RIVERFRONT'}</span><span>N <Navigation size={11} /></span></span>
      <canvas ref={canvas} width={368} height={318} aria-label="Local map: city ghats west, the Ganga, sandbank east; H marks horses, C marks camels, an amber ring marks your parked boat" />
      <span className="map-caption"><span className="position-dot" /> You are here <span>{snapshot.region === 'sand' ? 'H horse / C camel' : 'View all 84'} <span aria-hidden="true">&#8599;</span></span></span>
    </button>
  );
}
