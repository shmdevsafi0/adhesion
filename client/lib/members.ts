export const CATEGORIES = [
  { code: "0", name: "البراعم", color: "#E0B400" },
  { code: "1", name: "الأشبال والزهرات", color: "#1E5FAD" },
  { code: "2", name: "الكشافة والمرشدات", color: "#006d00" },
  { code: "3", name: "الكشاف المتقدم والمرشدة المتقدمة", color: "#C62828" },
  { code: "4", name: "الجوالة والدليلات", color: "#fdd892" },
  { code: "5", name: "القيادة (القادة والمسؤولون)", color: "#b6b4af" },
] as const;

export const RANKS_BY_CATEGORY: Record<string, string[]> = {
  "0": ["Bar'oum", "Bar'ouma"],
  "1": ["Chibl", "Zahra"],
  "2": ["Chef", "Mourchida"],
  "3": ["Chef Mutaqaddim", "Mourchida Mutaqaddima"],
  "4": ["Jouala", "Dalila"],
  "5": ["Qaid", "Qaida"],
};

export const RANK_LABELS: Record<string, string> = {
  "Bar'oum": "برعم",
  "Bar'ouma": "برعمة",
  Chibl: "شبل",
  Zahra: "زهرة",
  Chef: "قائد",
  Mourchida: "مرشدة",
  "Chef Mutaqaddim": "قائد متقدم",
  "Mourchida Mutaqaddima": "مرشدة متقدمة",
  Jouala: "جوال",
  Dalila: "دليلة",
  Qaid: "قائد",
  Qaida: "قائدة",
};

export const statusLabel = (status: MemberStatus | null) =>
  status === "ancien" ? "قديم" : status === "nouveau" ? "جديد" : "—";

export const genderLabel = (gender: MemberGender | null) =>
  gender === "M" ? "ذكر" : gender === "F" ? "أنثى" : "—";

export type MemberStatus = "ancien" | "nouveau";
export type MemberGender = "M" | "F";

export interface Member {
  id: string;
  r_t: number;
  numero_adhesion: string | null;
  nom: string;
  prenom: string;
  date_naissance: string | null;
  categorie: string;
  rang: string | null;
  rang_detail: string | null;
  sexe: MemberGender | null;
  fara: string;
  saison: number;
  statut: MemberStatus | null;
  created_at: string;
  updated_at: string;
}

export interface MemberInput {
  nom: string;
  prenom: string;
  date_naissance: string;
  categorie: string;
  rang: string;
  rang_detail: string | null;
  sexe: MemberGender;
  fara: string;
  saison: number;
  statut: MemberStatus;
  numero_adhesion?: string | null;
}

export const categoryFor = (code: string) => CATEGORIES.find((category) => category.code === code);
