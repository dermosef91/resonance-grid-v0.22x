
import { 
    MissionState, MissionType, WaveConfig, Player, MissionEntity, Pickup, Enemy, 
    EnemyType, EntityType, Vector2, Weapon 
} from '../../types';
import { 
    createMissionEntity, createMissionPickup, spawnEnemy, createTextParticle, createCurrency 
} from '../gameLogic';

export interface MissionUpdateResult {
    mission: MissionState;
    isComplete: boolean;
    newEnemies: Enemy[]; // Fully formed enemies ready to add
    newParticles: { pos: Vector2, text: string, color: string, duration?: number }[];
}

export interface MissionPickupResult {
    mission: MissionState;
    isComplete: boolean;
    newPickups: Pickup[];
    newParticles: { pos: Vector2, text: string, color: string, duration?: number }[];
}

export const initMissionState = (wave: WaveConfig, player: Player): { mission: MissionState, entities: MissionEntity[], pickups: Pickup[] } => {
    const m: MissionState = {
        type: wave.missionType,
        description: "Survive",
        progress: 0,
        total: 0,
        isComplete: false,
        targetIds: [],
        customData: {}
    };

    const entities: MissionEntity[] = [];
    const pickups: Pickup[] = [];

    if (m.type === MissionType.SURVIVE) {
        m.total = wave.missionParam; // Duration in seconds
        m.description = "SURVIVE";
    } else if (m.type === MissionType.ELIMINATE) {
        m.total = wave.missionParam;
        m.description = `ELIMINATE TARGETS`;
    } else if (m.type === MissionType.DATA_RUN) {
        m.total = 1; 
        m.stage = 'LOCATE_FRAGMENT';
        m.description = "LOCATE DATA FRAGMENT";
        const angle = Math.random() * Math.PI * 2;
        const dist = 2000; // Increased from 1200
        const spawnPos = { 
            x: player.pos.x + Math.cos(angle) * dist, 
            y: player.pos.y + Math.sin(angle) * dist 
        };
        const fragment = createMissionPickup(spawnPos, 'MISSION_ITEM');
        pickups.push(fragment);
        m.targetIds = [fragment.id];
    } else if (m.type === MissionType.BOSS) {
        m.total = 1;
        m.description = "DEFEAT THE BOSS";
    } else if (m.type === MissionType.KING_OF_THE_HILL) {
        m.total = wave.missionParam; // Ticks required
        m.description = "SECURE THE ZONE";
        const angle = Math.random() * Math.PI * 2;
        const dist = 1200; // Increased from 600
        const zonePos = { x: player.pos.x + Math.cos(angle) * dist, y: player.pos.y + Math.sin(angle) * dist };
        const zone = createMissionEntity(zonePos, 'ZONE');
        entities.push(zone);
        m.targetIds = [zone.id];
    } else if (m.type === MissionType.PAYLOAD_ESCORT) {
        const travelDist = 4000; // Total travel distance
        m.total = travelDist;
        m.description = "ESCORT PAYLOAD";
        
        // Spawn Payload further away (1200 units)
        const spawnDist = 1200;
        const spawnAngle = Math.random() * Math.PI * 2;
        const spawnX = player.pos.x + Math.cos(spawnAngle) * spawnDist;
        const spawnY = player.pos.y + Math.sin(spawnAngle) * spawnDist;
        
        const payload = createMissionEntity({ x: spawnX, y: spawnY }, 'PAYLOAD');
        
        // Determine Destination from Payload position
        const destAngle = Math.random() * Math.PI * 2;
        const destX = spawnX + Math.cos(destAngle) * travelDist;
        const destY = spawnY + Math.sin(destAngle) * travelDist;
        
        payload.destination = { x: destX, y: destY };
        
        // Spawn Station at Destination
        const station = createMissionEntity({ x: destX, y: destY }, 'STATION');
        
        entities.push(payload);
        entities.push(station);
        m.targetIds = [payload.id, station.id];
    } else if (m.type === MissionType.RITUAL_CIRCLE) {
        m.total = 3;
        m.description = "ACTIVATE OBELISKS";
        m.stage = '0'; 
        for(let i=0; i<3; i++) {
            const angle = (Math.PI * 2 / 3) * i;
            const dist = 1000; // Increased from 500
            const obelisk = createMissionEntity({ 
                x: player.pos.x + Math.cos(angle) * dist, 
                y: player.pos.y + Math.sin(angle) * dist 
            }, 'OBELISK');
            entities.push(obelisk);
        }
    } 
    else if (m.type === MissionType.SHADOW_STEP) {
        m.total = wave.missionParam; // Use wave param (e.g. 30s)
        m.description = "SURVIVE (WEAPONS JAMMED)";
    }

    return { mission: m, entities, pickups };
};

export const updateMission = (
    mission: MissionState,
    player: Player,
    missionEntities: MissionEntity[],
    enemies: Enemy[],
    waveTimer: number,
    activeBoss: Enemy | undefined,
    bossesDefeated: Set<string>,
    currentBossType: string | undefined,
    waveIndex: number = 1 // Added waveIndex for scaling
): MissionUpdateResult => {
    const result: MissionUpdateResult = {
        mission: { ...mission },
        isComplete: mission.isComplete,
        newEnemies: [],
        newParticles: []
    };

    if (mission.type === MissionType.SURVIVE) {
        result.mission.progress = Math.floor(waveTimer / 60);
        if (result.mission.progress >= mission.total) result.isComplete = true;
    } 
    else if (mission.type === MissionType.ELIMINATE) {
        // Progress usually updated by kills externally, but we check completion here
        if (mission.progress >= mission.total) result.isComplete = true;
        
        // Check if targets exist
        const currentTargets = enemies.filter(e => e.isMissionTarget).length;
        if (currentTargets === 0 && !result.isComplete) {
            const elite = spawnEnemy(player, EnemyType.ELITE_DRONE, undefined, waveIndex);
            elite.isMissionTarget = true;
            elite.color = '#FF0000';
            elite.health *= 2; 
            elite.maxHealth *= 2;
            result.newEnemies.push(elite);
            result.newParticles.push({ pos: elite.pos, text: "TARGET", color: '#FF0000', duration: 90 });
        }
    } 
    else if (mission.type === MissionType.DATA_RUN) {
        // Data Run Completion Delay Logic
        if (mission.stage === 'UPLOAD_COMPLETE_WAIT') {
            const timer = mission.customData?.uploadTimer || 0;
            if (timer > 0) {
                result.mission.customData = { ...mission.customData, uploadTimer: timer - 1 };
            } else {
                result.isComplete = true;
            }
        }
    }
    else if (mission.type === MissionType.BOSS) {
        if (!activeBoss && currentBossType && bossesDefeated.has(currentBossType)) {
            result.isComplete = true;
        }
    } 
    else if (mission.type === MissionType.KING_OF_THE_HILL) {
        const zone = missionEntities.find(e => e.kind === 'ZONE');
        if (zone) {
            const dx = player.pos.x - zone.pos.x;
            const dy = player.pos.y - zone.pos.y;
            const dist = Math.sqrt(dx*dx + dy*dy);
            if (dist < zone.radius) {
                result.mission.progress++;
                zone.active = true;
            } else {
                zone.active = false;
            }
            if (result.mission.progress >= mission.total) result.isComplete = true;
        }
    } 
    else if (mission.type === MissionType.PAYLOAD_ESCORT) {
        const payload = missionEntities.find(e => e.kind === 'PAYLOAD');
        if (payload && payload.destination) {
            const dx = player.pos.x - payload.pos.x;
            const dy = player.pos.y - payload.pos.y;
            const distToPlayer = Math.sqrt(dx*dx + dy*dy);
            
            // Move payload if close (750px range)
            if (distToPlayer < 750) {
                const moveSpeed = 2;
                const destDx = payload.destination.x - payload.pos.x;
                const destDy = payload.destination.y - payload.pos.y;
                const distToDest = Math.sqrt(destDx*destDx + destDy*destDy);
                
                if (distToDest < 20) {
                    if (!mission.isComplete) {
                        result.isComplete = true;
                        // Changed from '#FFD700' to '#00FF00'
                        result.newParticles.push({ pos: payload.pos, text: "DELIVERED", color: '#00FF00', duration: 120 });
                    }
                } else {
                    payload.pos.x += (destDx / distToDest) * moveSpeed;
                    payload.pos.y += (destDy / distToDest) * moveSpeed;
                }
            }

            // Progress Update
            const destDx = payload.destination.x - payload.pos.x;
            const destDy = payload.destination.y - payload.pos.y;
            const distToDest = Math.sqrt(destDx*destDx + destDy*destDy);
            result.mission.progress = Math.max(0, mission.total - distToDest);
        }
    } 
    else if (mission.type === MissionType.RITUAL_CIRCLE) {
        const obelisks = missionEntities.filter(e => e.kind === 'OBELISK');
        let allActive = true;
        
        obelisks.forEach(obelisk => {
            if (!obelisk.active) {
                allActive = false;
                const dx = player.pos.x - obelisk.pos.x;
                const dy = player.pos.y - obelisk.pos.y;
                // Activation radius 1600 sq (40px)
                if (dx*dx + dy*dy < obelisk.radius * obelisk.radius + 1600) { 
                    obelisk.active = true;
                    result.mission.progress++;
                    result.newParticles.push({ pos: obelisk.pos, text: "ACTIVATED", color: '#00FF00', duration: 90 }); 
                }
            }
        });
        
        if (allActive) {
            result.isComplete = true;
        }
    }
    // --- NEW MISSIONS UPDATE ---
    else if (mission.type === MissionType.SHADOW_STEP) {
        result.mission.progress = Math.floor(waveTimer / 60);
        if (result.mission.progress >= mission.total) result.isComplete = true;
    }

    // Persist completion state to the mission object
    // This ensures that even if mission entities are cleared (skipping their logic blocks),
    // the mission remains flagged as complete in the next frame.
    if (result.isComplete) {
        result.mission.isComplete = true;
    }

    return result;
};

export const handleMissionPickup = (
    mission: MissionState,
    kind: string,
    pickupPos: Vector2,
    player: Player
): MissionPickupResult => {
    const result: MissionPickupResult = {
        mission: { ...mission },
        isComplete: false,
        newPickups: [],
        newParticles: []
    };

    if (kind === 'MISSION_ITEM') {
        // Got the Data Fragment, spawn the Uplink
        result.mission.stage = 'UPLOAD_DATA';
        result.mission.description = "DELIVER TO TERMINAL";
        
        const angle = Math.random() * Math.PI * 2;
        const dist = 1500;
        const spawnPos = { 
            x: player.pos.x + Math.cos(angle) * dist, 
            y: player.pos.y + Math.sin(angle) * dist 
        };
        const zone = createMissionPickup(spawnPos, 'MISSION_ZONE');
        result.newPickups.push(zone);
        result.mission.targetIds = [zone.id];
        
        result.newParticles.push({ pos: player.pos, text: "DATA SECURED", color: '#00FFFF', duration: 90 });
    } else if (kind === 'MISSION_ZONE') {
        // Start waiting sequence instead of immediate completion
        result.mission.stage = 'UPLOAD_COMPLETE_WAIT';
        result.mission.customData = { 
            ...result.mission.customData, 
            uploadTimer: 45 // 45 frames (~0.75s delay)
        };
        result.newParticles.push({ pos: player.pos, text: "UPLOAD COMPLETE", color: '#00FF00', duration: 120 });
    }

    // Also persist completion state for pickups
    if (result.isComplete) {
        result.mission.isComplete = true;
    }

    return result;
};
