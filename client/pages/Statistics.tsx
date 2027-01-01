import { useEffect, useState, type ReactNode } from "react";
import { Link, useNavigate } from "react-router-dom";
import { ArrowRight, LoaderCircle, Users } from "lucide-react";
import { Cell, Pie, PieChart, ResponsiveContainer, Tooltip } from "recharts";
import Header from "@/components/Header";
import { useAuth } from "@/contexts/AuthContext";
import { API_BASE, getAuthHeaders } from "@/lib/auth";

type MemberType = "users" | "users_achbal" | "users_kachaf" | "user_chefs";
type StatisticsResponse = {
  memberTotal: number;
  genderTotal: number;
  categories: { member_type: MemberType; count: number; percentage: number }[];
  genders: { gender: "male" | "female" | "unknown"; count: number; percentage: number }[];
};

const CATEGORY_LABELS: Record<MemberType, string> = {
  users: "المستخدمون",
  users_achbal: "الأشبال",
  users_kachaf: "الكشاف",
  user_chefs: "القادة والمسؤولون",
};
const CATEGORY_COLORS: Record<MemberType, string> = {
  users: "#2563eb",
  users_achbal: "#7c3aed",
  users_kachaf: "#059669",
  user_chefs: "#d97706",
};
const GENDER_LABELS = { male: "الذكور", female: "الإناث", unknown: "غير محدد" } as const;
const GENDER_COLORS = { male: "#2563eb", female: "#c026d3", unknown: "#94a3b8" } as const;

export default function Statistics() {
  const navigate = useNavigate();
  const { signOut } = useAuth();
  const [data, setData] = useState<StatisticsResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    const controller = new AbortController();
    fetch(`${API_BASE}/api/members/stats`, { headers: getAuthHeaders(), signal: controller.signal })
      .then(async (response) => {
        const body = await response.json().catch(() => null);
        if (!response.ok) throw new Error(typeof body?.error === "string" ? body.error : "تعذر تحميل الإحصائيات.");
        return body as StatisticsResponse;
      })
      .then(setData)
      .catch((loadError: unknown) => {
        if (!controller.signal.aborted) {
          setError(loadError instanceof Error ? loadError.message : "تعذر تحميل الإحصائيات.");
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, []);

  const handleSignOut = () => {
    signOut();
    navigate("/login", { replace: true });
  };

  const categories = data?.categories.map((category) => ({
    ...category,
    label: CATEGORY_LABELS[category.member_type],
    color: CATEGORY_COLORS[category.member_type],
  })) ?? [];
  const genders = data?.genders.map((gender) => ({
    ...gender,
    label: GENDER_LABELS[gender.gender],
    color: GENDER_COLORS[gender.gender],
  })) ?? [];

  return (
    <div className="min-h-screen bg-[#f5f6fa]" dir="rtl">
      <Header onSignOut={handleSignOut} />
      <main className="mx-auto max-w-7xl px-4 py-6 sm:px-6 sm:py-8 lg:px-8">
        <div className="mb-6 flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <p className="mb-2 text-xs font-bold tracking-wide text-primary">الكشافة الحسنية المغربية · الإدارة</p>
            <h1 className="text-2xl font-black tracking-tight sm:text-3xl">إحصائيات المنخرطين</h1>
            <p className="mt-2 text-sm leading-6 text-slate-500">التوزيع حسب نوع العضو والجنس؛ النسب محسوبة من الإجمالي الموضح لكل رسم.</p>
          </div>
          <Link
            to="/dashboard"
            className="inline-flex w-fit items-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-sm font-bold text-slate-600 hover:border-primary/30 hover:text-primary"
          >
            <ArrowRight size={16} />
            لوحة التحكم
          </Link>
        </div>

        {error && <div role="alert" className="mb-5 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm font-medium text-red-700">{error}</div>}
        {loading ? (
          <div className="flex min-h-64 items-center justify-center gap-3 text-sm font-semibold text-slate-500">
            <LoaderCircle size={20} className="animate-spin text-primary" />
            جارٍ تحميل الإحصائيات…
          </div>
        ) : error ? null : data ? (
          <>
            <div className="mb-6 grid gap-3 sm:grid-cols-2">
              <article className="flex items-center gap-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
                <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-primary/5 text-primary"><Users size={20} /></span>
                <div><p className="text-sm font-semibold text-slate-500">إجمالي سجلات الأعضاء</p><p className="mt-1 text-2xl font-black text-slate-800">{data.memberTotal}</p></div>
              </article>
              <article className="flex items-center gap-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
                <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-blue-50 text-blue-700"><Users size={20} /></span>
                <div><p className="text-sm font-semibold text-slate-500">الأعضاء في توزيع الجنس</p><p className="mt-1 text-2xl font-black text-slate-800">{data.genderTotal}</p></div>
              </article>
            </div>

            <div className="grid gap-5 lg:grid-cols-2">
              <ChartCard title="النسبة حسب نوع العضو" description="النسبة من إجمالي سجلات الجداول الأربعة">
                <div className="h-64 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <PieChart>
                      <Pie data={categories} dataKey="count" nameKey="label" innerRadius={55} outerRadius={92} paddingAngle={2}>
                        {categories.map((category) => <Cell key={category.member_type} fill={category.color} />)}
                      </Pie>
                      <Tooltip formatter={(value: number, _name: string, item: { payload?: { percentage?: number } }) => [`${value} (${item.payload?.percentage ?? 0}%)`, "العدد"]} />
                    </PieChart>
                  </ResponsiveContainer>
                </div>
                <LegendRows items={categories.map(({ label, count, percentage, color }) => ({ label, count, percentage, color }))} />
              </ChartCard>

              <ChartCard title="الذكور والإناث" description="يشمل users وusers_achbal وusers_kachaf؛ القادة مستثنون لغياب حقل الجنس">
                <div className="h-64 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <PieChart>
                      <Pie data={genders} dataKey="count" nameKey="label" innerRadius={55} outerRadius={92} paddingAngle={2}>
                        {genders.map((gender) => <Cell key={gender.gender} fill={gender.color} />)}
                      </Pie>
                      <Tooltip formatter={(value: number, _name: string, item: { payload?: { percentage?: number } }) => [`${value} (${item.payload?.percentage ?? 0}%)`, "العدد"]} />
                    </PieChart>
                  </ResponsiveContainer>
                </div>
                <LegendRows items={genders.map(({ label, count, percentage, color }) => ({ label, count, percentage, color }))} />
              </ChartCard>
            </div>
          </>
        ) : null}
      </main>
    </div>
  );
}

function ChartCard({ title, description, children }: { title: string; description: string; children: ReactNode }) {
  return (
    <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-5">
      <h2 className="font-black text-slate-800">{title}</h2>
      <p className="mt-1 text-xs leading-5 text-slate-500">{description}</p>
      {children}
    </section>
  );
}

function LegendRows({ items }: { items: { label: string; count: number; percentage: number; color: string }[] }) {
  return (
    <div className="space-y-2 border-t border-slate-100 pt-3">
      {items.map((item) => (
        <div key={item.label} className="flex items-center justify-between gap-3 text-sm">
          <span className="flex min-w-0 items-center gap-2 font-medium text-slate-600">
            <span aria-hidden="true" className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ backgroundColor: item.color }} />
            <span className="truncate">{item.label}</span>
          </span>
          <span className="shrink-0 font-bold text-slate-800">{item.count} · {item.percentage}%</span>
        </div>
      ))}
    </div>
  );
}
