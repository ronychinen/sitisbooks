import { createClient } from "@/lib/supabase/server";
import type { Centroid, Settings } from "@/lib/constants";
import SettingsForm from "./SettingsForm";
import InstagramSettings from "./InstagramSettings";

export const dynamic = "force-dynamic";

export default async function Page() {
  const supabase = await createClient();
  const [{ data }, { data: centroids }] = await Promise.all([
    supabase.from("settings").select("*").eq("id", 1).maybeSingle(),
    supabase.from("district_centroids").select("*"),
  ]);
  const st = data as (Settings & { ig_user_id?: string | null; ig_token_updated_at?: string | null; fb_page_id?: string | null; fb_token_updated_at?: string | null }) | null;
  return (
    <div className="stack" style={{ gap: 24 }}>
      <SettingsForm initial={data as Settings} centroids={(centroids ?? []) as Centroid[]} />
      <InstagramSettings userId={st?.ig_user_id ?? null} updatedAt={st?.ig_token_updated_at ?? null} />
      <InstagramSettings network="facebook" userId={st?.fb_page_id ?? null} updatedAt={st?.fb_token_updated_at ?? null} />
    </div>
  );
}
