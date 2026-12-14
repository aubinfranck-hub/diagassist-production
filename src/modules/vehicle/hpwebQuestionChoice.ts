import type { hpDocumentCategories } from "./hpwebCategories";

type Category = typeof hpDocumentCategories[number];
type Control = { kind: string; text: string };

const normalize = (s: string) => s.normalize("NFD").replace(/\p{Diacritic}/gu, "")
  .toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();

const targets: Record<Category, RegExp> = {
  "Schémas électriques": /^(schemas (electriques|de cablage)( (de confort|confort))?|wiring diagrams|comfort wiring diagrams)$/,
  "Procédures": /^(donnees (de )?reparation|procedures de reparation|repair data|repair manuals)$/,
  "Valeurs de contrôle": /^(donnees de reglage|valeurs de controle|adjustment data)$/,
  "Emplacement des composants": /^(emplacements( des composants)?|component locations|locations)$/,
  "Entretien": /^(programmes? d entretien|entretien|maintenance schedules|maintenance)$/,
  "Codes défauts": /^(codes defauts?|diagnostic des codes defauts?|fault codes|fault code diagnosis)$/,
  "Fusibles et relais": /^(fusibles et relais|fuses and relays)$/,
  "Temps barémés": /^(temps baremes|temps de reparation|repair times|labour times)$/,
  "Bulletins et rappels": /^(smartpack( tm)?( \d+)?|rappels et bulletins|recalls and technical service bulletins)$/,
};

// Never choose a generation, powertrain, equipment option or an ambiguous control.
export function hpWebQuestionChoice<T extends Control>(category: Category, choices: readonly T[]): T | undefined {
  const matches = choices.filter(c => ["section", "system", "document"].includes(c.kind) && targets[category].test(normalize(c.text)));
  return matches.length === 1 ? matches[0] : undefined;
}
