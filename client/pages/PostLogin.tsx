import { useEffect, useState, type ReactNode } from "react";
import { useNavigate } from "react-router-dom";
import { Check, ChevronLeft, ChevronRight, CircleHelp, FileCheck2, LoaderCircle, Users, X } from "lucide-react";
import Header from "@/components/Header";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { useAuth } from "@/contexts/AuthContext";
import { API_BASE, getAuthHeaders } from "@/lib/auth";

type MemberType = "users" | "users_achbal" | "users_kachaf" | "user_chefs";
type AdhesionField = "papiers_fournis" | "paiement_effectue";

type Adhesion = {
  id: string;
  member_type: MemberType;
  member_id: string;
  papiers_fournis: boolean;
  paiement_effectue: boolean;
};

type Member = {
  id: string;
  member_type: MemberType;
  member_code: string | null;
  first_name: string | null;
  last_name: string | null;
  adhesion: Adhesion | null;
};

type MembersResponse = {
  members: Member[];
  page: number;
  pageSize: number;
  total: number;
};

const MEMBER_TYPES: { value: MemberType; label: string }[] = [
  { value: "users", label: "Membres" },
  { value: "users_achbal", label: "Achbal" },
  { value: "users_kachaf", label: "Kachaf" },
  { value: "user_chefs", label: "Responsables" },
];

async function apiRequest<T>(
  path: string,
  options: { method?: string; body?: unknown; signal?: AbortSignal } = {},
): Promise<T> {
  const response = await fetch(`${API_BASE}${path}`, {
    method: options.method ?? "GET",
    headers: {
      ...getAuthHeaders(),
      ...(options.body === undefined ? {} : { "Content-Type": "application/json" }),
    },
    body: options.body === undefined ? undefined : JSON.stringify(options.body),
    signal: options.signal,
  });
  const result = await response.json().catch(() => null);
  if (!response.ok) {
    throw new Error(typeof result?.error === "string" ? result.error : "La requête n’a pas abouti.");
  }
  return result as T;
}

function StatusControl({
  label,
  value,
  busy,
  onChange,
}: {
  label: string;
  value: boolean;
  busy: boolean;
  onChange: () => void;
}) {
  return (
    <div className="flex min-w-0 items-center justify-between gap-3 rounded-xl border border-slate-100 bg-slate-50 px-3 py-3">
      <span className="text-sm font-semibold text-slate-600">{label}</span>
      <button
        type="button"
        role="switch"
        aria-checked={value}
        aria-label={`${label} : ${value ? "oui" : "non"}`}
        disabled={busy}
        onClick={onChange}
        className={`inline-flex shrink-0 items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-bold transition-colors disabled:cursor-wait disabled:opacity-60 ${
          value ? "bg-emerald-100 text-emerald-800" : "bg-amber-100 text-amber-800"
        }`}
      >
        {busy ? <LoaderCircle size={14} className="animate-spin" /> : value ? <Check size={14} /> : <X size={14} />}
        {value ? "Oui" : "Non"}
      </button>
    </div>
  );
}

function StatusChoice({
  name,
  label,
  value,
  onChange,
}: {
  name: string;
  label: string;
  value: boolean | null;
  onChange: (next: boolean) => void;
}) {
  return (
    <fieldset className="space-y-2">
      <legend className="text-sm font-bold text-slate-700">{label}</legend>
      <div className="grid grid-cols-2 gap-2">
        {[true, false].map((option) => (
          <label
            key={String(option)}
            className={`flex cursor-pointer items-center justify-center gap-2 rounded-xl border px-3 py-3 text-sm font-semibold transition-colors ${
              value === option
                ? "border-primary bg-primary/5 text-primary"
                : "border-slate-200 text-slate-600 hover:bg-slate-50"
            }`}
          >
            <input
              type="radio"
              name={name}
              checked={value === option}
              onChange={() => onChange(option)}
              className="accent-primary"
            />
            {option ? "Oui" : "Non"}
          </label>
        ))}
      </div>
    </fieldset>
  );
}

export default function PostLogin() {
  const navigate = useNavigate();
  const { signOut } = useAuth();
  const [memberType, setMemberType] = useState<MemberType>("users");
  const [page, setPage] = useState(1);
  const [result, setResult] = useState<MembersResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busyField, setBusyField] = useState("");
  const [pendingMember, setPendingMember] = useState<Member | null>(null);
  const [newPaperStatus, setNewPaperStatus] = useState<boolean | null>(null);
  const [newPaymentStatus, setNewPaymentStatus] = useState<boolean | null>(null);
  const [creatingAdhesion, setCreatingAdhesion] = useState(false);
  const [dialogError, setDialogError] = useState("");

  useEffect(() => {
    const controller = new AbortController();
    const params = new URLSearchParams({ member_type: memberType, page: String(page) });
    setLoading(true);
    setError("");
    setNotice("");
    apiRequest<MembersResponse>(`/api/members?${params}`, { signal: controller.signal })
      .then(setResult)
      .catch((loadError: unknown) => {
        if (!controller.signal.aborted) {
          setError(loadError instanceof Error ? loadError.message : "Impossible de charger les membres.");
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [memberType, page]);

  const handleSignOut = () => {
    signOut();
    navigate("/login", { replace: true });
  };

  const updateStatus = async (member: Member, field: AdhesionField) => {
    if (!member.adhesion) return;
    const key = `${member.id}:${field}`;
    setBusyField(key);
    setError("");
    setNotice("");
    try {
      const response = await apiRequest<{ adhesion: Adhesion }>(
        `/api/members/${memberType}/${member.id}/adhesion`,
        {
          method: "PATCH",
          body: { [field]: !member.adhesion[field] },
        },
      );
      setResult((current) =>
        current
          ? {
              ...current,
              members: current.members.map((item) =>
                item.id === member.id ? { ...item, adhesion: response.adhesion } : item,
              ),
            }
          : current,
      );
    } catch (updateError) {
      setNotice(updateError instanceof Error ? updateError.message : "La modification a échoué.");
    } finally {
      setBusyField("");
    }
  };

  const openAdhesionDialog = (member: Member) => {
    setPendingMember(member);
    setNewPaperStatus(null);
    setNewPaymentStatus(null);
    setDialogError("");
  };

  const createAdhesion = async () => {
    if (!pendingMember || newPaperStatus === null || newPaymentStatus === null) return;
    setCreatingAdhesion(true);
    setDialogError("");
    try {
      const response = await apiRequest<{ adhesion: Adhesion }>(
        `/api/members/${memberType}/${pendingMember.id}/adhesion`,
        {
          method: "POST",
          body: {
            papiers_fournis: newPaperStatus,
            paiement_effectue: newPaymentStatus,
          },
        },
      );
      setResult((current) =>
        current
          ? {
              ...current,
              members: current.members.map((item) =>
                item.id === pendingMember.id ? { ...item, adhesion: response.adhesion } : item,
              ),
            }
          : current,
      );
      setPendingMember(null);
    } catch (createError) {
      setDialogError(createError instanceof Error ? createError.message : "La création a échoué.");
    } finally {
      setCreatingAdhesion(false);
    }
  };

  const members = result?.members ?? [];
  const registeredCount = members.filter((member) => member.adhesion !== null).length;
  const missingCount = members.length - registeredCount;
  const pageCount = Math.max(1, Math.ceil((result?.total ?? 0) / (result?.pageSize ?? 40)));

  return (
    <div className="min-h-screen bg-slate-50" dir="ltr">
      <Header onSignOut={handleSignOut} />
      <main className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8">
        <div className="mb-7 flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <p className="mb-2 text-xs font-bold uppercase tracking-[0.18em] text-primary">Administration SHM</p>
            <h1 className="text-2xl font-black tracking-tight sm:text-3xl">Gestion des adhésions</h1>
            <p className="mt-2 max-w-2xl text-sm leading-6 text-slate-500">
              Consultez et mettez à jour séparément les documents et le paiement de chaque membre.
            </p>
          </div>
          <div className="inline-flex w-fit items-center gap-2 rounded-full border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-500">
            <Users size={15} />
            Les statuts proviennent de la table adhesions
          </div>
        </div>

        <div className="mb-6 grid gap-3 sm:grid-cols-3">
          <SummaryCard label="Membres sur cette page" value={members.length} icon={<Users size={18} />} />
          <SummaryCard label="Adhésion enregistrée" value={registeredCount} icon={<FileCheck2 size={18} />} />
          <SummaryCard label="Sans ligne d’adhésion" value={missingCount} icon={<CircleHelp size={18} />} />
        </div>

        <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
          <div className="border-b border-slate-100 p-4 sm:p-5">
            <div className="flex flex-wrap gap-2" role="tablist" aria-label="Catégories de membres">
              {MEMBER_TYPES.map((type) => (
                <button
                  key={type.value}
                  type="button"
                  role="tab"
                  aria-selected={memberType === type.value}
                  onClick={() => {
                    setMemberType(type.value);
                    setPage(1);
                  }}
                  className={`rounded-full border px-4 py-2 text-sm font-bold transition-colors ${
                    memberType === type.value
                      ? "border-primary bg-primary text-white"
                      : "border-slate-200 bg-white text-slate-600 hover:border-primary/30 hover:text-primary"
                  }`}
                >
                  {type.label}
                </button>
              ))}
            </div>
          </div>

          {error && (
            <div role="alert" className="m-4 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm font-medium text-red-700 sm:m-5">
              {error}
            </div>
          )}
          {notice && (
            <div role="alert" className="m-4 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm font-medium text-amber-800 sm:m-5">
              {notice}
            </div>
          )}

          {loading ? (
            <div className="flex min-h-56 items-center justify-center gap-3 text-sm font-semibold text-slate-500">
              <LoaderCircle size={20} className="animate-spin text-primary" />
              Chargement des membres…
            </div>
          ) : error ? null : members.length === 0 ? (
            <div className="flex min-h-56 flex-col items-center justify-center px-5 text-center">
              <Users size={30} className="mb-3 text-slate-300" />
              <p className="font-bold text-slate-700">Aucun membre dans cette catégorie.</p>
            </div>
          ) : (
            <div className="space-y-3 p-4 sm:p-5">
              {members.map((member) => {
                const fullName = [member.first_name, member.last_name].filter(Boolean).join(" ") || "Nom non renseigné";
                return (
                  <article key={`${member.member_type}:${member.id}`} className="grid gap-4 rounded-2xl border border-slate-100 p-4 sm:grid-cols-[minmax(160px,1fr)_minmax(260px,1.5fr)_auto] sm:items-center sm:p-5">
                    <div className="min-w-0">
                      <h2 className="truncate font-bold text-slate-800">{fullName}</h2>
                      <p className="mt-1 text-xs text-slate-500">
                        {member.member_code ? `N° ${member.member_code}` : MEMBER_TYPES.find((type) => type.value === member.member_type)?.label}
                      </p>
                    </div>

                    {member.adhesion ? (
                      <div className="grid gap-2 sm:grid-cols-2">
                        <StatusControl
                          label="Dossier administratif"
                          value={member.adhesion.papiers_fournis}
                          busy={busyField === `${member.id}:papiers_fournis`}
                          onChange={() => updateStatus(member, "papiers_fournis")}
                        />
                        <StatusControl
                          label="Paiement"
                          value={member.adhesion.paiement_effectue}
                          busy={busyField === `${member.id}:paiement_effectue`}
                          onChange={() => updateStatus(member, "paiement_effectue")}
                        />
                      </div>
                    ) : (
                      <div className="flex min-h-12 items-center gap-2 rounded-xl border border-dashed border-slate-200 bg-slate-50 px-3 py-2 text-sm text-slate-500">
                        <CircleHelp size={16} className="shrink-0" />
                        Aucune adhésion enregistrée
                      </div>
                    )}

                    {!member.adhesion && (
                      <button
                        type="button"
                        onClick={() => openAdhesionDialog(member)}
                        className="rounded-xl bg-primary px-4 py-2.5 text-sm font-bold text-white hover:bg-primary/90"
                      >
                        Initialiser
                      </button>
                    )}
                  </article>
                );
              })}
            </div>
          )}

          <div className="flex flex-col gap-3 border-t border-slate-100 px-4 py-4 sm:flex-row sm:items-center sm:justify-between sm:px-5">
            <p className="text-xs text-slate-500">
              Page {page} sur {pageCount} · {result?.total ?? 0} membre{result?.total === 1 ? "" : "s"} au total
            </p>
            <div className="flex items-center gap-2">
              <button
                type="button"
                aria-label="Page précédente"
                disabled={page <= 1 || loading}
                onClick={() => setPage((current) => Math.max(1, current - 1))}
                className="inline-flex items-center gap-1 rounded-xl border border-slate-200 px-3 py-2 text-sm font-semibold text-slate-600 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-40"
              >
                <ChevronLeft size={16} />
                Précédent
              </button>
              <button
                type="button"
                aria-label="Page suivante"
                disabled={page >= pageCount || loading}
                onClick={() => setPage((current) => current + 1)}
                className="inline-flex items-center gap-1 rounded-xl border border-slate-200 px-3 py-2 text-sm font-semibold text-slate-600 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-40"
              >
                Suivant
                <ChevronRight size={16} />
              </button>
            </div>
          </div>
        </section>
      </main>

      <Dialog
        open={pendingMember !== null}
        onOpenChange={(open) => {
          if (!open && !creatingAdhesion) setPendingMember(null);
        }}
      >
        <DialogContent className="max-w-md rounded-2xl">
          <DialogHeader>
            <DialogTitle>Initialiser l’adhésion</DialogTitle>
            <DialogDescription>
              Aucune ligne n’existe pour ce membre. Choisissez les deux valeurs; l’adhésion ne sera créée qu’après validation.
            </DialogDescription>
          </DialogHeader>
          {pendingMember && (
            <div className="space-y-5 py-2">
              <p className="rounded-xl bg-slate-50 px-3 py-2 text-sm font-bold text-slate-700">
                {[pendingMember.first_name, pendingMember.last_name].filter(Boolean).join(" ") || "Nom non renseigné"}
              </p>
              <StatusChoice
                name={`papers-${pendingMember.id}`}
                label="Dossier administratif fourni"
                value={newPaperStatus}
                onChange={setNewPaperStatus}
              />
              <StatusChoice
                name={`payment-${pendingMember.id}`}
                label="Paiement effectué"
                value={newPaymentStatus}
                onChange={setNewPaymentStatus}
              />
              {dialogError && <p role="alert" className="rounded-xl bg-red-50 px-3 py-2 text-sm font-medium text-red-700">{dialogError}</p>}
            </div>
          )}
          <DialogFooter className="gap-2">
            <button
              type="button"
              disabled={creatingAdhesion}
              onClick={() => setPendingMember(null)}
              className="rounded-xl border border-slate-200 px-4 py-2.5 text-sm font-bold text-slate-600 disabled:opacity-50"
            >
              Annuler
            </button>
            <button
              type="button"
              disabled={creatingAdhesion || newPaperStatus === null || newPaymentStatus === null}
              onClick={createAdhesion}
              className="inline-flex items-center justify-center gap-2 rounded-xl bg-primary px-4 py-2.5 text-sm font-bold text-white disabled:cursor-not-allowed disabled:opacity-50"
            >
              {creatingAdhesion && <LoaderCircle size={16} className="animate-spin" />}
              Enregistrer
            </button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

function SummaryCard({ label, value, icon }: { label: string; value: number; icon: ReactNode }) {
  return (
    <div className="flex items-center gap-4 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-5">
      <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-primary/5 text-primary">{icon}</span>
      <div>
        <p className="text-xs font-semibold text-slate-500">{label}</p>
        <p className="mt-1 text-2xl font-black text-slate-800">{value}</p>
      </div>
    </div>
  );
}
