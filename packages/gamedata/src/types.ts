export type StatKey = "hp" | "atk" | "def" | "spa" | "spd" | "spe";
export type NatureStatKey = Exclude<StatKey, "hp">;

export interface BaseStats {
  hp: number;
  atk: number;
  def: number;
  spa: number;
  spd: number;
  spe: number;
}

/** 원작 성장 그룹(PokéAPI growth_rates.identifier). */
export type GrowthGroup =
  | "slow"
  | "medium-fast"
  | "fast"
  | "medium-slow"
  | "slow-then-very-fast"
  | "fast-then-very-slow";

export interface SpeciesData {
  id: number;
  growth: GrowthGroup;
  nameKo: string;
  nameEn: string;
  generation: number;
  isLegendary: boolean;
  isMythical: boolean;
  evolvesFromId: number | null;
  evolutionChainId: number;
  types: number[];
  baseStats: BaseStats;
  abilities: { normal: number[]; hidden: number | null };
}

export interface TypeData {
  id: number;
  identifier: string;
  nameKo: string;
}

export interface AbilityData {
  id: number;
  identifier: string;
  nameKo: string;
}

export interface NatureData {
  id: number;
  identifier: string;
  nameKo: string;
  increasedStat: NatureStatKey | null;
  decreasedStat: NatureStatKey | null;
}

export interface ReviewEntry {
  id: number;
  generation: number;
  evolvesFromId: number;
  evolvesFromGeneration: number;
}

export interface TownData {
  generation: number;
  identifier: string;
  nameKo: string;
}

export interface GameData {
  source: { repo: string; ref: string; generatedAt: string };
  species: SpeciesData[];
  /** 성장 그룹별 레벨 시작 누적 경험치. 배열 index 0 = Lv.1, 길이 100. */
  experience: Record<GrowthGroup, number[]>;
  types: TypeData[];
  abilities: AbilityData[];
  natures: NatureData[];
  /** 세대(1~수록 상한) 순서의 [풀, 불, 물] 도감 번호 */
  starters: [number, number, number][];
  /** 세대 1~수록 상한 순서의 대표 마을 */
  towns: TownData[];
  /** 키: 세대 "1"~수록 상한 */
  townCandidates: Record<string, number[]>;
  eggCandidates: number[];
  review: ReviewEntry[];
}
