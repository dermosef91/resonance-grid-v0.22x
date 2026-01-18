
import { Projectile, Player } from '../../types';
import { COLORS } from '../../constants';
import { project3D, hexToRgba, projectSimple, parseColorToRgb } from '../renderUtils';

const getQuadBezierPoint = (t: number, p0: {x:number, y:number}, p1: {x:number, y:number}, p2: {x:number, y:number}) => {
    const invT = 1 - t;
    const invT2 = invT * invT;
    const t2 = t * t;
    return {
        x: invT2 * p0.x + 2 * invT * t * p1.x + t2 * p2.x,
        y: invT2 * p0.y + 2 * invT * t * p1.y + t2 * p2.y
    };
};

export const drawProjectiles = (
    ctx: CanvasRenderingContext2D,
    projectiles: Projectile[],
    player: Player,
    frame: number,
    viewBounds: { left: number, right: number, top: number, bottom: number }
) => {
    const viewLeft = viewBounds.left;
    const viewRight = viewBounds.right;
    const viewTop = viewBounds.top;
    const viewBottom = viewBounds.bottom;

    // --- VOID WAKE TRAIL RENDERING (SPARKLING ELECTRIC PURPLE/PINK) ---
    const wakeNodes = projectiles.filter(p => p.voidWakeData);
    if (wakeNodes.length > 1) {
        wakeNodes.sort((a, b) => (a.voidWakeData!.index - b.voidWakeData!.index));
        
        ctx.save();
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';
        ctx.globalCompositeOperation = 'screen';

        const drawElectricSegment = (pStart: {x:number, y:number}, pEnd: {x:number, y:number}, pControl: {x:number, y:number} | null, alpha: number) => {
            if (alpha <= 0.05) return;
            const coreColor = `rgba(255, 0, 255, ${alpha})`;
            const glowColor = `rgba(208, 0, 255, ${alpha})`;
            
            const dist = Math.sqrt((pEnd.x - pStart.x)**2 + (pEnd.y - pStart.y)**2);
            const steps = Math.max(2, Math.ceil(dist / 10)); 

            ctx.beginPath();
            ctx.moveTo(pStart.x, pStart.y);

            for (let i = 1; i <= steps; i++) {
                const t = i / steps;
                let pt;
                if (pControl) pt = getQuadBezierPoint(t, pStart, pControl, pEnd);
                else pt = { x: pStart.x + (pEnd.x - pStart.x) * t, y: pStart.y + (pEnd.y - pStart.y) * t };

                let jx = pt.x; let jy = pt.y;
                if (i < steps) { 
                     const jitterAmount = 4;
                     jx += (Math.random() - 0.5) * jitterAmount;
                     jy += (Math.random() - 0.5) * jitterAmount;
                }
                ctx.lineTo(jx, jy);
            }

            ctx.shadowBlur = 10 * alpha; ctx.shadowColor = glowColor; ctx.strokeStyle = coreColor; ctx.lineWidth = 1.5 * alpha; ctx.stroke(); ctx.shadowBlur = 0;
        };

        for (let i = 0; i < wakeNodes.length; i++) {
            const pCurr = wakeNodes[i];
            const duration = pCurr.duration;
            const alpha = Math.min(1, duration / 90);
            
            if (pCurr.pos.x < viewLeft - 100 || pCurr.pos.x > viewRight + 100 || 
                pCurr.pos.y < viewTop - 100 || pCurr.pos.y > viewBottom + 100) continue;

            let start: {x:number,y:number}, end: {x:number,y:number}, control: {x:number,y:number}|null = null;

            if (i === 0) {
                if (wakeNodes.length < 2) continue;
                const pNext = wakeNodes[i+1];
                start = pCurr.pos;
                end = { x: (pCurr.pos.x + pNext.pos.x)/2, y: (pCurr.pos.y + pNext.pos.y)/2 };
            } else if (i === wakeNodes.length - 1) {
                const pPrev = wakeNodes[i-1];
                start = { x: (pPrev.pos.x + pCurr.pos.x)/2, y: (pPrev.pos.y + pCurr.pos.y)/2 };
                end = pCurr.pos;
            } else {
                const pPrev = wakeNodes[i-1];
                const pNext = wakeNodes[i+1];
                start = { x: (pPrev.pos.x + pCurr.pos.x)/2, y: (pPrev.pos.y + pCurr.pos.y)/2 };
                end = { x: (pCurr.pos.x + pNext.pos.x)/2, y: (pCurr.pos.y + pNext.pos.y)/2 };
                control = pCurr.pos;
            }
            drawElectricSegment(start, end, control, alpha);
        }
        ctx.restore();
    }

    const nanites = projectiles.filter(p => p.sourceWeaponId === 'nanite_swarm' && !p.markedForDeletion);
    if (nanites.length > 1) {
        ctx.lineWidth = 1; const maxDist = 80; const maxDistSq = maxDist * maxDist;
        for (let i = 0; i < nanites.length; i++) {
            const p1 = nanites[i];
            if (p1.pos.x < viewLeft - maxDist || p1.pos.x > viewRight + maxDist || p1.pos.y < viewTop - maxDist || p1.pos.y > viewBottom + maxDist) continue;
            for (let j = i + 1; j < nanites.length; j++) {
                const p2 = nanites[j];
                const dx = p1.pos.x - p2.pos.x; const dy = p1.pos.y - p2.pos.y;
                if (Math.abs(dx) > maxDist || Math.abs(dy) > maxDist) continue;
                const distSq = dx*dx + dy*dy;
                if (distSq < maxDistSq) {
                    const dist = Math.sqrt(distSq); const alpha = (1 - (dist / maxDist)) * 0.4;
                    ctx.strokeStyle = `rgba(0, 255, 0, ${alpha})`;
                    ctx.beginPath(); ctx.moveTo(p1.pos.x, p1.pos.y); ctx.lineTo(p2.pos.x, p2.pos.y); ctx.stroke();
                }
            }
        }
    }

    // Draw Projectiles
    projectiles.forEach(p => { 
        if (p.voidWakeData) return; 
        if (p.sourceWeaponId === 'abyssal_loop_collapse') return;
        
        if (p.pos.x + p.radius < viewLeft || p.pos.x - p.radius > viewRight || p.pos.y + p.radius < viewTop || p.pos.y - p.radius > viewBottom) return;
        
        if (p.sourceWeaponId === 'drum_echo') {
            ctx.save(); ctx.translate(p.pos.x, p.pos.y); ctx.rotate(frame * 0.05); ctx.strokeStyle = p.color; ctx.lineWidth = 1.5;
            ctx.beginPath(); ctx.ellipse(0, 0, p.radius, p.radius * 0.4, 0, 0, Math.PI * 2); ctx.stroke();
            ctx.beginPath(); ctx.ellipse(0, 0, p.radius, p.radius * 0.4, Math.PI / 3, 0, Math.PI * 2); ctx.stroke();
            ctx.beginPath(); ctx.ellipse(0, 0, p.radius, p.radius * 0.4, (Math.PI / 3) * 2, 0, Math.PI * 2); ctx.stroke();
            ctx.beginPath(); ctx.arc(0, 0, p.radius, 0, Math.PI * 2); ctx.stroke();
            ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(0,0, 2, 0, Math.PI*2); ctx.fill(); ctx.restore();
        } else if (p.sourceWeaponId === 'spirit_lance') {
            if (p.customData?.augment === 'PHASE_DRILL') {
                // PHASE DRILL: Spinning Purple Drill
                ctx.save();
                ctx.translate(p.pos.x, p.pos.y);
                const angle = Math.atan2(p.velocity.y, p.velocity.x);
                ctx.rotate(angle);
                
                const t = frame * 0.8; // Fast spin
                const len = p.radius * 1.75; // Shorter visual length
                const width = p.radius * 1.8;
                
                // 1. Drill Cone (Base Gradient)
                const grad = ctx.createLinearGradient(-len, 0, len, 0);
                grad.addColorStop(0, '#440088');
                grad.addColorStop(0.5, '#8800FF');
                grad.addColorStop(1, '#EEBBFF'); // Tip
                
                ctx.fillStyle = grad;
                ctx.beginPath();
                ctx.moveTo(-len*0.6, -width/2);
                ctx.lineTo(len, 0);
                ctx.lineTo(-len*0.6, width/2);
                ctx.closePath();
                ctx.fill();
                
                // 2. Spiral Threads (The "Drill" part)
                ctx.strokeStyle = 'rgba(255, 255, 255, 0.8)';
                ctx.lineWidth = 2;
                ctx.lineCap = 'round';
                ctx.beginPath();
                
                const threads = 2;
                for(let i=0; i<threads; i++) {
                    const offset = i * Math.PI;
                    let first = true;
                    // Iterate along the length to draw the sine wave
                    for(let x=-len*0.6; x<=len; x+=2) {
                        const n = (x + len*0.6) / (len * 1.6); // Normalized 0 to 1
                        const r = (1 - n) * (width/2); // Tapering radius
                        
                        const phase = (x * 0.15) - t + offset;
                        const y = Math.sin(phase) * r;
                        
                        // Check if "front" facing
                        if (Math.cos(phase) > 0) {
                             if(first) { ctx.moveTo(x, y); first = false; }
                             else ctx.lineTo(x, y);
                        } else {
                            first = true; // Break line for back side
                        }
                    }
                }
                ctx.stroke();
                
                // 3. Engine/Base Glow
                ctx.fillStyle = '#AA00FF';
                ctx.shadowColor = '#AA00FF';
                ctx.shadowBlur = 15;
                ctx.beginPath();
                ctx.ellipse(-len*0.6, 0, width/3, width/2, 0, 0, Math.PI*2);
                ctx.fill();
                ctx.shadowBlur = 0;

                ctx.restore();
            } else {
                // STANDARD SPIRIT LANCE: Simple Energy Bolt
                ctx.save();
                ctx.translate(p.pos.x, p.pos.y);
                ctx.rotate(Math.atan2(p.velocity.y, p.velocity.x));
                
                ctx.fillStyle = p.color;
                ctx.beginPath();
                ctx.arc(0, 0, p.radius, 0, Math.PI * 2);
                ctx.fill();
                
                // Energy Trail
                ctx.strokeStyle = p.color;
                ctx.lineWidth = 2;
                ctx.globalAlpha = 0.5;
                ctx.beginPath();
                ctx.moveTo(0, 0);
                ctx.lineTo(-p.radius * 3, 0);
                ctx.stroke();
                
                ctx.restore();
            }
        } else if (p.sourceWeaponId === 'drum_laser') {
            // Draw Laser Bolt (Slimmer, elongated)
            ctx.save();
            ctx.translate(p.pos.x, p.pos.y);
            ctx.rotate(Math.atan2(p.velocity.y, p.velocity.x));
            
            // Core
            ctx.fillStyle = '#FFFFFF';
            ctx.shadowBlur = 10;
            ctx.shadowColor = '#FFD700'; // Yellow glow
            ctx.beginPath();
            // Elongated shape
            ctx.ellipse(0, 0, 15, 2, 0, 0, Math.PI * 2);
            ctx.fill();
            
            ctx.shadowBlur = 0;
            ctx.restore();
        } else if (p.sourceWeaponId === 'nanite_swarm') {
            // ... (Existing Nanite render logic) ...
            ctx.save(); ctx.translate(p.pos.x, p.pos.y);
            const idNum = p.id.charCodeAt(0) + p.id.charCodeAt(p.id.length-1);
            const glitchTrigger = Math.sin(frame * 0.8 + idNum) > 0.95;
            let scale = p.radius * 0.8; let color = p.color;
            if (glitchTrigger) { scale *= 1.5; color = '#FFFFFF'; ctx.translate((Math.random()-0.5)*4, (Math.random()-0.5)*4); }
            const rotSpeed = 0.1; const rotX = frame * rotSpeed + idNum; const rotY = frame * rotSpeed * 0.7 + idNum;
            const h = scale * 1.5; const r = scale;
            const verts = [ {x: 0, y: -h, z: 0}, {x: r, y: h*0.5, z: r * 0.8}, {x: -r, y: h*0.5, z: r * 0.8}, {x: 0, y: h*0.5, z: -r} ];
            const projected = verts.map(v => project3D(v.x, v.y, v.z, rotX, rotY, 0, 200));
            ctx.strokeStyle = color; ctx.lineWidth = 1; ctx.lineJoin = 'round';
            ctx.beginPath(); ctx.moveTo(projected[0].x, projected[0].y); ctx.lineTo(projected[1].x, projected[1].y); ctx.moveTo(projected[0].x, projected[0].y); ctx.lineTo(projected[2].x, projected[2].y);
            ctx.moveTo(projected[0].x, projected[0].y); ctx.lineTo(projected[3].x, projected[3].y); ctx.moveTo(projected[1].x, projected[1].y); ctx.lineTo(projected[2].x, projected[2].y);
            ctx.lineTo(projected[3].x, projected[3].y); ctx.lineTo(projected[1].x, projected[1].y); ctx.stroke();
            ctx.fillStyle = glitchTrigger ? 'rgba(255, 255, 255, 0.8)' : hexToRgba(color, 0.3); ctx.fill(); ctx.restore();
        } else if (p.beamData) {
            // BEAM RENDERING (Prioritized)
            ctx.save(); 
            ctx.translate(p.pos.x, p.pos.y); 
            ctx.rotate(p.beamData.angle);

            if (p.id.startsWith('utatu_link')) {
                // UTATU ELECTRICAL BEAM
                const len = p.beamData.length;
                ctx.shadowBlur = 8;
                ctx.shadowColor = '#bf00ff';
                ctx.strokeStyle = '#9900FF';
                ctx.lineWidth = 2;
                ctx.beginPath();
                ctx.moveTo(0, 0);
                const segs = Math.max(2, Math.floor(len / 15));
                for(let i=1; i<segs; i++) {
                    const x = (i/segs) * len;
                    const y = (Math.random() - 0.5) * 8; 
                    ctx.lineTo(x, y);
                }
                ctx.lineTo(len, 0);
                ctx.stroke();
                
                // Core
                ctx.strokeStyle = '#FFFFFF';
                ctx.lineWidth = 1;
                ctx.shadowBlur = 0;
                ctx.beginPath(); ctx.moveTo(0,0); ctx.lineTo(len, 0); ctx.stroke();

            } else if (p.id.startsWith('lotus')) {
                // LASER LOTUS BEAM
                ctx.strokeStyle = '#ff0055'; 
                ctx.lineWidth = 2; 
                ctx.shadowBlur = 10; 
                ctx.shadowColor = '#ff0055';
                
                ctx.beginPath(); 
                ctx.moveTo(0, 0); 
                ctx.lineTo(p.beamData.length, 0); 
                ctx.stroke(); 
                
                // Intense core
                ctx.strokeStyle = '#ffffff';
                ctx.lineWidth = 1;
                ctx.shadowBlur = 5;
                ctx.shadowColor = '#ffffff';
                ctx.beginPath(); 
                ctx.moveTo(0, 0); 
                ctx.lineTo(p.beamData.length, 0); 
                ctx.stroke(); 
                ctx.shadowBlur = 0;

            } else {
                // PLAYER BEAM (Generic)
                ctx.fillStyle = p.color; 
                ctx.fillRect(0, -p.beamData.width/2, p.beamData.length, p.beamData.width);
                ctx.fillStyle = '#ffffff'; 
                ctx.fillRect(0, -p.beamData.width/4, p.beamData.length, p.beamData.width/2);
                const endX = p.beamData.length; 
                if (Math.random() > 0.5) { 
                    for(let i=0; i<2; i++) { 
                        const sX = Math.random() * endX; 
                        const sY = (Math.random() - 0.5) * p.beamData.width; 
                        ctx.fillStyle = '#ffffff'; 
                        ctx.fillRect(sX, sY, 2, 2); 
                    } 
                }
            }
            ctx.restore();
        } else if (p.isEnemy) {
            // STANDARD ENEMY PROJECTILE (Tetrahedron)
            ctx.save(); 
            ctx.translate(p.pos.x, p.pos.y);
            
            const rotSpeed = 0.15;
            const idNum = p.id.charCodeAt(0); 
            const rotX = frame * rotSpeed + idNum;
            const rotY = frame * rotSpeed * 0.5 + idNum;
            
            const scale = p.radius; 
            const h = scale * 1.5;
            const r = scale;
            
            const verts = [
                {x: 0, y: -h, z: 0},
                {x: r, y: h*0.5, z: r * 0.8},
                {x: -r, y: h*0.5, z: r * 0.8},
                {x: 0, y: h*0.5, z: -r}
            ];
            
            const projected = verts.map(v => project3D(v.x, v.y, v.z, rotX, rotY, 0, 200));
            
            ctx.strokeStyle = '#FF0000'; 
            ctx.lineWidth = 1.5;
            ctx.lineJoin = 'round';
            
            ctx.beginPath();
            ctx.moveTo(projected[0].x, projected[0].y); ctx.lineTo(projected[1].x, projected[1].y);
            ctx.moveTo(projected[0].x, projected[0].y); ctx.lineTo(projected[2].x, projected[2].y);
            ctx.moveTo(projected[0].x, projected[0].y); ctx.lineTo(projected[3].x, projected[3].y);
            ctx.moveTo(projected[1].x, projected[1].y); ctx.lineTo(projected[2].x, projected[2].y);
            ctx.lineTo(projected[3].x, projected[3].y); ctx.lineTo(projected[1].x, projected[1].y);
            ctx.stroke();
            
            ctx.fillStyle = 'rgba(255, 0, 0, 0.6)';
            ctx.fill();
            
            ctx.restore();
        } else if (p.sourceWeaponId === 'cyber_kora') {
             const isSonicWall = p.customData?.augment === 'SONIC_WALL';
             
             if (isSonicWall) {
                 // SONIC WALL VISUAL
                 ctx.save();
                 ctx.translate(p.pos.x, p.pos.y);
                 const angle = Math.atan2(p.velocity.y, p.velocity.x);
                 ctx.rotate(angle);
                 
                 const size = p.radius * 4.0; // Visual scale (Knockback wall is huge)
                 const vibration = Math.sin(frame * 0.75) * 3; // Faster, stronger vibration

                 // ANIMATED DRIFT: 3 waves moving backwards continuously
                 // Replaces static offsets
                 const waveCount = 3;
                 const maxDist = 25; // How far they drift back before wrapping
                 const driftSpeed = 3.0; // Speed of drift

                 for(let i=0; i<waveCount; i++) {
                     // Offset calc: Time based + Staggered start
                     const t = (frame * driftSpeed + i * (maxDist / waveCount));
                     // Modulo to cycle, negative to drift backward
                     const xOffset = -(t % maxDist);
                     
                     // Alpha fades as it drifts further back
                     const progress = Math.abs(xOffset) / maxDist; // 0 (front) to 1 (back)
                     const alpha = 1 - progress; 
                     const height = size * (1 - progress * 0.2); // Slight taper
                     
                     ctx.beginPath();
                     ctx.strokeStyle = `rgba(0, 255, 255, ${alpha})`;
                     ctx.lineWidth = 2 + (1-alpha)*2;
                     ctx.lineCap = 'round';
                     ctx.shadowBlur = 10 * alpha;
                     ctx.shadowColor = '#00FFFF';
                     
                     // Curved wall: (x, -y) to (x+curve, 0) to (x, y)
                     // Control point adds the forward bulge + vibration
                     ctx.moveTo(-5 + xOffset, -height);
                     ctx.quadraticCurveTo(5 + xOffset + vibration, 0, -5 + xOffset, height);
                     ctx.stroke();
                 }
                 
                 // Core glow (Stationary anchor)
                 ctx.fillStyle = '#FFFFFF';
                 ctx.shadowColor = '#00FFFF';
                 ctx.shadowBlur = 15;
                 ctx.beginPath();
                 // Tall thin core
                 ctx.ellipse(0, 0, 4, size * 0.8, 0, 0, Math.PI*2);
                 ctx.fill();
                 ctx.shadowBlur = 0;

                 ctx.restore();

             } else {
                 // Use dynamic color for Resonant Feedback augment support
                 ctx.strokeStyle = p.color; 
                 ctx.lineWidth = 2; 
                 ctx.beginPath();
                 const jaggedness = 5; 
                 const startX = p.pos.x - (p.velocity.x * 2); 
                 const startY = p.pos.y - (p.velocity.y * 2);
                 ctx.moveTo(startX, startY);
                 const midX = (startX + p.pos.x) / 2 + (Math.random() - 0.5) * jaggedness; 
                 const midY = (startY + p.pos.y) / 2 + (Math.random() - 0.5) * jaggedness;
                 ctx.lineTo(midX, midY); 
                 ctx.lineTo(p.pos.x, p.pos.y); 
                 ctx.stroke();
                 
                 // Core color - use a lighter version or specific color if it's the orange augment
                 // If p.color is #FF4500 (orange), use #FFD700 (gold). Else use #E0FFFF (light cyan)
                 ctx.fillStyle = p.color === '#FF4500' ? '#FFD700' : '#E0FFFF'; 
                 ctx.beginPath(); 
                 ctx.arc(p.pos.x, p.pos.y, 3, 0, Math.PI*2); 
                 ctx.fill();
             }
        } else if (p.sourceWeaponId === 'ancestral_resonance' || p.sourceWeaponId === 'void_aura' || p.sourceWeaponId === 'bass_drop_shockwave' || p.sourceWeaponId === 'bass_mine_explosion' || p.sourceWeaponId === 'boss_death_ring' || p.sourceWeaponId === 'boss_death_core' || p.sourceWeaponId === 'logic_bomb_explosion') {
            // ... existing explosion logic
            const isVoidAura = p.sourceWeaponId === 'void_aura';
            const isBassDrop = p.sourceWeaponId === 'bass_drop_shockwave';
            
            if (isVoidAura || isBassDrop) {
                // Special render for Void Aura and Bass Drop Shockwave
                ctx.save();
                ctx.translate(p.pos.x, p.pos.y);
                // Adjust max duration calc for opacity if durations differ heavily
                // Void Aura: ~15, Bass Drop: ~15. Assuming 15 for max alpha.
                const alpha = Math.min(1, p.duration / 15);
                
                // Color Logic
                const rgb = parseColorToRgb(p.color) || (isBassDrop ? {r:255, g:68, b:0} : {r:153, g:0, b:255});

                // Outer ring
                ctx.beginPath();
                ctx.arc(0, 0, p.radius, 0, Math.PI * 2);
                ctx.lineWidth = 4;
                // Use projectile color (set via augment logic)
                ctx.strokeStyle = `rgba(${rgb.r}, ${rgb.g}, ${rgb.b}, ${alpha})`;
                ctx.shadowColor = p.color;
                ctx.shadowBlur = 20;
                ctx.stroke();
                
                // Inner fill
                ctx.fillStyle = `rgba(${rgb.r}, ${rgb.g}, ${rgb.b}, ${alpha * 0.2})`;
                ctx.fill();
                
                // Inner shockwave line (Lighter)
                ctx.beginPath();
                ctx.arc(0, 0, p.radius * 0.7, 0, Math.PI * 2);
                ctx.lineWidth = 2;
                ctx.strokeStyle = `rgba(${Math.min(255, rgb.r + 60)}, ${Math.min(255, rgb.g + 60)}, ${Math.min(255, rgb.b + 60)}, ${alpha * 0.8})`;
                ctx.stroke();
                
                ctx.restore();
            } else {
                ctx.strokeStyle = p.color; ctx.lineWidth = p.sourceWeaponId === 'bass_mine_explosion' ? 4 : (p.sourceWeaponId?.includes('boss') || p.sourceWeaponId === 'logic_bomb_explosion' ? 8 : 3);
                const segs = (p.sourceWeaponId === 'bass_mine_explosion' || p.sourceWeaponId?.includes('boss') || p.sourceWeaponId === 'logic_bomb_explosion') ? 32 : 8; 
                const numRings = p.sourceWeaponId === 'bass_mine_explosion' ? 1 : 3;
                if (p.sourceWeaponId === 'boss_death_core' || p.sourceWeaponId === 'logic_bomb_explosion') {
                    ctx.fillStyle = '#ffffff'; ctx.globalAlpha = p.duration / (p.sourceWeaponId === 'logic_bomb_explosion' ? 15 : 50); 
                    ctx.beginPath(); ctx.arc(p.pos.x, p.pos.y, p.radius, 0, Math.PI*2); ctx.fill(); ctx.globalAlpha = 1.0;
                } else {
                    for(let ring = 0; ring < numRings; ring++) {
                        const r = p.radius - (ring * (p.sourceWeaponId?.includes('boss') ? 50 : 30)); if (r < 0) continue;
                        ctx.beginPath(); for(let i=0; i<=segs; i++) { const a = (i/segs) * Math.PI * 2; const x = p.pos.x + Math.cos(a) * r, y = p.pos.y + Math.sin(a) * r; if(i===0) ctx.moveTo(x, y); else ctx.lineTo(x, y); } ctx.stroke();
                    }
                }
            }
        } else if (p.boomerangData) {
            ctx.save(); ctx.translate(p.pos.x, p.pos.y); const spin = frame * 0.5; ctx.rotate(spin); ctx.strokeStyle = p.color; ctx.lineWidth = 3;
            ctx.beginPath(); ctx.arc(0, 0, p.radius, 0, Math.PI * 2); ctx.stroke();
            ctx.beginPath(); ctx.moveTo(-p.radius, 0); ctx.lineTo(p.radius, 0); ctx.moveTo(0, -p.radius); ctx.lineTo(0, p.radius); ctx.stroke(); ctx.restore();
        } else if (p.skyFallData) {
            // ... existing skyfall logic
            if (p.skyFallData.isPool) {
                ctx.save(); ctx.translate(p.pos.x, p.pos.y); ctx.fillStyle = p.color; ctx.globalAlpha = 0.4 + Math.sin(frame * 0.2) * 0.1;
                ctx.beginPath(); ctx.arc(0, 0, p.radius, 0, Math.PI * 2); ctx.fill();
                ctx.fillStyle = '#fff'; for(let i=0; i<3; i++) { const nx = (Math.random() - 0.5) * p.radius; const ny = (Math.random() - 0.5) * p.radius; ctx.fillRect(nx, ny, 2, 2); } ctx.globalAlpha = 1.0; ctx.restore();
            } else if (!p.skyFallData.hasHit) {
                ctx.save(); ctx.strokeStyle = p.color; ctx.lineWidth = p.radius; ctx.globalAlpha = 0.8; const tailLen = 100;
                ctx.beginPath(); ctx.moveTo(p.pos.x, p.pos.y); ctx.lineTo(p.pos.x, p.pos.y - tailLen); ctx.stroke();
                ctx.fillStyle = '#fff'; ctx.fillRect(p.pos.x - p.radius/2, p.pos.y, p.radius, 10); ctx.restore();
            }
        } else if (p.type === 'CHAIN' as any) {
            // ... existing chain logic
            ctx.strokeStyle = p.color; ctx.lineWidth = 2; const tailLen = 30; const angle = Math.atan2(p.velocity.y, p.velocity.x);
            const startX = p.pos.x - Math.cos(angle) * tailLen; const startY = p.pos.y - Math.sin(angle) * tailLen;
            ctx.beginPath(); ctx.moveTo(startX, startY); const midX = (startX + p.pos.x) / 2 + (Math.random() - 0.5) * 10; const midY = (startY + p.pos.y) / 2 + (Math.random() - 0.5) * 10;
            ctx.lineTo(midX, midY); ctx.lineTo(p.pos.x, p.pos.y); ctx.stroke();
        } else if (p.mineData?.isMine) {
            // ... existing mine logic
            const size = p.radius; const pulse = 1 + Math.sin(frame * 0.2) * 0.1;
            ctx.save(); ctx.translate(p.pos.x, p.pos.y); ctx.scale(pulse, pulse);
            ctx.fillStyle = '#111'; ctx.strokeStyle = '#444'; ctx.lineWidth = 2; ctx.fillRect(-size, -size, size*2, size*2); ctx.strokeRect(-size, -size, size*2, size*2);
            ctx.fillStyle = '#222'; ctx.beginPath(); ctx.arc(0, 0, size * 0.8, 0, Math.PI * 2); ctx.fill();
            ctx.fillStyle = '#ff6600'; ctx.beginPath(); ctx.arc(0, 0, size * 0.4 * pulse, 0, Math.PI * 2); ctx.fill();
            if (p.mineData.pullRadius > 0) { ctx.strokeStyle = 'rgba(255, 102, 0, 0.2)'; ctx.lineWidth = 1; ctx.beginPath(); ctx.arc(0, 0, p.mineData.pullRadius, 0, Math.PI * 2); ctx.stroke(); }
            ctx.restore();
        } else {
            // Default Fallback
            ctx.fillStyle = p.color; ctx.beginPath(); ctx.arc(p.pos.x, p.pos.y, p.radius, 0, Math.PI * 2); ctx.fill(); 
        }
    });
};
