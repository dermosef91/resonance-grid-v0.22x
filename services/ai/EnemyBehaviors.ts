
import { EnemyType } from '../../types';
import { IEnemyBehavior } from './types';
import { DefaultBehavior, OrbitalBehavior } from './behaviors/CommonBehaviors';
import { 
    SentinelBehavior, GhostBehavior, LaserLotusBehavior, 
    LancerBehavior, OrbitalSniperBehavior, UtatuBehavior 
} from './behaviors/MobBehaviors';
import { 
    BossVanguardBehavior, BossHiveMindBehavior, BossCyberKrakenBehavior, 
    BossShangoBehavior, BossAidoHwedoBehavior
} from './behaviors/BossBehaviors';

export type { IEnemyBehavior, AIContext, AIResult } from './types';

export const EnemyBehaviors: Record<string, IEnemyBehavior> = {
    [EnemyType.SENTINEL]: new SentinelBehavior(),
    [EnemyType.GHOST]: new GhostBehavior(),
    [EnemyType.LASER_LOTUS]: new LaserLotusBehavior(),
    [EnemyType.LANCER]: new LancerBehavior(),
    [EnemyType.ORBITAL_SNIPER]: new OrbitalSniperBehavior(),
    [EnemyType.UTATU]: new UtatuBehavior(),
    
    // Orbital Shared
    [EnemyType.SWARMER]: new OrbitalBehavior(),
    [EnemyType.INFERNO_SPINNER]: new OrbitalBehavior(),
    [EnemyType.BINARY_SENTINEL]: new OrbitalBehavior(),
    
    // Bosses
    [EnemyType.BOSS_VANGUARD]: new BossVanguardBehavior(),
    [EnemyType.BOSS_HIVE_MIND]: new BossHiveMindBehavior(),
    [EnemyType.BOSS_CYBER_KRAKEN]: new BossCyberKrakenBehavior(),
    [EnemyType.BOSS_SHANGO]: new BossShangoBehavior(),
    [EnemyType.BOSS_AIDO_HWEDO]: new BossAidoHwedoBehavior(),
    
    'DEFAULT': new DefaultBehavior()
};
