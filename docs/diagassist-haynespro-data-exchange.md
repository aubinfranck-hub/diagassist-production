# Garage → documentation HaynesPro sur téléphone

Le compte de consultation HP-Web déjà utilisé avec X-PRO5 n'établit pas que DiagAssist dispose d'une licence de diffusion ou d'un accès serveur. Ne pas collecter les cookies du portail et ne pas inventer d'URL d'API.

## Intégration cible

- Demander à [HaynesPro / Infopro Digital Automotive](https://www.infopro-digital-automotive.com/fr/haynespro/) un accès d'essai **Data Exchange JSON** et le droit d'afficher les documents dans DiagAssist en Côte d'Ivoire. Demander aussi le coût, les limites d'usage, les marchés couverts et les options d'affichage des schémas. L'API avec authentification unique peut constituer une solution intermédiaire si elle ouvre les fiches officielles exactes.
- Après réception de la documentation, raccorder la passerelle serveur existante (les secrets restent côté serveur). Ne figer ni endpoints du fournisseur ni structure de ses données avant vérification.
- Recherche sans VIN par marque/modèle/année/moteur. Confirmer la génération, le code moteur et les équipements quand plusieurs variantes existent. Garder le véhicule confirmé à l'écran quand le mécanicien clique sur une autre question.
- Afficher la réponse/document sous licence pour la question, avec l'identification de la variante et la source. Distinguer une rubrique non couverte d'une connexion indisponible. Le chemin manuel est un secours, pas une réponse. Aucun appel à Gemini n'est nécessaire pour le parcours par questions prédéfinies.

## Critères avant déploiement

1. Android Chrome réel : depuis Garage, rechercher sans VIN une Sonata LF 2015 G4KJ. Sélectionner boîte automatique, volant à gauche et phares halogènes. Ouvrir le schéma officiel du phare gauche pour la variante choisie.
2. Refaire le parcours pour une Corolla E17/E18 1ZR-FE et ouvrir la méthode de distribution correspondant à la variante ; vérifier l'affichage et l'origine.
3. Vérifier entretien, fusibles/relais, données de réglage, codes défauts, main-d'œuvre et bulletins sur des véhicules où le fournisseur confirme leur disponibilité. Vérifier aussi une rubrique absente, deux moteurs proches, et une session expirée. Ne jamais afficher une fiche d'une autre variante ni une ancienne fiche après un changement de véhicule.
4. Capturer les deux parcours réels, pas seulement les tests avec réponses simulées.
