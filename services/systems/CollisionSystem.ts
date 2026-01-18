
import { Player, Enemy, Projectile, VisualParticle, TextParticle, EntityType, EnemyType } from '../../types';
import { checkCollision, checkBeamCollision, SpatialHash } from '../PhysicsSystem';
import { handleChainLightning, createTextParticle } from '../gameLogic';
import { COLORS } from '../../constants';
import { getProjectile } from '../objectPools';

export interface CollisionResult {
    playerDamageTaken: number;
    newProjectiles: Projectile[];
    newParticles: (TextParticle | VisualParticle)[];
    lastHitter?: string;
}

export const resolveCollisions = (
    player: Player,
    projectiles: Projectile[],
    grid: SpatialHash,
    enemies: Enemy[] 
): CollisionResult => {
    const result: CollisionResult = {
        playerDamageTaken: 0,
        newProjectiles: [],
        newParticles: []
    };

    projectiles.forEach(proj => {
        if (proj.markedForDeletion) return;

        if (proj.isEnemy) {
            let hit = false;
            if (proj.beamData) hit = checkBeamCollision(proj, player);
            else hit = checkCollision(player, proj);

            if (hit) {
                if (player.invulnerabilityTimer <= 0) {
                    const takenDamage = Math.max(1, proj.damage - player.stats.armor);
                    result.playerDamageTaken += takenDamage;
                    result.lastHitter = proj.sourceWeaponId || "Enemy Projectile";
                    player.invulnerabilityTimer = 30; // Set I-Frames
                }
                
                if (!proj.beamData) proj.markedForDeletion = true;
            }
        } else {
            let nearbyEnemies: Enemy[] = [];
            if (proj.beamData) nearbyEnemies = enemies; 
            else nearbyEnemies = grid.query(proj.pos, proj.radius + 30) as Enemy[];

            for (const enemy of nearbyEnemies) {
                if (enemy.markedForDeletion) continue;

                // --- SPECIAL BOSS COLLISION: AIDO-HWEDO RINGS ---
                if (enemy.enemyType === EnemyType.BOSS_AIDO_HWEDO && enemy.aidoData && !proj.beamData) {
                    const data = enemy.aidoData;
                    const dx = proj.pos.x - enemy.pos.x; const dy = proj.pos.y - enemy.pos.y;
                    const dist = Math.sqrt(dx*dx + dy*dy); const angle = Math.atan2(dy, dx);
                    const r1 = 200; const r2 = 360; const thickness = 25; const gapSize = Math.PI / 4;
                    const checkRingBlock = (r: number, ringAngle: number, strict: boolean = false) => {
                        if (dist > r - thickness && dist < r + thickness) {
                            if (strict) { proj.markedForDeletion = true; result.newParticles.push(createTextParticle(proj.pos, "SHIELD", '#FFAA00')); return true; }
                            let angleDiff = Math.abs(angle - ringAngle); while(angleDiff > Math.PI) angleDiff = Math.abs(angleDiff - Math.PI*2);
                            if (angleDiff > gapSize / 2) { proj.markedForDeletion = true; result.newParticles.push(createTextParticle(proj.pos, "BLOCKED", '#FFAA00')); return true; }
                        }
                        return false;
                    };
                    if (checkRingBlock(r1, data.innerAngle, true)) continue;
                    if (checkRingBlock(r2, data.outerAngle)) continue;
                    if (data.phase2Ring?.active) {
                        const r3 = 530; const p2 = data.phase2Ring; const segments = 4; const segAngle = (Math.PI * 2) / segments; const gapRatio = 0.4; const wallEnd = segAngle * (1 - gapRatio);
                        if (Math.abs(dist - r3) < thickness) {
                            let relAngle = angle - p2.angle; while(relAngle < 0) relAngle += Math.PI*2; while(relAngle >= Math.PI*2) relAngle -= Math.PI*2;
                            const segIndex = Math.floor(relAngle / segAngle); const angleInSeg = relAngle - (segIndex * segAngle);
                            if (angleInSeg < wallEnd || !p2.doorsOpen) { proj.markedForDeletion = true; result.newParticles.push(createTextParticle(proj.pos, "BLOCKED", '#FF4400')); continue; }
                        }
                    }
                }

                let hit = false;
                if (proj.beamData) {
                    if (checkBeamCollision(proj, enemy)) {
                        const weaponId = proj.sourceWeaponId || 'beam';
                        if ((enemy.immuneTimers[weaponId] || 0) <= 0) {
                            hit = true; enemy.immuneTimers[weaponId] = proj.beamData.tickRate;
                        }
                    }
                } else if (proj.mineData?.isMine) {
                    if (proj.mineData.pullRadius > 0) {
                        const dx = proj.pos.x - enemy.pos.x; const dy = proj.pos.y - enemy.pos.y; const distSq = dx * dx + dy * dy;
                        if (distSq < proj.mineData.pullRadius * proj.mineData.pullRadius) {
                            const dist = Math.sqrt(distSq); const pullStrength = 0.5; enemy.pos.x += (dx / dist) * pullStrength; enemy.pos.y += (dy / dist) * pullStrength;
                        }
                    }
                    if (checkCollision(enemy, proj)) {
                        // Avoid explosion on every frame for lingering fields
                        if (proj.sourceWeaponId === 'void_aura' || proj.sourceWeaponId === 'void_wake') { // Lingering types
                             const weaponId = proj.sourceWeaponId || 'area';
                             if ((enemy.immuneTimers[weaponId] || 0) <= 0) {
                                 hit = true; enemy.immuneTimers[weaponId] = 20; // Tick rate
                             }
                        } else {
                            proj.markedForDeletion = true;
                            result.newProjectiles.push(getProjectile({ id: Math.random().toString(), type: EntityType.PROJECTILE, pos: { ...proj.pos }, velocity: { x: 0, y: 0 }, radius: 10, color: '#ffffff', markedForDeletion: false, damage: proj.damage, duration: proj.mineData.lingers ? 60 : 15, pierce: 999, knockback: 8 * player.stats.knockbackMult, isEnemy: false, sourceWeaponId: 'bass_mine_explosion' }));
                            result.newParticles.push(createTextParticle(proj.pos, "DROP!", '#ffaa00'));
                        }
                    }
                } else if (proj.skyFallData && !proj.skyFallData.hasHit) {
                } else if (checkCollision(enemy, proj)) {
                    if (proj.chainData && proj.chainData.hitEntityIds.includes(enemy.id)) hit = false;
                    else hit = true;
                }

                if (hit) {
                    if (proj.hitEnemyIds && proj.hitEnemyIds.includes(enemy.id)) continue;

                    let finalDamage = proj.damage;
                    if (enemy.enemyType === EnemyType.LASER_LOTUS && enemy.state === 'COOLDOWN') finalDamage *= 2;
                    if (enemy.enemyType === EnemyType.BOSS_VANGUARD && enemy.vanguardData) {
                        const phase = enemy.vanguardData.phase; if (phase === 1) finalDamage *= 1.25; else if (phase === 2) finalDamage *= 1.50; else if (phase === 3) finalDamage *= 2.00;
                    }

                    enemy.health -= finalDamage;
                    
                    if (!proj.skyFallData?.isPool && !proj.beamData) {
                        const isLotusWither = enemy.enemyType === EnemyType.LASER_LOTUS && enemy.state === 'COOLDOWN';
                        const isVuln = isLotusWither || (enemy.enemyType === EnemyType.BOSS_VANGUARD && (enemy.vanguardData?.phase || 0) > 0);
                        const color = isVuln ? '#FFD700' : COLORS.white; 
                        // ROUNDED DAMAGE
                        const text = Math.round(finalDamage).toString() + (isVuln ? "!" : "");
                        result.newParticles.push(createTextParticle(enemy.pos, text, color));
                    }

                    if (!proj.hitEnemyIds) proj.hitEnemyIds = [];
                    proj.hitEnemyIds.push(enemy.id);

                    if (proj.stunDuration) {
                        const prevStun = enemy.stunTimer; enemy.stunTimer = Math.max(enemy.stunTimer, proj.stunDuration);
                        if (prevStun <= 0) result.newParticles.push(createTextParticle({ x: enemy.pos.x, y: enemy.pos.y - 10 }, "STUN", '#00FFFF'));
                    }

                    // AUGMENT: RESONANT_FEEDBACK
                    if (proj.customData?.augment === 'RESONANT_FEEDBACK') {
                        result.newProjectiles.push(getProjectile({
                            id: Math.random().toString(), type: EntityType.PROJECTILE, pos: { ...enemy.pos }, velocity: { x: 0, y: 0 }, 
                            radius: 15, color: '#FF4500', markedForDeletion: false, damage: finalDamage * 0.5, duration: 5, pierce: 999, knockback: 0, isEnemy: false, sourceWeaponId: 'kora_spark'
                        }));
                    }

                    if (proj.chainData) {
                        proj.markedForDeletion = true;
                        if (proj.chainData.isStunning) { enemy.stunTimer = 60; result.newParticles.push(createTextParticle({ x: enemy.pos.x, y: enemy.pos.y - 10 }, "STUN", '#00FFFF')); }
                        const chainProjectiles = handleChainLightning(proj, enemy, enemies);
                        result.newProjectiles.push(...chainProjectiles);
                    } else if (proj.pierce > 0) {
                        proj.pierce--;
                        if (enemy.enemyType !== EnemyType.BOSS_AIDO_HWEDO) {
                            const angle = Math.atan2(enemy.pos.y - proj.pos.y, enemy.pos.x - proj.pos.x);
                            enemy.pos.x += Math.cos(angle) * proj.knockback; enemy.pos.y += Math.sin(angle) * proj.knockback;
                        }
                    } else { proj.markedForDeletion = true; }
                }
            }
        }
    });

    return result;
};
