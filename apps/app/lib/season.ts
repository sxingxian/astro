import type { AppKey } from "@astro/copy";
import { SEASON_POSITIONS, seasonOf, type SeasonKind, type SeasonPosition } from "@astro/draw";

type Tr = (key: AppKey, values?: Readonly<Record<string, string>>) => string;

/** A seasonal spread's kind from its key (`lny-2027`), falling back to Lunar New Year for anything unexpected. */
export const kindOf = (key: string | null | undefined): SeasonKind => (key ? seasonOf(key) : null) ?? "lny";

export const seasonName = (kind: SeasonKind, t: Tr) => t(`app.season.name_${kind}`);
export const seasonAbout = (kind: SeasonKind, t: Tr) => t(`app.season.about_${kind}`);
export const positionsOf = (kind: SeasonKind): readonly SeasonPosition[] => SEASON_POSITIONS[kind];
export const positionName = (pos: SeasonPosition, t: Tr) => t(`app.season.pos_${pos}`);
export const positionLine = (pos: SeasonPosition, t: Tr) => t(`app.season.line_${pos}`);
