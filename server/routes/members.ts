import { Router, type Request, type Response } from "express";
import { createClient } from "@supabase/supabase-js";
import { z } from "zod";
import { requireRapportAuth } from "../lib/auth";

const router = Router();
const categories = ["0", "1", "2", "3", "4", "5"] as const;
const ranks = ["Chef Mutaqaddim", "Mourchida Mutaqaddima", "Chibl", "Zahra", "Chef", "Mourchida", "Jouala", "Dalila", "Qaid", "Qaida", "Bar'oum", "Bar'ouma"] as const;
const memberSchema = z.object({
  nom: z.string().trim().min(1).max(120),
  prenom: z.string().trim().min(1).max(120),
  date_naissance: z.string().date(),
  categorie: z.enum(categories),
  rang: z.enum(ranks),
  rang_detail: z.string().trim().max(200).nullable(),
  sexe: z.enum(["M", "F"]),
  fara: z.string().trim().min(1).max(120),
  saison: z.coerce.number().int(),
  statut: z.enum(["ancien", "nouveau"]),
  numero_adhesion: z.string().trim().max(120).nullable().optional(),
}).superRefine((member, context) => {
  const allowedRanks: Record<string, readonly string[]> = {
    "0": ["Bar'oum", "Bar'ouma"],
    "1": ["Chibl", "Zahra"],
    "2": ["Chef", "Mourchida"],
    "3": ["Chef Mutaqaddim", "Mourchida Mutaqaddima"],
    "4": ["Jouala", "Dalila"],
    "5": ["Qaid", "Qaida"],
  };
  if (!allowedRanks[member.categorie].includes(member.rang)) {
    context.addIssue({ code: "custom", path: ["rang"], message: "Rang incompatible avec la catégorie." });
  }
  if (member.categorie !== "5" && member.rang_detail !== null) {
    context.addIssue({ code: "custom", path: ["rang_detail"], message: "Le détail du rang est réservé à la catégorie 5." });
  }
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
  const { data, error } = await supabase.from("membres").select("*").order("nom").order("prenom");
  if (error) return res.status(502).json({ error: "Impossible de charger les membres." });
  return res.json({ members: data });
});

router.post("/", async (req: Request, res: Response) => {
  const parsed = memberSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: "Vérifiez les informations du membre." });
  const supabase = getSupabase();
  if (!supabase) return unavailable(res);
  const newMember = { ...parsed.data };
  delete newMember.numero_adhesion;
  const { data, error } = await supabase.from("membres").insert(newMember).select("*").single();
  if (error) return res.status(502).json({ error: "Impossible d’enregistrer le membre." });
  return res.status(201).json({ member: data });
});

router.patch("/:id", async (req: Request, res: Response) => {
  if (!z.string().uuid().safeParse(req.params.id).success) return res.status(400).json({ error: "Identifiant invalide." });
  const parsed = memberSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: "Vérifiez les informations du membre." });
  const supabase = getSupabase();
  if (!supabase) return unavailable(res);
  const { data, error } = await supabase.from("membres").update({ ...parsed.data, updated_at: new Date().toISOString() }).eq("id", req.params.id).select("*").single();
  if (error) return res.status(502).json({ error: "Impossible de modifier le membre." });
  return res.json({ member: data });
});

router.delete("/:id", async (req: Request, res: Response) => {
  if (!z.string().uuid().safeParse(req.params.id).success) return res.status(400).json({ error: "Identifiant invalide." });
  const supabase = getSupabase();
  if (!supabase) return unavailable(res);
  const { error } = await supabase.from("membres").delete().eq("id", req.params.id);
  if (error) return res.status(502).json({ error: "Impossible de supprimer le membre." });
  return res.status(204).end();
});

export default router;
