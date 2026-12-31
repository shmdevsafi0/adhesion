import { Router, type Request, type Response } from "express";
import { createClient } from "@supabase/supabase-js";
import { z } from "zod";
import { requireRapportAuth } from "../lib/auth";

const router = Router();
const categories = [0, 1, 2, 3, 4, 5] as const;
const memberSchema = z.object({
  last_name: z.string().trim().min(1).max(120),
  first_name: z.string().trim().min(1).max(120),
  birth_date: z.string().date(),
  category_code: z.coerce.number().int().refine((code) => categories.includes(code as (typeof categories)[number])),
  status: z.enum(["ancien", "nouveau"]),
  gender: z.enum(["garçon", "fille"]),
});

function getSupabase() {
  const url = process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !serviceKey) return null;
  return createClient(url, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } });
}

function unavailable(res: Response) {
  return res.status(503).json({ error: "La base Supabase n’est pas configurée sur le serveur." });
}

router.use(requireRapportAuth);

router.get("/", async (_req: Request, res: Response) => {
  const supabase = getSupabase();
  if (!supabase) return unavailable(res);
  const { data, error } = await supabase.from("members").select("*").order("last_name").order("first_name");
  if (error) return res.status(502).json({ error: "Impossible de charger les membres." });
  return res.json({ members: data });
});

router.post("/", async (req: Request, res: Response) => {
  const parsed = memberSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: "Vérifiez les informations du membre." });
  const supabase = getSupabase();
  if (!supabase) return unavailable(res);
  const { data, error } = await supabase.from("members").insert(parsed.data).select("*").single();
  if (error) return res.status(502).json({ error: "Impossible d’enregistrer le membre." });
  return res.status(201).json({ member: data });
});

router.patch("/:id", async (req: Request, res: Response) => {
  if (!z.string().uuid().safeParse(req.params.id).success) return res.status(400).json({ error: "Identifiant invalide." });
  const parsed = memberSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: "Vérifiez les informations du membre." });
  const supabase = getSupabase();
  if (!supabase) return unavailable(res);
  const { data, error } = await supabase.from("members").update(parsed.data).eq("id", req.params.id).select("*").single();
  if (error) return res.status(502).json({ error: "Impossible de modifier le membre." });
  return res.json({ member: data });
});

router.delete("/:id", async (req: Request, res: Response) => {
  if (!z.string().uuid().safeParse(req.params.id).success) return res.status(400).json({ error: "Identifiant invalide." });
  const supabase = getSupabase();
  if (!supabase) return unavailable(res);
  const { error } = await supabase.from("members").delete().eq("id", req.params.id);
  if (error) return res.status(502).json({ error: "Impossible de supprimer le membre." });
  return res.status(204).end();
});

export default router;
