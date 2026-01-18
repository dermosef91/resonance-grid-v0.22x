
import { Enemy, EnemyType } from '../../types';
import { COLORS } from '../../constants';
import { projectSimple, project3D } from '../renderUtils';

export const drawLancer = (ctx: CanvasRenderingContext2D, e: Enemy, frame: number) => {
    ctx.save(); 
    ctx.scale(1 + Math.sin(frame * 0.1) * 0.1, 1 + Math.sin(frame * 0.1) * 0.1); 
    ctx.rotate(e.rotation || 0);
    const spin = frame * 0.2; const len = e.radius * 1.5; const wid = e.radius * 0.6;
    const vertices = [ {x: len, y: 0, z: 0}, {x: -len*0.5, y: -wid, z: -wid}, {x: -len*0.5, y: wid, z: -wid}, {x: -len*0.5, y: wid, z: wid}, {x: -len*0.5, y: -wid, z: wid}, {x: -len, y: 0, z: 0} ];
    const edges = [ [0,1], [0,2], [0,3], [0,4], [1,2], [2,3], [3,4], [4,1], [5,1], [5,2], [5,3], [5,4] ];
    
    ctx.strokeStyle = e.color; ctx.lineWidth = 2; ctx.lineJoin = 'round'; ctx.fillStyle = 'rgba(255, 0, 85, 0.2)';
    ctx.beginPath(); 
    edges.forEach(([i, j]) => {
        const v1 = vertices[i];
        const v2 = vertices[j];
        // Custom rotation on X axis
        const rotX = (v: any) => { return {x: v.x, y: v.y * Math.cos(spin) - v.z * Math.sin(spin), z: v.y * Math.sin(spin) + v.z * Math.cos(spin)} };
        const p1 = projectSimple(rotX(v1)); 
        const p2 = projectSimple(rotX(v2)); 
        ctx.moveTo(p1.x, p1.y); ctx.lineTo(p2.x, p2.y);
    }); 
    ctx.stroke(); ctx.fill();
    ctx.fillStyle = '#fff'; ctx.beginPath(); const tail = vertices[5]; ctx.arc(tail.x, 0, 2, 0, Math.PI*2); ctx.fill(); 
    ctx.restore();
};

export const drawDrone = (ctx: CanvasRenderingContext2D, e: Enemy, frame: number) => {
    ctx.save(); 
    ctx.scale(1 + Math.sin(frame * 0.1) * 0.1, 1 + Math.sin(frame * 0.1) * 0.1); 
    ctx.rotate((e.rotation || 0) + Math.PI / 2);
    
    const isElite = e.enemyType === EnemyType.ELITE_DRONE; 
    const spin = frame * (isElite ? 0.1 : 0.05); 
    const tilt = Math.sin(frame * 0.05) * 0.2;
    
    let vertices: {x:number, y:number, z:number}[] = []; 
    let edges: number[][] = [];
    
    if (isElite) {
        const r = e.radius * 0.8; vertices = [ {x:0, y:-r*1.2, z:0}, {x:r, y:0, z:0}, {x:0, y:0, z:r}, {x:-r, y:0, z:0}, {x:0, y:0, z:-r}, {x:0, y:r*1.2, z:0} ];
        edges = [ [0,1],[0,2],[0,3],[0,4], [5,1],[5,2],[5,3],[5,4], [1,2],[2,3],[3,4],[4,1] ];
    } else {
        const r = e.radius; vertices = [ {x:0, y:-r, z:0}, {x:r*0.7, y:r*0.5, z:r*0.7}, {x:-r*0.7, y:r*0.5, z:r*0.7}, {x:0, y:r*0.5, z:-r*0.7} ];
        edges = [ [0,1],[0,2],[0,3], [1,2],[2,3],[3,1] ];
    }
    
    ctx.strokeStyle = e.color; 
    ctx.fillStyle = isElite ? 'rgba(255, 150, 0, 0.2)' : 'rgba(0,0,0,0.5)'; 
    ctx.lineWidth = 2; 
    ctx.lineJoin = 'round';
    
    ctx.beginPath(); 
    edges.forEach(([i, j]) => {
        // Project with custom rotation parameters
        const p1 = project3D(vertices[i].x, vertices[i].y, vertices[i].z, tilt, spin, 0);
        const p2 = project3D(vertices[j].x, vertices[j].y, vertices[j].z, tilt, spin, 0);
        ctx.moveTo(p1.x, p1.y); ctx.lineTo(p2.x, p2.y);
    }); 
    ctx.stroke(); ctx.fill();
    
    ctx.fillStyle = isElite ? '#fff' : '#ffaa00'; 
    ctx.beginPath(); ctx.arc(0, 0, isElite ? 4 : 2, 0, Math.PI*2); ctx.fill(); 
    ctx.restore();
};

export const drawSentinel = (ctx: CanvasRenderingContext2D, e: Enemy, frame: number) => {
    ctx.scale(1 + Math.sin(frame * 0.1) * 0.1, 1 + Math.sin(frame * 0.1) * 0.1); ctx.strokeStyle = COLORS.orange; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(0, -15); ctx.lineTo(12, 5); ctx.lineTo(0, 15); ctx.lineTo(-12, 5); ctx.closePath(); ctx.stroke(); 
    ctx.fillStyle = '#ff0000'; ctx.beginPath(); ctx.arc(0,0, 5, 0, Math.PI*2); ctx.fill();
};

export const drawGhost = (ctx: CanvasRenderingContext2D, e: Enemy, frame: number) => {
    const opacity = e.opacity ?? 1;
    
    if (opacity < 0.5) {
        // Stealth Mode Visuals: Rare sparkles to hint location
        if (Math.random() < 0.2) {
            ctx.save();
            ctx.globalAlpha = 0.4;
            ctx.strokeStyle = '#FFFFFF';
            ctx.lineWidth = 1;
            const r = e.radius * (0.8 + Math.random() * 0.4);
            ctx.beginPath();
            ctx.arc((Math.random()-0.5)*10, (Math.random()-0.5)*10, r, 0, Math.PI*2);
            ctx.stroke();
            ctx.restore();
        }
    }

    ctx.globalAlpha = opacity; 
    ctx.strokeStyle = e.color; 
    ctx.lineWidth = 2; 
    ctx.beginPath();
    for(let i=0; i<8; i++) { 
        const a = (i/8)*Math.PI*2; 
        const r = e.radius * (0.8 + Math.random()*0.4); 
        if(i===0) ctx.moveTo(Math.cos(a)*r, Math.sin(a)*r); 
        else ctx.lineTo(Math.cos(a)*r, Math.sin(a)*r); 
    }
    ctx.closePath(); 
    ctx.stroke(); 
    ctx.globalAlpha = 1;
};

export const drawTank = (ctx: CanvasRenderingContext2D, e: Enemy, frame: number) => {
    ctx.rotate(e.rotation || 0); const traceOctagon = (r: number, rot: number) => { for(let i=0; i<8; i++) { const angle = (i/8) * Math.PI * 2 + rot; const x = Math.cos(angle) * r; const y = Math.sin(angle) * r; if(i===0) ctx.moveTo(x, y); else ctx.lineTo(x, y); } ctx.closePath(); };
    ctx.fillStyle = '#000000'; ctx.beginPath(); traceOctagon(e.radius, Math.PI/8); ctx.fill();
    ctx.strokeStyle = COLORS.orange; ctx.lineWidth = 2; ctx.beginPath(); traceOctagon(e.radius, Math.PI/8); ctx.stroke();
    ctx.lineWidth = 1; ctx.strokeStyle = '#cc5200'; ctx.beginPath(); traceOctagon(e.radius * 0.8, Math.PI/8); ctx.stroke();
    ctx.lineWidth = 1; ctx.strokeStyle = COLORS.orange;
    for(let i=0; i<8; i++) { const angle = (i/8) * Math.PI * 2 + Math.PI/8; ctx.beginPath(); ctx.moveTo(Math.cos(angle) * e.radius * 0.4, Math.sin(angle) * e.radius * 0.4); ctx.lineTo(Math.cos(angle) * e.radius, Math.sin(angle) * e.radius); ctx.stroke(); }
    const turretR = e.radius * 0.45; const spin = frame * 0.01;
    ctx.fillStyle = '#1a0d00'; ctx.beginPath(); traceOctagon(turretR, spin); ctx.fill();
    ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 1.5; ctx.beginPath(); traceOctagon(turretR, spin); ctx.stroke();
    ctx.fillStyle = '#ff3300'; ctx.beginPath(); ctx.rect(-5, -5, 10, 10); ctx.fill();
};

export const drawSwarmer = (ctx: CanvasRenderingContext2D, e: Enemy, frame: number) => {
    ctx.shadowBlur = 0; ctx.strokeStyle = e.color; ctx.fillStyle = '#000000'; ctx.lineWidth = 1;
    for(let i=0; i<8; i++) { const dx = Math.sin(frame * 0.1 + i) * e.radius; const dy = Math.cos(frame * 0.13 + i) * e.radius; ctx.fillRect(dx, dy, 3, 3); ctx.strokeRect(dx, dy, 3, 3); }
};

export const drawNeonCobra = (ctx: CanvasRenderingContext2D, e: Enemy, frame: number) => {
    ctx.rotate(e.rotation || 0); 
    // Use entity color (Magenta) instead of hardcoded green
    ctx.fillStyle = e.color; 
    ctx.strokeStyle = '#fff'; ctx.lineWidth = 1;
    ctx.beginPath(); ctx.moveTo(e.radius, 0); ctx.lineTo(-e.radius * 0.5, -e.radius * 0.7); ctx.lineTo(-e.radius * 0.2, 0); ctx.lineTo(-e.radius * 0.5, e.radius * 0.7); ctx.closePath(); ctx.fill(); ctx.stroke();
    const segments = 6;
    for(let i=1; i<=segments; i++) {
        const lag = i * 4; const yOffset = Math.sin((frame - lag) * 0.2) * 6; const xOffset = -i * (e.radius * 0.8);
        ctx.save(); ctx.translate(xOffset, yOffset); const scale = 1 - (i / (segments + 2)); ctx.scale(scale, scale);
        ctx.strokeStyle = e.color; 
        // Fade opacity
        ctx.fillStyle = e.color.replace(')', `, ${0.8 - (i * 0.1)})`).replace('rgb', 'rgba').replace('#FF00FF', `rgba(255, 0, 255, ${0.8 - (i * 0.1)})`); 
        if (e.color.startsWith('#')) {
             // Simple hex to rgba fallback if needed, but since we set it to hex #FF00FF in gameLogic...
             ctx.fillStyle = `rgba(255, 0, 255, ${0.8 - (i * 0.1)})`;
        }
        
        ctx.lineWidth = 1.5;
        ctx.beginPath(); const s = e.radius * 0.6; ctx.moveTo(s, 0); ctx.lineTo(0, -s); ctx.lineTo(-s, 0); ctx.lineTo(0, s); ctx.closePath(); ctx.fill(); ctx.stroke(); ctx.restore();
    }
};

export const drawInfernoSpinner = (ctx: CanvasRenderingContext2D, e: Enemy, frame: number) => {
    ctx.rotate(frame * 0.3); const bladeCount = 3; ctx.fillStyle = '#ff4400'; ctx.beginPath(); ctx.arc(0, 0, e.radius * 0.4, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#882200'; ctx.strokeStyle = '#ff8800';
    for(let i=0; i<bladeCount; i++) {
        const angle = (i / bladeCount) * Math.PI * 2; ctx.save(); ctx.rotate(angle);
        ctx.beginPath(); ctx.moveTo(0, -e.radius * 0.4); ctx.lineTo(e.radius * 0.5, -e.radius * 1.2); ctx.lineTo(-e.radius * 0.5, -e.radius * 1.2); ctx.closePath(); ctx.fill(); ctx.stroke();
        ctx.fillStyle = 'rgba(255, 100, 0, 0.5)'; ctx.beginPath(); ctx.arc(0, -e.radius, e.radius * 0.3, 0, Math.PI*2); ctx.fill(); ctx.restore();
    }
};

export const drawBinarySentinel = (ctx: CanvasRenderingContext2D, e: Enemy, frame: number) => {
    let separation = e.radius; let angle = frame * 0.05; let nodeRadius = e.radius * 0.6; 
    if (e.binaryData) { angle = e.binaryData.angle; separation = e.binaryData.separation / 2; nodeRadius = e.binaryData.nodeRadius; }
    const cos = Math.cos(angle); const sin = Math.sin(angle);
    for(let dir of [-1, 1]) { const x = dir * separation * cos; const y = dir * separation * sin; ctx.save(); ctx.translate(x, y); ctx.fillStyle = '#222'; ctx.strokeStyle = '#fff'; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(0, 0, nodeRadius, 0, Math.PI * 2); ctx.fill(); ctx.stroke(); ctx.fillStyle = '#ff0000'; ctx.beginPath(); ctx.arc(0, 0, 4, 0, Math.PI * 2); ctx.fill(); ctx.restore(); }
    ctx.strokeStyle = '#00ffff'; ctx.lineWidth = 4 + Math.sin(frame * 0.5) * 2; ctx.shadowBlur = 15; ctx.shadowColor = '#00ffff'; ctx.beginPath();
    const startX = -separation * cos; const startY = -separation * sin; const endX = separation * cos; const endY = separation * sin; ctx.moveTo(startX, startY);
    const steps = 10; const stepX = (endX - startX) / steps; const stepY = (endY - startY) / steps;
    for (let i = 1; i < steps; i++) { const jitter = (Math.random() - 0.5) * 10; ctx.lineTo(startX + stepX * i + jitter, startY + stepY * i + jitter); }
    ctx.lineTo(endX, endY); ctx.stroke(); ctx.shadowBlur = 0;
};

export const drawLaserLotus = (ctx: CanvasRenderingContext2D, e: Enemy, frame: number) => {
    ctx.rotate(e.rotation || 0); ctx.fillStyle = '#ff0055'; ctx.strokeStyle = '#fff'; ctx.lineWidth = 2; ctx.beginPath();
    for(let i=0; i<6; i++) { const a = i * Math.PI / 3; const r = e.radius * 0.4; if(i===0) ctx.moveTo(Math.cos(a)*r, Math.sin(a)*r); else ctx.lineTo(Math.cos(a)*r, Math.sin(a)*r); } ctx.closePath(); ctx.fill(); ctx.stroke();
    const petals = 6; ctx.strokeStyle = '#ff0055'; ctx.lineWidth = 1.5;
    for(let i=0; i<petals; i++) {
        const angle = (i/petals) * Math.PI * 2; const pulse = Math.sin(frame * 0.1 + i) * 2; ctx.save(); ctx.rotate(angle); ctx.beginPath();
        const inner = e.radius * 0.5 + pulse; const outer = e.radius * 1.2; const width = e.radius * 0.3;
        ctx.moveTo(inner, 0); ctx.lineTo((inner + outer)/2, width); ctx.lineTo(outer, 0); ctx.lineTo((inner + outer)/2, -width); ctx.closePath();
        ctx.fillStyle = 'rgba(255, 0, 85, 0.15)'; ctx.fill(); ctx.stroke();
        ctx.beginPath(); ctx.moveTo(e.radius * 0.4, 0); ctx.lineTo(inner, 0); ctx.strokeStyle = 'rgba(255, 255, 255, 0.3)'; ctx.lineWidth = 1; ctx.stroke(); ctx.restore();
    }
};

export const drawOrbitalSniper = (ctx: CanvasRenderingContext2D, e: Enemy, frame: number) => {
    ctx.rotate(e.rotation || 0);
    if (e.state === 'AIMING') { ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(2000, 0); const opacity = 0.4 + Math.random() * 0.4; ctx.strokeStyle = `rgba(255, 0, 0, ${opacity})`; ctx.lineWidth = 1; ctx.stroke(); }
    ctx.strokeStyle = '#00ff00'; ctx.lineWidth = 2; ctx.fillStyle = '#000'; ctx.beginPath(); ctx.arc(0,0, e.radius, 0, Math.PI*2); ctx.fill(); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(0, -e.radius-5); ctx.lineTo(0, e.radius+5); ctx.stroke(); ctx.beginPath(); ctx.moveTo(-e.radius-5, 0); ctx.lineTo(e.radius+5, 0); ctx.stroke();
    ctx.fillStyle = e.state === 'AIMING' ? '#ff0000' : '#00ff00'; ctx.beginPath(); ctx.arc(5, 0, 4, 0, Math.PI*2); ctx.fill();
};

export const drawUtatu = (ctx: CanvasRenderingContext2D, e: Enemy, frame: number) => {
    ctx.save();
    const scale = e.radius;
    // Slow Rotation around itself
    const rotX = frame * 0.02;
    const rotY = frame * 0.03;
    
    // Tetrahedron Vertices
    // (1,1,1), (1,-1,-1), (-1,1,-1), (-1,-1,1)
    const verts = [
        {x: 1, y: 1, z: 1},
        {x: 1, y: -1, z: -1},
        {x: -1, y: 1, z: -1},
        {x: -1, y: -1, z: 1}
    ];
    
    const projected = verts.map(v => project3D(v.x * scale * 0.7, v.y * scale * 0.7, v.z * scale * 0.7, rotX, rotY, 0, 300));
    
    const edges = [[0,1], [0,2], [0,3], [1,2], [2,3], [3,1]];
    
    // Draw wireframe with purple outline
    ctx.strokeStyle = '#9900FF';
    ctx.lineWidth = 2;
    ctx.lineJoin = 'round';
    ctx.shadowColor = '#9900FF';
    ctx.shadowBlur = 10;
    
    // Fill faces semi-transparently
    ctx.fillStyle = 'rgba(20, 0, 40, 0.8)';
    
    // Draw faces
    const faces = [[0,1,2], [0,2,3], [0,3,1], [1,3,2]];
    
    // Z-Sort faces
    const sortedFaces = faces.map(indices => {
        const v0 = projected[indices[0]];
        const v1 = projected[indices[1]];
        const v2 = projected[indices[2]];
        const depth = (v0.depth + v1.depth + v2.depth) / 3;
        return { indices, depth, v0, v1, v2 };
    }).sort((a, b) => a.depth - b.depth); // Draw furthest first
    
    sortedFaces.forEach(face => {
        ctx.beginPath();
        ctx.moveTo(face.v0.x, face.v0.y);
        ctx.lineTo(face.v1.x, face.v1.y);
        ctx.lineTo(face.v2.x, face.v2.y);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
    });
    
    ctx.shadowBlur = 0;
    
    // If attacking (linked), glow brighter
    if (e.state === 'ATTACK') {
        ctx.fillStyle = '#FFFFFF';
        ctx.beginPath();
        ctx.arc(0, 0, 4, 0, Math.PI*2);
        ctx.fill();
    }
    
    ctx.restore();
};

export const drawDataCorruptor = (ctx: CanvasRenderingContext2D, e: Enemy, frame: number) => {
    ctx.save();
    
    // Chaotic Rotation
    const rx = frame * 0.05;
    const ry = frame * 0.07;
    const rz = frame * 0.03;
    
    const scale = e.radius * 0.8;
    
    // Cube Vertices
    const verts = [
        {x: 1, y: 1, z: 1}, {x: 1, y: 1, z: -1}, {x: 1, y: -1, z: 1}, {x: 1, y: -1, z: -1},
        {x: -1, y: 1, z: 1}, {x: -1, y: 1, z: -1}, {x: -1, y: -1, z: 1}, {x: -1, y: -1, z: -1}
    ];
    
    // Project
    const projected = verts.map(v => project3D(v.x * scale, v.y * scale, v.z * scale, rx, ry, rz, 300));
    
    // Edges
    const edges = [
        [0,1], [0,2], [0,4], 
        [1,3], [1,5], 
        [2,3], [2,6], 
        [3,7], 
        [4,5], [4,6], 
        [5,7], 
        [6,7]
    ];
    
    ctx.strokeStyle = '#00FF00'; // Glitch Green
    ctx.lineWidth = 2;
    ctx.lineJoin = 'round';
    ctx.shadowColor = '#00FF00';
    ctx.shadowBlur = 5;
    
    ctx.beginPath();
    edges.forEach(([i, j]) => {
        ctx.moveTo(projected[i].x, projected[i].y);
        ctx.lineTo(projected[j].x, projected[j].y);
    });
    ctx.stroke();
    
    // Inner Cube (Dark)
    ctx.fillStyle = 'rgba(0, 20, 0, 0.8)';
    // Simple hull approximation for fill (using first 4 projected points)
    ctx.beginPath();
    ctx.moveTo(projected[0].x, projected[0].y);
    ctx.lineTo(projected[2].x, projected[2].y);
    ctx.lineTo(projected[6].x, projected[6].y);
    ctx.lineTo(projected[4].x, projected[4].y);
    ctx.fill();
    
    ctx.shadowBlur = 0;
    ctx.restore();
};

export const drawDefault = (ctx: CanvasRenderingContext2D, e: Enemy, frame: number) => {
    ctx.strokeStyle = e.color || '#fff'; ctx.lineWidth = 2; 
    ctx.scale(1 + Math.sin(frame * 0.1) * 0.1, 1 + Math.sin(frame * 0.1) * 0.1); 
    ctx.beginPath(); ctx.arc(0, 0, e.radius, 0, Math.PI * 2); ctx.stroke(); 
};
