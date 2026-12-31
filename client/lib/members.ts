export const CATEGORIES = [
  { code: 0, name: "Bara'im", color: "#E0B400" },
  { code: 1, name: "Ashbal wa Zaharat", color: "#1E5FAD" },
  { code: 2, name: "Kshafa wa Morshidat", color: "#006d00" },
  { code: 3, name: "Kshaf Mutaqaddim wa Morshida Mutaqaddima", color: "#C62828" },
  { code: 4, name: "Jouala ou Dalilate", color: "#fdd892" },
  { code: 5, name: "Al-Qada (encadrants/leaders)", color: "#b6b4af" },
] as const;

export type MemberStatus = "ancien" | "nouveau";
export type MemberGender = "garçon" | "fille";

export interface Member {
  id: string;
  last_name: string;
  first_name: string;
  birth_date: string;
  category_code: number;
  status: MemberStatus;
  gender: MemberGender;
}

export type MemberInput = Omit<Member, "id">;

export const categoryFor = (code: number) => CATEGORIES.find((category) => category.code === code);
