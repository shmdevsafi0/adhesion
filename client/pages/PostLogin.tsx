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
import { CATEGORIES, RANKS_BY_CATEGORY, RANK_LABELS, categoryFor, genderLabel, statusLabel, type Member, type MemberGender, type MemberInput, type MemberStatus } from "@/lib/members";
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
  if (!members.length) return "-- لا يوجد منخرطون يطابقون عوامل التصفية المحددة.\n";
  const rows = members.map((member) => `(${[
    sqlValue(member.nom),
    sqlValue(member.prenom),
    sqlValue(member.date_naissance),
    "null",
    sqlValue(member.categorie),
    sqlValue(member.rang),
    sqlValue(member.rang_detail),
    sqlValue(member.sexe),
    sqlValue(member.fara),
    String(member.saison),
    sqlValue(member.statut),
  ].join(", ")})`);
  return `insert into public.membres (nom, prenom, date_naissance, numero_adhesion, categorie, rang, rang_detail, sexe, fara, saison, statut) values\n${rows.join(",\n")};\n`;
}

async function makePdf(members: Member[]) {
  const fontResponse = await fetch("/fonts/NotoNaskhArabic.ttf");
  const fontBytes = new Uint8Array(await fontResponse.arrayBuffer());
  let fontBinary = "";
  for (let offset = 0; offset < fontBytes.length; offset += 0x8000) {
    fontBinary += String.fromCharCode(...fontBytes.subarray(offset, offset + 0x8000));
  }
  const pdf = new jsPDF({ orientation: "landscape" });
  pdf.addFileToVFS("NotoNaskhArabic.ttf", btoa(fontBinary));
  pdf.addFont("NotoNaskhArabic.ttf", "NotoNaskhArabic", "normal");
  pdf.setFont("NotoNaskhArabic");
  pdf.setR2L(true);
  const drawArabic = (text: string, x: number, y: number, options: { align?: "left" | "center" | "right" } = {}) =>
    pdf.text(pdf.processArabic(text), x, y, options);
  const headers = ["الاسم العائلي", "الاسم الشخصي", "تاريخ الميلاد", "رقم الانخراط", "الفئة", "الرتبة", "الحالة"];
  const rows = members.map((member) => [
    member.nom,
    member.prenom,
    member.date_naissance ?? "—",
    "",
    categoryFor(member.categorie)?.name ?? member.categorie,
    member.rang ? RANK_LABELS[member.rang] ?? member.rang : "—",
    statusLabel(member.statut),
  ]);
  const pageWidth = pdf.internal.pageSize.getWidth();
  const margin = 8;
  const widths = [35, 35, 34, 38, 55, 42, 32];
  pdf.setFontSize(16);
  drawArabic("قائمة منخرطي الكشافة الحسنية المغربية", pageWidth - margin, 18, { align: "right" });
  pdf.setFontSize(10);
  drawArabic(`${members.length} منخرط · التصدير حسب عوامل التصفية المحددة`, pageWidth - margin, 26, { align: "right" });
  let y = 36;
  const drawHeader = () => {
    pdf.setFillColor(241, 244, 247);
    pdf.rect(margin, y - 6, pageWidth - margin * 2, 10, "F");
    pdf.setFontSize(10);
    let x = pageWidth - margin - 2;
    headers.forEach((header, index) => {
      drawArabic(header, x, y, { align: "right" });
      x -= widths[index];
    });
    y += 10;
  };
  drawHeader();
  rows.forEach((row) => {
    if (y > pdf.internal.pageSize.getHeight() - 14) {
      pdf.addPage();
      y = 18;
      drawHeader();
    }
    let x = pageWidth - margin - 2;
    row.forEach((value, index) => {
      drawArabic(pdf.splitTextToSize(value, widths[index] - 4)[0] ?? "", x, y, { align: "right" });
      x -= widths[index];
    });
    pdf.setDrawColor(225, 229, 234);
    pdf.line(margin, y + 3, pageWidth - margin, y + 3);
    y += 10;
  });
  return pdf.output("datauristring").split(",")[1];
}

async function responseError(response: Response) {
  const body = await response.json().catch(() => null) as { error?: string } | null;
  const messages: Record<string, string> = {
    "Impossible de charger les membres.": "تعذر تحميل المنخرطين.",
    "Vérifiez les informations du membre.": "يرجى التحقق من بيانات المنخرط.",
    "Identifiant invalide.": "المعرّف غير صالح.",
    "Impossible d’enregistrer le membre.": "تعذر حفظ بيانات المنخرط.",
    "Impossible de modifier le membre.": "تعذر تعديل بيانات المنخرط.",
    "Impossible de supprimer le membre.": "تعذر حذف المنخرط.",
    "Le fichier d’export est invalide.": "ملف التصدير غير صالح.",
    "La taille du fichier est invalide.": "حجم الملف غير صالح.",
    "Impossible de stocker le document.": "تعذر تخزين المستند.",
    "Impossible d’enregistrer les métadonnées du document.": "تعذر حفظ بيانات المستند.",
    "La base Supabase n’est pas configurée sur le serveur.": "لم يتم إعداد قاعدة بيانات Supabase على الخادم.",
  };
  return (body?.error && messages[body.error]) || body?.error || "حدث خطأ غير متوقع.";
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
      setError(cause instanceof Error ? cause.message : "تعذر تحميل المنخرطين.");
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
      setError(cause instanceof Error ? cause.message : "تعذر حفظ بيانات المنخرط.");
    } finally {
      setSaving(false);
    }
  };

  const deleteMember = async (member: Member) => {
    if (!window.confirm(`هل تريد حذف ${member.prenom} ${member.nom} نهائياً؟`)) return;
    try {
      const response = await fetch(`${API_BASE}/api/members/${member.id}`, {
        method: "DELETE",
        headers: getAuthHeaders(),
      });
      if (!response.ok) throw new Error(await responseError(response));
      await loadMembers();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "تعذر حذف المنخرط.");
    }
  };

  const exportRows = async () => {
    setExporting(true);
    setError("");
    setExportUrl("");
    try {
      const content = exportFormat === "sql" ? toBase64(makeSql(filteredMembers)) : await makePdf(filteredMembers);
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
      setError(cause instanceof Error ? cause.message : "تعذر إنشاء المستند.");
    } finally {
      setExporting(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#f5f7fa]" dir="rtl" lang="ar">
      <Header />
      <main className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8">
        <div className="mb-8 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <p className="text-sm font-semibold text-[#9a273b]">الكشافة الحسنية المغربية · إدارة المنخرطين</p>
            <h1 className="mt-2 text-3xl font-bold tracking-tight">لوحة التحكم</h1>
            <p className="mt-2 text-sm text-slate-500">تابع أعداد المنخرطين والفئات والتسجيلات.</p>
          </div>
          <div className="flex flex-wrap gap-2">
            <label className="flex h-10 items-center gap-2 rounded-lg border bg-white px-3 text-sm">
              <FileText size={16} className="text-slate-500" />
              <span className="sr-only">صيغة التصدير</span>
              <select value={exportFormat} onChange={(event) => setExportFormat(event.target.value as "sql" | "pdf")} className="bg-transparent outline-none">
                <option value="sql">SQL</option><option value="pdf">PDF</option>
              </select>
            </label>
            <Button variant="outline" onClick={() => void exportRows()} disabled={exporting} className="border-slate-200 bg-white"><Download size={16} />{exporting ? "جارٍ الإنشاء…" : "تصدير"}</Button>
            <Button onClick={openCreate} className="bg-[#8b1e32] hover:bg-[#74182a]"><Plus size={16} />منخرط جديد</Button>
          </div>
        </div>

        {error && <div role="alert" className="mb-6 rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">{error}</div>}
        {exportUrl && <div role="status" className="mb-6 rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-900"><a href={exportUrl} target="_blank" rel="noreferrer" className="font-semibold underline">تنزيل المستند المُنشأ</a></div>}

        <section aria-label="عدد المنخرطين حسب الفئة" className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6">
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
                <p className="mt-2 text-xs text-slate-500">{percent(category.count, total)}٪ من إجمالي المنخرطين</p>
                <p className="mt-1 text-xs text-slate-500">ذكور {percent(groupBoys, group.length)}٪ · إناث {percent(groupGirls, group.length)}٪</p>
                <p className="mt-1 text-xs text-slate-500">قدامى {percent(groupOld, group.length)}٪ · جدد {percent(groupNew, group.length)}٪</p>
              </Card>
            );
          })}
        </section>

        <section aria-label="المؤشرات" className="mt-5 grid gap-4 md:grid-cols-3">
          <Card className="flex items-center gap-4 border-0 p-5 shadow-sm">
            <div className="rounded-xl bg-rose-50 p-3 text-[#8b1e32]"><Users size={20} /></div>
            <div className="min-w-0 flex-1"><p className="text-sm text-slate-500">توزيع الذكور والإناث</p><div className="mt-1 flex justify-between text-sm font-semibold"><span>ذكور {percent(boyCount, total)}٪</span><span>إناث {percent(girlCount, total)}٪</span></div><div className="mt-2 flex h-2 overflow-hidden rounded-full bg-slate-100"><span className="bg-[#8b1e32]" style={{ width: `${percent(boyCount, total)}%` }} /><span className="bg-[#ec9aab]" style={{ width: `${percent(girlCount, total)}%` }} /></div></div>
          </Card>
          <Card className="flex items-center gap-4 border-0 p-5 shadow-sm">
            <div className="rounded-xl bg-amber-50 p-3 text-amber-700"><BarChart3 size={20} /></div>
            <div className="min-w-0 flex-1"><p className="text-sm text-slate-500">سابقون / جدد</p><div className="mt-1 flex justify-between text-sm font-semibold"><span>قدامى {percent(oldCount, total)}٪</span><span>جدد {percent(newCount, total)}٪</span></div><div className="mt-2 flex h-2 overflow-hidden rounded-full bg-slate-100"><span className="bg-amber-500" style={{ width: `${percent(oldCount, total)}%` }} /><span className="bg-emerald-500" style={{ width: `${percent(newCount, total)}%` }} /></div></div>
          </Card>
          <Card className="flex items-center gap-4 border-0 p-5 shadow-sm">
            <div className="rounded-xl bg-blue-50 p-3 text-blue-700"><Users size={20} /></div>
            <div><p className="text-sm text-slate-500">إجمالي المنخرطين</p><p className="mt-1 text-3xl font-bold tabular-nums">{total}</p><p className="text-xs text-slate-500">منخرط مسجل</p></div>
          </Card>
        </section>

        <section className="mt-5 grid gap-4 lg:grid-cols-[0.8fr_1.2fr]">
          <Card className="border-0 p-5 shadow-sm">
            <div><h2 className="font-semibold">التوزيع حسب الفئة</h2><p className="mt-1 text-sm text-slate-500">نسبة كل فئة من إجمالي المنخرطين</p></div>
            <div className="mt-6 flex flex-col items-center gap-6 sm:flex-row">
              <div className="relative h-40 w-40 shrink-0 rounded-full" style={{ background: pieGradient }} aria-label={`مخطط دائري، ${total} منخرط`}><div className="absolute inset-8 flex items-center justify-center rounded-full bg-white text-center"><div><strong className="block text-2xl">{total}</strong><span className="text-xs text-slate-500">منخرط</span></div></div></div>
              <div className="grid w-full grid-cols-1 gap-x-4 gap-y-2 text-xs sm:grid-cols-2">{categoryCounts.map((category) => <div key={category.code} className="flex items-center gap-2"><span className="h-2.5 w-2.5 rounded-full" style={{ backgroundColor: category.color }} /><span className="truncate text-slate-600">{category.name}</span><span className="ml-auto font-semibold">{percent(category.count, total)}%</span></div>)}</div>
            </div>
          </Card>
          <Card className="border-0 p-5 shadow-sm">
            <div><h2 className="font-semibold">مقارنة حسب الفئة</h2><p className="mt-1 text-sm text-slate-500">الحالة والجنس · عدد المنخرطين</p></div>
            <div className="mt-5 flex flex-wrap gap-x-4 gap-y-2 text-xs text-slate-500"><span><i className="mr-1 inline-block h-2 w-2 rounded-sm bg-amber-500" />قدامى</span><span><i className="mr-1 inline-block h-2 w-2 rounded-sm bg-emerald-500" />جدد</span><span><i className="mr-1 inline-block h-2 w-2 rounded-sm bg-blue-500" />ذكور</span><span><i className="mr-1 inline-block h-2 w-2 rounded-sm bg-violet-500" />إناث</span></div>
            <div className="mt-5 space-y-4">{categoryCounts.map((category) => {
              const group = members.filter((member) => member.categorie === category.code);
              const values = [
                { label: "قدامى", count: group.filter((member) => member.statut === "ancien").length, color: "bg-amber-500" },
                { label: "جدد", count: group.filter((member) => member.statut === "nouveau").length, color: "bg-emerald-500" },
                { label: "ذكور", count: group.filter((member) => member.sexe === "M").length, color: "bg-blue-500" },
                { label: "إناث", count: group.filter((member) => member.sexe === "F").length, color: "bg-violet-500" },
              ];
              return <div key={category.code} className="grid grid-cols-[minmax(110px,1fr)_3fr] items-center gap-3 text-xs"><span className="flex items-center gap-2 truncate"><i className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ backgroundColor: category.color }} />{category.name}</span><div className="grid grid-cols-4 gap-2">{values.map((value) => <div key={value.label} title={`${value.label}: ${value.count}`} className="flex items-center gap-1"><span className="h-2 flex-1 overflow-hidden rounded-full bg-slate-100"><i className={`block h-full rounded-full ${value.color}`} style={{ width: `${value.count / maxGroupCount * 100}%` }} /></span><span className="w-3 text-right tabular-nums text-slate-500">{value.count}</span></div>)}</div></div>;
            })}</div>
          </Card>
        </section>

        <section className="mt-5 overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
          <div className="flex flex-col gap-4 border-b border-slate-100 p-5 lg:flex-row lg:items-center lg:justify-between">
            <div><h2 className="font-semibold">قائمة المنخرطين</h2><p className="mt-1 text-sm text-slate-500">{filteredMembers.length} نتيجة من أصل {members.length}</p></div>
            <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
              <label className="relative"><Search size={16} className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400" /><Input aria-label="البحث بالاسم العائلي أو الشخصي" placeholder="ابحث عن اسم…" value={search} onChange={(event) => setSearch(event.target.value)} className="pr-9" /></label>
              <select aria-label="تصفية حسب الفئة" value={categoryFilter} onChange={(event) => setCategoryFilter(event.target.value)} className="h-10 rounded-md border border-input bg-white px-3 text-sm"><option value="all">جميع الفئات</option>{CATEGORIES.map((category) => <option key={category.code} value={category.code}>{category.name}</option>)}</select>
              <select aria-label="تصفية حسب الحالة" value={statusFilter} onChange={(event) => setStatusFilter(event.target.value)} className="h-10 rounded-md border border-input bg-white px-3 text-sm"><option value="all">جميع الحالات</option><option value="ancien">قديم</option><option value="nouveau">جديد</option></select>
              <select aria-label="تصفية حسب الجنس" value={genderFilter} onChange={(event) => setGenderFilter(event.target.value)} className="h-10 rounded-md border border-input bg-white px-3 text-sm"><option value="all">الجميع</option><option value="M">ذكر</option><option value="F">أنثى</option></select>
            </div>
          </div>
          {loading ? <div className="p-12 text-center text-sm text-slate-500">جارٍ تحميل المنخرطين…</div> : filteredMembers.length === 0 ? <div className="p-12 text-center"><Users className="mx-auto text-slate-300" size={32} /><p className="mt-3 font-medium text-slate-700">{members.length ? "لا يوجد منخرطون يطابقون عوامل التصفية." : "لا يوجد منخرطون مسجلون حالياً."}</p><p className="mt-1 text-sm text-slate-500">{members.length ? "غيّر عوامل التصفية لعرض النتائج." : "أضف منخرطاً للبدء."}</p></div> : (
            <div className="overflow-x-auto"><table className="w-full min-w-[1000px] text-right text-sm"><thead className="bg-slate-50 text-xs uppercase tracking-wide text-slate-500"><tr><th className="px-5 py-3">رقم ر.ت.</th><th className="px-5 py-3">الاسم العائلي</th><th className="px-5 py-3">الاسم الشخصي</th><th className="px-5 py-3">تاريخ الميلاد</th><th className="px-5 py-3">الفئة</th><th className="px-5 py-3">الجنس</th><th className="px-5 py-3">الرتبة</th><th className="px-5 py-3">الحالة</th><th className="px-5 py-3">إجراءات</th></tr></thead><tbody className="divide-y divide-slate-100">{filteredMembers.map((member) => { const category = categoryFor(member.categorie); return <tr key={member.id} className="hover:bg-slate-50/70"><td className="px-5 py-3 tabular-nums">{member.r_t}</td><td className="px-5 py-3 font-medium">{member.nom}</td><td className="px-5 py-3">{member.prenom}</td><td className="px-5 py-3 tabular-nums">{member.date_naissance ?? "—"}</td><td className="px-5 py-3"><span className="inline-flex items-center gap-2"><i className="h-2.5 w-2.5 rounded-full" style={{ backgroundColor: category?.color }} />{category?.name}</span></td><td className="px-5 py-3">{genderLabel(member.sexe)}</td><td className="px-5 py-3">{member.rang_detail || (member.rang ? RANK_LABELS[member.rang] ?? member.rang : "—")}</td><td className="px-5 py-3"><span className={`rounded-full px-2.5 py-1 text-xs font-medium ${member.statut === "ancien" ? "bg-amber-50 text-amber-800" : "bg-emerald-50 text-emerald-800"}`}>{statusLabel(member.statut)}</span></td><td className="px-5 py-3"><div className="flex gap-1"><Button variant="ghost" size="icon" onClick={() => openEdit(member)} aria-label={`تعديل ${member.prenom} ${member.nom}`}><Pencil size={16} /></Button><Button variant="ghost" size="icon" onClick={() => void deleteMember(member)} aria-label={`حذف ${member.prenom} ${member.nom}`} className="text-red-600 hover:bg-red-50 hover:text-red-700"><Trash2 size={16} /></Button></div></td></tr>; })}</tbody></table></div>
          )}
        </section>
      </main>

      <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
        <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-2xl">
          <DialogHeader><DialogTitle>{editing ? "تعديل بيانات منخرط" : "إضافة منخرط جديد"}</DialogTitle><DialogDescription>تُنشئ قاعدة البيانات الأرقام المرجعية تلقائياً.</DialogDescription></DialogHeader>
          <form onSubmit={saveMember} className="grid gap-4 sm:grid-cols-2">
            <label className="grid gap-1.5 text-sm font-medium">الاسم العائلي<Input required maxLength={120} value={form.nom} onChange={(event) => setForm({ ...form, nom: event.target.value })} /></label>
            <label className="grid gap-1.5 text-sm font-medium">الاسم الشخصي<Input required maxLength={120} value={form.prenom} onChange={(event) => setForm({ ...form, prenom: event.target.value })} /></label>
            <label className="grid gap-1.5 text-sm font-medium">تاريخ الميلاد<Input required type="date" max={new Date().toISOString().slice(0, 10)} value={form.date_naissance} onChange={(event) => setForm({ ...form, date_naissance: event.target.value })} /></label>
            <label className="grid gap-1.5 text-sm font-medium">الفئة
              <Select value={form.categorie} onValueChange={changeCategory}>
                <SelectTrigger aria-label="اختر الفئة"><SelectValue /></SelectTrigger>
                <SelectContent>{CATEGORIES.map((category) => <SelectItem key={category.code} value={category.code}><span className="flex items-center gap-2"><i className="h-2.5 w-2.5 rounded-full" style={{ backgroundColor: category.color }} />{category.name}</span></SelectItem>)}</SelectContent>
              </Select>
            </label>
            <label className="grid gap-1.5 text-sm font-medium">الرتبة
              <Select value={form.rang} onValueChange={(rang) => setForm({ ...form, rang })}>
                <SelectTrigger aria-label="اختر الرتبة"><SelectValue /></SelectTrigger>
                <SelectContent>{RANKS_BY_CATEGORY[form.categorie].map((rang) => <SelectItem key={rang} value={rang}>{RANK_LABELS[rang] ?? rang}</SelectItem>)}</SelectContent>
              </Select>
            </label>
            {form.categorie === "5" && <label className="grid gap-1.5 text-sm font-medium">تفصيل الرتبة<Input maxLength={200} value={form.rang_detail ?? ""} onChange={(event) => setForm({ ...form, rang_detail: event.target.value || null })} placeholder="مثال: مساعد قائد تدريب" /></label>}
            <label className="grid gap-1.5 text-sm font-medium">الجنس
              <select value={form.sexe} onChange={(event) => setForm({ ...form, sexe: event.target.value as MemberGender })} className="h-10 rounded-md border border-input bg-white px-3 text-sm"><option value="M">ذكر (M)</option><option value="F">أنثى (F)</option></select>
            </label>
            <label className="grid gap-1.5 text-sm font-medium">الحالة
              <select value={form.statut} onChange={(event) => setForm({ ...form, statut: event.target.value as MemberStatus })} className="h-10 rounded-md border border-input bg-white px-3 text-sm"><option value="ancien">قديم</option><option value="nouveau">جديد</option></select>
            </label>
            <label className="grid gap-1.5 text-sm font-medium">الفرع<Input required maxLength={120} value={form.fara} onChange={(event) => setForm({ ...form, fara: event.target.value })} /></label>
            <label className="grid gap-1.5 text-sm font-medium">الموسم<Input required type="number" step="1" value={form.saison} onChange={(event) => setForm({ ...form, saison: Number(event.target.value) })} /></label>
            {editing && <label className="grid gap-1.5 text-sm font-medium">رقم الانخراط<Input maxLength={120} value={form.numero_adhesion ?? ""} onChange={(event) => setForm({ ...form, numero_adhesion: event.target.value || null })} /></label>}
            <div className="flex justify-end gap-2 pt-2 sm:col-span-2"><Button type="button" variant="outline" onClick={() => setDialogOpen(false)}>إلغاء</Button><Button type="submit" disabled={saving} className="bg-[#8b1e32] hover:bg-[#74182a]">{saving ? "جارٍ الحفظ…" : editing ? "حفظ التعديلات" : "إضافة المنخرط"}</Button></div>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
