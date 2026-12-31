import { randomUUID } from "node:crypto";
import { Router, type Request, type Response } from "express";
import ExcelJS from "exceljs";
import { createClient } from "@supabase/supabase-js";
import { z } from "zod";
import { requireRapportAuth } from "../lib/auth";

const router = Router();
const filtersSchema = z.record(z.string(), z.string());
const pdfExportSchema = z.object({
  format: z.literal("pdf"),
  content: z.string().regex(/^[A-Za-z0-9+/]*={0,2}$/).min(4).max(8_000_000),
  filters: filtersSchema,
});
const xlsxExportSchema = z.object({
  format: z.literal("xlsx"),
  rows: z.array(z.object({
    nom: z.string().max(120),
    prenom: z.string().max(120),
    date_naissance: z.string().max(10),
    numero_adhesion: z.literal(""),
    categorie: z.string().max(100),
    rang: z.string().max(100),
    statut: z.string().max(40),
  })).max(20_000),
  filters: filtersSchema,
});
const exportSchema = z.discriminatedUnion("format", [pdfExportSchema, xlsxExportSchema]);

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

  const { format, filters } = parsed.data;
  let bytes: Buffer;
  if (format === "pdf") {
    bytes = Buffer.from(parsed.data.content, "base64");
    if (!bytes.length || bytes.length > 6_000_000) return res.status(400).json({ error: "La taille du fichier est invalide." });
  } else {
    const workbook = new ExcelJS.Workbook();
    const sheet = workbook.addWorksheet("المنخرطون", { views: [{ rightToLeft: true }] });
    sheet.columns = [
      { header: "الاسم العائلي", key: "nom", width: 24 },
      { header: "الاسم الشخصي", key: "prenom", width: 24 },
      { header: "تاريخ الميلاد", key: "date_naissance", width: 18 },
      { header: "رقم الانخراط", key: "numero_adhesion", width: 20 },
      { header: "الفئة", key: "categorie", width: 42 },
      { header: "الرتبة", key: "rang", width: 28 },
      { header: "الحالة", key: "statut", width: 16 },
    ];
    sheet.addRows(parsed.data.rows);
    sheet.getRow(1).font = { bold: true, color: { argb: "FFFFFFFF" } };
    sheet.getRow(1).fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF8B1E32" } };
    sheet.autoFilter = { from: "A1", to: "G1" };
    sheet.eachRow((row) => { row.alignment = { vertical: "middle", horizontal: "right" }; });
    bytes = Buffer.from(await workbook.xlsx.writeBuffer());
  }

  const fileName = `membres-${randomUUID()}.${format}`;
  const contentType = format === "pdf" ? "application/pdf" : "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";
  const { error: uploadError } = await supabase.storage.from("documents").upload(fileName, bytes, {
    contentType,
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
    if (format === "xlsx" && insertError.code === "22P02") {
      return res.status(409).json({ error: "Le format Excel n’est pas activé dans la base de données." });
    }
    return res.status(502).json({ error: "Impossible d’enregistrer les métadonnées du document." });
  }
  return res.status(201).json({ document: data, url: publicUrl });
});

export default router;
