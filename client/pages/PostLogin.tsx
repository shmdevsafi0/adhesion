import { useEffect, useMemo, useState } from "react";
import jsPDF from "jspdf";
import {
  BarChart3,
  Download,
  FileText,
  Pencil,
  Plus,
  Search,
  Trash2,
  Users,
} from "lucide-react";
import { API_BASE, getAuthHeaders } from "@/lib/auth";
import { CATEGORIES, RANKS_BY_CATEGORY, categoryFor, type Member, type MemberGender, type MemberInput, type MemberStatus } from "@/lib/members";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import Header from "@/components/Header";

const emptyForm: MemberInput = {
  nom: "",
  prenom: "",
  date_naissance: "",
  categorie: "0",
  rang: "Bar'oum",
  rang_detail: null,
  sexe: "M",
  fara: "Safi",
  saison: 2027,
  statut: "nouveau",
};

function percent(value: number, total: number) {
  return total ? Math.round((value / total) * 100) : 0;
}

function sqlValue(value: string | null) {
  return value === null ? "null" : `'${value.replace(/'/g, "''")}'`;
}

function makeSql(members: Member[]) {
  if (!members.length) return "-- Aucun membre ne correspond aux filtres sélectionnés.\n";
  const rows = members.map((member) => `(${[
    sqlValue(member.nom),
    sqlValue(member.prenom),
    sqlValue(member.date_naissance),
    sqlValue(member.categorie),
    sqlValue(member.rang),
    sqlValue(member.rang_detail),
    sqlValue(member.sexe),
    sqlValue(member.fara),
    String(member.saison),
    sqlValue(member.statut),
  ].join(", ")})`);
  return `insert into public.membres (nom, prenom, date_naissance, categorie, rang, rang_detail, sexe, fara, saison, statut) values\n${rows.join(",\n")};\n`;
}

function makePdf(members: Member[]) {
  const pdf = new jsPDF({ orientation: "landscape" });
  const headers = ["Nom", "Prénom", "Date de naissance", "Catégorie", "Rang", "Statut"];
  const rows = members.map((member) => [
    member.nom,
    member.prenom,
    member.date_naissance ?? "—",
    categoryFor(member.categorie)?.name ?? member.categorie,
    member.rang ?? "—",
    member.statut ?? "—",
  ]);
  const pageWidth = pdf.internal.pageSize.getWidth();
  const margin = 14;
  const widths = [42, 42, 42, 92, 46, 32];
  pdf.setFontSize(16);
  pdf.text("Liste des membres SHM", margin, 18);
  pdf.setFontSize(9);
  pdf.text(`${members.length} membre(s) · Export selon les filtres actifs`, margin, 25);
  let y = 34;
  const drawHeader = () => {
    pdf.setFillColor(241, 244, 247);
    pdf.rect(margin, y - 6, pageWidth - margin * 2, 9, "F");
    pdf.setFont("helvetica", "bold");
    let x = margin + 2;
    headers.forEach((header, index) => {
      pdf.text(header, x, y);
      x += widths[index];
    });
    pdf.setFont("helvetica", "normal");
    y += 9;
  };
  drawHeader();
  rows.forEach((row) => {
    if (y > pdf.internal.pageSize.getHeight() - 14) {
      pdf.addPage();
      y = 18;
      drawHeader();
    }
    let x = margin + 2;
    row.forEach((value, index) => {
      pdf.text(pdf.splitTextToSize(value, widths[index] - 4)[0] ?? "", x, y);
      x += widths[index];
    });
    pdf.setDrawColor(225, 229, 234);
    pdf.line(margin, y + 3, pageWidth - margin, y + 3);
    y += 9;
  });
  return pdf.output("datauristring").split(",")[1];
}

async function responseError(response: Response) {
  const body = await response.json().catch(() => null) as { error?: string } | null;
  return body?.error ?? "Une erreur est survenue.";
}

function toBase64(value: string) {
  const bytes = new TextEncoder().encode(value);
  let binary = "";
  for (let offset = 0; offset < bytes.length; offset += 0x8000) {
    binary += String.fromCharCode(...bytes.subarray(offset, offset + 0x8000));
  }
  return btoa(binary);
}

export default function PostLogin() {
  const [members, setMembers] = useState<Member[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [search, setSearch] = useState("");
  const [categoryFilter, setCategoryFilter] = useState("all");
  const [statusFilter, setStatusFilter] = useState("all");
  const [genderFilter, setGenderFilter] = useState("all");
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editing, setEditing] = useState<Member | null>(null);
  const [form, setForm] = useState<MemberInput>(emptyForm);
  const [saving, setSaving] = useState(false);
  const [exportFormat, setExportFormat] = useState<"sql" | "pdf">("sql");
  const [exporting, setExporting] = useState(false);
  const [exportUrl, setExportUrl] = useState("");

  const loadMembers = async () => {
    setLoading(true);
    setError("");
    try {
      const response = await fetch(`${API_BASE}/api/members`, { headers: getAuthHeaders() });
      if (!response.ok) throw new Error(await responseError(response));
      const body = await response.json() as { members: Member[] };
      setMembers(body.members);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Impossible de charger les membres.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { void loadMembers(); }, []);

  const filteredMembers = useMemo(() => {
    const query = search.trim().toLocaleLowerCase("fr");
    return members.filter((member) => {
      const matchesName = `${member.nom} ${member.prenom}`.toLocaleLowerCase("fr").includes(query);
      return matchesName &&
        (categoryFilter === "all" || member.categorie === categoryFilter) &&
        (statusFilter === "all" || member.statut === statusFilter) &&
        (genderFilter === "all" || member.sexe === genderFilter);
    });
  }, [members, search, categoryFilter, statusFilter, genderFilter]);

  const categoryCounts = CATEGORIES.map((category) => ({
    ...category,
    count: members.filter((member) => member.categorie === category.code).length,
  }));
  const total = members.length;
  const oldCount = members.filter((member) => member.statut === "ancien").length;
  const newCount = members.filter((member) => member.statut === "nouveau").length;
  const boyCount = members.filter((member) => member.sexe === "M").length;
  const girlCount = members.filter((member) => member.sexe === "F").length;
  const pieGradient = total
    ? `conic-gradient(${categoryCounts.map((item, index) => {
        const from = categoryCounts.slice(0, index).reduce((sum, previous) => sum + previous.count, 0) / total * 100;
        const to = from + item.count / total * 100;
        return `${item.color} ${from}% ${to}%`;
      }).join(", ")})`
    : "conic-gradient(#e8edf2 0% 100%)";
  const maxGroupCount = Math.max(1, ...categoryCounts.flatMap((item) => [
    members.filter((member) => member.categorie === item.code && member.statut === "ancien").length,
    members.filter((member) => member.categorie === item.code && member.statut === "nouveau").length,
    members.filter((member) => member.categorie === item.code && member.sexe === "M").length,
    members.filter((member) => member.categorie === item.code && member.sexe === "F").length,
  ]));

  const openCreate = () => {
    setEditing(null);
    setForm(emptyForm);
    setDialogOpen(true);
  };

  const openEdit = (member: Member) => {
    setEditing(member);
    setForm({
      nom: member.nom,
      prenom: member.prenom,
      date_naissance: member.date_naissance ?? "",
      categorie: member.categorie,
      rang: member.rang ?? RANKS_BY_CATEGORY[member.categorie][0],
      rang_detail: member.rang_detail,
      sexe: member.sexe ?? "M",
      fara: member.fara,
      saison: member.saison,
      statut: member.statut ?? "nouveau",
      numero_adhesion: member.numero_adhesion,
    });
    setDialogOpen(true);
  };

  const changeCategory = (categorie: string) => {
    setForm({
      ...form,
      categorie,
      rang: RANKS_BY_CATEGORY[categorie][0],
      rang_detail: categorie === "5" ? form.rang_detail : null,
    });
  };

  const saveMember = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setSaving(true);
    setError("");
    try {
      const payload = {
        ...form,
        rang_detail: form.categorie === "5" ? form.rang_detail?.trim() || null : null,
        ...(editing ? {} : { numero_adhesion: undefined }),
      };
      const response = await fetch(`${API_BASE}/api/members${editing ? `/${editing.id}` : ""}`, {
        method: editing ? "PATCH" : "POST",
        headers: { ...getAuthHeaders(), "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      if (!response.ok) throw new Error(await responseError(response));
      setDialogOpen(false);
      await loadMembers();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Impossible d’enregistrer le membre.");
    } finally {
      setSaving(false);
    }
  };

  const deleteMember = async (member: Member) => {
    if (!window.confirm(`Supprimer définitivement ${member.prenom} ${member.nom} ?`)) return;
    try {
      const response = await fetch(`${API_BASE}/api/members/${member.id}`, {
        method: "DELETE",
        headers: getAuthHeaders(),
      });
      if (!response.ok) throw new Error(await responseError(response));
      await loadMembers();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Impossible de supprimer le membre.");
    }
  };

  const exportRows = async () => {
    setExporting(true);
    setError("");
    setExportUrl("");
    try {
      const content = exportFormat === "sql" ? toBase64(makeSql(filteredMembers)) : makePdf(filteredMembers);
      const response = await fetch(`${API_BASE}/api/documents`, {
        method: "POST",
        headers: { ...getAuthHeaders(), "Content-Type": "application/json" },
        body: JSON.stringify({
          format: exportFormat,
          content,
          filters: { search, categorie: categoryFilter, statut: statusFilter, sexe: genderFilter },
        }),
      });
      if (!response.ok) throw new Error(await responseError(response));
      const body = await response.json() as { url: string };
      setExportUrl(body.url);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Impossible de créer le document.");
    } finally {
      setExporting(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#f5f7fa]" dir="ltr">
      <Header />
      <main className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8">
        <div className="mb-8 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <p className="text-sm font-semibold text-[#9a273b]">SHM · GESTION DES ADHÉRENTS</p>
            <h1 className="mt-2 text-3xl font-bold tracking-tight">Tableau de bord</h1>
            <p className="mt-2 text-sm text-slate-500">Suivez les effectifs, les catégories et les inscriptions.</p>
          </div>
          <div className="flex flex-wrap gap-2">
            <label className="flex h-10 items-center gap-2 rounded-lg border bg-white px-3 text-sm">
              <FileText size={16} className="text-slate-500" />
              <span className="sr-only">Format d’export</span>
              <select value={exportFormat} onChange={(event) => setExportFormat(event.target.value as "sql" | "pdf")} className="bg-transparent outline-none">
                <option value="sql">SQL</option><option value="pdf">PDF</option>
              </select>
            </label>
            <Button variant="outline" onClick={() => void exportRows()} disabled={exporting} className="border-slate-200 bg-white"><Download size={16} />{exporting ? "Création…" : "Exporter"}</Button>
            <Button onClick={openCreate} className="bg-[#8b1e32] hover:bg-[#74182a]"><Plus size={16} />Nouveau membre</Button>
          </div>
        </div>

        {error && <div role="alert" className="mb-6 rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">{error}</div>}
        {exportUrl && <div role="status" className="mb-6 rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-900"><a href={exportUrl} target="_blank" rel="noreferrer" className="font-semibold underline">Télécharger le document généré</a></div>}

        <section aria-label="Effectifs par catégorie" className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6">
          {categoryCounts.map((category) => {
            const group = members.filter((member) => member.categorie === category.code);
            const groupBoys = group.filter((member) => member.sexe === "M").length;
            const groupGirls = group.filter((member) => member.sexe === "F").length;
            const groupOld = group.filter((member) => member.statut === "ancien").length;
            const groupNew = group.filter((member) => member.statut === "nouveau").length;
            return (
              <Card key={category.code} className="border-0 p-5 shadow-sm">
                <div className="flex items-start justify-between gap-3">
                  <span className="mt-1 h-3 w-3 shrink-0 rounded-full ring-4 ring-slate-50" style={{ backgroundColor: category.color }} />
                  <span className="text-2xl font-bold tabular-nums">{category.count}</span>
                </div>
                <h2 className="mt-4 min-h-10 text-sm font-semibold leading-5">{category.name}</h2>
                <p className="mt-2 text-xs text-slate-500">{percent(category.count, total)}% de l’effectif</p>
                <p className="mt-1 text-xs text-slate-500">Garçons {percent(groupBoys, group.length)}% · Filles {percent(groupGirls, group.length)}%</p>
                <p className="mt-1 text-xs text-slate-500">Anciens {percent(groupOld, group.length)}% · Nouveaux {percent(groupNew, group.length)}%</p>
              </Card>
            );
          })}
        </section>

        <section aria-label="Indicateurs" className="mt-5 grid gap-4 md:grid-cols-3">
          <Card className="flex items-center gap-4 border-0 p-5 shadow-sm">
            <div className="rounded-xl bg-rose-50 p-3 text-[#8b1e32]"><Users size={20} /></div>
            <div className="min-w-0 flex-1"><p className="text-sm text-slate-500">Répartition garçons / filles</p><div className="mt-1 flex justify-between text-sm font-semibold"><span>Garçons {percent(boyCount, total)}%</span><span>Filles {percent(girlCount, total)}%</span></div><div className="mt-2 flex h-2 overflow-hidden rounded-full bg-slate-100"><span className="bg-[#8b1e32]" style={{ width: `${percent(boyCount, total)}%` }} /><span className="bg-[#ec9aab]" style={{ width: `${percent(girlCount, total)}%` }} /></div></div>
          </Card>
          <Card className="flex items-center gap-4 border-0 p-5 shadow-sm">
            <div className="rounded-xl bg-amber-50 p-3 text-amber-700"><BarChart3 size={20} /></div>
            <div className="min-w-0 flex-1"><p className="text-sm text-slate-500">Anciens / nouveaux</p><div className="mt-1 flex justify-between text-sm font-semibold"><span>Anciens {percent(oldCount, total)}%</span><span>Nouveaux {percent(newCount, total)}%</span></div><div className="mt-2 flex h-2 overflow-hidden rounded-full bg-slate-100"><span className="bg-amber-500" style={{ width: `${percent(oldCount, total)}%` }} /><span className="bg-emerald-500" style={{ width: `${percent(newCount, total)}%` }} /></div></div>
          </Card>
          <Card className="flex items-center gap-4 border-0 p-5 shadow-sm">
            <div className="rounded-xl bg-blue-50 p-3 text-blue-700"><Users size={20} /></div>
            <div><p className="text-sm text-slate-500">Effectif total</p><p className="mt-1 text-3xl font-bold tabular-nums">{total}</p><p className="text-xs text-slate-500">membres enregistrés</p></div>
          </Card>
        </section>

        <section className="mt-5 grid gap-4 lg:grid-cols-[0.8fr_1.2fr]">
          <Card className="border-0 p-5 shadow-sm">
            <div><h2 className="font-semibold">Répartition par catégorie</h2><p className="mt-1 text-sm text-slate-500">Part de chaque catégorie dans l’effectif</p></div>
            <div className="mt-6 flex flex-col items-center gap-6 sm:flex-row">
              <div className="relative h-40 w-40 shrink-0 rounded-full" style={{ background: pieGradient }} aria-label={`Graphique circulaire, ${total} membres`}><div className="absolute inset-8 flex items-center justify-center rounded-full bg-white text-center"><div><strong className="block text-2xl">{total}</strong><span className="text-xs text-slate-500">membres</span></div></div></div>
              <div className="grid w-full grid-cols-1 gap-x-4 gap-y-2 text-xs sm:grid-cols-2">{categoryCounts.map((category) => <div key={category.code} className="flex items-center gap-2"><span className="h-2.5 w-2.5 rounded-full" style={{ backgroundColor: category.color }} /><span className="truncate text-slate-600">{category.name}</span><span className="ml-auto font-semibold">{percent(category.count, total)}%</span></div>)}</div>
            </div>
          </Card>
          <Card className="border-0 p-5 shadow-sm">
            <div><h2 className="font-semibold">Comparaison par catégorie</h2><p className="mt-1 text-sm text-slate-500">Statut et genre · nombre de membres</p></div>
            <div className="mt-5 flex flex-wrap gap-x-4 gap-y-2 text-xs text-slate-500"><span><i className="mr-1 inline-block h-2 w-2 rounded-sm bg-amber-500" />Anciens</span><span><i className="mr-1 inline-block h-2 w-2 rounded-sm bg-emerald-500" />Nouveaux</span><span><i className="mr-1 inline-block h-2 w-2 rounded-sm bg-blue-500" />Garçons</span><span><i className="mr-1 inline-block h-2 w-2 rounded-sm bg-violet-500" />Filles</span></div>
            <div className="mt-5 space-y-4">{categoryCounts.map((category) => {
              const group = members.filter((member) => member.categorie === category.code);
              const values = [
                { label: "Anciens", count: group.filter((member) => member.statut === "ancien").length, color: "bg-amber-500" },
                { label: "Nouveaux", count: group.filter((member) => member.statut === "nouveau").length, color: "bg-emerald-500" },
                { label: "Garçons", count: group.filter((member) => member.sexe === "M").length, color: "bg-blue-500" },
                { label: "Filles", count: group.filter((member) => member.sexe === "F").length, color: "bg-violet-500" },
              ];
              return <div key={category.code} className="grid grid-cols-[minmax(110px,1fr)_3fr] items-center gap-3 text-xs"><span className="flex items-center gap-2 truncate"><i className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ backgroundColor: category.color }} />{category.name}</span><div className="grid grid-cols-4 gap-2">{values.map((value) => <div key={value.label} title={`${value.label}: ${value.count}`} className="flex items-center gap-1"><span className="h-2 flex-1 overflow-hidden rounded-full bg-slate-100"><i className={`block h-full rounded-full ${value.color}`} style={{ width: `${value.count / maxGroupCount * 100}%` }} /></span><span className="w-3 text-right tabular-nums text-slate-500">{value.count}</span></div>)}</div></div>;
            })}</div>
          </Card>
        </section>

        <section className="mt-5 overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
          <div className="flex flex-col gap-4 border-b border-slate-100 p-5 lg:flex-row lg:items-center lg:justify-between">
            <div><h2 className="font-semibold">Liste des membres</h2><p className="mt-1 text-sm text-slate-500">{filteredMembers.length} résultat(s) sur {members.length}</p></div>
            <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
              <label className="relative"><Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" /><Input aria-label="Rechercher par nom ou prénom" placeholder="Rechercher un nom…" value={search} onChange={(event) => setSearch(event.target.value)} className="pl-9" /></label>
              <select aria-label="Filtrer par catégorie" value={categoryFilter} onChange={(event) => setCategoryFilter(event.target.value)} className="h-10 rounded-md border border-input bg-white px-3 text-sm"><option value="all">Toutes les catégories</option>{CATEGORIES.map((category) => <option key={category.code} value={category.code}>{category.name}</option>)}</select>
              <select aria-label="Filtrer par statut" value={statusFilter} onChange={(event) => setStatusFilter(event.target.value)} className="h-10 rounded-md border border-input bg-white px-3 text-sm"><option value="all">Tous les statuts</option><option value="ancien">Ancien</option><option value="nouveau">Nouveau</option></select>
              <select aria-label="Filtrer par sexe" value={genderFilter} onChange={(event) => setGenderFilter(event.target.value)} className="h-10 rounded-md border border-input bg-white px-3 text-sm"><option value="all">Tous les sexes</option><option value="M">Garçon</option><option value="F">Fille</option></select>
            </div>
          </div>
          {loading ? <div className="p-12 text-center text-sm text-slate-500">Chargement des membres…</div> : filteredMembers.length === 0 ? <div className="p-12 text-center"><Users className="mx-auto text-slate-300" size={32} /><p className="mt-3 font-medium text-slate-700">{members.length ? "Aucun membre ne correspond aux filtres." : "Aucun membre enregistré pour le moment."}</p><p className="mt-1 text-sm text-slate-500">{members.length ? "Modifiez les filtres pour afficher des résultats." : "Ajoutez un membre pour commencer."}</p></div> : (
            <div className="overflow-x-auto"><table className="w-full min-w-[1000px] text-left text-sm"><thead className="bg-slate-50 text-xs uppercase tracking-wide text-slate-500"><tr><th className="px-5 py-3">R.T.</th><th className="px-5 py-3">Nom</th><th className="px-5 py-3">Prénom</th><th className="px-5 py-3">Date de naissance</th><th className="px-5 py-3">Catégorie</th><th className="px-5 py-3">Sexe</th><th className="px-5 py-3">Rang</th><th className="px-5 py-3">Statut</th><th className="px-5 py-3">Actions</th></tr></thead><tbody className="divide-y divide-slate-100">{filteredMembers.map((member) => { const category = categoryFor(member.categorie); return <tr key={member.id} className="hover:bg-slate-50/70"><td className="px-5 py-3 tabular-nums">{member.r_t}</td><td className="px-5 py-3 font-medium">{member.nom}</td><td className="px-5 py-3">{member.prenom}</td><td className="px-5 py-3 tabular-nums">{member.date_naissance ?? "—"}</td><td className="px-5 py-3"><span className="inline-flex items-center gap-2"><i className="h-2.5 w-2.5 rounded-full" style={{ backgroundColor: category?.color }} />{category?.name}</span></td><td className="px-5 py-3">{member.sexe === "M" ? "Garçon" : member.sexe === "F" ? "Fille" : "—"}</td><td className="px-5 py-3">{member.rang_detail || member.rang || "—"}</td><td className="px-5 py-3"><span className={`rounded-full px-2.5 py-1 text-xs font-medium ${member.statut === "ancien" ? "bg-amber-50 text-amber-800" : "bg-emerald-50 text-emerald-800"}`}>{member.statut === "ancien" ? "Ancien" : member.statut === "nouveau" ? "Nouveau" : "—"}</span></td><td className="px-5 py-3"><div className="flex gap-1"><Button variant="ghost" size="icon" onClick={() => openEdit(member)} aria-label={`Modifier ${member.prenom} ${member.nom}`}><Pencil size={16} /></Button><Button variant="ghost" size="icon" onClick={() => void deleteMember(member)} aria-label={`Supprimer ${member.prenom} ${member.nom}`} className="text-red-600 hover:bg-red-50 hover:text-red-700"><Trash2 size={16} /></Button></div></td></tr>; })}</tbody></table></div>
          )}
        </section>
      </main>

      <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
        <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-2xl">
          <DialogHeader><DialogTitle>{editing ? "Modifier un membre" : "Nouveau membre"}</DialogTitle><DialogDescription>Les références techniques sont attribuées par la base de données.</DialogDescription></DialogHeader>
          <form onSubmit={saveMember} className="grid gap-4 sm:grid-cols-2">
            <label className="grid gap-1.5 text-sm font-medium">Nom<Input required maxLength={120} value={form.nom} onChange={(event) => setForm({ ...form, nom: event.target.value })} /></label>
            <label className="grid gap-1.5 text-sm font-medium">Prénom<Input required maxLength={120} value={form.prenom} onChange={(event) => setForm({ ...form, prenom: event.target.value })} /></label>
            <label className="grid gap-1.5 text-sm font-medium">Date de naissance<Input required type="date" max={new Date().toISOString().slice(0, 10)} value={form.date_naissance} onChange={(event) => setForm({ ...form, date_naissance: event.target.value })} /></label>
            <label className="grid gap-1.5 text-sm font-medium">Catégorie
              <Select value={form.categorie} onValueChange={changeCategory}>
                <SelectTrigger aria-label="Choisir une catégorie"><SelectValue /></SelectTrigger>
                <SelectContent>{CATEGORIES.map((category) => <SelectItem key={category.code} value={category.code}><span className="flex items-center gap-2"><i className="h-2.5 w-2.5 rounded-full" style={{ backgroundColor: category.color }} />{category.name}</span></SelectItem>)}</SelectContent>
              </Select>
            </label>
            <label className="grid gap-1.5 text-sm font-medium">Rang
              <Select value={form.rang} onValueChange={(rang) => setForm({ ...form, rang })}>
                <SelectTrigger aria-label="Choisir un rang"><SelectValue /></SelectTrigger>
                <SelectContent>{RANKS_BY_CATEGORY[form.categorie].map((rang) => <SelectItem key={rang} value={rang}>{rang}</SelectItem>)}</SelectContent>
              </Select>
            </label>
            {form.categorie === "5" && <label className="grid gap-1.5 text-sm font-medium">Détail du rang<Input maxLength={200} value={form.rang_detail ?? ""} onChange={(event) => setForm({ ...form, rang_detail: event.target.value || null })} placeholder="Ex. Moussaid Qaid Tadrib" /></label>}
            <label className="grid gap-1.5 text-sm font-medium">Sexe
              <select value={form.sexe} onChange={(event) => setForm({ ...form, sexe: event.target.value as MemberGender })} className="h-10 rounded-md border border-input bg-white px-3 text-sm"><option value="M">Garçon (M)</option><option value="F">Fille (F)</option></select>
            </label>
            <label className="grid gap-1.5 text-sm font-medium">Statut
              <select value={form.statut} onChange={(event) => setForm({ ...form, statut: event.target.value as MemberStatus })} className="h-10 rounded-md border border-input bg-white px-3 text-sm"><option value="ancien">Ancien</option><option value="nouveau">Nouveau</option></select>
            </label>
            <label className="grid gap-1.5 text-sm font-medium">Fara<Input required maxLength={120} value={form.fara} onChange={(event) => setForm({ ...form, fara: event.target.value })} /></label>
            <label className="grid gap-1.5 text-sm font-medium">Saison<Input required type="number" step="1" value={form.saison} onChange={(event) => setForm({ ...form, saison: Number(event.target.value) })} /></label>
            {editing && <label className="grid gap-1.5 text-sm font-medium">Numéro d’adhésion<Input maxLength={120} value={form.numero_adhesion ?? ""} onChange={(event) => setForm({ ...form, numero_adhesion: event.target.value || null })} /></label>}
            <div className="flex justify-end gap-2 pt-2 sm:col-span-2"><Button type="button" variant="outline" onClick={() => setDialogOpen(false)}>Annuler</Button><Button type="submit" disabled={saving} className="bg-[#8b1e32] hover:bg-[#74182a]">{saving ? "Enregistrement…" : editing ? "Enregistrer les changements" : "Créer le membre"}</Button></div>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
