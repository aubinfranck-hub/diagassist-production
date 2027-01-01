# DiagAssist — recette intégrée (janvier 2027, lancement cible février)
Branche de recette, strictement non-production. Aucun paiement, appareil client, appel IA, fusion de main ni déploiement autorisé par cette préparation.

## Périmètre
- Assistance : #73 récupération paiement à référence unique + #78 preuve d’acompte avant départ, solde déduit, contestations/annulation et aucun remorquage. Pièces et rémunération garage sur preuves.
- Scan Express : #76 créneaux, acompte et solde, authentification et contrôle des rapports publiés, retour paiement sans duplication.
- Diagnostic IA : #75 Gemini Live par défaut et Qwen pilote administrateur (consentement, une connexion active), #77 chat/photo/429/reconnexion ; procédure Android dans `recette-diagnostic-android.md`.

Les commits de chaque chantier sont parents du commit de recette (historique conservé). `server.ts` a été assemblé en fusion trois voies à partir de main : IA + injection Jèko Assistance (fetchRequest), sans conflit textuel. Manifest/lock de #77 : `ws` 8.23.4 ; `pg` et `@types/pg` 8.23.1 selon les tarballs/intégrités d'origine. La modification de version globale accidentelle de #76 n'est pas propagée.

## Recette automatisée
Le workflow GitHub lance npm ci, lint, build, tests généraux PostgreSQL inclus, tests Assistance HTTP PostgreSQL puis audit. Les scénarios se déroulent avec données de test et fournisseurs simulés. Le test auth du serveur réel couvre les trois services ensemble : accès privé, configuration paiement absente, callback non accepté, et refus Qwen sans droits/consentement. Ces assertions font partie du test existant, elles ne sont pas comptées comme tests supplémentaires.
Aucun secret réel n'est attendu. Ne renseigner aucune clé fournisseur dans ce workflow.

## Recette physique après validation du code
1. Sur une instance de recette distincte avec base et domaine isolés, démarrer une sauvegarde/restauration puis vérifier la migration.
2. Deux garages consentants, aucune prestation fictive comptée en revenu : demande réelle contrôlée, devis, acompte prouvé avant départ, trajet/rapport, solde, preuve de versement distincte. Réclamation suspend paiements et missions, traitement manuel sourcé. Remorquage exclu.
3. Scan Express : créneau réel de test, paiement contrôlé selon autorisation, tenue de l'acompte, lancement du technicien, rapport provisoire privé, rapport publié après solde vérifié. Tester un retour réseau perdu et une relance sans paiement dupliqué.
4. Admin : recette Android Gemini et Qwen avec consentement, mesurer latence/coût fournisseur, limiter session, confirmer photos/réponses ; laisser Qwen désactivé si clé/workspace/pilote non validés.
5. Vérifier les réels reçus opérateur, rapprochement comptable et versement garage : un statut interne ne prouve pas un mouvement de fonds. Interdire publication si aucun paiement réel contrôlé n'est vérifié.
