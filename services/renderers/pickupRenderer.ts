
import { Pickup } from '../../types';
import { getDropStyle, project3D } from '../renderUtils';
import { COLORS } from '../../constants';

export const drawPickup = (ctx: CanvasRenderingContext2D, p: Pickup, frame: number, viewBounds: {left: number, right: number, top: number, bottom: number}) => {
    if (p.pos.x < viewBounds.left || p.pos.x > viewBounds.right || p.pos.y < viewBounds.top || p.pos.y > viewBounds.bottom) {
        return;
    }

    if (p.kind === 'SUPPLY_DROP') {
        const style = getDropStyle(p.supplyContent);
        ctx.save(); ctx.translate(p.pos.x, p.pos.y);
        const beamHeight = 400; const beamGrad = ctx.createLinearGradient(0, 0, 0, -beamHeight);
        beamGrad.addColorStop(0, style.rgba + '0.4)'); beamGrad.addColorStop(1, style.rgba + '0)');
        ctx.fillStyle = beamGrad; ctx.fillRect(-20, -beamHeight, 40, beamHeight);
        const hover = Math.sin(frame * 0.05) * 10; ctx.translate(0, hover - 20);
        const content = p.supplyContent || 'LEVEL_UP';
        
        if (content === 'LEVEL_UP') {
            const size = 20; const rot = frame * 0.02; ctx.lineWidth = 2; ctx.strokeStyle = style.hex; ctx.shadowColor = style.hex; ctx.shadowBlur = 10; ctx.fillStyle = 'rgba(0, 20, 30, 0.8)';
            for(let i=0; i<3; i++) { const offset = (Math.PI * 2 / 3) * i; const r = size; const x = Math.cos(rot + offset) * r; const y = Math.sin(rot + offset) * (r * 0.3); ctx.beginPath(); ctx.rect(x - size/2, y - size/2, size, size); ctx.fill(); ctx.stroke(); }
            ctx.fillStyle = '#fff'; ctx.shadowBlur = 20; ctx.beginPath(); ctx.arc(0, 0, 4, 0, Math.PI*2); ctx.fill();
        } else if (content === 'FULL_HEALTH') {
            const drawCross = (x: number, y: number, s: number) => { ctx.fillRect(x - s/3, y - s, s*0.66, s*2); ctx.fillRect(x - s, y - s/3, s*2, s*0.66); };
            ctx.fillStyle = style.hex; ctx.shadowColor = style.hex; ctx.shadowBlur = 10; drawCross(0, 0, 10);
            const orbitSpeed = frame * 0.05; for(let i=0; i<2; i++) { const angle = orbitSpeed + i * Math.PI; const r = 20; drawCross(Math.cos(angle)*r, Math.sin(angle)*r, 6); }
        } else if (content === 'CURRENCY_50') {
            ctx.strokeStyle = style.hex; ctx.fillStyle = 'rgba(20, 20, 0, 0.8)'; ctx.lineWidth = 2; ctx.shadowColor = style.hex; ctx.shadowBlur = 10; ctx.rotate(Math.sin(frame * 0.05) * 0.2);
            const w = 24, h = 30; ctx.beginPath(); ctx.rect(-w/2, -h/2, w, h); ctx.fill(); ctx.stroke();
            ctx.beginPath(); for(let i=0; i<4; i++) { const y = -h/2 + 6 + i*6; ctx.moveTo(-w/2, y); ctx.lineTo(-w/2 - 4, y); ctx.moveTo(w/2, y); ctx.lineTo(w/2 + 4, y); } ctx.stroke();
            ctx.fillStyle = style.hex; ctx.font = '10px monospace'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText("$", 0, 0);
        } else if (content === 'TEMPORAL_BOOST') {
            ctx.strokeStyle = style.hex; ctx.lineWidth = 2; ctx.shadowColor = style.hex; ctx.shadowBlur = 15;
            const drawHex = (r: number) => { ctx.beginPath(); for(let i=0; i<6; i++) { const angle = (i/6) * Math.PI * 2; const x = Math.cos(angle) * r; const y = Math.sin(angle) * r; if(i===0) ctx.moveTo(x, y); else ctx.lineTo(x, y); } ctx.closePath(); ctx.stroke(); };
            ctx.rotate(frame * 0.02); drawHex(15); ctx.rotate(frame * 0.02); drawHex(8);
            ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(0,0, 3, 0, Math.PI*2); ctx.fill();
        } else if (content === 'EXTRA_LIFE') {
            const s = 10; const spin = frame * 0.05; const spinCos = Math.cos(spin); const spinSin = Math.sin(spin);
            const phi = 1.618;
            const verts = [ {x:0, y:1, z:phi}, {x:0, y:1, z:-phi}, {x:0, y:-1, z:phi}, {x:0, y:-1, z:-phi}, {x:1, y:phi, z:0}, {x:1, y:-phi, z:0}, {x:-1, y:phi, z:0}, {x:-1, y:-phi, z:0}, {x:phi, y:0, z:1}, {x:phi, y:0, z:-1}, {x:-phi, y:0, z:1}, {x:-phi, y:0, z:-1} ];
            const faces = [ [0, 10, 2], [0, 2, 8], [0, 8, 4], [0, 4, 6], [0, 6, 10], [3, 9, 5], [3, 5, 7], [3, 7, 11], [3, 11, 1], [3, 1, 9], [2, 10, 7], [2, 7, 5], [2, 5, 8], [8, 5, 9], [8, 9, 4], [4, 9, 1], [4, 1, 6], [6, 1, 11], [6, 11, 10], [10, 11, 7] ];
            const projVerts = verts.map(v => { const rx = v.x * spinCos - v.z * spinSin; const rz = v.x * spinSin + v.z * spinCos; return project3D(rx * s, v.y * s, rz * s, 0, 0, 0, 300); });
            const sortedFaces = faces.map(f => { const v0 = projVerts[f[0]]; const v1 = projVerts[f[1]]; const v2 = projVerts[f[2]]; const depth = (v0.depth + v1.depth + v2.depth) / 3; return { v0, v1, v2, depth }; }).sort((a, b) => b.depth - a.depth);
            
            // Player Core Style: Orange orb, White outlines
            ctx.strokeStyle = '#FFFFFF'; 
            ctx.lineWidth = 1.5; 
            ctx.fillStyle = COLORS.orange; 
            ctx.shadowColor = COLORS.orange;
            ctx.shadowBlur = 5;

            sortedFaces.forEach(f => { ctx.beginPath(); ctx.moveTo(f.v0.x, f.v0.y); ctx.lineTo(f.v1.x, f.v1.y); ctx.lineTo(f.v2.x, f.v2.y); ctx.closePath(); ctx.fill(); ctx.stroke(); });
            ctx.shadowBlur = 0;

            // Text
            ctx.fillStyle = '#FFFFFF'; 
            ctx.font = 'bold 12px monospace'; 
            ctx.textAlign = 'center'; 
            ctx.shadowColor = '#000';
            ctx.shadowBlur = 2;
            ctx.fillText("+1", 0, -18);
            ctx.shadowBlur = 0;
        }
        ctx.restore();
    } else if (p.kind === 'MISSION_ITEM' || p.kind === 'MISSION_ZONE') {
        const isZone = p.kind === 'MISSION_ZONE';
        const pulse = 1 + Math.sin(frame * 0.1) * 0.2;
        ctx.save(); ctx.translate(p.pos.x, p.pos.y);
        
        if (isZone) {
            ctx.scale(1, 0.5); ctx.strokeStyle = '#00FF00'; ctx.lineWidth = 3; 
            ctx.shadowBlur = 20; ctx.shadowColor = '#00FF00';
            ctx.beginPath(); ctx.arc(0,0, p.radius * pulse, 0, Math.PI*2); ctx.stroke();
            ctx.beginPath(); ctx.arc(0,0, p.radius * 0.7, 0, Math.PI*2); ctx.stroke();
            ctx.scale(1, 2);
            const grad = ctx.createLinearGradient(0,0,0,-200);
            grad.addColorStop(0, 'rgba(0, 255, 0, 0.5)'); grad.addColorStop(1, 'rgba(0, 255, 0, 0)');
            ctx.fillStyle = grad; 
            
            // Draw beam with rounded base
            const w = p.radius / 2;
            const h = 200;
            ctx.beginPath();
            ctx.moveTo(-w, -h);
            ctx.lineTo(w, -h);
            ctx.lineTo(w, 0);
            ctx.ellipse(0, 0, w, w * 0.5, 0, 0, Math.PI); // Rounded base matching perspective
            ctx.lineTo(-w, -h);
            ctx.fill();
        } else {
            // --- DATA FRAGMENT 3D VISUAL ---
            const t = frame * 0.05;
            const float = Math.sin(t) * 10;
            ctx.translate(0, float - 20);

            // Rotating Octahedron
            const scale = 12;
            const rotY = t;
            const rotX = Math.sin(t * 0.5) * 0.5;
            const rotZ = Math.cos(t * 0.3) * 0.2;
            
            // Vertices for Octahedron
            const verts = [
                {x:0, y:-1.8, z:0}, // Top Tip
                {x:1, y:0, z:1}, {x:1, y:0, z:-1}, {x:-1, y:0, z:1}, {x:-1, y:0, z:-1}, // Middle Ring
                {x:0, y:1.8, z:0} // Bottom Tip
            ];
            
            // Project
            const projected = verts.map(v => project3D(v.x * scale, v.y * scale, v.z * scale, rotX, rotY, rotZ, 300));
            
            // Edges
            const edges = [
                [0,1], [0,2], [0,3], [0,4], // Top to mid
                [5,1], [5,2], [5,3], [5,4], // Bottom to mid
                [1,2], [2,4], [4,3], [3,1]  // Mid ring
            ];

            ctx.lineWidth = 1.5;
            ctx.strokeStyle = '#00FFFF';
            ctx.fillStyle = 'rgba(0, 255, 255, 0.15)';
            ctx.lineJoin = 'round';
            
            // Draw Edges
            ctx.beginPath();
            edges.forEach(([i, j]) => {
                ctx.moveTo(projected[i].x, projected[i].y);
                ctx.lineTo(projected[j].x, projected[j].y);
            });
            ctx.stroke();
            
            // Inner Fill (Front facing approx)
            ctx.shadowBlur = 20;
            ctx.shadowColor = '#00FFFF';
            ctx.beginPath();
            ctx.moveTo(projected[0].x, projected[0].y);
            ctx.lineTo(projected[1].x, projected[1].y);
            ctx.lineTo(projected[5].x, projected[5].y);
            ctx.lineTo(projected[3].x, projected[3].y);
            ctx.closePath();
            ctx.fill();
            
            // Orbiting Data Bits
            const bitCount = 3;
            for(let i=0; i<bitCount; i++) {
                const angle = t * 2 + (i * (Math.PI * 2 / bitCount));
                const r = scale * 2.2;
                const bx = Math.cos(angle) * r;
                const bz = Math.sin(angle) * r;
                const by = Math.sin(angle * 2) * (scale * 0.5); // Sine wave orbit
                
                const pb = project3D(bx, by, bz, rotX, rotY, rotZ, 300);
                
                // Draw connecting line to core momentarily? No, just bits.
                ctx.fillStyle = '#FFFFFF';
                ctx.beginPath(); 
                ctx.arc(pb.x, pb.y, 2, 0, Math.PI*2); 
                ctx.fill();
            }
            
            ctx.shadowBlur = 0;
            
            // Label
            ctx.fillStyle = '#00FFFF';
            ctx.font = 'bold 10px monospace';
            ctx.textAlign = 'center';
            ctx.fillText("DATA", 0, -40);
        }
        ctx.restore();
    } else {
        // Standard Drops
        if (p.kind === 'HEALTH') {
            const size = 6; ctx.fillStyle = '#00FF00'; ctx.save(); ctx.translate(p.pos.x, p.pos.y); ctx.fillRect(-size/3, -size, size*0.66, size*2); ctx.fillRect(-size, -size/3, size*2, size*0.66); ctx.restore();
        } else if (p.kind === 'CURRENCY') {
            const size = 12; ctx.save(); ctx.translate(p.pos.x, p.pos.y); ctx.rotate(frame * 0.1); ctx.fillStyle = '#FFD700';
            ctx.beginPath(); ctx.moveTo(0, -size); ctx.lineTo(size * 0.7, 0); ctx.lineTo(0, size); ctx.lineTo(-size * 0.7, 0); ctx.closePath(); ctx.fill();
            ctx.fillStyle = '#FFF'; ctx.beginPath(); ctx.arc(0, 0, size * 0.25, 0, Math.PI * 2); ctx.fill(); ctx.restore();
        } else {
            let scale = 1; 
            // Simple visual check for magnetization start
            // Logic handled in system, this is just visual
            ctx.fillStyle = p.color; ctx.beginPath(); ctx.moveTo(p.pos.x, p.pos.y - 4); ctx.lineTo(p.pos.x + 4, p.pos.y); ctx.lineTo(p.pos.x, p.pos.y + 4); ctx.lineTo(p.pos.x - 4, p.pos.y); ctx.fill(); 
        }
    }
};
