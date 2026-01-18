
import { MissionEntity, Player } from '../../types';
import { project3D } from '../renderUtils';

export const drawMissionEntity = (
    ctx: CanvasRenderingContext2D,
    e: MissionEntity,
    frame: number,
    missionProgress?: { current: number, total: number },
    player?: Player
) => {
    ctx.save();
    ctx.translate(e.pos.x, e.pos.y);
    
    // APPLY FADE
    if (e.opacity !== undefined) {
        ctx.globalAlpha = e.opacity;
    }
    
    if (e.kind === 'ZONE') {
        ctx.scale(1, 0.5);
        const pulse = 1 + Math.sin(frame * 0.1) * 0.1;
        ctx.strokeStyle = e.active ? '#00FF00' : '#FFFF00';
        ctx.lineWidth = 3;
        ctx.shadowBlur = e.active ? 20 : 0;
        ctx.shadowColor = e.active ? '#00FF00' : 'transparent';
        ctx.beginPath(); ctx.arc(0, 0, e.radius * pulse, 0, Math.PI * 2); ctx.stroke();
        ctx.fillStyle = e.active ? 'rgba(0, 255, 0, 0.1)' : 'rgba(255, 255, 0, 0.05)';
        ctx.fill();

        if (missionProgress && missionProgress.total > 0) {
            const ratio = Math.min(1, Math.max(0, missionProgress.current / missionProgress.total));
            const ringRadius = e.radius * 1.25;
            ctx.beginPath();
            ctx.arc(0, 0, ringRadius, 0, Math.PI * 2);
            ctx.strokeStyle = 'rgba(0, 255, 0, 0.2)';
            ctx.lineWidth = 4;
            ctx.stroke();

            if (ratio > 0) {
                ctx.beginPath();
                ctx.arc(0, 0, ringRadius, -Math.PI / 2, -Math.PI / 2 + (Math.PI * 2 * ratio));
                ctx.strokeStyle = '#00FF00';
                ctx.lineWidth = 4;
                ctx.shadowBlur = 10;
                ctx.shadowColor = '#00FF00';
                ctx.stroke();
                ctx.shadowBlur = 0;
            }
        }
    } else if (e.kind === 'PAYLOAD') {
        const distToPlayer = player ? Math.sqrt((player.pos.x - e.pos.x)**2 + (player.pos.y - e.pos.y)**2) : 0;
        if (distToPlayer >= 750) {
            const radius = 60;
            const time = frame * 0.02;
            const rings = 3;
            ctx.lineWidth = 2;
            for (let r = 0; r < rings; r++) {
                const ringOffset = (r / rings) * Math.PI;
                const rX = time * (r % 2 === 0 ? 1 : -1) + ringOffset;
                const rY = time * (r % 2 === 0 ? 0.5 : -0.5);
                const rZ = time * 0.2;
                
                ctx.beginPath();
                const segments = 32;
                for(let i=0; i<=segments; i++) {
                    const theta = (i/segments) * Math.PI*2;
                    const lx = Math.cos(theta) * radius; 
                    const ly = Math.sin(theta) * radius; 
                    const p = project3D(lx, ly, 0, rX, rY, rZ); 
                    if(i===0) ctx.moveTo(p.x, p.y); 
                    else ctx.lineTo(p.x, p.y);
                }
                ctx.strokeStyle = 'rgba(255, 215, 0, 0.6)';
                ctx.shadowBlur = 15; ctx.shadowColor = '#FFD700';
                ctx.stroke();
                ctx.shadowBlur = 0;
            }
        }

        const t = frame * 0.01;
        const hubSize = 15; 
        ctx.fillStyle = '#FFD700'; 
        ctx.strokeStyle = '#FFFFFF';
        ctx.lineWidth = 1;
        
        ctx.beginPath(); ctx.arc(0, 0, hubSize, 0, Math.PI*2); ctx.fill(); ctx.stroke();
        
        const ringRad = 35;
        ctx.strokeStyle = '#FFFFFF';
        ctx.lineWidth = 2;
        ctx.beginPath();
        const segments = 24;
        for(let i=0; i<=segments; i++) {
            const theta = (i/segments) * Math.PI*2;
            const p = project3D(Math.cos(theta)*ringRad, Math.sin(theta)*ringRad, 0, Math.sin(t)*0.5, t, 0); 
            if(i===0) ctx.moveTo(p.x, p.y); else ctx.lineTo(p.x, p.y);
        }
        ctx.stroke();
        
        ctx.fillStyle = 'rgba(255, 215, 0, 0.3)';
        ctx.strokeStyle = '#FFD700';
        ctx.lineWidth = 1;
        
        const drawPanel = (offsetX: number) => {
            const w = 25, h = 12;
            const verts = [ {x: offsetX, y: -h, z: 0}, {x: offsetX+w, y: -h, z: 0}, {x: offsetX+w, y: h, z: 0}, {x: offsetX, y: h, z: 0} ];
            const pVerts = verts.map(v => project3D(v.x, v.y, v.z, 0, 0, Math.sin(t*0.5)*0.2));
            ctx.beginPath(); ctx.moveTo(pVerts[0].x, pVerts[0].y); ctx.lineTo(pVerts[1].x, pVerts[1].y); ctx.lineTo(pVerts[2].x, pVerts[2].y); ctx.lineTo(pVerts[3].x, pVerts[3].y); ctx.closePath(); ctx.fill(); ctx.stroke();
            ctx.beginPath(); ctx.moveTo((pVerts[0].x+pVerts[1].x)/2, (pVerts[0].y+pVerts[1].y)/2); ctx.lineTo((pVerts[2].x+pVerts[3].x)/2, (pVerts[2].y+pVerts[3].y)/2); ctx.moveTo((pVerts[0].x+pVerts[3].x)/2, (pVerts[0].y+pVerts[3].y)/2); ctx.lineTo((pVerts[1].x+pVerts[2].x)/2, (pVerts[1].y+pVerts[2].y)/2); ctx.stroke();
        };
        drawPanel(20); drawPanel(-45);

        if (e.destination) {
            const angle = Math.atan2(e.destination.y - e.pos.y, e.destination.x - e.pos.x);
            ctx.rotate(angle);
            ctx.fillStyle = 'rgba(255, 215, 0, 0.5)';
            ctx.beginPath(); ctx.moveTo(50, 0); ctx.lineTo(40, -10); ctx.lineTo(40, 10); ctx.fill();
        }
    } else if (e.kind === 'OBELISK') {
        const t = frame * 0.02;
        // Obelisk Shape Params
        const h = 120; 
        const wBase = 25;
        const wTop = 15;
        const hPyr = 30;
        
        const rotY = t * 0.25; // Slower majestic spin
        
        // --- 1. Circular Base ---
        const rings = [60, 80];
        ctx.lineWidth = 2;
        
        rings.forEach(r => {
            ctx.beginPath();
            const segs = 32;
            for(let i=0; i<=segs; i++) {
                const theta = (i/segs) * Math.PI * 2;
                // Project base rings on ground plane (y=0)
                const p = project3D(Math.cos(theta)*r, 0, Math.sin(theta)*r, 0, rotY, 0, 300);
                if (i===0) ctx.moveTo(p.x, p.y);
                else ctx.lineTo(p.x, p.y);
            }
            ctx.strokeStyle = e.active ? 'rgba(0, 255, 0, 0.5)' : 'rgba(100, 100, 100, 0.3)';
            ctx.shadowBlur = e.active ? 10 : 0; // Reduced blur
            ctx.shadowColor = '#00FF00';
            ctx.stroke();
        });

        // --- 2. Obelisk Body ---
        // Define Geometry
        const vBase = [
            {x: -wBase, y: 0, z: -wBase}, {x: wBase, y: 0, z: -wBase},
            {x: wBase, y: 0, z: wBase}, {x: -wBase, y: 0, z: wBase}
        ];
        // Note: Y is negative up in this 3D projection context
        const vShaftTop = [
            {x: -wTop, y: -h, z: -wTop}, {x: wTop, y: -h, z: -wTop},
            {x: wTop, y: -h, z: wTop}, {x: -wTop, y: -h, z: wTop}
        ];
        const vTip = {x: 0, y: -h - hPyr, z: 0};
        
        // Combine and project
        const allVerts = [...vBase, ...vShaftTop, vTip];
        const pVerts = allVerts.map(v => project3D(v.x, v.y, v.z, 0, rotY, 0, 300));
        
        // Indices
        const idxBase = [0,1,2,3];
        const idxShaftTop = [4,5,6,7];
        const idxTip = 8;
        
        // Faces to draw (Sides and Cap)
        const faces = [
            [0, 1, 5, 4], // Front/Side
            [1, 2, 6, 5],
            [2, 3, 7, 6],
            [3, 0, 4, 7],
            // Pyramid Cap
            [4, 5, 8],
            [5, 6, 8],
            [6, 7, 8],
            [7, 4, 8]
        ];
        
        // Sort by average depth
        const sortedFaces = faces.map(indices => {
            const ps = indices.map(i => pVerts[i]);
            const depth = ps.reduce((acc, p) => acc + p.depth, 0) / indices.length;
            return { indices, depth, ps };
        }).sort((a, b) => a.depth - b.depth);

        ctx.lineWidth = 2;
        ctx.lineJoin = 'round';
        
        if (e.active) {
            ctx.strokeStyle = '#FFFFFF';
            ctx.shadowBlur = 10; // Reduced blur
            ctx.shadowColor = '#00FF00';
            ctx.fillStyle = 'rgba(0, 30, 0, 0.2)'; // Dark transparent green
        } else {
            ctx.strokeStyle = '#555555';
            ctx.shadowBlur = 0;
            ctx.fillStyle = 'rgba(20, 20, 20, 0.9)'; // Dark monolith
        }

        // Draw
        sortedFaces.forEach(f => {
            ctx.beginPath();
            ctx.moveTo(f.ps[0].x, f.ps[0].y);
            for(let i=1; i<f.ps.length; i++) {
                ctx.lineTo(f.ps[i].x, f.ps[i].y);
            }
            ctx.closePath();
            ctx.fill();
            ctx.stroke();
        });
        
        // --- 3. Activation Effects ---
        if (e.active) {
            // Vertical Beam
            const tip = pVerts[8]; // vTip index
            
            // Trapezoid Beam
            const beamGrad = ctx.createLinearGradient(0, tip.y, 0, tip.y - 1000);
            beamGrad.addColorStop(0, 'rgba(0, 255, 0, 0.3)');
            beamGrad.addColorStop(1, 'rgba(0, 255, 0, 0)');
            
            ctx.fillStyle = beamGrad;
            ctx.beginPath();
            ctx.moveTo(tip.x - 5, tip.y);
            ctx.lineTo(tip.x + 5, tip.y);
            ctx.lineTo(tip.x + 40, tip.y - 1000); // Fan out
            ctx.lineTo(tip.x - 40, tip.y - 1000);
            ctx.closePath();
            ctx.fill();
            
            // Core Laser Line
            ctx.strokeStyle = '#FFFFFF';
            ctx.lineWidth = 2;
            ctx.shadowBlur = 15;
            ctx.shadowColor = '#00FF00';
            ctx.beginPath();
            ctx.moveTo(tip.x, tip.y);
            ctx.lineTo(tip.x, tip.y - 1000);
            ctx.stroke();
        }
        
        ctx.shadowBlur = 0;

    } else if (e.kind === 'STATION') {
        ctx.scale(1, 0.5); const pulse = 1 + Math.sin(frame * 0.05) * 0.1;
        ctx.strokeStyle = '#FFFFFF'; ctx.lineWidth = 3; ctx.shadowBlur = 20; ctx.shadowColor = '#FFFFFF';
        ctx.beginPath(); ctx.arc(0,0, e.radius * pulse, 0, Math.PI*2); ctx.stroke();
        ctx.beginPath(); ctx.arc(0,0, e.radius * 0.7, 0, Math.PI*2); ctx.stroke();
        ctx.fillStyle = 'rgba(255, 255, 255, 0.1)'; ctx.fill();
        ctx.scale(1, 2); const grad = ctx.createLinearGradient(0,0,0,-400); 
        grad.addColorStop(0, 'rgba(255, 255, 255, 0.5)'); grad.addColorStop(1, 'rgba(255, 255, 255, 0)');
        ctx.fillStyle = grad; 
        
        // Draw beam with rounded base
        const w = e.radius / 2;
        const h = 400;
        ctx.beginPath();
        ctx.moveTo(-w, -h);
        ctx.lineTo(w, -h);
        ctx.lineTo(w, 0);
        ctx.ellipse(0, 0, w, w * 0.5, 0, 0, Math.PI); // Rounded base matching perspective
        ctx.lineTo(-w, -h);
        ctx.fill();
    }
    
    ctx.globalAlpha = 1.0;
    ctx.restore();
};
