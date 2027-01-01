import { useEffect, useState, type ReactNode } from "react";
import { useNavigate } from "react-router-dom";
import {
  Check,
  ChevronLeft,
  Download,
  ChevronRight,
  CircleHelp,
  FileCheck2,
  LoaderCircle,
  Search,
  Users,
  X,
} from "lucide-react";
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
type ExportFilter = "all" | "paid" | "papers" | "both";
type ExportCategory = MemberType | "all";

const EXPORT_FILTERS: { value: ExportFilter; label: string; description: string }[] = [
  { value: "all", label: "جميع المنخرطين", description: "بما فيهم من لا يملكون سجلاً" },
  { value: "paid", label: "أدوا واجب الانخراط", description: "الأداء فقط" },
  { value: "papers", label: "قدموا الملف الإداري", description: "الوثائق فقط" },
  { value: "both", label: "الأداء والملف معاً", description: "الشرطان معاً" },
];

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
  { value: "users", label: "المستخدمون" },
  { value: "users_achbal", label: "الأشبال" },
  { value: "users_kachaf", label: "الكشاف" },
  { value: "user_chefs", label: "القادة والمسؤولون" },
];
const EXPORT_CATEGORIES: { value: ExportCategory; label: string }[] = [
  { value: "all", label: "جميع الفئات" },
  ...MEMBER_TYPES,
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
    throw new Error(typeof result?.error === "string" ? result.error : "تعذر إتمام الطلب.");
  }
  return result as T;
}

function StatusControl({
  label,
  value,
  busy,
  disabled,
  onChange,
}: {
  label: string;
  value: boolean;
  busy: boolean;
  disabled: boolean;
  onChange: () => void;
}) {
  return (
    <div className="flex min-w-0 items-center justify-between gap-3 rounded-xl border border-slate-100 bg-slate-50 px-3 py-3">
      <span className="text-sm font-semibold text-slate-600">{label}</span>
      <button
        type="button"
        role="switch"
        aria-checked={value}
        aria-label={`${label} : ${value ? "مقدم" : "غير مقدم"}`}
        disabled={disabled}
        onClick={onChange}
        className={`inline-flex shrink-0 items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-bold transition-colors disabled:cursor-wait disabled:opacity-60 ${
          value ? "bg-emerald-100 text-emerald-800" : "bg-amber-100 text-amber-800"
        }`}
      >
        {busy ? <LoaderCircle size={14} className="animate-spin" /> : value ? <Check size={14} /> : <X size={14} />}
        {value ? "نعم" : "لا"}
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
            {option ? "نعم" : "لا"}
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
  const [reloadKey, setReloadKey] = useState(0);
  const [searchTerm, setSearchTerm] = useState("");
  const [exportFilter, setExportFilter] = useState<ExportFilter>("all");
  const [exportCategory, setExportCategory] = useState<ExportCategory>("all");
  const [exporting, setExporting] = useState(false);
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
          setError(loadError instanceof Error ? loadError.message : "تعذر تحميل المنخرطين.");
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [memberType, page, reloadKey]);

  const handleSignOut = () => {
    signOut();
    navigate("/login", { replace: true });
  };

  const exportMembers = async () => {
    setExporting(true);
    setNotice("");
    try {
      const params = new URLSearchParams({ member_type: exportCategory, filter: exportFilter });
      const response = await fetch(`${API_BASE}/api/members/export.csv?${params}`, {
        headers: getAuthHeaders(),
      });
      if (!response.ok) {
        const body = await response.json().catch(() => null);
        throw new Error(typeof body?.error === "string" ? body.error : "تعذر تصدير البيانات.");
      }
      const downloadUrl = URL.createObjectURL(await response.blob());
      const link = document.createElement("a");
      link.href = downloadUrl;
      link.download = `adhesions-${exportCategory}-${exportFilter}.csv`;
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.setTimeout(() => URL.revokeObjectURL(downloadUrl), 1000);
    } catch (exportError) {
      setNotice(exportError instanceof Error ? exportError.message : "تعذر تصدير البيانات.");
    } finally {
      setExporting(false);
    }
  };

  const updateStatus = async (member: Member, field: AdhesionField) => {
    if (!member.adhesion) return;
    const key = `${member.member_type}:${member.id}:${field}`;
    setBusyField(key);
    setError("");
    setNotice("");
    try {
      const response = await apiRequest<{ adhesion: Adhesion }>(
        `/api/members/${member.member_type}/${member.id}/adhesion`,
        { method: "PATCH", body: { [field]: !member.adhesion[field] } },
      );
      setResult((current) =>
        current
          ? {
              ...current,
              members: current.members.map((item) =>
                item.member_type === member.member_type && item.id === member.id
                  ? { ...item, adhesion: response.adhesion }
                  : item,
              ),
            }
          : current,
      );
    } catch (updateError) {
      setNotice(updateError instanceof Error ? updateError.message : "تعذر حفظ التعديل.");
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
        `/api/members/${pendingMember.member_type}/${pendingMember.id}/adhesion`,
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
                item.member_type === pendingMember.member_type && item.id === pendingMember.id
                  ? { ...item, adhesion: response.adhesion }
                  : item,
              ),
            }
          : current,
      );
      setPendingMember(null);
    } catch (createError) {
      setDialogError(createError instanceof Error ? createError.message : "تعذر إنشاء سجل الانخراط.");
    } finally {
      setCreatingAdhesion(false);
    }
  };

  const members = result?.members ?? [];
  const filteredMembers = members.filter((member) =>
    [member.first_name, member.last_name, member.member_code]
      .filter(Boolean)
      .join(" ")
      .toLocaleLowerCase()
      .includes(searchTerm.trim().toLocaleLowerCase()),
  );
  const registeredCount = members.filter((member) => member.adhesion !== null).length;
  const missingCount = members.length - registeredCount;
  const papersCount = members.filter((member) => member.adhesion?.papiers_fournis).length;
  const paymentsCount = members.filter((member) => member.adhesion?.paiement_effectue).length;
  const pageCount = Math.max(1, Math.ceil((result?.total ?? 0) / (result?.pageSize ?? 40)));

  return (
    <div className="min-h-screen bg-[#f5f6fa]" dir="rtl">
      <Header onSignOut={handleSignOut} />
      <main className="mx-auto max-w-7xl px-4 py-6 sm:px-6 sm:py-8 lg:px-8">
        <div className="mb-6 flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <p className="mb-2 text-xs font-bold tracking-wide text-primary">الكشافة الحسنية المغربية · الإدارة</p>
            <h1 className="text-2xl font-black tracking-tight sm:text-3xl">لوحة التحكم</h1>
            <p className="mt-2 text-sm leading-6 text-slate-500">تدبير ملفات المنخرطين وحالة الانخراط والأداء.</p>
          </div>
          <div className="w-fit rounded-xl border border-slate-200 bg-white px-4 py-2 text-xs font-semibold text-slate-500">
            بيانات الصفحة الحالية · الحالة من جدول adhesions
          </div>
        </div>

        <section aria-label="تصدير بيانات المنخرطين" className="mb-6 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-5">
          <div className="mb-4">
            <h2 className="font-black text-slate-800">تصدير بيانات المنخرطين</h2>
            <p className="mt-1 text-xs text-slate-500">ملف CSV متوافق مع Excel · عند اختيار الجميع تظهر الحالة غير المسجلة بوضوح.</p>
          </div>
          <fieldset className="mb-4">
            <legend className="mb-2 text-sm font-bold text-slate-700">فئة العضو</legend>
            <div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-5">
              {EXPORT_CATEGORIES.map((category) => (
                <label
                  key={category.value}
                  className={`flex cursor-pointer items-center gap-2 rounded-xl border p-3 text-sm font-semibold transition-colors ${
                    exportCategory === category.value
                      ? "border-primary bg-primary/5 text-primary"
                      : "border-slate-200 text-slate-600 hover:bg-slate-50"
                  }`}
                >
                  <input
                    type="radio"
                    name="adhesion-export-category"
                    checked={exportCategory === category.value}
                    onChange={() => setExportCategory(category.value)}
                    className="accent-primary"
                  />
                  {category.label}
                </label>
              ))}
            </div>
          </fieldset>
          <fieldset>
            <legend className="mb-2 text-sm font-bold text-slate-700">حالة الانخراط</legend>
            <div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-4">
              {EXPORT_FILTERS.map((filter) => (
                <label
                  key={filter.value}
                  className={`flex cursor-pointer items-start gap-2 rounded-xl border p-3 transition-colors ${
                    exportFilter === filter.value
                      ? "border-primary bg-primary/5"
                      : "border-slate-200 hover:bg-slate-50"
                  }`}
                >
                  <input
                    type="radio"
                    name="adhesion-export-filter"
                    checked={exportFilter === filter.value}
                    onChange={() => setExportFilter(filter.value)}
                    className="mt-1 accent-primary"
                  />
                  <span>
                    <span className="block text-sm font-bold text-slate-700">{filter.label}</span>
                    <span className="mt-1 block text-xs text-slate-500">{filter.description}</span>
                  </span>
                </label>
              ))}
            </div>
          </fieldset>
          <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
            <p className="text-xs text-slate-500">الفئة المحددة: {EXPORT_CATEGORIES.find((category) => category.value === exportCategory)?.label}</p>
            <button
              type="button"
              disabled={exporting}
              onClick={exportMembers}
              className="inline-flex items-center gap-2 rounded-xl bg-primary px-4 py-2.5 text-sm font-bold text-white hover:bg-primary/90 disabled:cursor-wait disabled:opacity-60"
            >
              {exporting ? <LoaderCircle size={16} className="animate-spin" /> : <Download size={16} />}
              {exporting ? "جارٍ إعداد الملف…" : "تصدير إلى Excel"}
            </button>
          </div>
        </section>

        <section aria-label="ملخص الانخراط" className="mb-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          <SummaryCard label="المنخرطون في هذه الصفحة" value={members.length} icon={<Users size={18} />} />
          <SummaryCard label="سجل الانخراط موجود" value={registeredCount} icon={<FileCheck2 size={18} />} />
          <SummaryCard label="دون سجل انخراط" value={missingCount} icon={<CircleHelp size={18} />} />
          <SummaryCard label="الوثائق المقدمة" value={papersCount} icon={<Check size={18} />} />
          <SummaryCard label="الأداء المنجز" value={paymentsCount} icon={<Check size={18} />} />
          <SummaryCard label="بانتظار الوثائق أو الأداء" value={registeredCount - members.filter((member) => member.adhesion?.papiers_fournis && member.adhesion?.paiement_effectue).length} icon={<CircleHelp size={18} />} />
        </section>

        <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
          <div className="border-b border-slate-100 p-4 sm:p-5">
            <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <h2 className="text-lg font-black text-slate-800">قائمة المنخرطين</h2>
                <p className="mt-1 text-xs text-slate-500">يتم التعرف على كل عضو بنوع الجدول ومعرفه.</p>
              </div>
              <label className="flex w-full items-center gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5 sm:max-w-xs">
                <Search size={17} className="shrink-0 text-slate-400" />
                <input
                  type="search"
                  value={searchTerm}
                  onChange={(event) => setSearchTerm(event.target.value)}
                  placeholder="بحث في أعضاء هذه الصفحة"
                  className="w-full bg-transparent text-sm outline-none placeholder:text-slate-400"
                />
              </label>
            </div>
            <div className="flex flex-wrap gap-2" role="tablist" aria-label="فئات المنخرطين">
              {MEMBER_TYPES.map((type) => (
                <button
                  key={type.value}
                  type="button"
                  role="tab"
                  aria-selected={memberType === type.value}
                  onClick={() => {
                    setMemberType(type.value);
                    setPage(1);
                    setSearchTerm("");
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
            <div role="alert" className="m-4 flex flex-col gap-3 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm font-medium text-red-700 sm:m-5 sm:flex-row sm:items-center sm:justify-between">
              <span>{error}</span>
              <button
                type="button"
                onClick={() => setReloadKey((current) => current + 1)}
                className="w-fit rounded-lg border border-red-200 px-3 py-1.5 text-xs font-bold"
              >
                إعادة المحاولة
              </button>
            </div>
          )}
          {notice && <div role="alert" className="m-4 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm font-medium text-amber-800 sm:m-5">{notice}</div>}

          {loading ? (
            <div className="flex min-h-56 items-center justify-center gap-3 text-sm font-semibold text-slate-500">
              <LoaderCircle size={20} className="animate-spin text-primary" />
              جارٍ تحميل المنخرطين…
            </div>
          ) : error ? null : filteredMembers.length === 0 ? (
            <div className="flex min-h-56 flex-col items-center justify-center px-5 text-center">
              <Users size={30} className="mb-3 text-slate-300" />
              <p className="font-bold text-slate-700">لا يوجد منخرطون مطابقون.</p>
            </div>
          ) : (
            <div className="space-y-3 p-4 sm:p-5">
              {filteredMembers.map((member, index) => {
                const fullName = [member.first_name, member.last_name].filter(Boolean).join(" ") || "الاسم غير متوفر";
                const rowKey = `${member.member_type}:${member.id}`;
                const rowBusy = busyField.startsWith(`${rowKey}:`);
                return (
                  <article key={rowKey} className="grid gap-3 rounded-2xl border border-slate-100 p-4 sm:grid-cols-[minmax(150px,0.9fr)_minmax(250px,1.5fr)_auto] sm:items-center sm:p-5">
                    <div className="flex min-w-0 items-center gap-3">
                      <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-slate-100 text-xs font-bold text-slate-500">{(page - 1) * (result?.pageSize ?? 40) + index + 1}</span>
                      <div className="min-w-0">
                        <h3 className="truncate font-bold text-slate-800">{fullName}</h3>
                        <p className="mt-1 text-xs text-slate-500">{member.member_code ? `رقم الانخراط: ${member.member_code}` : MEMBER_TYPES.find((type) => type.value === member.member_type)?.label}</p>
                      </div>
                    </div>

                    {member.adhesion ? (
                      <div className="grid gap-2 sm:grid-cols-2">
                        <StatusControl
                          label="الملف الإداري"
                          value={member.adhesion.papiers_fournis}
                          busy={busyField === `${rowKey}:papiers_fournis`}
                          disabled={rowBusy}
                          onChange={() => updateStatus(member, "papiers_fournis")}
                        />
                        <StatusControl
                          label="الأداء"
                          value={member.adhesion.paiement_effectue}
                          busy={busyField === `${rowKey}:paiement_effectue`}
                          disabled={rowBusy}
                          onChange={() => updateStatus(member, "paiement_effectue")}
                        />
                      </div>
                    ) : (
                      <div className="flex min-h-12 items-center gap-2 rounded-xl border border-dashed border-slate-200 bg-slate-50 px-3 py-2 text-sm text-slate-500">
                        <CircleHelp size={16} className="shrink-0" />
                        لا يوجد سجل انخراط
                      </div>
                    )}

                    {!member.adhesion && (
                      <button
                        type="button"
                        onClick={() => openAdhesionDialog(member)}
                        className="rounded-xl bg-primary px-4 py-2.5 text-sm font-bold text-white hover:bg-primary/90"
                      >
                        إنشاء سجل
                      </button>
                    )}
                  </article>
                );
              })}
            </div>
          )}

          <div className="flex flex-col gap-3 border-t border-slate-100 px-4 py-4 sm:flex-row sm:items-center sm:justify-between sm:px-5">
            <p className="text-xs text-slate-500">
              الصفحة {page} من {pageCount} · {result?.total ?? 0} منخرط
            </p>
            <div className="flex items-center gap-2">
              <button
                type="button"
                aria-label="الصفحة التالية"
                disabled={page >= pageCount || loading}
                onClick={() => setPage((current) => current + 1)}
                className="inline-flex items-center gap-1 rounded-xl border border-slate-200 px-3 py-2 text-sm font-semibold text-slate-600 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-40"
              >
                التالي
                <ChevronLeft size={16} />
              </button>
              <button
                type="button"
                aria-label="الصفحة السابقة"
                disabled={page <= 1 || loading}
                onClick={() => setPage((current) => Math.max(1, current - 1))}
                className="inline-flex items-center gap-1 rounded-xl border border-slate-200 px-3 py-2 text-sm font-semibold text-slate-600 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-40"
              >
                <ChevronRight size={16} />
                السابق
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
        <DialogContent className="max-w-md rounded-2xl" dir="rtl">
          <DialogHeader>
            <DialogTitle>إنشاء سجل الانخراط</DialogTitle>
            <DialogDescription>
              لا يوجد سجل لهذا العضو. اختر القيمتين؛ لن يتم إنشاء السجل إلا بعد التأكيد.
            </DialogDescription>
          </DialogHeader>
          {pendingMember && (
            <div className="space-y-5 py-2">
              <p className="rounded-xl bg-slate-50 px-3 py-2 text-sm font-bold text-slate-700">
                {[pendingMember.first_name, pendingMember.last_name].filter(Boolean).join(" ") || "الاسم غير متوفر"}
              </p>
              <StatusChoice
                name={`papers-${pendingMember.member_type}-${pendingMember.id}`}
                label="هل تم تقديم الملف الإداري؟"
                value={newPaperStatus}
                onChange={setNewPaperStatus}
              />
              <StatusChoice
                name={`payment-${pendingMember.member_type}-${pendingMember.id}`}
                label="هل تم أداء واجب الانخراط؟"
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
              إلغاء
            </button>
            <button
              type="button"
              disabled={creatingAdhesion || newPaperStatus === null || newPaymentStatus === null}
              onClick={createAdhesion}
              className="inline-flex items-center justify-center gap-2 rounded-xl bg-primary px-4 py-2.5 text-sm font-bold text-white disabled:cursor-not-allowed disabled:opacity-50"
            >
              {creatingAdhesion && <LoaderCircle size={16} className="animate-spin" />}
              حفظ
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
