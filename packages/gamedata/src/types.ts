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

export interface SpeciesData {
  id: number;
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
  types: TypeData[];
  abilities: AbilityData[];
  natures: NatureData[];
  /** 세대(1~9) 순서의 [풀, 불, 물] 도감 번호 */
  starters: [number, number, number][];
  /** 세대 1~9 순서의 대표 마을 9개 */
  towns: TownData[];
  /** 키: 세대 "1"~"9" */
  townCandidates: Record<string, number[]>;
  eggCandidates: number[];
  review: ReviewEntry[];
}
