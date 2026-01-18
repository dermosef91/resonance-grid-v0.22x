
import { COLORS, ZOOM_LEVEL } from '../../constants';
import { ColorPalette, Shockwave, BaseLandscapeConfig } from '../../types';
import { hexToRgba, hexToRgbStruct } from '../renderUtils';

// --- STAR CONFIGURATION ---
const STAR_LAYERS = [
    { speed: 0.02, size: 1.0, count: 50, color: 'rgba(255, 255, 255, 0.9)' }, // Distant (Reduced count)
    { speed: 0.08, size: 1.5, count: 25, color: 'rgba(255, 200, 150, 0.8)' }, // Mid (Reduced count)
    { speed: 0.20, size: 2.0, count: 12, color: 'rgba(255, 100, 50, 0.8)' }   // Close (Reduced count)
];

const STAR_FIELD_SIZE = 2500; 
const STARS: {x: number, y: number, layer: number, phase: number}[] = [];

if (STARS.length === 0) {
    for(let l=0; l<STAR_LAYERS.length; l++) {
        for(let i=0; i<STAR_LAYERS[l].count; i++) {
            STARS.push({
                x: Math.random() * STAR_FIELD_SIZE,
                y: Math.random() * STAR_FIELD_SIZE,
                layer: l,
                phase: Math.random() * Math.PI * 2
            });
        }
    }
}

// --- NEBULA CONFIGURATION ---
const NEBULA_COUNT = 12;
const NEBULA_CLOUDS: { x: number, y: number, radius: number, variant: 'PRIMARY' | 'SECONDARY', opacity: number }[] = [];

if (NEBULA_CLOUDS.length === 0) {
    for(let i=0; i<NEBULA_COUNT; i++) {
        NEBULA_CLOUDS.push({
            x: Math.random() * STAR_FIELD_SIZE,
            y: Math.random() * STAR_FIELD_SIZE,
            radius: 400 + Math.random() * 400,
            variant: Math.random() > 0.5 ? 'PRIMARY' : 'SECONDARY',
            opacity: 0.1 + Math.random() * 0.15
        });
    }
}

export interface LightSource {
    x: number;
    y: number;
    r: number;
    g: number;
    b: number;
    radius: number;
    intensity: number;
}

export interface DistortionSource {
    x: number;
    y: number;
    radius: number;
    strength: number; // 0.0 to 1.0+
}

export const drawBackground = (
    ctx: CanvasRenderingContext2D, 
    canvasWidth: number, 
    canvasHeight: number, 
    camera: { x: number, y: number }, 
    frame: number,
    palette: ColorPalette
) => {
    // 1. Solid Background
    ctx.setTransform(1, 0, 0, 1, 0, 0); 
    ctx.fillStyle = palette.background; 
    ctx.fillRect(0, 0, canvasWidth, canvasHeight);
    
    // 2. Nebula Clouds
    ctx.save();
    ctx.globalCompositeOperation = 'screen';
    
    const nebulaSpeed = 0.01; 
    const nebOffsetX = (camera.x * nebulaSpeed);
    const nebOffsetY = (camera.y * nebulaSpeed);

    NEBULA_CLOUDS.forEach(cloud => {
        let x = (cloud.x - nebOffsetX) % STAR_FIELD_SIZE;
        let y = (cloud.y - nebOffsetY) % STAR_FIELD_SIZE;
        if (x < 0) x += STAR_FIELD_SIZE;
        if (y < 0) y += STAR_FIELD_SIZE;

        const pad = cloud.radius;

        for (let ix = -1; ix <= 1; ix++) {
            const tx = x + (ix * STAR_FIELD_SIZE);
            if (tx < -pad || tx > canvasWidth + pad) continue;

            for (let iy = -1; iy <= 1; iy++) {
                const ty = y + (iy * STAR_FIELD_SIZE);
                if (ty < -pad || ty > canvasHeight + pad) continue;

                const colorHex = cloud.variant === 'PRIMARY' ? palette.nebulaPrimary : palette.nebulaSecondary;
                const colorRgba = hexToRgba(colorHex, 1).replace(', 1)', ''); 

                const grad = ctx.createRadialGradient(tx, ty, 0, tx, ty, cloud.radius);
                grad.addColorStop(0, colorRgba + `, ${cloud.opacity})`); 
                grad.addColorStop(1, colorRgba + ', 0)'); 

                ctx.fillStyle = grad;
                ctx.beginPath();
                ctx.arc(tx, ty, cloud.radius, 0, Math.PI * 2);
                ctx.fill();
            }
        }
    });
    ctx.restore();

    // 3. Parallax Starfield (Updated Robust Logic)
    ctx.save();
    ctx.globalCompositeOperation = 'source-over'; // Force default blend mode
    
    STAR_LAYERS.forEach((layer, layerIdx) => {
        const offsetX = (camera.x * layer.speed);
        const offsetY = (camera.y * layer.speed);
        
        ctx.fillStyle = layer.color;
        
        for (const star of STARS) {
            if (star.layer !== layerIdx) continue;
            
            // Normalize star position to [0, STAR_FIELD_SIZE) relative to camera
            let x = (star.x - offsetX) % STAR_FIELD_SIZE;
            let y = (star.y - offsetY) % STAR_FIELD_SIZE;
            
            // Handle negative modulo results
            if (x < 0) x += STAR_FIELD_SIZE;
            if (y < 0) y += STAR_FIELD_SIZE;

            // Twinkle effect
            const alpha = 0.3 + Math.sin(frame * 0.05 + star.phase) * 0.7; // Brighter min/max
            ctx.globalAlpha = alpha;

            // Tile Check: Draw instances that overlap the canvas
            // Check neighbor tiles [-1, 0, 1] to ensure wrapping coverage
            for (let ix = -1; ix <= 1; ix++) {
                const tx = x + (ix * STAR_FIELD_SIZE);
                // Optimization: Skip if offscreen horizontally
                if (tx < -5 || tx > canvasWidth + 5) continue;

                for (let iy = -1; iy <= 1; iy++) {
                    const ty = y + (iy * STAR_FIELD_SIZE);
                    // Optimization: Skip if offscreen vertically
                    if (ty < -5 || ty > canvasHeight + 5) continue;

                    ctx.beginPath(); 
                    ctx.arc(tx, ty, layer.size, 0, Math.PI*2); 
                    ctx.fill();
                }
            }
        }
    });
    ctx.globalAlpha = 1.0;
    ctx.restore();
};

const calculateElevation = (x: number, y: number, cfg: BaseLandscapeConfig, frame: number): number => {
    const { noiseScaleX, noiseScaleY, amplitude, sharpness, digitalFactor } = cfg;
    
    // 1. Organic Base
    const n1 = Math.sin(x * noiseScaleX) * Math.cos(y * noiseScaleY);
    const n2 = Math.sin(x * (noiseScaleX * 2.5)) * Math.sin(y * (noiseScaleY * 2.5)) * 0.5;
    
    // Add subtle drift based on frame
    const drift = Math.sin(frame * 0.005 + y * 0.01) * 0.2;
    
    let h = n1 + n2 + drift;

    // 2. Digital Quantization (Tech Biome Effect)
    if (digitalFactor > 0.01) {
        const step = 0.5;
        const hDigital = Math.round(h / step) * step;
        // Lerp between organic and digital based on factor
        h = h + (hDigital - h) * digitalFactor;
    }

    // 3. Shaping (Amplitude & Sharpness)
    // Power function creates spikes (sharpness > 1) or bubbles (sharpness < 1)
    // The ternary ensures troughs aren't as deep as peaks are high (Joy Division style)
    const elevation = Math.pow(Math.abs(h), sharpness) * amplitude * (h > 0 ? 1 : -0.2); 
    
    return elevation;
};

export const drawLandscape = (
    ctx: CanvasRenderingContext2D,
    viewLeft: number,
    viewRight: number,
    viewTop: number,
    viewBottom: number,
    palette: ColorPalette,
    frame: number,
    camX: number,
    shockwaves: Shockwave[] = [],
    lightSources: LightSource[] = [],
    distortionSources: DistortionSource[] = []
) => {
    // Joy Division Topographic Landscape with Dynamic Biome Shapes
    const lineSpacing = 60; const nodeSpacing = 40;
    const startY = Math.floor(viewTop / lineSpacing) * lineSpacing;
    const endY = Math.floor(viewBottom / lineSpacing) * lineSpacing + lineSpacing;
    const startX = Math.floor(viewLeft / nodeSpacing) * nodeSpacing;
    const endX = Math.floor(viewRight / nodeSpacing) * nodeSpacing + nodeSpacing;

    const baseColor = hexToRgbStruct(palette.grid);
    const baseR = baseColor.r * 0.4;
    const baseG = baseColor.g * 0.4;
    const baseB = baseColor.b * 0.4;

    ctx.lineWidth = 1.5; 

    const activeShockwaves = shockwaves.filter(sw => sw.time < sw.maxDuration);
    
    const margin = 500;
    const activeLights = lightSources.filter(l => 
        l.x > viewLeft - margin && l.x < viewRight + margin &&
        l.y > viewTop - margin && l.y < viewBottom + margin
    );
    
    // Filter active distortion sources
    const activeDistortions = distortionSources.filter(d => 
        d.x > viewLeft - margin && d.x < viewRight + margin &&
        d.y > viewTop - margin && d.y < viewBottom + margin
    );

    // Get Landscape Config from palette
    const primaryCfg = palette.landscape;
    const secondaryCfg = palette.landscape.secondary;
    const blend = palette.landscape.blendFactor ?? 0;

    for (let y = startY; y <= endY; y += lineSpacing) {
        ctx.beginPath(); 
        let first = true;
        
        // Calculate Gradient for this line
        const grad = ctx.createLinearGradient(startX, 0, endX, 0);
        const totalWidth = endX - startX;
        
        if (totalWidth > 0 && activeLights.length > 0) {
            // Add stops
            const stopStep = 80;
            for (let sx = startX; sx <= endX; sx += stopStep) {
                // Determine base height for lighting (blended)
                const elev1 = calculateElevation(sx, y, primaryCfg, frame);
                let elevation = elev1;
                if (secondaryCfg && blend > 0) {
                    const elev2 = calculateElevation(sx, y, secondaryCfg, frame);
                    elevation = elev1 + (elev2 - elev1) * blend;
                }
                const sy = y - elevation;

                let r = baseR;
                let g = baseG;
                let b = baseB;

                for (const l of activeLights) {
                    const dx = sx - l.x;
                    const dy = sy - l.y;
                    const distSq = dx*dx + dy*dy;
                    if (distSq < l.radius * l.radius) {
                        const dist = Math.sqrt(distSq);
                        const factor = (1 - dist / l.radius) * l.intensity * 0.75;
                        r += l.r * factor;
                        g += l.g * factor;
                        b += l.b * factor;
                    }
                }
                
                const finalR = Math.min(255, Math.floor(r));
                const finalG = Math.min(255, Math.floor(g));
                const finalB = Math.min(255, Math.floor(b));
                
                const offset = Math.max(0, Math.min(1, (sx - startX) / totalWidth));
                grad.addColorStop(offset, `rgb(${finalR}, ${finalG}, ${finalB})`);
            }
            ctx.strokeStyle = grad;
        } else {
            ctx.strokeStyle = `rgba(${baseColor.r}, ${baseColor.g}, ${baseColor.b}, 0.4)`;
        }

        for (let x = startX; x <= endX; x += nodeSpacing) {
            // --- BLENDED HEIGHT CALCULATION ---
            const elev1 = calculateElevation(x, y, primaryCfg, frame);
            let elevation = elev1;
            
            if (secondaryCfg && blend > 0) {
                const elev2 = calculateElevation(x, y, secondaryCfg, frame);
                elevation = elev1 + (elev2 - elev1) * blend;
            }
            
            let drawX = x;
            let drawY = y - elevation;

            // --- SHOCKWAVE DISTORTION ---
            for (const sw of activeShockwaves) {
                const distSq = (x - sw.pos.x)**2 + (y - sw.pos.y)**2;
                if (distSq > (sw.maxRadius + 100)**2) continue;

                const dist = Math.sqrt(distSq);
                const progress = sw.time / sw.maxDuration;
                const currentRadius = sw.maxRadius * progress;
                const waveWidth = 80;
                
                const distToWave = dist - currentRadius;
                
                if (Math.abs(distToWave) < waveWidth) {
                    const t = distToWave / waveWidth;
                    const displacement = Math.cos(t * Math.PI / 2) * sw.strength * (1 - progress);
                    drawY -= displacement;
                }
            }

            // --- GHOST / PREDATOR DISTORTION ---
            for (const d of activeDistortions) {
                const dx = x - d.x;
                const dy = y - d.y;
                if (Math.abs(dx) > d.radius || Math.abs(dy) > d.radius) continue;

                const distSq = dx*dx + dy*dy;
                if (distSq < d.radius * d.radius) {
                    const dist = Math.sqrt(distSq);
                    const ratio = dist / d.radius;
                    const falloff = (1 - ratio) * (1 - ratio);
                    
                    const noise = Math.sin(x * 0.05 + y * 0.08 + frame * 0.3) * Math.cos(x * 0.03 - frame * 0.2);
                    
                    const bulge = 20 * d.strength * falloff;
                    drawX += (dx / (dist + 0.1)) * bulge;
                    drawY += (dy / (dist + 0.1)) * bulge;
                    
                    const jitter = 8 * d.strength * falloff * noise;
                    drawX += jitter;
                    drawY += jitter;
                }
            }

            if (first) { ctx.moveTo(drawX, drawY); first = false; } else { ctx.lineTo(drawX, drawY); }
        }
        ctx.stroke();
    }
};
