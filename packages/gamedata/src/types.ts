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

/** 도감 표시 정보(PokéAPI 원작 데이터). 키는 0.1m 단위, 몸무게는 0.1kg 단위. 오래된 데이터 파일에는 없을 수 있다. */
export interface DexInfo {
  /** 분류(예: "씨앗포켓몬") */
  genus: string;
  heightDm: number;
  weightHg: number;
  /** 설명 문장 한 개(한국어, 없으면 빈 문자열) */
  flavor: string;
}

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
  dex?: DexInfo;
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
