export const hpDocumentCategories = [
  "Schémas électriques", "Procédures", "Valeurs de contrôle", "Emplacement des composants",
  "Entretien", "Codes défauts", "Fusibles et relais", "Temps barémés", "Bulletins et rappels",
] as const;

export const hpWebQuestions: ReadonlyArray<{ question: string; category: typeof hpDocumentCategories[number]; path: string }> = [
  { question: "Voir le schéma électrique ?", category: "Schémas électriques", path: "Électronique → système → variante → composant" },
  { question: "Où se trouve le composant ?", category: "Emplacement des composants", path: "Électronique → Emplacements" },
  { question: "Quel entretien est prévu ?", category: "Entretien", path: "Aperçu → Programmes d’entretien → sélectionner les conditions d’utilisation" },
  { question: "Que signifie ce code défaut ?", category: "Codes défauts", path: "Aperçu → Codes défauts → saisir le code du véhicule" },
  { question: "Où sont les fusibles et relais ?", category: "Fusibles et relais", path: "Électronique → Fusibles et relais" },
  { question: "Quelle procédure de réparation ?", category: "Procédures", path: "Données de réparation" },
  { question: "Où sont les valeurs de réglage ?", category: "Valeurs de contrôle", path: "Aperçu → Données de réglage, si proposées" },
  { question: "Quel temps de main-d’œuvre ?", category: "Temps barémés", path: "Aperçu → Temps barémés, si proposés" },
  { question: "Y a-t-il un rappel ou un bulletin ?", category: "Bulletins et rappels", path: "Aperçu → SmartPACK™ → Rappels ou Bulletins de service technique" },
];
