import { createClient } from "@supabase/supabase-js";
import { Router, type Request, type Response } from "express";
import { requireRapportAuth } from "../lib/auth";

type MemberType = "users" | "users_achbal" | "users_kachaf" | "user_chefs";

const MEMBER_FIELDS: Record<MemberType, string> = {
  users: "id,generated_id,first_name,last_name",
  users_achbal: "id,generated_id,first_name,last_name",
  users_kachaf: "id,generated_id,first_name,last_name",
  user_chefs: "id,first_name,last_name",
};
const PAGE_SIZE = 40;
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const ADHESION_FIELDS = "id,member_type,member_id,papiers_fournis,paiement_effectue";

function getMemberType(value: unknown): MemberType | null {
  return typeof value === "string" && Object.prototype.hasOwnProperty.call(MEMBER_FIELDS, value)
    ? (value as MemberType)
    : null;
}

function getSupabaseClient() {
  const url = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) return null;
  return createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
}

function reportDatabaseError(res: Response, operation: string, error: { code?: string }) {
  console.error(`[adhesions] ${operation} failed`, error.code ?? "unknown");
  return res.status(502).json({ error: "Erreur lors de l’accès aux données Supabase." });
}

const router = Router();
router.use(requireRapportAuth);

router.get("/", async (req: Request, res: Response) => {
  res.setHeader("Cache-Control", "no-store");
  const memberType = getMemberType(req.query.member_type);
  const page = Number(req.query.page ?? 1);
  if (!memberType) return res.status(400).json({ error: "Type de membre invalide." });
  if (!Number.isInteger(page) || page < 1 || page > 25000) {
    return res.status(400).json({ error: "Numéro de page invalide." });
  }

  const supabase = getSupabaseClient();
  if (!supabase) return res.status(503).json({ error: "Accès Supabase non configuré sur le serveur." });

  try {
    const start = (page - 1) * PAGE_SIZE;
    const { data: memberRows, error: membersError, count } = await supabase
      .from(memberType)
      .select(MEMBER_FIELDS[memberType], { count: "exact" })
      .order("last_name", { ascending: true })
      .order("first_name", { ascending: true })
      .range(start, start + PAGE_SIZE - 1);

    if (membersError) return reportDatabaseError(res, "members query", membersError);

    const memberIds = (memberRows ?? []).map((member: { id: string }) => member.id);
    let adhesionRows: Array<Record<string, unknown>> = [];
    if (memberIds.length > 0) {
      const { data, error } = await supabase
        .from("adhesions")
        .select(ADHESION_FIELDS)
        .eq("member_type", memberType)
        .in("member_id", memberIds);
      if (error) return reportDatabaseError(res, "adhesions query", error);
      adhesionRows = data ?? [];
    }

    const adhesionsByMemberId = new Map(adhesionRows.map((adhesion) => [adhesion.member_id, adhesion]));
    const members = (memberRows ?? []).map((member: Record<string, unknown>) => ({
      id: member.id,
      member_type: memberType,
      member_code: member.generated_id ?? null,
      first_name: member.first_name ?? null,
      last_name: member.last_name ?? null,
      adhesion: adhesionsByMemberId.get(member.id) ?? null,
    }));

    return res.json({ members, page, pageSize: PAGE_SIZE, total: count ?? 0 });
  } catch (error) {
    return reportDatabaseError(res, "members load", error as { code?: string });
  }
});

router.post("/:member_type/:member_id/adhesion", async (req: Request, res: Response) => {
  res.setHeader("Cache-Control", "no-store");
  const memberType = getMemberType(req.params.member_type);
  const memberId = req.params.member_id;
  const body = req.body as Record<string, unknown> | null;
  if (!memberType || !UUID_PATTERN.test(memberId)) {
    return res.status(400).json({ error: "Membre invalide." });
  }
  if (
    !body ||
    Array.isArray(body) ||
    Object.keys(body).length !== 2 ||
    typeof body.papiers_fournis !== "boolean" ||
    typeof body.paiement_effectue !== "boolean"
  ) {
    return res.status(400).json({ error: "Les deux indicateurs doivent être renseignés explicitement." });
  }

  const supabase = getSupabaseClient();
  if (!supabase) return res.status(503).json({ error: "Accès Supabase non configuré sur le serveur." });

  try {
    const { data: member, error: memberError } = await supabase
      .from(memberType)
      .select("id")
      .eq("id", memberId)
      .maybeSingle();
    if (memberError) return reportDatabaseError(res, "member verification", memberError);
    if (!member) return res.status(404).json({ error: "Ce membre n’existe plus dans sa table d’origine." });

    const { data: adhesion, error } = await supabase
      .from("adhesions")
      .insert({
        member_type: memberType,
        member_id: memberId,
        papiers_fournis: body.papiers_fournis,
        paiement_effectue: body.paiement_effectue,
      })
      .select(ADHESION_FIELDS)
      .single();

    if (error?.code === "23505") {
      return res.status(409).json({ error: "Une adhésion a déjà été créée pour ce membre. Actualisez la liste." });
    }
    if (error) return reportDatabaseError(res, "adhesion insert", error);
    return res.status(201).json({ adhesion });
  } catch (error) {
    return reportDatabaseError(res, "adhesion insert", error as { code?: string });
  }
});

router.patch("/:member_type/:member_id/adhesion", async (req: Request, res: Response) => {
  res.setHeader("Cache-Control", "no-store");
  const memberType = getMemberType(req.params.member_type);
  const memberId = req.params.member_id;
  const body = req.body as Record<string, unknown> | null;
  if (!memberType || !UUID_PATTERN.test(memberId)) {
    return res.status(400).json({ error: "Membre invalide." });
  }
  if (!body || Array.isArray(body) || Object.keys(body).length === 0) {
    return res.status(400).json({ error: "Aucune modification fournie." });
  }

  const updates: Record<string, boolean> = {};
  for (const [key, value] of Object.entries(body)) {
    if ((key !== "papiers_fournis" && key !== "paiement_effectue") || typeof value !== "boolean") {
      return res.status(400).json({ error: "Indicateur d’adhésion invalide." });
    }
    updates[key] = value;
  }

  const supabase = getSupabaseClient();
  if (!supabase) return res.status(503).json({ error: "Accès Supabase non configuré sur le serveur." });

  try {
    const { data: adhesion, error } = await supabase
      .from("adhesions")
      .update(updates)
      .eq("member_type", memberType)
      .eq("member_id", memberId)
      .select(ADHESION_FIELDS)
      .maybeSingle();

    if (error) return reportDatabaseError(res, "adhesion update", error);
    if (!adhesion) return res.status(404).json({ error: "Aucune adhésion enregistrée pour ce membre." });
    return res.json({ adhesion });
  } catch (error) {
    return reportDatabaseError(res, "adhesion update", error as { code?: string });
  }
});

export default router;
