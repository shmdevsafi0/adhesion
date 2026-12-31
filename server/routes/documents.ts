import { randomUUID } from "node:crypto";
import { Router, type Request, type Response } from "express";
import { createClient } from "@supabase/supabase-js";
import { z } from "zod";
import { requireRapportAuth } from "../lib/auth";

const router = Router();
const exportSchema = z.object({
  format: z.enum(["pdf", "sql"]),
  content: z.string().regex(/^[A-Za-z0-9+/]*={0,2}$/).min(4).max(8_000_000),
  filters: z.record(z.string(), z.string()),
});

function getSupabase() {
  const url = process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !serviceKey) return null;
  return createClient(url, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } });
}

router.use(requireRapportAuth);

router.post("/", async (req: Request, res: Response) => {
  const parsed = exportSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: "Le fichier d’export est invalide." });
  const supabase = getSupabase();
  if (!supabase) return res.status(503).json({ error: "La base Supabase n’est pas configurée sur le serveur." });

  const { format, content, filters } = parsed.data;
  const bytes = Buffer.from(content, "base64");
  if (!bytes.length || bytes.length > 6_000_000) return res.status(400).json({ error: "La taille du fichier est invalide." });
  const fileName = `membres-${randomUUID()}.${format}`;
  const { error: uploadError } = await supabase.storage.from("documents").upload(fileName, bytes, {
    contentType: format === "pdf" ? "application/pdf" : "application/sql",
    upsert: false,
  });
  if (uploadError) return res.status(502).json({ error: "Impossible de stocker le document." });

  const { data: { publicUrl } } = supabase.storage.from("documents").getPublicUrl(fileName);
  const userId = z.string().uuid().safeParse(process.env.AUTH_MEMBER_ID);
  const { data, error: insertError } = await supabase.from("documents").insert({
    nom_fichier: fileName,
    format,
    url: publicUrl,
    filtres: filters,
    genere_par: userId.success ? userId.data : null,
  }).select("*").single();

  if (insertError) {
    await supabase.storage.from("documents").remove([fileName]);
    return res.status(502).json({ error: "Impossible d’enregistrer les métadonnées du document." });
  }
  return res.status(201).json({ document: data, url: publicUrl });
});

export default router;
