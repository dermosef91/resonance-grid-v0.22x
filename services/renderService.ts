
import { Enemy, Player, Projectile, Pickup, TextParticle, EntityType, VisualParticle, MissionEntity, MissionType, ColorPalette, Vector2, Shockwave, EnemyType } from '../types';
import { COLORS, ZOOM_LEVEL } from '../constants';
import { EnemyRenderRegistry } from './renderers';
import { project3D, hexToRgba, parseColorToRgb } from './renderUtils';
import { drawBackground, drawLandscape, LightSource, DistortionSource } from './renderers/backgroundRenderer';
import { drawPlayer } from './renderers/playerRenderer';
import { drawPickup } from './renderers/pickupRenderer';
import { drawMissionEntity } from './renderers/MissionRenderer';
import { drawAbyssalLoop } from './renderers/EffectRenderer';
import { drawProjectiles } from './renderers/ProjectileRenderer';

export const drawEnemy = (ctx: CanvasRenderingContext2D, e: Enemy, frame: number) => {
    ctx.save();
    ctx.translate(e.pos.x, e.pos.y);

    if (e.isBoss) {
        const pulse = 1 + Math.sin(frame * 0.1) * 0.05; 
        ctx.scale(pulse, pulse);
    }
    
    // STRATEGY PATTERN IMPLEMENTATION
    const renderer = EnemyRenderRegistry[e.enemyType] || EnemyRenderRegistry['DEFAULT'];
    renderer(ctx, e, frame);

    if (e.stunTimer > 0) { 
        ctx.fillStyle = '#00FFFF'; ctx.font = '10px monospace'; ctx.fillText('⚡', -3, -e.radius - 5); 
    }

    if (e.isMissionTarget) {
        // Draw crosshair reticle
        const size = e.radius * 1.5;
        const pulse = Math.sin(frame * 0.15) * 0.2 + 1;
        ctx.strokeStyle = '#FF0000';
        ctx.lineWidth = 2;
        ctx.beginPath();
        // Corners
        const s = size * pulse;
        const len = s * 0.4;
        ctx.moveTo(-s, -s + len); ctx.lineTo(-s, -s); ctx.lineTo(-s + len, -s);
        ctx.moveTo(s, -s + len); ctx.lineTo(s, -s); ctx.lineTo(s - len, -s);
        ctx.moveTo(-s, s - len); ctx.lineTo(-s, s); ctx.lineTo(-s + len, s);
        ctx.moveTo(s, s - len); ctx.lineTo(s, s); ctx.lineTo(s - len, s);
        ctx.stroke();
    }

    ctx.restore();
};

export const renderGame = (
    ctx: CanvasRenderingContext2D,
    canvasWidth: number,
    canvasHeight: number,
    camera: { x: number, y: number },
    player: Player,
    enemies: Enemy[],
    projectiles: Projectile[],
    pickups: Pickup[],
    particles: (TextParticle | VisualParticle)[],
    frame: number,
    screenShake: number,
    targets?: { pos: {x:number, y:number}, color: string }[],
    missionEntities: MissionEntity[] = [],
    wallX?: number,
    missionProgress?: { current: number, total: number },
    activeMissionType?: MissionType,
    glitchIntensity: number = 0, 
    palette: ColorPalette = { 
        background: '#050505', 
        grid: '#ff6600', 
        nebulaPrimary: '#40003c', 
        nebulaSecondary: '#3c1400',
        landscape: {
            noiseScaleX: 0.002,
            noiseScaleY: 0.002,
            amplitude: 80,
            sharpness: 2.5,
            digitalFactor: 0
        }
    },
    tutorialTargetPickup?: Pickup | null,
    shockwaves: Shockwave[] = []
) => {
    // 1. Background Layer
    drawBackground(ctx, canvasWidth, canvasHeight, camera, frame, palette);

    // Apply Camera & Shake & Zoom
    const camX = camera.x;
    const camY = camera.y;
    const shakeX = screenShake > 0 ? (Math.random() - 0.5) * screenShake : 0;
    const shakeY = screenShake > 0 ? (Math.random() - 0.5) * screenShake : 0;

    const margin = 150;
    const scaledCanvasWidth = canvasWidth / ZOOM_LEVEL;
    const scaledCanvasHeight = canvasHeight / ZOOM_LEVEL;
    const viewLeft = camX - margin;
    const viewRight = camX + scaledCanvasWidth + margin;
    const viewTop = camY - margin;
    const viewBottom = camY + scaledCanvasHeight + margin;
    const viewBounds = { left: viewLeft, right: viewRight, top: viewTop, bottom: viewBottom };

    // --- Dynamic Light Sources & Distortion Sources ---
    const lightSources: LightSource[] = [];
    const distortionSources: DistortionSource[] = [];

    // Visual Particle Lights (Muzzle Flashes)
    particles.forEach(p => {
        if (p.type === EntityType.VISUAL_PARTICLE) {
            const vp = p as VisualParticle;
            if (vp.lightColor && vp.lightRadius) {
                const rgb = parseColorToRgb(vp.lightColor);
                if (rgb) {
                    lightSources.push({
                        x: vp.pos.x,
                        y: vp.pos.y,
                        r: rgb.r, g: rgb.g, b: rgb.b,
                        radius: vp.lightRadius * (vp.life / vp.maxLife), // Fade out with life
                        intensity: 1.0
                    });
                }
            }
        }
    });

    // Projectile Lights
    projectiles.forEach(p => {
        if (!p.markedForDeletion) {
            const rgb = parseColorToRgb(p.color);
            if (rgb) {
                // Default settings
                let lightRad = Math.max(80, p.radius * 3 + 40); 
                let intensity = 0.5;

                // Special handling for Void Aura
                if (p.sourceWeaponId === 'void_aura') {
                    // Purple boost
                    intensity = 1.5;
                    lightRad = Math.max(200, p.radius * 2.5 + 100);
                } else if (p.sourceWeaponId === 'solar_chakram') {
                    // Gold glow for Chakram
                    intensity = 1.2;
                    lightRad = Math.max(180, p.radius * 2.5 + 60);
                } else if (p.isEnemy) {
                    // Enemy Projectile Glow (Red)
                    intensity = 1.2;
                    lightRad = Math.max(120, p.radius * 4 + 50);
                }

                lightSources.push({
                    x: p.pos.x,
                    y: p.pos.y,
                    r: rgb.r, g: rgb.g, b: rgb.b,
                    radius: lightRad,
                    intensity: intensity 
                });
            }
        }
    });

    // Enemy Lights & Distortions
    enemies.forEach(e => {
        if (!e.markedForDeletion) {
            // GHOST DISTORTION & STEALTH GLOW
            if (e.enemyType === EnemyType.GHOST) {
                const opacity = e.opacity ?? 1;
                // If opacity is lower (stealth), increase distortion
                if (opacity < 0.9) {
                    distortionSources.push({
                        x: e.pos.x,
                        y: e.pos.y,
                        radius: e.radius * 6 + 20, // Wide area of effect
                        strength: (1 - opacity) * 3.0 // Doubled strength for high visibility
                    });
                    
                    // Add intense magenta glow on grid when stealth
                    lightSources.push({
                        x: e.pos.x,
                        y: e.pos.y,
                        r: 255, g: 0, b: 255,
                        radius: e.radius * 5 + 50,
                        intensity: (1 - opacity) * 2.0 // High intensity when invisible
                    });
                }
            }

            // Priority: Mission Targets get red glow
            if (e.isMissionTarget) {
                lightSources.push({
                    x: e.pos.x,
                    y: e.pos.y,
                    r: 255, g: 0, b: 0,
                    radius: e.radius * 3 + 120,
                    intensity: 0.8
                });
            } else {
                let isGlowing = e.isBoss;
                // Add specific glowing enemies
                if (e.enemyType === EnemyType.NEON_COBRA || 
                    e.enemyType === EnemyType.INFERNO_SPINNER || 
                    e.enemyType === EnemyType.BINARY_SENTINEL ||
                    e.enemyType === EnemyType.LASER_LOTUS ||
                    e.enemyType === EnemyType.GHOST) { 
                    isGlowing = true;
                }

                if (isGlowing) {
                    const rgb = parseColorToRgb(e.color);
                    if (rgb) {
                        lightSources.push({
                            x: e.pos.x,
                            y: e.pos.y,
                            r: rgb.r, g: rgb.g, b: rgb.b,
                            radius: e.radius * 2 + 100, 
                            intensity: 0.6 
                        });
                    }
                }
            }
        }
    });

    // Pickup Lights
    pickups.forEach(p => {
        if (!p.markedForDeletion) {
            const rgb = parseColorToRgb(p.color);
            if (rgb) {
                let intensity = 0.4;
                let radius = 60; 

                if (p.kind === 'SUPPLY_DROP') {
                    intensity = 0.8;
                    radius = 200;
                } else if (p.kind === 'MISSION_ITEM' || p.kind === 'MISSION_ZONE') {
                    intensity = 0.9;
                    radius = 180;
                } else if (p.kind === 'HEALTH') {
                    intensity = 0.6;
                    radius = 90;
                }

                lightSources.push({
                    x: p.pos.x,
                    y: p.pos.y,
                    r: rgb.r, g: rgb.g, b: rgb.b,
                    radius: radius,
                    intensity: intensity
                });
            }
        }
    });

    // Mission Entity Lights (Obelisks)
    missionEntities.forEach(e => {
        if (e.kind === 'OBELISK' && e.active) {
            lightSources.push({
                x: e.pos.x,
                y: e.pos.y,
                r: 0, g: 255, b: 0, // Bright Green
                radius: 400,
                intensity: 2.0
            });
        }
    });

    // --- Joy Division Topographic Landscape ---
    ctx.save(); 
    ctx.scale(ZOOM_LEVEL, ZOOM_LEVEL);
    ctx.translate(-camX + shakeX, -camY + shakeY);
    
    // Pass lightSources and distortionSources to landscape
    drawLandscape(ctx, viewLeft, viewRight, viewTop, viewBottom, palette, frame, camX, shockwaves, lightSources, distortionSources);

    // DRAW ABYSSAL LOOP EFFECTS (Behind everything else)
    projectiles.forEach(p => {
        if (p.sourceWeaponId === 'abyssal_loop_collapse' && p.polyPoints) {
            const alpha = Math.min(1, p.duration / 30); // Fade out
            drawAbyssalLoop(ctx, p.polyPoints, frame, alpha, camX, camY, viewBounds);
        }
    });

    // DRAW MISSION ENTITIES
    missionEntities.forEach(e => {
        if (e.pos.x >= viewLeft && e.pos.x <= viewRight && e.pos.y >= viewTop && e.pos.y <= viewBottom) {
            drawMissionEntity(ctx, e, frame, missionProgress, player);
        }
    });

    // Draw Pickups
    pickups.forEach(p => drawPickup(ctx, p, frame, viewBounds));

    // Draw Enemies
    enemies.forEach(e => {
        if (e.pos.x + e.radius < viewLeft || e.pos.x - e.radius > viewRight || e.pos.y + e.radius < viewTop || e.pos.y - e.radius > viewBottom) return;
        drawEnemy(ctx, e, frame);
    });

    // --- DRAW PROJECTILES & WEAPON EFFECTS ---
    drawProjectiles(ctx, projectiles, player, frame, viewBounds);

    drawPlayer(ctx, player, frame, activeMissionType);
    
    // --- Supply Drop, Boss & Mission Indicators (Screen Space) ---
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    
    const drawIndicator = (pos: {x:number, y:number}, color: string, label?: string) => {
        const screenX = (pos.x - camX) * ZOOM_LEVEL;
        const screenY = (pos.y - camY) * ZOOM_LEVEL;
        const detectionPad = 40;
        const marginX = 40;
        const marginY = 130; // Increased to ensure arrows clear the HUD
        
        const w = canvasWidth;
        const h = canvasHeight;
        
        if (screenX < -detectionPad || screenX > w + detectionPad || screenY < -detectionPad || screenY > h + detectionPad) {
            const centerX = w / 2;
            const centerY = h / 2;
            const dx = screenX - centerX;
            const dy = screenY - centerY;
            const angle = Math.atan2(dy, dx);
            
            const boundW = w / 2 - marginX;
            const boundH = h / 2 - marginY;
            
            let intersectX = 0;
            let intersectY = 0;
            
            if (boundW * Math.abs(Math.tan(angle)) > boundH) {
                 intersectY = dy > 0 ? boundH : -boundH;
                 intersectX = intersectY / Math.tan(angle);
            } else {
                 intersectX = dx > 0 ? boundW : -boundW;
                 intersectY = intersectX * Math.tan(angle);
            }
            
            const arrowX = centerX + intersectX;
            const arrowY = centerY + intersectY;
            
            ctx.save();
            ctx.translate(arrowX, arrowY);
            ctx.rotate(angle);
            const scale = 1 + Math.sin(frame * 0.2) * 0.2;
            ctx.scale(scale, scale);
            ctx.strokeStyle = color;
            ctx.lineWidth = 3; 
            ctx.lineCap = 'round';
            ctx.lineJoin = 'round';
            ctx.beginPath();
            ctx.moveTo(-25, -25);
            ctx.lineTo(25, 0);
            ctx.lineTo(-25, 25);
            ctx.stroke();
            
            // Optional: Draw text label next to arrow
            if (label) {
                ctx.rotate(-angle); // Reset rotation for text
                ctx.fillStyle = color;
                ctx.font = 'bold 12px monospace';
                ctx.textAlign = 'center';
                ctx.fillText(label, 0, 40);
            }
            
            ctx.restore();
        }
    };

    if (tutorialTargetPickup) {
        const screenX = (tutorialTargetPickup.pos.x - camX) * ZOOM_LEVEL;
        const screenY = (tutorialTargetPickup.pos.y - camY) * ZOOM_LEVEL;
        const pad = 40;
        const isOffScreen = screenX < -pad || screenX > canvasWidth + pad || screenY < -pad || screenY > canvasHeight + pad;
        
        if (isOffScreen) {
            drawIndicator(tutorialTargetPickup.pos, '#00FFFF', 'GET DATA');
        } else {
            // On Screen: Draw bouncing arrow above
            const arrowY = screenY - 40 + Math.sin(frame * 0.2) * 5;
            ctx.save();
            ctx.translate(screenX, arrowY);
            ctx.fillStyle = '#00FFFF';
            ctx.strokeStyle = '#000000';
            ctx.lineWidth = 2;
            ctx.beginPath();
            ctx.moveTo(-10, -15);
            ctx.lineTo(10, -15);
            ctx.lineTo(0, 0);
            ctx.closePath();
            ctx.fill();
            ctx.stroke();
            
            ctx.fillStyle = '#FFF';
            ctx.font = 'bold 10px monospace';
            ctx.textAlign = 'center';
            ctx.fillText("GET", 0, -20);
            ctx.restore();
        }
    }

    pickups.forEach(p => {
        if (p.kind === 'SUPPLY_DROP') drawIndicator(p.pos, '#ffffff');
    });

    enemies.forEach(e => {
        if (e.isBoss) drawIndicator(e.pos, '#ff0000');
    });

    if (targets) {
        targets.forEach(t => drawIndicator(t.pos, t.color));
    }
    
    // Apply Camera for Particles again since we reset transform
    ctx.scale(ZOOM_LEVEL, ZOOM_LEVEL);
    ctx.translate(-camX + shakeX, -camY + shakeY);

    // Draw Particles
    particles.forEach(part => { 
        if (part.pos.x < viewLeft || part.pos.x > viewRight || part.pos.y < viewTop || part.pos.y > viewBottom) return;

        if (part.type === EntityType.TEXT_PARTICLE) {
            const p = part as TextParticle;
            ctx.fillStyle = p.color; ctx.globalAlpha = p.opacity; 
            ctx.font = 'bold 24px monospace'; 
            ctx.fillText(p.text, p.pos.x, p.pos.y); 
            ctx.globalAlpha = 1; 
        } else if (part.type === EntityType.VISUAL_PARTICLE) {
            const p = part as VisualParticle;
            ctx.globalAlpha = p.life / p.maxLife;
            ctx.fillStyle = p.color;
            ctx.strokeStyle = p.color;

            if (p.shape === 'LINE') {
                ctx.save();
                ctx.translate(p.pos.x, p.pos.y);
                ctx.rotate(p.rotation || 0);
                ctx.lineWidth = 2;
                ctx.beginPath();
                const halfLen = p.size / 2;
                ctx.moveTo(-halfLen, 0);
                ctx.lineTo(halfLen, 0);
                ctx.stroke();
                ctx.restore();
            } else if (p.shape === 'CIRCLE') {
                ctx.beginPath();
                ctx.arc(p.pos.x, p.pos.y, p.size / 2, 0, Math.PI * 2);
                ctx.fill();
            } else {
                ctx.fillRect(p.pos.x - p.size/2, p.pos.y - p.size/2, p.size, p.size);
            }
            ctx.globalAlpha = 1;
        }
    });
    ctx.restore(); 

    // --- BLOOM & GLITCH POST-PROCESS ---
    if (glitchIntensity > 0) {
        ctx.save();
        ctx.setTransform(1, 0, 0, 1, 0, 0);
        ctx.globalCompositeOperation = 'screen';
        
        const rOffset = glitchIntensity;
        const bOffset = -glitchIntensity;
        
        ctx.filter = `drop-shadow(${rOffset}px 0px rgba(255,0,0,0.5)) drop-shadow(${bOffset}px 0px rgba(0,255,255,0.5))`;
        ctx.drawImage(ctx.canvas, 0, 0);
        
        ctx.restore();
    }

    ctx.save();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.globalCompositeOperation = 'screen';
    ctx.filter = 'blur(10px) brightness(1.2)';
    ctx.globalAlpha = 0.25; 
    ctx.drawImage(ctx.canvas, 0, 0);
    ctx.restore();
    
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.filter = 'none';
}
