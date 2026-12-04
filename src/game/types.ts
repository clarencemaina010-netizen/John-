export type GameMode = 'shootout' | 'match';
export type GamePhase = 'SHOOT' | 'SAVE' | 'ANIMATING' | 'OVER';
export type SpinDir = -1 | 0 | 1;
export type ZoneKey = 'TL' | 'TC' | 'TR' | 'BL' | 'BC' | 'BR';
export type CameraPreset = 'striker' | 'broadcast' | 'keeper';

export interface ZoneConfig {
  key: ZoneKey;
  nx: number;
  ny: number;
  label: string;
  shortLabel: string;
  hotkey: string;
}

export const ZONES: Record<ZoneKey, ZoneConfig> = {
  TL: { key: 'TL', nx: -0.68, ny: 0.74, label: 'Top Left', shortLabel: 'Top Left', hotkey: 'Q' },
  TC: { key: 'TC', nx: 0.0, ny: 0.76, label: 'Top Center', shortLabel: 'Top Center', hotkey: 'W' },
  TR: { key: 'TR', nx: 0.68, ny: 0.74, label: 'Top Right', shortLabel: 'Top Right', hotkey: 'E' },
  BL: { key: 'BL', nx: -0.68, ny: 0.22, label: 'Bottom Left', shortLabel: 'Low Left', hotkey: 'A' },
  BC: { key: 'BC', nx: 0.0, ny: 0.2, label: 'Bottom Center', shortLabel: 'Low Center', hotkey: 'S' },
  BR: { key: 'BR', nx: 0.68, ny: 0.22, label: 'Bottom Right', shortLabel: 'Low Right', hotkey: 'D' },
};

export const ZONE_KEYS: ZoneKey[] = ['TL', 'TC', 'TR', 'BL', 'BC', 'BR'];

// Pitch & Goal Coordinate Constants (Three.js world units in meters)
// Goal line sits at z = -16.5, Penalty spot sits at z = -5.5 (11m penalty distance!)
export const GOAL_Z = -16.5;
export const PENALTY_SPOT_Z = -5.5;
export const GOAL_HALF_W = 3.66; // Regulation 7.32m wide goal
export const GOAL_H = 2.44; // Regulation 2.44m high crossbar
export const GOAL_DEPTH = 2.1;

export interface ShotOutcome {
  isUserShot: boolean;
  scored: boolean;
  zone: ZoneKey;
  keeperZone: ZoneKey;
  text: string;
}

export interface TurnHistoryItem {
  isUser: boolean;
  scored: boolean;
}
