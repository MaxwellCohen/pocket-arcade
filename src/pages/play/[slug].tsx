import { pageHead } from "../_seo";
import type { LoaderArgs, RouteComponentProps } from "@pracht/core";
import { GamePlayer } from "../../components/GamePlayer";
import { games, getGame } from "../../games/registry";

export const RENDER_MODE = "ssg";

export function getStaticPaths() {
  return games.map((g) => ({ slug: g.slug }));
}

export async function loader({ params }: LoaderArgs) {
  const g = getGame(params.slug as string)!;
  return { slug: g.slug, blurb: g.blurb, name: g.name, emoji: g.emoji, colors: g.colors };
}

export function head({ data }: { data: Awaited<ReturnType<typeof loader>> }) {
  return pageHead(
    `${data.name}: play free · Pocket Arcade`,
    `Play ${data.name} free in your browser. ${data.blurb} No download — open it and beat your best score.`,
    `/play/${data.slug}`,
  );
}

export function Component({ data }: RouteComponentProps<typeof loader>) {
  return <GamePlayer key={data.slug} slug={data.slug} name={data.name} emoji={data.emoji} colors={data.colors} />;
}
