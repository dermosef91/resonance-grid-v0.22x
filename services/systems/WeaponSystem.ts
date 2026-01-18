
import { Player, Enemy, Projectile, Vector2, VisualParticle } from '../../types';
import { getNearestEnemy, getNearestEnemies } from '../PhysicsSystem';
import { createProjectile } from '../gameLogic';

export const updateWeapons = (
    player: Player,
    enemies: Enemy[],
    activeProjectiles: Projectile[],
    onSpawnParticle?: (p: VisualParticle) => void
): Projectile[] => {
    
    const newProjectiles: Projectile[] = [];
    const particles: VisualParticle[] = [];

    // Filter expired weapons (temporary pickups)
    player.weapons.forEach(w => {
        if (w.currentCooldown <= 0) {
            let targets: Vector2[] = [];
            const totalCount = w.count + player.stats.projectileCountFlat;
            
            // Calculate active projectiles for this weapon to prevent over-spawning (Orbital Lock)
            const activeCount = activeProjectiles.filter(p => p.sourceWeaponId === w.id && !p.markedForDeletion).length;

            // Target Selection Logic
            if (w.id === 'spirit_lance') {
                const rangeLimitSq = 1200 * 1200;
                
                // Priority 1: Mission Targets
                const priorityTargets = enemies
                    .filter(e => e.isMissionTarget && !e.markedForDeletion && e.health > 0)
                    .map(e => ({ enemy: e, distSq: (e.pos.x - player.pos.x)**2 + (e.pos.y - player.pos.y)**2 }))
                    .filter(item => item.distSq <= rangeLimitSq)
                    .sort((a, b) => a.distSq - b.distSq)
                    .map(item => item.enemy);

                const pickedEnemies: Enemy[] = [];
                for (const t of priorityTargets) {
                    if (pickedEnemies.length < totalCount) pickedEnemies.push(t); 
                    else break;
                }
                
                if (pickedEnemies.length < totalCount) {
                    const remaining = totalCount - pickedEnemies.length;
                    const excludeIds = pickedEnemies.map(e => e.id);
                    const nearest = getNearestEnemies(player, enemies, remaining, excludeIds);
                    pickedEnemies.push(...nearest);
                }
                targets = pickedEnemies.map(e => e.pos);
            } 
            else if (w.id === 'nanite_swarm' && w.augment === 'HUNTER_PROTOCOL') {
                const candidates = enemies.filter(e => !e.markedForDeletion && e.health > 0);
                if (candidates.length > 0) {
                    candidates.sort((a, b) => b.health - a.health); // Descending HP
                    targets.push({ ...candidates[0].pos, _id: candidates[0].id } as any);
                }
            }
            else if (w.id === 'cyber_kora') {
                if (enemies.length > 0) {
                    const randomEnemy = enemies[Math.floor(Math.random() * enemies.length)];
                    targets.push(randomEnemy.pos);
                }
            } 
            else {
                const t = getNearestEnemy(player, enemies);
                if (t) targets.push(t.pos);
            }

            if ((w.type === 'PROJECTILE' || w.type === 'HOMING' || w.type === 'CHAIN') && targets.length === 0) {
                return;
            }

            const created = createProjectile(w, player, targets, particles, activeCount);
            newProjectiles.push(...created);
            
            w.currentCooldown = w.cooldown * player.stats.cooldownMult;
        } else {
            w.currentCooldown--;
        }
    });

    if (onSpawnParticle && particles.length > 0) {
        particles.forEach(p => onSpawnParticle(p));
    }

    return newProjectiles;
};
