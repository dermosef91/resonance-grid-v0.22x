
import { WeaponBehavior } from '../weaponTypes';
import { EntityType } from '../../../types';
import { getProjectile, getVisualParticle } from '../../objectPools';

export const handleBeam: WeaponBehavior = ({ player, weapon, baseDamage }) => {
    const projectiles = [];
    const isEvolved = weapon.level >= 8;
    let angle = player.rotation;
    if (isEvolved) {
        angle = (Date.now() / 500) % (Math.PI * 2); 
    }
    const beamCount = weapon.count;
    for(let i=0; i<beamCount; i++) {
        let finalAngle = angle;
        if (beamCount > 1) {
            const spread = 0.3;
            finalAngle = angle + (i - (beamCount-1)/2) * spread;
        }
        if (isEvolved && i > 0) {
            finalAngle = angle + (i * Math.PI); 
        }
        projectiles.push(getProjectile({
            id: Math.random().toString(),
            type: EntityType.PROJECTILE,
            pos: { ...player.pos },
            velocity: { x: 0, y: 0 },
            radius: 0,
            color: weapon.color,
            markedForDeletion: false,
            damage: baseDamage,
            duration: 2,
            pierce: 999,
            knockback: 0.5 * player.stats.knockbackMult,
            isEnemy: false,
            sourceWeaponId: weapon.id,
            beamData: {
                angle: finalAngle,
                length: weapon.speed * player.stats.areaMult,
                width: weapon.area * player.stats.areaMult,
                tickRate: 7
            }
        }));
    }
    return projectiles;
};

export const handleBoomerang: WeaponBehavior = ({ player, weapon, targets, baseDamage, baseSpeed, totalCount, onSpawnParticle }) => {
    const projectiles = [];
    let angle = 0;
    if (targets.length > 0) {
        const target = targets[0];
        angle = Math.atan2(target.y - player.pos.y, target.x - player.pos.x);
    } else if (player.velocity.x !== 0 || player.velocity.y !== 0) {
        angle = Math.atan2(player.velocity.y, player.velocity.x);
    } else {
        angle = Math.random() * Math.PI * 2;
    }

    // AUGMENT: ORBITAL_LOCK (Forever Orbit)
    const isOrbital = weapon.augment === 'ORBITAL_LOCK';
    const orbitDur = isOrbital ? 99999 : (weapon.level >= 8 ? 80 : 0);

    // RECOIL LOGIC
    if (!isOrbital) {
        const recoil = 0.8;
        player.velocity.x -= Math.cos(angle) * recoil;
        player.velocity.y -= Math.sin(angle) * recoil;

        // --- SOLAR CHAKRAM FLASH ---
        onSpawnParticle(getVisualParticle({
            id: Math.random().toString(),
            type: EntityType.VISUAL_PARTICLE,
            pos: { x: player.pos.x + Math.cos(angle) * 10, y: player.pos.y + Math.sin(angle) * 10 },
            velocity: { x: 0, y: 0 },
            radius: 0,
            color: '#FFD700',
            markedForDeletion: false,
            life: 5,
            maxLife: 5,
            size: 60 * player.stats.areaMult,
            decay: 0.1,
            shape: 'CIRCLE',
            lightColor: '#FFA500', // Orange-Gold Light
            lightRadius: 180
        }));
    }

    for (let i = 0; i < totalCount; i++) {
        const spread = totalCount > 1 ? ((i / (totalCount - 1)) * Math.PI / 2) - (Math.PI / 4) : 0;
        const finalAngle = angle + spread;
        projectiles.push(getProjectile({
            id: Math.random().toString(),
            type: EntityType.PROJECTILE,
            pos: { ...player.pos },
            velocity: {
                x: Math.cos(finalAngle) * baseSpeed,
                y: Math.sin(finalAngle) * baseSpeed
            },
            radius: 12 * player.stats.areaMult * weapon.area,
            color: isOrbital ? '#FFD700' : weapon.color,
            markedForDeletion: false,
            damage: baseDamage,
            duration: 9999, 
            pierce: 999, 
            knockback: 3 * player.stats.knockbackMult,
            isEnemy: false,
            sourceWeaponId: weapon.id,
            boomerangData: {
                state: 'OUT',
                speed: baseSpeed,
                maxDist: 300 * weapon.area * player.stats.areaMult,
                distTraveled: 0,
                orbitDuration: orbitDur, 
                orbitTimer: 0,
                initialAngle: finalAngle,
                augmented: weapon.augment === 'FRACTAL_SPLIT'
            },
            customData: { augment: weapon.augment }
        }));
    }
    return projectiles;
};

export const handleChain: WeaponBehavior = ({ player, weapon, targets, baseDamage, baseSpeed }) => {
    const projectiles = [];
    if (targets.length > 0) {
        const target = targets[0];
        const angle = Math.atan2(target.y - player.pos.y, target.x - player.pos.x);
        projectiles.push(getProjectile({
           id: Math.random().toString(),
           type: EntityType.PROJECTILE,
           pos: { ...player.pos },
           velocity: {
               x: Math.cos(angle) * baseSpeed,
               y: Math.sin(angle) * baseSpeed
           },
           radius: 3, 
           color: weapon.color,
           markedForDeletion: false,
           damage: baseDamage,
           duration: 40,
           pierce: 0, 
           knockback: 0,
           isEnemy: false,
           sourceWeaponId: weapon.id,
           chainData: {
               bouncesRemaining: weapon.pierce + (weapon.level >= 8 ? 6 : 0),
               hitEntityIds: [],
               range: 400 * weapon.area * player.stats.areaMult,
               isStunning: weapon.level >= 8
           }
        }));
    }
    return projectiles;
};

let trailNodeIndex = 0;

export const handleTrail: WeaponBehavior = ({ player, weapon, baseDamage }) => {
    if (Math.abs(player.velocity.x) < 0.1 && Math.abs(player.velocity.y) < 0.1) {
        return [];
    }

    trailNodeIndex++;
    
    // AUGMENT: UNSTABLE_GROUND (Explosive)
    const isExplosive = weapon.augment === 'UNSTABLE_GROUND';
    const color = isExplosive ? '#FF0055' : weapon.color;

    return [getProjectile({
        id: Math.random().toString(),
        type: EntityType.PROJECTILE,
        pos: { ...player.pos },
        velocity: { x: 0, y: 0 },
        radius: 12 * player.stats.areaMult * weapon.area,
        color: color,
        markedForDeletion: false,
        damage: baseDamage,
        duration: weapon.duration, 
        pierce: 999, 
        knockback: 0, 
        isEnemy: false,
        sourceWeaponId: weapon.id,
        voidWakeData: {
            index: trailNodeIndex,
            explosive: isExplosive
        },
        customData: { augment: weapon.augment }
    })];
};
