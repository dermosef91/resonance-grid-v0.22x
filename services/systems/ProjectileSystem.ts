
import { Projectile, Player, Enemy, VisualParticle, TextParticle, EntityType, Vector2, Shockwave } from '../../types';
import { getNearestEnemy, checkCollision } from '../PhysicsSystem';
import { createTextParticle } from '../gameLogic';
import { getProjectile, getVisualParticle } from '../objectPools';

export interface ProjectileUpdateResult {
    newProjectiles: Projectile[];
    newParticles: (VisualParticle | TextParticle)[];
    screenShake: number;
    newShockwaves: Shockwave[];
}

const getVectorLen = (v: Vector2) => Math.sqrt(v.x * v.x + v.y * v.y);
const normalizeVector = (v: Vector2): Vector2 => {
    const len = getVectorLen(v);
    return len > 0 ? { x: v.x / len, y: v.y / len } : { x: 0, y: 0 };
};

const isPointInPolygon = (point: Vector2, vs: Vector2[]) => {
    let x = point.x, y = point.y;
    let inside = false;
    for (let i = 0, j = vs.length - 1; i < vs.length; j = i++) {
        let xi = vs[i].x, yi = vs[i].y;
        let xj = vs[j].x, yj = vs[j].y;
        let intersect = ((yi > y) !== (yj > y)) && (x < (xj - xi) * (y - yi) / (yj - yi) + xi);
        if (intersect) inside = !inside;
    }
    return inside;
};

export const updateProjectiles = (
    projectiles: Projectile[],
    player: Player,
    enemies: Enemy[],
    frame: number,
    cleanupDistSq: number
): ProjectileUpdateResult => {
    const result: ProjectileUpdateResult = {
        newProjectiles: [],
        newParticles: [],
        screenShake: 0,
        newShockwaves: []
    };

    const activeNanites = projectiles.filter(p => p.sourceWeaponId === 'nanite_swarm' && !p.markedForDeletion);
    const voidWakeNodes = projectiles.filter(p => p.sourceWeaponId === 'void_wake' && !p.markedForDeletion);
    const hasVoidWakeEvolved = player.weapons.some(w => w.id === 'void_wake' && w.level >= 8);

    if (hasVoidWakeEvolved && voidWakeNodes.length > 10) {
        voidWakeNodes.sort((a, b) => (b.voidWakeData?.index || 0) - (a.voidWakeData?.index || 0));
        const head = voidWakeNodes[0];
        if (head.duration > 178) {
            for (let i = 10; i < voidWakeNodes.length; i++) {
                const tail = voidWakeNodes[i];
                const distSq = (head.pos.x - tail.pos.x)**2 + (head.pos.y - tail.pos.y)**2;
                const collisionThreshold = (head.radius + tail.radius) * 0.8; 
                
                if (distSq < collisionThreshold * collisionThreshold) {
                    const loopNodes = voidWakeNodes.slice(0, i + 1); 
                    const polygon = loopNodes.map(n => ({ x: n.pos.x, y: n.pos.y }));
                    enemies.forEach(e => {
                        if (!e.markedForDeletion && isPointInPolygon(e.pos, polygon)) {
                            e.health -= 9999;
                            result.newParticles.push(createTextParticle(e.pos, "VOID CRUSH", '#4B0082', 60));
                        }
                    });
                    result.screenShake += 10;
                    result.newParticles.push(createTextParticle(head.pos, "ABYSSAL LOOP", '#8A2BE2', 90));
                    result.newShockwaves.push({ id: Math.random().toString(), pos: { ...head.pos }, time: 0, maxDuration: 60, maxRadius: 500, strength: 80 });
                    loopNodes.forEach(n => n.markedForDeletion = true);
                    result.newProjectiles.push(getProjectile({ id: Math.random().toString(), type: EntityType.PROJECTILE, pos: { x: head.pos.x, y: head.pos.y }, velocity: { x: 0, y: 0 }, radius: 0, color: '#000000', markedForDeletion: false, damage: 500, duration: 60, pierce: 999, knockback: 0, isEnemy: false, sourceWeaponId: 'abyssal_loop_collapse', polyPoints: polygon }));
                    break;
                }
            }
        }
    }

    projectiles.forEach(p => {
        if (p.sourceWeaponId === 'ancestral_resonance') p.radius += 12 * player.stats.areaMult;
        if (p.sourceWeaponId === 'void_aura') {
            p.radius += 5 * player.stats.areaMult;
            if (p.duration === 15) {
                result.screenShake += 2;
                // Add unique grid-warping shockwaves for augments
                if (p.customData?.augment === 'SUPERNOVA') {
                    // Soft, wide pulse for Supernova
                    result.newShockwaves.push({ 
                        id: Math.random().toString(), 
                        pos: { ...p.pos }, 
                        time: 0, 
                        maxDuration: 45, 
                        maxRadius: 450 * player.stats.areaMult, 
                        strength: 50 
                    });
                } else if (p.customData?.augment === 'ENTROPY_FIELD') {
                    // Sharper, tighter distortion for Entropy Field
                    result.newShockwaves.push({ 
                        id: Math.random().toString(), 
                        pos: { ...p.pos }, 
                        time: 0, 
                        maxDuration: 30, 
                        maxRadius: 350 * player.stats.areaMult, 
                        strength: 70 
                    });
                }
            }
        }
        if (p.sourceWeaponId === 'bass_drop_shockwave') {
            p.radius += 20 * player.stats.areaMult;
            if (p.duration === 15) result.screenShake += 5;
        }
        if (p.sourceWeaponId === 'bass_mine_explosion') p.radius += 5;
        if (p.sourceWeaponId === 'boss_death_core') p.radius += 15;
        if (p.sourceWeaponId === 'boss_death_ring') p.radius += 8;

        if (p.sourceWeaponId === 'ancestral_resonance' && p.duration === 20) {
             result.newShockwaves.push({ id: Math.random().toString(), pos: { ...p.pos }, time: 0, maxDuration: 50, maxRadius: 400 * player.stats.areaMult, strength: 100 });
             result.screenShake += 8;
        }
        if (p.sourceWeaponId === 'bass_drop_shockwave' && p.duration === 15) {
             result.newShockwaves.push({ id: Math.random().toString(), pos: { ...p.pos }, time: 0, maxDuration: 40, maxRadius: 300 * player.stats.areaMult, strength: 150 });
        }
        if (p.sourceWeaponId === 'boss_death_core' && p.duration === 33) {
             result.newShockwaves.push({ id: Math.random().toString(), pos: { ...p.pos }, time: 0, maxDuration: 80, maxRadius: 600, strength: 120 });
        }

        if (p.sourceWeaponId === 'spirit_lance' && frame % 2 === 0) {
            const isPhaseDrill = p.customData?.augment === 'PHASE_DRILL';
            result.newParticles.push(getVisualParticle({ 
                id: Math.random().toString(), 
                type: EntityType.VISUAL_PARTICLE, 
                pos: { x: p.pos.x + (Math.random() - 0.5) * 6, y: p.pos.y + (Math.random() - 0.5) * 6 }, 
                velocity: { x: 0, y: 0 }, 
                radius: 1, 
                color: isPhaseDrill ? '#AA00FF' : (Math.random() > 0.5 ? '#E0FFFF' : '#00FFFF'), 
                markedForDeletion: false, 
                life: 10 + Math.random() * 10, 
                maxLife: 20, 
                size: Math.random() * 3 + 2, 
                decay: 0.9 
            }));
        }

        if (p.sourceWeaponId === 'drum_laser') {
             // Laser Particle Trail
             if (Math.random() < 0.5) {
                 result.newParticles.push(getVisualParticle({
                     id: Math.random().toString(), 
                     type: EntityType.VISUAL_PARTICLE, 
                     pos: { x: p.pos.x - p.velocity.x * 0.3 + (Math.random()-0.5)*2, y: p.pos.y - p.velocity.y * 0.3 + (Math.random()-0.5)*2 }, 
                     velocity: { x: 0, y: 0 }, 
                     radius: 0, 
                     color: '#FFAA00', 
                     markedForDeletion: false, 
                     life: 8, 
                     maxLife: 8, 
                     size: 3, 
                     decay: 0.9,
                     shape: 'SQUARE'
                 }));
             }
        }

        if (p.boomerangData) {
            const bd = p.boomerangData;

            // TRAIL EFFECT FOR ORBITAL LOCK
            // Emit particle every frame for a solid trail
            // Fallback to checking orbitDuration > 9000 if customData isn't set for some reason
            if (p.customData?.augment === 'ORBITAL_LOCK' || (bd.orbitDuration && bd.orbitDuration > 9000)) {
                 result.newParticles.push(getVisualParticle({
                     id: Math.random().toString(),
                     type: EntityType.VISUAL_PARTICLE,
                     pos: { x: p.pos.x, y: p.pos.y },
                     velocity: { x: 0, y: 0 },
                     radius: 0,
                     color: '#FFD700', // Gold Trail
                     markedForDeletion: false,
                     life: 20,
                     maxLife: 20,
                     size: 5, // Increased size
                     decay: 0.9,
                     shape: 'SQUARE'
                 }));
            }

            if (bd.state === 'OUT') {
                p.pos.x += p.velocity.x;
                p.pos.y += p.velocity.y;
                const distStep = Math.sqrt(p.velocity.x ** 2 + p.velocity.y ** 2);
                bd.distTraveled += distStep;
                if (bd.distTraveled >= bd.maxDist) {
                    // AUGMENT: FRACTAL_SPLIT (Spawn 3 minis at apex)
                    if (bd.augmented) {
                        for(let i=0; i<3; i++) {
                            const angle = bd.initialAngle! + (i-1)*0.5 + Math.PI; // Fan out backwards
                            result.newProjectiles.push(getProjectile({
                                id: Math.random().toString(), type: EntityType.PROJECTILE, pos: { ...p.pos }, 
                                velocity: { x: Math.cos(angle)*15, y: Math.sin(angle)*15 }, 
                                radius: p.radius * 0.5, color: '#FFAA00', markedForDeletion: false, damage: p.damage * 0.5, 
                                duration: 60, pierce: 999, knockback: 0, isEnemy: false, sourceWeaponId: p.sourceWeaponId 
                            }));
                        }
                    }

                    if (bd.orbitDuration && bd.orbitDuration > 0) {
                        bd.state = 'ORBIT';
                        bd.orbitTimer = bd.orbitDuration;
                    } else {
                        bd.state = 'RETURN';
                    }
                }
            } else if (bd.state === 'ORBIT') {
                // If duration is massive (ORBITAL_LOCK), it just orbits forever.
                const isOrbitalLock = bd.orbitDuration && bd.orbitDuration > 9000;
                
                if (!isOrbitalLock) {
                    bd.orbitTimer = (bd.orbitTimer || 0) - 1;
                }

                const currentAngle = Math.atan2(p.pos.y - player.pos.y, p.pos.x - player.pos.x);
                let orbitSpeed = 0.1;
                let r = bd.maxDist;

                // Add variation for Orbital Lock
                if (isOrbitalLock) {
                    // Pseudo-random seed from ID
                    const seed = p.id.charCodeAt(p.id.length - 1) + p.id.charCodeAt(0);
                    
                    // 1. Oscillate radius (Breathing effect)
                    const breatheSpeed = 0.05;
                    const breatheAmp = 50 * player.stats.areaMult; 
                    r += Math.sin(frame * breatheSpeed + seed) * breatheAmp;

                    // 2. Secondary radial noise (Chaotic wobble)
                    r += Math.cos(frame * 0.1 + seed * 0.5) * 20;

                    // 3. Variable Speed
                    orbitSpeed += Math.sin(frame * 0.02 + seed) * 0.03;
                }

                const nextAngle = currentAngle + orbitSpeed;
                p.pos.x = player.pos.x + Math.cos(nextAngle) * r;
                p.pos.y = player.pos.y + Math.sin(nextAngle) * r;
                
                if (!isOrbitalLock && (bd.orbitTimer || 0) <= 0) {
                    bd.state = 'RETURN';
                }
            } else if (bd.state === 'RETURN') {
                const dx = player.pos.x - p.pos.x;
                const dy = player.pos.y - p.pos.y;
                const distSq = dx * dx + dy * dy;
                if (distSq < 400) {
                    p.markedForDeletion = true;
                } else {
                    const angle = Math.atan2(dy, dx);
                    p.pos.x += Math.cos(angle) * (bd.speed * 1.5);
                    p.pos.y += Math.sin(angle) * (bd.speed * 1.5);
                }
            }
        } else if (p.skyFallData) {
            if (!p.skyFallData.hasHit) {
                p.pos.y += p.velocity.y;
                if (p.pos.y >= p.skyFallData.targetY) {
                    p.pos.y = p.skyFallData.targetY;
                    p.skyFallData.hasHit = true;
                    result.newProjectiles.push(getProjectile({ id: Math.random().toString(), type: EntityType.PROJECTILE, pos: { ...p.pos }, velocity: { x: 0, y: 0 }, radius: 30, color: '#00ffaa', markedForDeletion: false, damage: p.damage, duration: 15, pierce: 999, knockback: 0, isEnemy: false, sourceWeaponId: 'pixel_rain_splash' }));
                    result.screenShake += 1;
                    result.newShockwaves.push({ id: Math.random().toString(), pos: { ...p.pos }, time: 0, maxDuration: 20, maxRadius: 100, strength: 30 });
                    if (p.skyFallData.poolOnHit) {
                        p.velocity = { x: 0, y: 0 }; p.duration = 180; p.skyFallData.isPool = true; p.radius = 40; p.pierce = 999; p.damage = p.damage * 0.2;
                    } else { p.markedForDeletion = true; }
                }
            } else { if (p.skyFallData.isPool) { p.duration--; if (p.duration <= 0) p.markedForDeletion = true; } }
        } else if (p.sourceWeaponId === 'nanite_swarm') {
            if (p.customData?.augment === 'HIVE_SHIELD') {
                // HIVE SHIELD LOGIC: Orbit -> Attack -> Return
                const areaMult = player.stats.areaMult;
                const orbitRadius = 70 * areaMult;
                const attackRadius = 250 * areaMult;
                const leashRadius = 400 * areaMult;
                const moveSpeed = 14; 

                // Calculate Orbital Position
                const offset = p.customData.thetaOffset || 0;
                const rotSpeed = 0.05;
                const angle = (frame * rotSpeed) + offset;
                const orbitPos = {
                    x: player.pos.x + Math.cos(angle) * orbitRadius,
                    y: player.pos.y + Math.sin(angle) * orbitRadius
                };

                if (!p.customData.mode) p.customData.mode = 'ORBIT';

                if (p.customData.mode === 'ORBIT') {
                    // Soft lock to orbit
                    const dx = orbitPos.x - p.pos.x;
                    const dy = orbitPos.y - p.pos.y;
                    p.pos.x += dx * 0.2;
                    p.pos.y += dy * 0.2;

                    // Scan for enemies near player to defend
                    const target = getNearestEnemy({ pos: player.pos } as Player, enemies);
                    if (target) {
                        const distToPlayerSq = (target.pos.x - player.pos.x)**2 + (target.pos.y - player.pos.y)**2;
                        if (distToPlayerSq < attackRadius * attackRadius) {
                            p.customData.mode = 'ATTACK';
                            p.customData.targetId = target.id;
                        }
                    }
                } 
                else if (p.customData.mode === 'ATTACK') {
                    const target = enemies.find(e => e.id === p.customData.targetId);
                    const distToPlayerSq = (p.pos.x - player.pos.x)**2 + (p.pos.y - player.pos.y)**2;
                    
                    if (!target || target.health <= 0 || target.markedForDeletion || distToPlayerSq > leashRadius * leashRadius) {
                        p.customData.mode = 'RETURN';
                    } else {
                        const dx = target.pos.x - p.pos.x;
                        const dy = target.pos.y - p.pos.y;
                        const dist = Math.sqrt(dx*dx + dy*dy);
                        if (dist > 0) {
                            p.velocity.x = (dx/dist) * moveSpeed;
                            p.velocity.y = (dy/dist) * moveSpeed;
                            p.pos.x += p.velocity.x;
                            p.pos.y += p.velocity.y;
                        }
                    }
                }
                else if (p.customData.mode === 'RETURN') {
                    const dx = orbitPos.x - p.pos.x;
                    const dy = orbitPos.y - p.pos.y;
                    const dist = Math.sqrt(dx*dx + dy*dy);
                    
                    if (dist < moveSpeed) {
                        p.pos.x = orbitPos.x;
                        p.pos.y = orbitPos.y;
                        p.customData.mode = 'ORBIT';
                    } else {
                        p.velocity.x = (dx/dist) * moveSpeed;
                        p.velocity.y = (dy/dist) * moveSpeed;
                        p.pos.x += p.velocity.x;
                        p.pos.y += p.velocity.y;
                    }
                }
                p.duration--;
            } else {
                // DEFAULT BOID LOGIC
                const neighborDist = 60; const separationDist = 25;
                let sep = { x: 0, y: 0 }; let ali = { x: 0, y: 0 }; let coh = { x: 0, y: 0 }; let count = 0;
                for (const other of activeNanites) {
                    if (other.id === p.id) continue;
                    if (other.customData?.augment === 'HIVE_SHIELD') continue;

                    const dx = p.pos.x - other.pos.x; const dy = p.pos.y - other.pos.y; const distSq = dx*dx + dy*dy;
                    if (distSq > 0 && distSq < neighborDist * neighborDist) {
                        const dist = Math.sqrt(distSq);
                        if (dist < separationDist) { const push = 1.0 / dist; sep.x += (dx / dist) * push; sep.y += (dy / dist) * push; }
                        ali.x += other.velocity.x; ali.y += other.velocity.y; coh.x += other.pos.x; coh.y += other.pos.y; count++;
                    }
                }
                if (count > 0) {
                    ali.x /= count; ali.y /= count; ali = normalizeVector(ali);
                    coh.x /= count; coh.y /= count; coh.x -= p.pos.x; coh.y -= p.pos.y; coh = normalizeVector(coh);
                }
                const wSep = 2.5; const wAli = 1.0; const wCoh = 0.5; const wGoal = 2.0;
                let goal = { x: 0, y: 0 };
                const target = getNearestEnemy({ pos: p.pos } as Player, enemies);
                if (target) { goal.x = target.pos.x - p.pos.x; goal.y = target.pos.y - p.pos.y; goal = normalizeVector(goal); } 
                else { goal.x = player.pos.x - p.pos.x; goal.y = player.pos.y - p.pos.y; goal = normalizeVector(goal); }
                const currentSpeed = getVectorLen(p.velocity) || 9; 
                const desired = { x: (sep.x * wSep) + (ali.x * wAli) + (coh.x * wCoh) + (goal.x * wGoal), y: (sep.y * wSep) + (ali.y * wAli) + (coh.y * wCoh) + (goal.y * wGoal) };
                const desiredDir = normalizeVector(desired);
                const turnRate = 0.15; 
                const newDir = { x: p.velocity.x + (desiredDir.x * currentSpeed - p.velocity.x) * turnRate, y: p.velocity.y + (desiredDir.y * currentSpeed - p.velocity.y) * turnRate };
                const finalDir = normalizeVector(newDir);
                const noise = 0.2; finalDir.x += (Math.random() - 0.5) * noise; finalDir.y += (Math.random() - 0.5) * noise;
                const normalizedFinal = normalizeVector(finalDir);
                p.velocity.x = normalizedFinal.x * currentSpeed; p.velocity.y = normalizedFinal.y * currentSpeed;
                p.pos.x += p.velocity.x; p.pos.y += p.velocity.y; p.duration--;
            }
        } else if (p.homingTargetId !== undefined) {
            let target = getNearestEnemy({ pos: p.pos } as Player, enemies);
            // Check for specific target ID if passed via HACK
            if (p.homingTargetId && p.homingTargetId !== 'target') {
                const specific = enemies.find(e => (e as any)._id === p.homingTargetId);
                if (specific) target = specific;
            }
            
            if (target) {
                const angleToTarget = Math.atan2(target.pos.y - p.pos.y, target.pos.x - p.pos.x);
                const currentAngle = Math.atan2(p.velocity.y, p.velocity.x);
                const speed = Math.sqrt(p.velocity.x * p.velocity.x + p.velocity.y * p.velocity.y);
                let diff = angleToTarget - currentAngle;
                while (diff < -Math.PI) diff += Math.PI * 2; while (diff > Math.PI) diff -= Math.PI * 2;
                const turn = p.turnSpeed || 0.1;
                const newAngle = currentAngle + Math.max(-turn, Math.min(turn, diff));
                p.velocity.x = Math.cos(newAngle) * speed; p.velocity.y = Math.sin(newAngle) * speed;
            }
            p.pos.x += p.velocity.x; p.pos.y += p.velocity.y; p.duration--;
        } else {
            p.pos.x += p.velocity.x; p.pos.y += p.velocity.y; p.duration--;
        }

        if (p.duration <= 0) {
            // AUGMENT: UNSTABLE_GROUND (Explosion on expiry)
            if (p.voidWakeData?.explosive) {
                result.newProjectiles.push(getProjectile({
                    id: Math.random().toString(), type: EntityType.PROJECTILE, pos: { ...p.pos }, velocity: { x: 0, y: 0 }, 
                    radius: 30, color: '#FF0055', markedForDeletion: false, damage: p.damage * 2, duration: 10, pierce: 999, knockback: 20, isEnemy: false, sourceWeaponId: 'wake_explode'
                }));
                result.newParticles.push(createTextParticle(p.pos, "BOOM", '#FF0055'));
            }
            if (!p.boomerangData) p.markedForDeletion = true;
        } else {
            const dX = p.pos.x - player.pos.x; const dY = p.pos.y - player.pos.y;
            if (dX * dX + dY * dY > cleanupDistSq) { if (!p.boomerangData) p.markedForDeletion = true; }
        }
    });

    return result;
};
