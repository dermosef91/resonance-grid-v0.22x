
import React, { useCallback, useEffect, useRef } from 'react';
import { 
    GameStatus, Player, Enemy, Projectile, Pickup, TextParticle, VisualParticle, 
    Weapon, UpgradeOption, EntityType, EnemyType, MetaState, MissionState, MissionType, MissionEntity, WaveConfig, ColorPalette, TutorialStep, Shockwave, LandscapeConfig
} from '../types';
import { CANVAS_WIDTH, CANVAS_HEIGHT, COLORS, PLAYER_BASE_STATS, ZOOM_LEVEL, BALANCE } from '../constants';
import { 
    spawnEnemy, createXP, createCurrency, createHealthPickup, 
    createSupplyDrop, createTextParticle, createShatterParticles, createBossDeathExplosion 
} from '../services/gameLogic';
import { checkCollision } from '../services/PhysicsSystem';
import { inputSystem } from '../services/InputSystem';
import { audioEngine } from '../services/audioEngine';
import { renderGame } from '../services/renderService';
import { lerpPaletteColors } from '../services/renderUtils';
import { 
    BASE_WEAPONS, BASE_ARTIFACTS, WEAPON_UPGRADE_TABLE, 
    GLITCH_UPGRADES, BIOMES, getWavePalette 
} from '../services/gameData';
import { saveMetaState, resetMetaState as wipeSave } from '../services/persistence';
import { trackEvent } from '../services/trackingService';
import { projectilePool, visualParticlePool, textParticlePool, getProjectile, getVisualParticle } from '../services/objectPools';

// --- SYSTEMS ---
import { updatePlayer } from '../services/systems/PlayerSystem';
import { updateWeapons } from '../services/systems/WeaponSystem';
import { updateProjectiles } from '../services/systems/ProjectileSystem';
import { updateEnemies } from '../services/systems/EnemySystem';
import { resolveCollisions } from '../services/systems/CollisionSystem';
import { updatePickups } from '../services/systems/PickupSystem';
import { initMissionState, updateMission, handleMissionPickup } from '../services/systems/MissionSystem';

// --- STATE HOOK ---
import { useGameState } from './useGameState';

// Define population caps for specific enemies
const ENEMY_CAPS: Partial<Record<EnemyType, number>> = {
    [EnemyType.TANK]: 25,
    [EnemyType.BINARY_SENTINEL]: 10,
    [EnemyType.SWARMER]: 50,
    [EnemyType.LASER_LOTUS]: 10
};

const MAX_GLOBAL_ENEMIES = 50;

export const useGameEngine = (
    canvasRef: React.RefObject<HTMLCanvasElement>,
    metaState: MetaState,
    setMetaState: React.Dispatch<React.SetStateAction<MetaState>>
) => {
  // Destructure everything from the Game State Hook
  const {
      playerRef, enemiesRef, projectilesRef, pickupsRef, particlesRef, missionEntitiesRef, shockwavesRef,
      wavesRef, cameraRef, frameRef, spawnTimerRef, scoreRef, killsRef, waveIndexRef, waveTimerRef,
      screenShakeRef, dropsCounterRef, sessionCurrencyRef, bossesDefeatedRef, spatialHashRef,
      lastDamageSourceRef, runIdRef, hitStopRef, glitchIntensityRef, currentPaletteRef, targetPaletteRef,
      sourcePaletteRef, transitionProgressRef,
      missionRef, missionCompleteTimerRef, levelUpProcessingRef, levelUpTimerRef, nextStatusRef,
      tutorialTimerRef,
      
      status, setStatus,
      levelUpOptions, setLevelUpOptions,
      uiStats, setUiStats,
      activeBoss, setActiveBoss,
      waveInfo, setWaveInfo,
      inventory, setInventory,
      artifacts, setArtifacts,
      gameOverInfo, setGameOverInfo,
      showDebug, setShowDebug,
      isMissionReward, setIsMissionReward,
      tutorialStep, setTutorialStep,
      augmentTarget, setAugmentTarget, // NEW: Augment state
      
      resetRefs
  } = useGameState(metaState);

  useEffect(() => {
    inputSystem.init();
    const handleKeyDown = (e: KeyboardEvent) => {
        if (e.key === 'ß') setShowDebug(prev => !prev);
        if (e.key === 'Escape') togglePause();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => { 
        inputSystem.cleanup();
        window.removeEventListener('keydown', handleKeyDown);
    };
  }, []);
  
  useEffect(() => {
    if (status === 'MENU') {
        audioEngine.stop();
    } else if (status === 'LEVEL_UP' || status === 'MISSION_COMPLETE' || status === 'AUGMENT_SELECT') {
        audioEngine.setProfile('TRIBAL');
    } else {
        audioEngine.setProfile('INDUSTRIAL');
    }
  }, [status]);

  const togglePause = useCallback(() => {
      setStatus(prev => {
          if (prev === 'PLAYING') return 'PAUSED';
          if (prev === 'PAUSED') return 'PLAYING';
          return prev;
      });
  }, []);

  const addEnemies = useCallback((newEnemies: Enemy[]) => {
      const candidates: Enemy[] = [];
      
      newEnemies.forEach(e => {
          const cap = ENEMY_CAPS[e.enemyType];
          if (cap !== undefined) {
              const currentCount = enemiesRef.current.filter(existing => existing.enemyType === e.enemyType && !existing.markedForDeletion).length;
              const pendingCount = candidates.filter(pending => pending.enemyType === e.enemyType).length;
              if (currentCount + pendingCount >= cap) return;
          }
          candidates.push(e);
      });

      if (candidates.length === 0) return;

      const currentValid = enemiesRef.current.filter(e => !e.markedForDeletion);
      const effectiveLimit = missionRef.current.type === MissionType.KING_OF_THE_HILL ? 30 : MAX_GLOBAL_ENEMIES;
      const totalAfter = currentValid.length + candidates.length;
      
      if (totalAfter > effectiveLimit) {
          const toRemove = totalAfter - effectiveLimit;
          let removedCount = 0;
          
          const cam = cameraRef.current;
          const vW = window.innerWidth / ZOOM_LEVEL;
          const vH = window.innerHeight / ZOOM_LEVEL;
          const margin = 100;
          const l = cam.x - margin; const r = cam.x + vW + margin; const t = cam.y - margin; const b = cam.y + vH + margin;

          const isOnScreen = (e: Enemy) => e.pos.x + e.radius > l && e.pos.x - e.radius < r && e.pos.y + e.radius > t && e.pos.y - e.radius < b;

          for (const e of enemiesRef.current) {
              if (removedCount >= toRemove) break;
              if (!e.markedForDeletion && !e.isBoss && !e.isMissionTarget) {
                  if (!isOnScreen(e)) {
                      e.markedForDeletion = true;
                      removedCount++;
                  }
              }
          }
          
          if (removedCount < toRemove) {
              const keepCount = candidates.length - (toRemove - removedCount);
              if (keepCount < candidates.length) candidates.length = Math.max(0, keepCount);
          }
      }
      
      if (candidates.length > 0) enemiesRef.current.push(...candidates);
  }, []);

  const initMission = (waveIndex: number) => {
      const wave = wavesRef.current[waveIndex];
      if (!wave) return; 
      const { mission, entities, pickups } = initMissionState(wave, playerRef.current);
      missionRef.current = mission;
      missionEntitiesRef.current = entities;
      pickupsRef.current.push(...pickups);
      missionCompleteTimerRef.current = 0;
      if (mission.type === MissionType.SHADOW_STEP) {
          screenShakeRef.current = 25;
          particlesRef.current.push(createTextParticle(playerRef.current.pos, "WEAPONS JAMMED", '#FF4400', 120));
          particlesRef.current.push(...createShatterParticles(playerRef.current.pos, '#FFFFFF', 10, 5));
      }
      
      // Update Target Palette Logic for Transitions
      const newPalette = getWavePalette(wave.id);
      if (newPalette !== targetPaletteRef.current) {
          sourcePaletteRef.current = targetPaletteRef.current;
          targetPaletteRef.current = newPalette;
          transitionProgressRef.current = 0;
      }
  };

  const resetGame = useCallback(() => {
      resetRefs(); 
      initMission(0);
      setUiStats({ health: 100, maxHealth: 100, level: 1, xp: 0, nextXp: 10, score: 0, currency: 0, runTime: 0 });
      setWaveInfo({ id: 1, mission: { ...missionRef.current } });
      setActiveBoss(null);
      setInventory([...playerRef.current.weapons]);
      setArtifacts([...playerRef.current.artifacts]);
      setGameOverInfo(null);
      if (metaState.runsCompleted === 0) {
          setTutorialStep('MOVE');
          tutorialTimerRef.current = 0;
      } else {
          setTutorialStep('NONE');
      }
  }, [metaState, resetRefs]); 

  const startGame = useCallback(() => {
      resetGame();
      setStatus('PLAYING');
      audioEngine.start(); 
      trackEvent(runIdRef.current, 'RUN_START', playerRef.current, metaState, 1, 0);
  }, [resetGame, metaState]);

  const handleAdReward = useCallback(() => {
      if (!gameOverInfo) return;
      const bonus = gameOverInfo.chipsEarned;
      const newState = { ...metaState, currency: metaState.currency + bonus };
      setMetaState(newState);
      saveMetaState(newState);
      setGameOverInfo(prev => prev ? ({ ...prev, chipsEarned: prev.chipsEarned * 2 }) : null);
      trackEvent(runIdRef.current, 'LOOT_PICKUP', playerRef.current, newState, waveIndexRef.current, bonus, { type: 'AD_REWARD' });
  }, [gameOverInfo, metaState, setMetaState]);

  const applyAugment = useCallback((augmentId: string) => {
      if (!augmentTarget) return;
      
      const weapon = playerRef.current.weapons.find(w => w.id === augmentTarget.id);
      if (weapon) {
          weapon.level++; // Apply Level 5 bump
          weapon.augment = augmentId;
          
          // Re-apply Level 5 upgrade logic if exists in table (stats)
          const progression = WEAPON_UPGRADE_TABLE[weapon.id]?.[5];
          if (progression) progression.apply(weapon);
          
          // Visuals
          particlesRef.current.push(createTextParticle(playerRef.current.pos, "SYSTEM MODULATED", '#00FFFF', 90));
          screenShakeRef.current += 15;
          
          // Update Inventory UI
          setInventory([...playerRef.current.weapons]);
      }
      
      setAugmentTarget(null);
      setStatus(nextStatusRef.current);
      nextStatusRef.current = 'PLAYING';
      setIsMissionReward(false);
  }, [augmentTarget]);

  const generateUpgrades = useCallback(() => {
    const player = playerRef.current;
    const candidates: UpgradeOption[] = [];
    
    const isUnlocked = (id: string) => {
        const baseW = BASE_WEAPONS[id];
        const baseA = BASE_ARTIFACTS[id];
        const item = baseW || baseA;
        if (!item) return false;
        if (item.unlockReq || item.unlockCost) {
            return metaState.unlockedItems.includes(id);
        }
        return true;
    };

    if (player.weapons.length < 3) {
      const ownedIds = player.weapons.map(w => w.id);
      const availableNew = Object.values(BASE_WEAPONS).filter(w => !ownedIds.includes(w.id) && isUnlocked(w.id));
      availableNew.forEach(w => {
        candidates.push({
          id: `new_${w.id}`, name: w.name, description: `New Weapon: ${w.description}`,
          type: 'WEAPON_NEW', rarity: w.id === 'ancestral_resonance' ? 'LEGENDARY' : 'RARE', weaponId: w.id, color: w.color,
          apply: (p) => { p.weapons.push({ ...BASE_WEAPONS[w.id] }); }
        });
      });
    }
    
    player.weapons.forEach(w => {
      // FIX: Do not offer upgrades for temporary weapons (e.g. from Supply Drops)
      if (w.expiresAt) return;

      const nextLevel = w.level + 1;
      
      // CHECK FOR AUGMENT TRIGGER AT LEVEL 5 (Was 4)
      if (nextLevel === 5) {
          candidates.push({
              id: `upgrade_${w.id}_augment`,
              name: `${w.name} Lv 5`,
              description: "SYSTEM MODULATION AVAILABLE. Select for specialized upgrade path.",
              type: 'AUGMENT_TRIGGER',
              rarity: 'UNCOMMON',
              weaponId: w.id,
              color: w.color,
              apply: (p) => {
                  setAugmentTarget(w);
                  setStatus('AUGMENT_SELECT');
              }
          });
          return;
      }

      const progression = WEAPON_UPGRADE_TABLE[w.id]?.[nextLevel];
      if (progression) {
        let rarity: 'COMMON' | 'UNCOMMON' | 'RARE' | 'LEGENDARY' = 'COMMON';
        if (nextLevel === 8) rarity = 'LEGENDARY';
        else if (nextLevel === 6 || nextLevel === 7) rarity = 'RARE';
        else if (nextLevel === 3 || nextLevel === 4) rarity = 'UNCOMMON'; // Level 4 now Uncommon

        candidates.push({
          id: `upgrade_${w.id}`, name: `${w.name} Lv ${nextLevel}`, description: progression.desc,
          type: 'WEAPON_UPGRADE', rarity: rarity, weaponId: w.id, color: w.color,
          apply: (p) => { const weapon = p.weapons.find(pw => pw.id === w.id); if (weapon) { weapon.level++; progression.apply(weapon); } }
        });
      } else if (w.level >= 8) {
        candidates.push({
          id: `upgrade_${w.id}_overclock`, name: `${w.name} Lv ${nextLevel}`, description: "OVERCLOCK: +10% Damage",
          type: 'WEAPON_UPGRADE', rarity: 'COMMON', weaponId: w.id, color: w.color,
          apply: (p) => { const weapon = p.weapons.find(pw => pw.id === w.id); if (weapon) { weapon.level++; weapon.damage *= 1.1; } }
        });
      }
    });
    
    if (player.artifacts.length < 3) {
        const availableArtifacts = Object.values(BASE_ARTIFACTS).filter(a => !player.artifacts.includes(a.id) && isUnlocked(a.id));
        availableArtifacts.forEach(a => candidates.push(a));
    }
    
    candidates.push(...GLITCH_UPGRADES);
    candidates.push({ id: 'heal', name: 'Ancestral Mending', description: 'Heal 50% Health', type: 'STAT', rarity: 'COMMON', color: '#00ff00', apply: (p) => { p.health = Math.min(p.maxHealth, p.health + p.maxHealth * 0.5); p.healthPulseTimer = 15; } });
    candidates.push({ id: 'speed', name: 'Rhythm Stride', description: '10% increased Movement and Projectile Speed', type: 'STAT', rarity: 'COMMON', color: '#33ccff', apply: (p) => { p.stats.speedMult += 0.1; p.speed = PLAYER_BASE_STATS.speed * p.stats.speedMult; } });
    candidates.push({ id: 'might', name: 'Warrior Spirit', description: '+15% Damage on all weapons', type: 'STAT', rarity: 'COMMON', color: '#ff9900', apply: (p) => { p.stats.damageMult += 0.15; } });
    candidates.push({ id: 'area', name: 'Cosmic Expansion', description: '15% increased projectile/aura radius on all weapons', type: 'STAT', rarity: 'COMMON', color: '#aa00ff', apply: (p) => { p.stats.areaMult += 0.15; } });
    candidates.push({ id: 'magnet_boost', name: 'Magnetic Field', description: '+15% Item Pickup Range', type: 'STAT', rarity: 'COMMON', color: '#00ccff', apply: (p) => { p.stats.magnetMult += 0.15; p.magnetRadius = PLAYER_BASE_STATS.magnetRadius * p.stats.magnetMult; } });
    candidates.push({ id: 'instant_chips', name: 'Wealth Subroutine', description: '+20 Data Chips', type: 'STAT', rarity: 'COMMON', color: '#FFD700', apply: (p) => { sessionCurrencyRef.current += 20; } });
    
    const WEIGHTS: Record<string, number> = { 'COMMON': 50, 'UNCOMMON': 30, 'RARE': 15, 'LEGENDARY': 5, 'GLITCH': 1 };
    
    const selected: UpgradeOption[] = [];
    const pool = [...candidates];
    for (let i = 0; i < 3; i++) {
        if (pool.length === 0) break;
        const totalWeight = pool.reduce((acc, opt) => acc + (WEIGHTS[opt.rarity] || 10), 0);
        let randomVal = Math.random() * totalWeight;
        const pickedIndex = pool.findIndex(opt => { const w = WEIGHTS[opt.rarity] || 10; if (randomVal < w) return true; randomVal -= w; return false; });
        if (pickedIndex !== -1) { selected.push(pool[pickedIndex]); pool.splice(pickedIndex, 1); }
    }
    setLevelUpOptions(selected);
  }, [metaState]);
  
  const selectUpgrade = (opt: UpgradeOption) => { 
      opt.apply(playerRef.current);
      // If augment triggered, we stay in appropriate state
      if (opt.type !== 'AUGMENT_TRIGGER') {
          setStatus(nextStatusRef.current);
          nextStatusRef.current = 'PLAYING';
          setIsMissionReward(false);
      }
  };
  
  const generateDebugOptions = useCallback((): UpgradeOption[] => {
    const player = playerRef.current;
    const opts: UpgradeOption[] = [];
    Object.values(BASE_WEAPONS).forEach(w => {
        const existing = player.weapons.find(pw => pw.id === w.id);
        
        // Debug cheat to jump straight to Augment (4->5)
        if (existing && existing.level === 4) {
             opts.push({
                id: `debug_${w.id}_augment`,
                name: `${w.name} (Lvl 4 -> 5 AUGMENT)`,
                description: "TRIGGER AUGMENT SELECTION",
                type: 'AUGMENT_TRIGGER',
                rarity: 'UNCOMMON',
                color: w.color,
                apply: (p) => {
                    setAugmentTarget(existing);
                    setStatus('AUGMENT_SELECT');
                    setShowDebug(false);
                }
            });
            return;
        }

        const name = existing ? `${w.name} (Lvl ${existing.level} -> ${existing.level+1})` : `Add ${w.name}`;
        opts.push({
            id: `debug_${w.id}`, name, description: existing ? "Force level up" : "Force unlock/add", type: 'WEAPON_NEW', rarity: 'COMMON', color: w.color,
            apply: (p) => {
                 const weapon = p.weapons.find(pw => pw.id === w.id);
                 if (weapon) {
                     weapon.level++;
                     const progression = WEAPON_UPGRADE_TABLE[w.id]?.[weapon.level];
                     if (progression) progression.apply(weapon); else weapon.damage *= 1.1;
                 } else { p.weapons.push({ ...BASE_WEAPONS[w.id] }); }
            }
        });
    });
    Object.values(BASE_ARTIFACTS).forEach(a => { if (!player.artifacts.includes(a.id)) opts.push(a); });
    GLITCH_UPGRADES.forEach(g => opts.push(g));
    opts.push({ id: 'heal_full', name: 'Heal Full', description: 'Heal 100%', type: 'STAT', rarity: 'COMMON', color: '#00ff00', apply: (p) => { p.health = p.maxHealth; p.healthPulseTimer = 15; } });
    opts.push({ id: 'extra_life', name: '+1 Life', description: 'Add Extra Life', type: 'STAT', rarity: 'LEGENDARY', color: '#FF0088', apply: (p) => { p.extraLives += 1; } });
    opts.push({ id: 'level_up_cheat', name: 'Force Level Up', description: '+1 Level', type: 'STAT', rarity: 'COMMON', color: '#ffffff', apply: (p) => { p.level++; p.xp = 0; p.nextLevelXp = Math.floor(p.nextLevelXp * BALANCE.XP_GROWTH_RATE); } });
    opts.push({ id: 'currency_1000', name: '+1000 Chips', description: 'Add Currency', type: 'STAT', rarity: 'LEGENDARY', color: '#FFD700', apply: (p) => { sessionCurrencyRef.current += 1000; } });
    opts.push({ id: 'complete_mission', name: 'FORCE MISSION COMPLETE', description: 'Advance to next wave', type: 'GLITCH', rarity: 'GLITCH', color: '#00ffff', apply: (p) => { missionRef.current.isComplete = true; } });
    opts.push({ id: 'reset_save', name: 'RESET SAVE', description: 'Delete data & Reload', type: 'GLITCH', rarity: 'GLITCH', color: '#ff0000', apply: (p) => { wipeSave(); } });
    return opts;
  }, []);

  const handleDebugSpawn = (type: EnemyType) => {
      const player = playerRef.current;
      const angle = Math.random() * Math.PI * 2;
      const dist = type === EnemyType.BOSS_AIDO_HWEDO ? 900 : 300;
      const spawnPos = { x: player.pos.x + Math.cos(angle) * dist, y: player.pos.y + Math.sin(angle) * dist };
      addEnemies([spawnEnemy(player, type, spawnPos, waveIndexRef.current + 1)]);
      particlesRef.current.push(createTextParticle(spawnPos, "DEBUG SPAWN", '#ff00ff'));
  };

  const handleDebugMission = (type: MissionType) => {
      missionEntitiesRef.current = [];
      pickupsRef.current = pickupsRef.current.filter(p => p.kind !== 'MISSION_ITEM' && p.kind !== 'MISSION_ZONE');
      const dummyWave: WaveConfig = { id: waveIndexRef.current + 1, spawnRate: 20, types: [EnemyType.DRONE], missionType: type, missionParam: 60 };
      if (type === MissionType.ELIMINATE) dummyWave.missionParam = 5;
      if (type === MissionType.KING_OF_THE_HILL) dummyWave.missionParam = 1000;
      if (type === MissionType.SHADOW_STEP) dummyWave.missionParam = 30;
      const { mission, entities, pickups } = initMissionState(dummyWave, playerRef.current);
      missionRef.current = mission;
      missionEntitiesRef.current = entities;
      pickupsRef.current.push(...pickups);
      setWaveInfo(prev => ({ ...prev, mission: { ...mission } }));
      particlesRef.current.push(createTextParticle(playerRef.current.pos, `MISSION: ${type}`, '#00FFFF', 120));
  };

  const gameOver = useCallback(() => {
      const newRuns = metaState.runsCompleted + 1;
      const newBosses: string[] = Array.from(new Set<string>([...metaState.bossesDefeated, ...(Array.from(bossesDefeatedRef.current) as string[])]));
      const wavesWon = waveIndexRef.current;
      const newMaxWave = Math.max(metaState.maxWaveCompleted || 0, wavesWon);
      const newlyUnlocked: string[] = [];
      const newAvailable: string[] = [];
      const nextUnlocked = new Set<string>(metaState.unlockedItems);
      const allItems = [...Object.values(BASE_WEAPONS), ...Object.values(BASE_ARTIFACTS)];
      
      allItems.forEach(item => {
          if (metaState.unlockedItems.includes(item.id)) return;
          let reqMet = true;
          if (item.unlockReq) {
               if (item.unlockReq.type === 'RUNS') reqMet = newRuns >= (item.unlockReq.value as number);
               else if (item.unlockReq.type === 'BOSS') reqMet = newBosses.includes(item.unlockReq.value as string);
               else if (item.unlockReq.type === 'WAVE') reqMet = newMaxWave >= (item.unlockReq.value as number);
          }
          if (reqMet) {
              if (item.unlockCost && item.unlockCost > 0) {
                  let prevReqMet = true;
                  if (item.unlockReq) {
                      if (item.unlockReq.type === 'RUNS') prevReqMet = metaState.runsCompleted >= (item.unlockReq.value as number);
                      else if (item.unlockReq.type === 'BOSS') prevReqMet = metaState.bossesDefeated.includes(item.unlockReq.value as string);
                      else if (item.unlockReq.type === 'WAVE') prevReqMet = (metaState.maxWaveCompleted || 0) >= (item.unlockReq.value as number);
                  }
                  if (!prevReqMet) newAvailable.push(item.id);
              } else {
                  nextUnlocked.add(item.id);
                  newlyUnlocked.push(item.id);
              }
          }
      });

      const newState: MetaState = {
          currency: metaState.currency + sessionCurrencyRef.current,
          runsCompleted: newRuns,
          bossesDefeated: newBosses,
          unlockedItems: Array.from(nextUnlocked),
          permanentUpgrades: metaState.permanentUpgrades,
          maxWaveCompleted: newMaxWave
      };
      
      trackEvent(runIdRef.current, 'DEATH', playerRef.current, metaState, waveIndexRef.current + 1, sessionCurrencyRef.current, { causeOfDeath: lastDamageSourceRef.current });
      setMetaState(newState);
      saveMetaState(newState);
      hitStopRef.current = 0;
      glitchIntensityRef.current = 0;
      screenShakeRef.current = 0;
      setGameOverInfo({ score: scoreRef.current, level: playerRef.current.level, wave: waveIndexRef.current + 1, chipsEarned: sessionCurrencyRef.current, newUnlocks: newlyUnlocked, newAvailable: newAvailable });
      setStatus('GAME_OVER');
      audioEngine.stop();
  }, [metaState, setMetaState]);

  const checkPlayerDeath = () => {
      const player = playerRef.current;
      if (player.health <= 0) {
          if (player.extraLives > 0) {
              player.extraLives--;
              player.health = player.maxHealth;
              player.healthPulseTimer = 20;
              particlesRef.current.push(createTextParticle(player.pos, "SYSTEM RESTORED", '#FF0088', 90));
              screenShakeRef.current = 20;
              projectilesRef.current.push(getProjectile({ id: Math.random().toString(), type: EntityType.PROJECTILE, pos: { ...player.pos }, velocity: { x: 0, y: 0 }, radius: 150, color: '#FF0088', markedForDeletion: false, damage: 2000, duration: 5, pierce: 999, knockback: 60, isEnemy: false, sourceWeaponId: 'revival_blast' }));
          } else { gameOver(); }
      }
  };

  const getNextMissionInfo = useCallback(() => {
        const nextWave = wavesRef.current[waveIndexRef.current + 1];
        if (!nextWave) return null;
        let desc = "SURVIVE"; 
        if (nextWave.missionType === MissionType.ELIMINATE) desc = "ELIMINATE TARGETS";
        if (nextWave.missionType === MissionType.DATA_RUN) desc = "LOCATE AND UPLOAD DATA";
        if (nextWave.missionType === MissionType.BOSS) desc = "DEFEAT THE BOSS";
        if (nextWave.missionType === MissionType.KING_OF_THE_HILL) desc = "SECURE THE ZONE";
        if (nextWave.missionType === MissionType.PAYLOAD_ESCORT) desc = "ESCORT PAYLOAD";
        if (nextWave.missionType === MissionType.RITUAL_CIRCLE) desc = "ACTIVATE OBELISKS";
        if (nextWave.missionType === MissionType.SHADOW_STEP) desc = "SURVIVE (WEAPONS JAMMED)";
        return { type: nextWave.missionType, description: desc };
  }, []);

  const advanceWave = useCallback(() => {
    const runWaves = wavesRef.current;
    enemiesRef.current = enemiesRef.current.filter(e => !e.isBoss);
    setActiveBoss(null);
    missionEntitiesRef.current = [];
    waveIndexRef.current++;
    waveTimerRef.current = 0;
    const nextWave = runWaves[waveIndexRef.current];
    if (nextWave) {
        audioEngine.setWave(nextWave.id);
        initMission(waveIndexRef.current);
        if (nextWave.boss) {
            addEnemies([spawnEnemy(playerRef.current, nextWave.boss, undefined, waveIndexRef.current + 1)]);
            particlesRef.current.push(createTextParticle(playerRef.current.pos, "WARNING: ANOMALY DETECTED", '#ff0000', 120));
        }
    }
    setStatus('PLAYING');
  }, [addEnemies]);

  const update = useCallback(() => {
    if (status !== 'PLAYING' || showDebug) return;
    const player = playerRef.current;
    const camera = cameraRef.current;
    const grid = spatialHashRef.current;
    const winW = window.innerWidth;
    const winH = window.innerHeight;
    const mission = missionRef.current; 

    // --- SHOCKWAVE UPDATE ---
    const keptShockwaves: Shockwave[] = [];
    shockwavesRef.current.forEach(sw => { sw.time++; if (sw.time < sw.maxDuration) keptShockwaves.push(sw); });
    shockwavesRef.current = keptShockwaves;

    // --- LEVEL UP TRANSITION CHECK ---
    if (levelUpProcessingRef.current) {
        levelUpTimerRef.current++;
        if (levelUpTimerRef.current > 10) {
             player.level++;
             player.xp -= player.nextLevelXp;
             player.nextLevelXp = Math.floor(player.nextLevelXp * BALANCE.XP_GROWTH_RATE);
             setStatus('LEVEL_UP');
             generateUpgrades();
             levelUpProcessingRef.current = false;
        }
        return;
    }

    if (screenShakeRef.current > 0) screenShakeRef.current--;
    
    // --- PALETTE TRANSITION UPDATE ---
    if (transitionProgressRef.current < 1.0) {
        transitionProgressRef.current = Math.min(1.0, transitionProgressRef.current + 0.01);
    }
    
    const progress = transitionProgressRef.current;
    
    // Construct blended palette for this frame
    const blendedColors = lerpPaletteColors(sourcePaletteRef.current, targetPaletteRef.current, progress);
    const blendedLandscape: LandscapeConfig = {
        ...sourcePaletteRef.current.landscape,
        secondary: targetPaletteRef.current.landscape,
        blendFactor: progress
    };
    
    // Assign to currentPaletteRef for consumption by renderService
    currentPaletteRef.current = {
        ...blendedColors,
        landscape: blendedLandscape
    };

    const inputVec = inputSystem.getMoveVector();
    updatePlayer(player, inputVec, frameRef.current, mission.type);
    
    camera.x = player.pos.x - (winW / ZOOM_LEVEL) / 2; camera.y = player.pos.y - (winH / ZOOM_LEVEL) / 2;
    
    if (tutorialStep === 'MOVE') {
        if (player.distanceTraveled > 50) {
            tutorialTimerRef.current++;
            if (tutorialTimerRef.current > 60) setTutorialStep('COMBAT');
        }
    } else if (tutorialStep === 'COMBAT') { if (killsRef.current > 0) setTutorialStep('COLLECT');
    } else if (tutorialStep === 'COLLECT') { if (player.xp > 0) setTutorialStep('NONE'); }

    const runWaves = wavesRef.current;
    const currentWave = runWaves[Math.min(waveIndexRef.current, runWaves.length - 1)];
    waveTimerRef.current++;
    const activeBossEntity = enemiesRef.current.find(e => e.isBoss);
    const missionResult = updateMission(missionRef.current, player, missionEntitiesRef.current, enemiesRef.current, waveTimerRef.current, activeBossEntity, bossesDefeatedRef.current, currentWave.boss, waveIndexRef.current + 1);
    missionRef.current = missionResult.mission;
    addEnemies(missionResult.newEnemies);
    missionResult.newParticles.forEach(p => particlesRef.current.push(createTextParticle(p.pos, p.text, p.color, p.duration)));

    if (missionRef.current.type === MissionType.SHADOW_STEP && frameRef.current % 4 === 0) {
        particlesRef.current.push(getVisualParticle({ id: Math.random().toString(), type: EntityType.VISUAL_PARTICLE, pos: { x: player.pos.x + (Math.random() - 0.5) * 10, y: player.pos.y + (Math.random() - 0.5) * 10 }, velocity: { x: -player.velocity.x * 0.2 + (Math.random() - 0.5), y: -player.velocity.y * 0.2 + (Math.random() - 0.5) }, radius: 0, color: Math.random() > 0.5 ? '#333333' : '#555555', markedForDeletion: false, life: 30 + Math.random() * 20, maxLife: 50, size: Math.random() * 6 + 4, decay: 0.95, shape: 'SQUARE', rotation: Math.random() * Math.PI * 2, rotationSpeed: (Math.random() - 0.5) * 0.1 }));
    }

    if (missionResult.isComplete && waveIndexRef.current < runWaves.length - 1) {
        if (missionCompleteTimerRef.current === 0) {
            trackEvent(runIdRef.current, 'WAVE_COMPLETE', player, metaState, waveIndexRef.current + 1, sessionCurrencyRef.current);
            projectilesRef.current.push(getProjectile({ id: Math.random().toString(), type: EntityType.PROJECTILE, pos: { ...player.pos }, velocity: { x: 0, y: 0 }, radius: 10, color: 'rgba(0,0,0,0)', markedForDeletion: false, damage: 2000, duration: 20, pierce: 999, knockback: 15, isEnemy: false, sourceWeaponId: 'ancestral_resonance' }));
            particlesRef.current.push(createTextParticle(player.pos, "MISSION COMPLETE", '#00FF00', 120));
        }
        missionCompleteTimerRef.current++;
        missionEntitiesRef.current.forEach(e => { e.opacity = Math.max(0, (e.opacity || 1) - 0.015); });
        if (missionCompleteTimerRef.current > 100) {
             screenShakeRef.current = 0; hitStopRef.current = 0; glitchIntensityRef.current = 0;
             const hasReward = mission.type !== MissionType.SURVIVE && mission.type !== MissionType.SHADOW_STEP;
             if (hasReward) {
                 const player = playerRef.current;
                 player.level++; player.nextLevelXp = Math.floor(player.nextLevelXp * BALANCE.XP_GROWTH_RATE);
                 generateUpgrades();
                 nextStatusRef.current = 'MISSION_COMPLETE';
                 setIsMissionReward(true);
                 setStatus('LEVEL_UP');
             } else { setStatus('MISSION_COMPLETE'); }
             missionCompleteTimerRef.current = 0; return; 
        }
    } else { missionCompleteTimerRef.current = 0; }
    
    if (activeBossEntity) { if (!audioEngine.isBossActive) audioEngine.setBossMode(true);
    } else { if (audioEngine.isBossActive) audioEngine.setBossMode(false); }

    if (tutorialStep !== 'MOVE') {
        spawnTimerRef.current++;
        if (spawnTimerRef.current >= currentWave.spawnRate) {
          let type = currentWave.types[Math.floor(Math.random() * currentWave.types.length)];
          const cap = ENEMY_CAPS[type];
          if (cap !== undefined) {
              const currentCount = enemiesRef.current.filter(e => e.enemyType === type).length;
              if (currentCount >= cap) {
                  const availableTypes = currentWave.types.filter(t => { const tCap = ENEMY_CAPS[t]; if (tCap === undefined) return true; const tCount = enemiesRef.current.filter(e => e.enemyType === t).length; return tCount < tCap; });
                  if (availableTypes.length > 0) type = availableTypes[Math.floor(Math.random() * availableTypes.length)]; else type = EnemyType.DRONE;
              }
          }
          if (type === EnemyType.SWARMER && Math.random() < 0.4) {
              const angle = Math.random() * Math.PI * 2; const distance = Math.max(winW, winH) / 1.5 + 50; const centerX = player.pos.x + Math.cos(angle) * distance; const centerY = player.pos.y + Math.sin(angle) * distance; const swarm: Enemy[] = [];
              for (let i = 0; i < 8; i++) { swarm.push(spawnEnemy(player, type, { x: centerX + (Math.random()-0.5)*100, y: centerY + (Math.random()-0.5)*100 }, currentWave.id)); }
              addEnemies(swarm);
          } else { addEnemies([spawnEnemy(player, type, undefined, currentWave.id)]); }
          spawnTimerRef.current = 0;
        }
    }
    
    if (!activeBossEntity && mission.type === MissionType.SURVIVE && waveTimerRef.current === 900) {
        const viewW = window.innerWidth / ZOOM_LEVEL; const viewH = window.innerHeight / ZOOM_LEVEL; const diag = Math.sqrt(viewW*viewW + viewH*viewH); const dist = diag * (1.25 + Math.random() * 0.75); const angle = Math.random() * Math.PI * 2; const spawnPos = { x: player.pos.x + Math.cos(angle) * dist, y: player.pos.y + Math.sin(angle) * dist };
        
        // Prevent spawning duplicate temporal boost if already active
        const hasTemporal = player.weapons.some(w => w.id === 'ancestral_resonance' && w.expiresAt !== undefined && w.expiresAt > frameRef.current);
        
        pickupsRef.current.push(createSupplyDrop(spawnPos, hasTemporal)); 
        particlesRef.current.push(createTextParticle(player.pos, "SUPPLY SIGNAL DETECTED", '#ffffff', 90));
    }

    grid.clear(); for (const enemy of enemiesRef.current) grid.add(enemy);
    player.weapons = player.weapons.filter(w => !w.expiresAt || w.expiresAt > frameRef.current);
    if (mission.type !== MissionType.SHADOW_STEP) {
        // PASS CALLBACK TO UPDATE WEAPONS TO COLLECT PARTICLES
        const newWeaponProjectiles = updateWeapons(
            player, 
            enemiesRef.current, 
            projectilesRef.current, // Pass projectiles to WeaponSystem to manage counts
            (p) => particlesRef.current.push(p)
        );
        projectilesRef.current.push(...newWeaponProjectiles);
    }
    const cleanupDistSq = (Math.max(winW, winH) * 1.5) ** 2;
    const projResult = updateProjectiles(projectilesRef.current, player, enemiesRef.current, frameRef.current, cleanupDistSq);
    projectilesRef.current.push(...projResult.newProjectiles); particlesRef.current.push(...projResult.newParticles); screenShakeRef.current += projResult.screenShake; shockwavesRef.current.push(...projResult.newShockwaves);
    
    const enemyResult = updateEnemies(enemiesRef.current, player, frameRef.current, grid);
    addEnemies(enemyResult.newEnemies); enemyResult.newEnemies.forEach(e => grid.add(e)); 
    projectilesRef.current.push(...enemyResult.newProjectiles); particlesRef.current.push(...enemyResult.newParticles);
    if (enemyResult.screenShake) screenShakeRef.current += enemyResult.screenShake;
    if (enemyResult.playerDamageTaken > 0) {
        player.health -= enemyResult.playerDamageTaken; player.healthPulseTimer = 10; lastDamageSourceRef.current = enemyResult.lastHitter || "Enemy Contact"; particlesRef.current.push(createTextParticle(player.pos, `-${Math.round(enemyResult.playerDamageTaken)}`, '#ff0000')); checkPlayerDeath(); hitStopRef.current = 1; screenShakeRef.current = Math.max(screenShakeRef.current, 2); 
    }

    const colResult = resolveCollisions(player, projectilesRef.current, grid, enemiesRef.current);
    projectilesRef.current.push(...colResult.newProjectiles); particlesRef.current.push(...colResult.newParticles);
    if (colResult.playerDamageTaken > 0) {
        player.health -= colResult.playerDamageTaken; player.healthPulseTimer = 10; lastDamageSourceRef.current = colResult.lastHitter || "Projectile"; checkPlayerDeath(); hitStopRef.current = 1; screenShakeRef.current = Math.max(screenShakeRef.current, 2); particlesRef.current.push(createTextParticle(player.pos, `-${Math.round(colResult.playerDamageTaken)}`, '#ff0000'));
    }

    const pickupResult = updatePickups(pickupsRef.current, player);
    pickupResult.collected.forEach(p => {
        if (p.kind === 'XP') {
             player.xp += p.value * player.stats.xpMult; player.xpPulseTimer = 8; scoreRef.current += p.value;
             if (player.xp >= player.nextLevelXp && !levelUpProcessingRef.current) { levelUpProcessingRef.current = true; levelUpTimerRef.current = 0; }
         } else if (p.kind === 'HEALTH') {
             player.health = Math.min(player.maxHealth, player.health + p.value); player.healthPulseTimer = 10; particlesRef.current.push(createTextParticle(player.pos, `+${p.value}`, '#00ff00'));
         } else if (p.kind === 'CURRENCY') {
             const amount = Math.floor(p.value * player.stats.currencyMult); sessionCurrencyRef.current += amount; particlesRef.current.push(createTextParticle(player.pos, `+${amount} ◆`, '#FFD700'));
         } else if (p.kind === 'SUPPLY_DROP') {
             trackEvent(runIdRef.current, 'LOOT_PICKUP', player, metaState, waveIndexRef.current + 1, sessionCurrencyRef.current, { lootType: p.supplyContent || 'LEVEL_UP' });
             const content = p.supplyContent || 'LEVEL_UP';
             if (content === 'CURRENCY_50') { sessionCurrencyRef.current += 50; particlesRef.current.push(createTextParticle(player.pos, `+50 CHIPS`, '#FFD700', 60)); }
             else if (content === 'FULL_HEALTH') { player.health = player.maxHealth; player.healthPulseTimer = 15; particlesRef.current.push(createTextParticle(player.pos, `MAX HEALTH`, '#00FF00', 60)); }
             else if (content === 'LEVEL_UP') { player.level++; player.xp = 0; player.nextLevelXp = Math.floor(player.nextLevelXp * BALANCE.XP_GROWTH_RATE); setStatus('LEVEL_UP'); generateUpgrades(); particlesRef.current.push(createTextParticle(player.pos, "SYSTEM UPGRADE", '#FFFFFF', 60)); }
             else if (content === 'EXTRA_LIFE') { player.extraLives += 1; particlesRef.current.push(createTextParticle(player.pos, "EXTRA LIFE", '#FFFFFF', 90)); }
             else { particlesRef.current.push(createTextParticle(player.pos, "ANCESTRAL RESONANCE (30s)", '#ff6600', 90)); const tempWeapon = { ...BASE_WEAPONS.ancestral_resonance, expiresAt: frameRef.current + (30 * 60) }; player.weapons.push(tempWeapon); }
         } else {
             const missionRes = handleMissionPickup(missionRef.current, p.kind, p.pos, player);
             if (missionRes.newPickups.length > 0 || missionRes.newParticles.length > 0 || missionRes.isComplete) {
                 missionRef.current = missionRes.mission; if (missionRes.isComplete) missionRef.current.isComplete = true; pickupsRef.current.push(...missionRes.newPickups); missionRes.newParticles.forEach(pt => particlesRef.current.push(createTextParticle(pt.pos, pt.text, pt.color, pt.duration)));
             }
         }
    });

    const newSpawns: Enemy[] = [];
    enemiesRef.current = enemiesRef.current.filter(e => {
        if (e.health <= 0) {
            scoreRef.current += e.xpValue * 10; killsRef.current++; audioEngine.playEnemyDeath();
            if (missionCompleteTimerRef.current === 0) pickupsRef.current.push(createXP(e.pos, e.xpValue));
            particlesRef.current.push(...createShatterParticles(e.pos, e.color, 5, e.radius));
            if ((mission.type === MissionType.ELIMINATE) && e.isMissionTarget) { missionRef.current.progress++; particlesRef.current.push(createTextParticle(e.pos, "TARGET ELIMINATED", '#FF0000', 45)); }
            dropsCounterRef.current++;
            if (dropsCounterRef.current > 50) { dropsCounterRef.current = 0; if (missionCompleteTimerRef.current === 0) pickupsRef.current.push(createCurrency(e.pos, 10)); }
            if (e.isBoss) {
                bossesDefeatedRef.current.add(e.enemyType); pickupsRef.current.push(createHealthPickup(e.pos)); projectilesRef.current.push(...createBossDeathExplosion(e.pos)); screenShakeRef.current = 40; audioEngine.setBossMode(false); audioEngine.playExplosion(); hitStopRef.current = 10; glitchIntensityRef.current = 30; 
                shockwavesRef.current.push({ id: Math.random().toString(), pos: { ...e.pos }, time: 0, maxDuration: 120, maxRadius: 1000, strength: 150 });
            }
            return false;
        }
        return !e.markedForDeletion;
    });
    addEnemies(newSpawns);

    const keptProjectiles: Projectile[] = [];
    projectilesRef.current.forEach(p => { if (p.markedForDeletion) projectilePool.release(p); else keptProjectiles.push(p); });
    projectilesRef.current = keptProjectiles;
    pickupsRef.current = pickupsRef.current.filter(p => !p.markedForDeletion);
    const keptParticles: (TextParticle | VisualParticle)[] = [];
    particlesRef.current.forEach(p => { 
        if (p.type === EntityType.TEXT_PARTICLE) { const tp = p as TextParticle; tp.pos.y += tp.velocity.y; tp.life--; if (tp.life <= 0) tp.markedForDeletion = true; else tp.opacity = Math.min(1, tp.life / 30); }
        else { const vp = p as VisualParticle; vp.pos.x += vp.velocity.x; vp.pos.y += vp.velocity.y; vp.velocity.x *= vp.decay; vp.velocity.y *= vp.decay; if (vp.rotation !== undefined && vp.rotationSpeed !== undefined) vp.rotation += vp.rotationSpeed; vp.life--; if (vp.life <= 0) vp.markedForDeletion = true; }
        if (p.markedForDeletion) { if (p.type === EntityType.TEXT_PARTICLE) textParticlePool.release(p as TextParticle); else if (p.type === EntityType.VISUAL_PARTICLE) visualParticlePool.release(p as VisualParticle); } else keptParticles.push(p);
    });
    particlesRef.current = keptParticles;

    setActiveBoss(activeBossEntity || null);
    setUiStats({ health: player.health, maxHealth: player.maxHealth, level: player.level, xp: player.xp, nextXp: player.nextLevelXp, score: scoreRef.current, currency: sessionCurrencyRef.current, runTime: Math.floor(frameRef.current / 60) });
    setWaveInfo({ id: currentWave.id, boss: currentWave.boss, mission: { ...missionRef.current } });
    setInventory([...player.weapons]);
    setArtifacts([...player.artifacts]);
    audioEngine.updateWeaponMix(player.weapons);

  }, [status, showDebug, generateUpgrades, gameOver, tutorialStep, addEnemies]);

  useEffect(() => {
    let animationId: number;
    let lastTime = performance.now();
    let accumulator = 0;
    const FIXED_TIMESTEP = 1000 / 60; const GAME_SPEED = 0.8; 

    const loop = (currentTime: number) => {
        const deltaTime = currentTime - lastTime; lastTime = currentTime; const safeDelta = Math.min(deltaTime, 250); accumulator += safeDelta * GAME_SPEED;
        while (accumulator >= FIXED_TIMESTEP) { if (status !== 'MENU') { if (status === 'PLAYING' && !showDebug) { if (hitStopRef.current > 0) hitStopRef.current--; else update(); } frameRef.current++; } accumulator -= FIXED_TIMESTEP; }
        if (glitchIntensityRef.current > 0.1) glitchIntensityRef.current *= 0.9; else glitchIntensityRef.current = 0;
        const totalAberration = Math.min(50, glitchIntensityRef.current);

        if (canvasRef.current && status !== 'MENU') {
            const ctx = canvasRef.current.getContext('2d');
            if (ctx) {
                let targets: { pos: {x:number, y:number}, color: string }[] = [];
                const m = missionRef.current;
                if (m.type === MissionType.ELIMINATE) { enemiesRef.current.forEach(e => { if (e.isMissionTarget) targets.push({ pos: e.pos, color: '#ff0000' }); }); }
                else if (m.type === MissionType.DATA_RUN && m.targetIds) { pickupsRef.current.forEach(p => { if (m.targetIds?.includes(p.id)) targets.push({ pos: p.pos, color: p.kind === 'MISSION_ZONE' ? '#00FF00' : '#00FFFF' }); }); }
                else if (m.type === MissionType.KING_OF_THE_HILL || m.type === MissionType.PAYLOAD_ESCORT || m.type === MissionType.RITUAL_CIRCLE) { 
                    missionEntitiesRef.current.forEach(e => { 
                        if (m.type === MissionType.RITUAL_CIRCLE && e.kind === 'OBELISK' && e.active) return; 
                        if (m.type === MissionType.PAYLOAD_ESCORT && e.kind === 'STATION') return; 
                        // Use entity color for the arrow (e.g. Yellow for Payload)
                        targets.push({ pos: e.pos, color: e.color }); 
                    }); 
                }
                
                let tutorialPickup: Pickup | null = null;
                if (tutorialStep === 'COLLECT') {
                    // Find closest XP
                    let closestDistSq = Infinity;
                    const pp = playerRef.current.pos;
                    for (const p of pickupsRef.current) {
                        if (p.kind === 'XP') {
                            const dSq = (p.pos.x - pp.x)**2 + (p.pos.y - pp.y)**2;
                            if (dSq < closestDistSq) {
                                closestDistSq = dSq;
                                tutorialPickup = p;
                            }
                        }
                    }
                }
                
                renderGame(ctx, canvasRef.current.width, canvasRef.current.height, cameraRef.current, playerRef.current, enemiesRef.current, projectilesRef.current, pickupsRef.current, particlesRef.current, frameRef.current, screenShakeRef.current, targets, missionEntitiesRef.current, undefined, { current: missionRef.current.progress, total: missionRef.current.total }, missionRef.current.type, glitchIntensityRef.current, currentPaletteRef.current, tutorialPickup, shockwavesRef.current);
            }
        }
        animationId = requestAnimationFrame(loop);
    };
    animationId = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(animationId);
  }, [status, update, tutorialStep]); // Added tutorialStep dependency

  return {
      status, setStatus,
      uiStats, waveInfo, inventory, artifacts, activeBoss, levelUpOptions, gameOverInfo, showDebug, setShowDebug,
      startGame, selectUpgrade, generateDebugOptions, handleDebugSpawn, togglePause, handleDebugMission, advanceWave,
      getNextMissionInfo, tutorialStep, isMissionReward, handleAdReward, augmentTarget, applyAugment
  };
};
