
import { Enemy, Player, EntityType, EnemyType } from '../../../types';
import { IEnemyBehavior, AIResult, AIContext } from '../types';
import { createEmptyResult } from '../utils';
import { getProjectile } from '../../objectPools';
import { createTextParticle, createShatterParticles } from '../../gameLogic';

export class BossVanguardBehavior implements IEnemyBehavior {
    update(boss: Enemy, player: Player): AIResult {
        const result = createEmptyResult();
        const dx = player.pos.x - boss.pos.x;
        const dy = player.pos.y - boss.pos.y;
        const angle = Math.atan2(dy, dx);

        // Initialize Vanguard Data
        if (!boss.vanguardData) {
            boss.vanguardData = { phase: 0 };
        }

        // Determine Phase based on Health
        const hpPct = boss.health / boss.maxHealth;
        let targetPhase = 0;
        if (hpPct < 0.25) targetPhase = 3;
        else if (hpPct < 0.50) targetPhase = 2;
        else if (hpPct < 0.75) targetPhase = 1;

        if (targetPhase > boss.vanguardData.phase) {
            boss.vanguardData.phase = targetPhase;
            // Add shatter particles
            result.newParticles.push(...createShatterParticles(boss.pos, '#ff3300', 12, boss.radius));
            result.screenShake = 10;
        }

        // Adjust Fire Rate based on Phase
        // Phase 0: 120, Phase 1: 90, Phase 2: 60, Phase 3: 30
        const fireInterval = Math.max(30, 120 - (boss.vanguardData.phase * 30));

        boss.attackTimer++;
        if (boss.state === 'CHARGE') {
          result.velocity = boss.velocity; 
          if (boss.attackTimer > 40) {
            boss.state = 'IDLE';
            boss.attackTimer = 0;
            boss.velocity = { x: 0, y: 0 };
          }
        } else {
          result.velocity = { x: Math.cos(angle) * boss.speed, y: Math.sin(angle) * boss.speed };
          
          const chargeThreshold = 200; // Time before charge
          
          if (boss.attackTimer > chargeThreshold) {
            boss.state = 'CHARGE';
            boss.attackTimer = 0;
            result.velocity = { x: Math.cos(angle) * (boss.speed * 4), y: Math.sin(angle) * (boss.speed * 4) };
            boss.velocity = result.velocity; 
          } else if (boss.attackTimer % fireInterval === 0) {
            // Number of projectiles increases with phase too? 
            // Keep it 5 spread, but faster rate.
            for (let i = -2; i <= 2; i++) {
              const shotAngle = angle + (i * 0.2);
              result.newProjectiles.push(getProjectile({
                id: Math.random().toString(),
                type: EntityType.PROJECTILE,
                pos: { ...boss.pos },
                velocity: { x: Math.cos(shotAngle) * 9, y: Math.sin(shotAngle) * 9 },
                radius: 8,
                color: '#ff0000',
                markedForDeletion: false,
                damage: 10,
                duration: 120,
                pierce: 1,
                knockback: 0,
                isEnemy: true
              }));
            }
          }
        }
        return result;
    }
}

export class BossAidoHwedoBehavior implements IEnemyBehavior {
    update(boss: Enemy, player: Player, ctx: AIContext): AIResult {
        const result = createEmptyResult();
        
        // Initialize specific data if missing
        if (!boss.aidoData) {
            boss.aidoData = {
                innerAngle: 0,
                outerAngle: Math.PI,
                phaseStartHealth: boss.maxHealth,
                flareTimer: 0,
                phase2Ring: {
                    angle: 0,
                    active: false,
                    doorTimer: 0,
                    doorsOpen: true // Start safe
                }
            };
        }

        const data = boss.aidoData!;
        const PHASE_THRESHOLD = 0.25 * boss.maxHealth;
        const damageTakenInPhase = data.phaseStartHealth - boss.health;

        // 1. Check for Solar Flare (Pushback Mechanic)
        if (damageTakenInPhase >= PHASE_THRESHOLD && boss.state !== 'FLARE') {
            boss.state = 'FLARE';
            data.flareTimer = 90; // 1.5 seconds of ejection
            data.phaseStartHealth = boss.health; // Reset baseline for next phase
            
            // Visual Effect
            result.newParticles.push(createTextParticle(boss.pos, "SOLAR FLARE DETECTED", '#FF0000', 90));
            result.newParticles.push({
                id: Math.random().toString(), type: EntityType.VISUAL_PARTICLE,
                pos: { ...boss.pos }, velocity: { x: 0, y: 0 },
                radius: 0, color: '#FF0000', markedForDeletion: false,
                life: 30, maxLife: 30, size: 20, decay: 0.9
            });
        }

        // 2. State Logic
        if (boss.state === 'FLARE') {
            data.flareTimer--;
            
            // Push player away
            const dx = player.pos.x - boss.pos.x;
            const dy = player.pos.y - boss.pos.y;
            const angle = Math.atan2(dy, dx);
            
            // Strong push force
            const pushSpeed = 25; 
            player.pos.x += Math.cos(angle) * pushSpeed;
            player.pos.y += Math.sin(angle) * pushSpeed;
            
            // End Flare
            if (data.flareTimer <= 0) {
                boss.state = 'IDLE';
            }
        } else {
            // Normal State: Rotate Rings
            data.innerAngle += 0.015;
            data.outerAngle -= 0.01;
            
            // Ensure bounds 0-2PI
            if (data.innerAngle > Math.PI*2) data.innerAngle -= Math.PI*2;
            if (data.outerAngle < 0) data.outerAngle += Math.PI*2;

            // --- PHASE 2 RING LOGIC (Spike Doors) ---
            // Activates at 25% HP remaining
            if (boss.health <= boss.maxHealth * 0.25) {
                if (!data.phase2Ring!.active) {
                    data.phase2Ring!.active = true;
                    result.newParticles.push(createTextParticle(boss.pos, "DEFENSE SYSTEM: CRITICAL", '#FF0000', 120));
                }
                
                const p2 = data.phase2Ring!;
                p2.angle += 0.008; // Slow rotation
                p2.doorTimer++;
                
                // Cycle: 180 frames (3s) Closed/Danger -> 120 frames (2s) Open/Safe
                const cycleLength = 300;
                const phase = p2.doorTimer % cycleLength;
                
                if (phase < 180) {
                    p2.doorsOpen = false; // Spikes Active (Block)
                } else {
                    p2.doorsOpen = true; // Spikes Inactive (Pass)
                }
            }

            // Firing Logic (Outer Ring Turrets)
            boss.attackTimer++;
            if (boss.attackTimer % 60 === 0) {
                const turretCount = 6;
                // Determine outermost active ring radius
                const r2 = 360; 
                const r3 = 530;
                const spawnRadius = data.phase2Ring?.active ? r3 : r2;
                const spawnAngleBase = data.phase2Ring?.active ? data.phase2Ring.angle : data.outerAngle;

                for (let i = 0; i < turretCount; i++) {
                    const turretAngle = spawnAngleBase + (i * (Math.PI * 2 / turretCount));
                    
                    const spawnX = boss.pos.x + Math.cos(turretAngle) * spawnRadius;
                    const spawnY = boss.pos.y + Math.sin(turretAngle) * spawnRadius;
                    
                    const vx = Math.cos(turretAngle) * 5;
                    const vy = Math.sin(turretAngle) * 5;
                    
                    result.newProjectiles.push(getProjectile({
                        id: Math.random().toString(),
                        type: EntityType.PROJECTILE,
                        pos: { x: spawnX, y: spawnY },
                        velocity: { x: vx, y: vy },
                        radius: 6,
                        color: '#FF8800',
                        markedForDeletion: false,
                        damage: 15,
                        duration: 120,
                        pierce: 0,
                        knockback: 0,
                        isEnemy: true
                    }));
                }
            }
            
            // RING WALL LOGIC (Player cannot pass rings physically)
            const dx = player.pos.x - boss.pos.x;
            const dy = player.pos.y - boss.pos.y;
            const distSq = dx*dx + dy*dy;
            const dist = Math.sqrt(distSq);
            const angleToPlayer = Math.atan2(dy, dx);
            
            // Increased Radii by ~30%
            const r1 = 200; // Was 150
            const r2 = 360; // Was 280
            const thickness = 20;
            const gapSize = Math.PI / 4; // 45 degrees
            
            const checkRingCollision = (r: number, ringAngle: number) => {
                if (dist > r - thickness && dist < r + thickness) {
                    // Check if inside gap
                    let angleDiff = Math.abs(angleToPlayer - ringAngle);
                    // Handle wrap around PI
                    while(angleDiff > Math.PI) angleDiff = Math.abs(angleDiff - Math.PI*2);
                    
                    if (angleDiff > gapSize / 2) {
                        // Not in gap -> COLLISION -> Push back
                        const resolveDist = dist < r ? r - thickness - 1 : r + thickness + 1;
                        player.pos.x = boss.pos.x + Math.cos(angleToPlayer) * resolveDist;
                        player.pos.y = boss.pos.y + Math.sin(angleToPlayer) * resolveDist;
                    }
                }
            };
            
            checkRingCollision(r1, data.innerAngle);
            checkRingCollision(r2, data.outerAngle);
        }

        // Boss Movement (Drift slowly towards player to force navigation)
        const dx = player.pos.x - boss.pos.x;
        const dy = player.pos.y - boss.pos.y;
        const angle = Math.atan2(dy, dx);
        result.velocity = { x: Math.cos(angle) * boss.speed, y: Math.sin(angle) * boss.speed };

        return result;
    }
}

export class BossShangoBehavior implements IEnemyBehavior {
    update(boss: Enemy, player: Player): AIResult {
        const result = createEmptyResult();
        const dx = player.pos.x - boss.pos.x;
        const dy = player.pos.y - boss.pos.y;
        const angleToPlayer = Math.atan2(dy, dx);

        boss.attackTimer++;
        if (!boss.state) boss.state = 'SPIN';
        
        // SPIN (180) -> LOCK (45) -> FIRE (60) -> COOLDOWN (30) = 315
        const cycle = 315; 
        const t = boss.attackTimer % cycle;

        if (t < 180) {
            boss.rotation = (boss.rotation || 0) + 0.3; 
            boss.state = 'SPIN';
            const maxSpeed = boss.speed * 6.5; 
            const turnRate = 0.04;
            let vx = boss.velocity.x || 0;
            let vy = boss.velocity.y || 0;
            const targetVx = Math.cos(angleToPlayer) * maxSpeed;
            const targetVy = Math.sin(angleToPlayer) * maxSpeed;
            vx += (targetVx - vx) * turnRate;
            vy += (targetVy - vy) * turnRate;
            boss.velocity.x = vx;
            boss.velocity.y = vy;
            result.velocity = { x: vx, y: vy };
            
            if (boss.attackTimer % 5 === 0) {
                const randAngle = Math.random() * Math.PI * 2;
                result.newParticles.push({
                    id: Math.random().toString(),
                    type: EntityType.VISUAL_PARTICLE,
                    pos: { x: boss.pos.x + Math.cos(randAngle) * boss.radius * 1.2, y: boss.pos.y + Math.sin(randAngle) * boss.radius * 1.2 },
                    velocity: { x: -vx * 0.3, y: -vy * 0.3 },
                    radius: 0,
                    color: '#FF4500',
                    markedForDeletion: false,
                    life: 20, maxLife: 20, size: 4, decay: 0.9, shape: 'LINE'
                });
            }

        } else if (t < 225) { // LOCK phase reduced to 45 frames (from 90)
            boss.state = 'LOCK';
            boss.velocity = { x: 0, y: 0 };
            result.velocity = { x: 0, y: 0 };
            const currentRot = boss.rotation || 0;
            const sector = Math.PI / 2;
            const offset = Math.PI / 4;
            const k = Math.round((currentRot - offset) / sector);
            const target = k * sector + offset;
            boss.rotation = currentRot + (target - currentRot) * 0.1;
            
            if (boss.attackTimer % 10 === 0) {
                for(let i=0; i<4; i++) {
                    const tipAngle = (boss.rotation || 0) + (i * Math.PI / 2);
                    const tipX = boss.pos.x + Math.cos(tipAngle) * boss.radius;
                    const tipY = boss.pos.y + Math.sin(tipAngle) * boss.radius;
                    result.newParticles.push({
                        id: Math.random().toString(), type: EntityType.VISUAL_PARTICLE,
                        pos: { x: tipX, y: tipY }, velocity: { x: (Math.random()-0.5)*2, y: (Math.random()-0.5)*2 },
                        radius: 0, color: '#FFFFFF', markedForDeletion: false, life: 30, maxLife: 30, size: 8, decay: 0.9
                    });
                }
            }

        } else if (t < 285) { // FIRE phase (60 frames)
            boss.state = 'FIRE';
            result.velocity = { x: 0, y: 0 };
            const currentRot = boss.rotation || 0;
            const sector = Math.PI / 2;
            const offset = Math.PI / 4;
            const k = Math.round((currentRot - offset) / sector);
            boss.rotation = k * sector + offset;
            
            if (t === 225) { // Trigger beam
                result.screenShake = 15; // SHAKE EFFECT ADDED
                for(let i=0; i<4; i++) {
                    const beamAngle = (boss.rotation || 0) + (i * Math.PI / 2);
                    result.newProjectiles.push(getProjectile({
                        id: `shango_beam_${boss.id}_${i}_${boss.attackTimer}`,
                        type: EntityType.PROJECTILE,
                        pos: { ...boss.pos },
                        velocity: { x: 0, y: 0 },
                        radius: 0,
                        color: '#FFD700',
                        markedForDeletion: false,
                        damage: 35,
                        duration: 60,
                        pierce: 999,
                        knockback: 20,
                        isEnemy: true,
                        beamData: {
                            angle: beamAngle,
                            length: 2000, 
                            width: 30,
                            tickRate: 5
                        }
                    }));
                }
            }
        } else {
            boss.state = 'COOLDOWN';
            result.velocity = { x: 0, y: 0 };
        }

        return result;
    }
}

export class BossHiveMindBehavior implements IEnemyBehavior {
    update(boss: Enemy, player: Player, ctx: AIContext): AIResult {
        const result = createEmptyResult();
        const dx = player.pos.x - boss.pos.x;
        const dy = player.pos.y - boss.pos.y;
        const angle = Math.atan2(dy, dx);

        result.velocity = { x: Math.cos(angle) * boss.speed, y: Math.sin(angle) * boss.speed };
        boss.attackTimer++;
        if (boss.attackTimer % 160 === 0) {
          for (let i = 0; i < 9; i++) {
            const spawnAngle = (Math.PI * 2 / 9) * i;
            const minion = ctx.spawnEnemy(player, EnemyType.GHOST);
            minion.pos.x = boss.pos.x + Math.cos(spawnAngle) * 60;
            minion.pos.y = boss.pos.y + Math.sin(spawnAngle) * 60;
            result.newEnemies.push(minion);
          }
        }
        if (boss.attackTimer % 7 === 0) {
           const spiralAngle = (boss.attackTimer / 20) + angle;
           result.newProjectiles.push(getProjectile({
                id: Math.random().toString(),
                type: EntityType.PROJECTILE,
                pos: { ...boss.pos },
                velocity: { x: Math.cos(spiralAngle) * 6, y: Math.sin(spiralAngle) * 6 },
                radius: 6,
                color: '#ff0000',
                markedForDeletion: false,
                damage: 8,
                duration: 180,
                pierce: 1,
                knockback: 0,
                isEnemy: true
           }));
        }

        // Sky Fall Attack (Ported from Solar Seraph)
        if (boss.attackTimer % 50 === 0) {
            const leadX = player.pos.x + player.velocity.x * 20;
            const leadY = player.pos.y + player.velocity.y * 20;
            const targetX = leadX + (Math.random() - 0.5) * 150; 
            const targetY = leadY + (Math.random() - 0.5) * 150;

            result.newProjectiles.push(getProjectile({
                id: Math.random().toString(),
                type: EntityType.PROJECTILE,
                pos: { x: targetX, y: targetY - 600 }, 
                velocity: { x: 0, y: 40 }, 
                radius: 40,
                color: '#FF4500', 
                markedForDeletion: false,
                damage: 25,
                duration: 100,
                pierce: 999,
                knockback: 0,
                isEnemy: true,
                skyFallData: { targetY: targetY, poolOnHit: true, hasHit: false }
            }));
        }

        return result;
    }
}

export class BossCyberKrakenBehavior implements IEnemyBehavior {
    update(boss: Enemy, player: Player): AIResult {
        const result = createEmptyResult();
        const dx = player.pos.x - boss.pos.x;
        const dy = player.pos.y - boss.pos.y;
        const angle = Math.atan2(dy, dx);

        boss.attackTimer++;
      
        const IDLE_TIME = 180;
        const CHARGE_TIME = 60;
        const LASER_TIME = 120;
        const STORM_TIME = 60;
      
        const cycleLength = IDLE_TIME + CHARGE_TIME + LASER_TIME + STORM_TIME;
        const cycleTime = boss.attackTimer % cycleLength;
      
        if (cycleTime < IDLE_TIME) {
            result.velocity = { x: Math.cos(angle) * boss.speed, y: Math.sin(angle) * boss.speed };
            if (cycleTime % 90 === 0) {
                result.newProjectiles.push(getProjectile({
                    id: Math.random().toString(),
                    type: EntityType.PROJECTILE,
                    pos: { ...boss.pos },
                    velocity: { x: Math.cos(angle) * 6, y: Math.sin(angle) * 6 },
                    radius: 12,
                    color: '#0000ff',
                    markedForDeletion: false,
                    damage: 15,
                    duration: 200,
                    pierce: 0,
                    knockback: 0,
                    isEnemy: true,
                    homingTargetId: 'player',
                    turnSpeed: 0.05
                }));
            }
        } else if (cycleTime < IDLE_TIME + CHARGE_TIME) {
            result.velocity = { x: 0, y: 0 };
        } else if (cycleTime < IDLE_TIME + CHARGE_TIME + LASER_TIME) {
            result.velocity = { x: 0, y: 0 };
            if (boss.attackTimer % 4 === 0) {
                const spread = (Math.random() - 0.5) * 0.2;
                result.newProjectiles.push(getProjectile({
                    id: Math.random().toString(),
                    type: EntityType.PROJECTILE,
                    pos: { ...boss.pos },
                    velocity: { x: Math.cos(angle + spread) * 12, y: Math.sin(angle + spread) * 12 },
                    radius: 5,
                    color: '#ff0000',
                    markedForDeletion: false,
                    damage: 12,
                    duration: 100,
                    pierce: 0,
                    knockback: 0,
                    isEnemy: true
                }));
            }
        } else {
            result.velocity = { x: 0, y: 0 };
            if (boss.attackTimer % 5 === 0) {
                const spiralArms = 8;
                for(let i=0; i<spiralArms; i++) {
                    const spiralAngle = (boss.attackTimer * 0.1) + (i * Math.PI * 2 / spiralArms);
                    result.newProjectiles.push(getProjectile({
                        id: Math.random().toString(),
                        type: EntityType.PROJECTILE,
                        pos: { ...boss.pos },
                        velocity: { x: Math.cos(spiralAngle) * 5, y: Math.sin(spiralAngle) * 5 },
                        radius: 8,
                        color: '#00ffff',
                        markedForDeletion: false,
                        damage: 20,
                        duration: 150,
                        pierce: 0,
                        knockback: 0,
                        isEnemy: true
                    }));
                }
            }
        }
      
        return result;
    }
}
