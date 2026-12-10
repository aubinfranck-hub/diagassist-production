# API VIN DiagAssist

`POST /api/vehicle/vin`, requête authentifiée via la session DiagAssist, JSON `{"vin":"<17 caractères>"}`.
La recherche par VIN est aussi accessible via la route existante `POST /api/vehicle/hp-web/search`. Les autres recherches de cette route restent inchangées. Le chat et le Live partagent le même résolveur.

- HP-Web prioritaire si le gateway autorisé est configuré (`HP_WEB_GATEWAY_URL`, `HP_WEB_GATEWAY_API_KEY`) et renvoie une correspondance unique qui contient exactement le VIN demandé. Délai maximal de l’appel : 1,6 seconde.
- Sinon, appel HTTPS à [NHTSA vPIC](https://vpic.nhtsa.dot.gov/api/) avec le VIN saisi, sans identifiant client ni mot de passe. Délai maximal de l’appel : 6,5 secondes. Couverture principalement nord-américaine ; contrôler les véhicules importés, la génération et les variantes sur documents. Aucun recours à une session navigateur ou à son mot de passe.
- `matched` : correspondance exacte HP-Web ; `decoded` : identification de base vPIC ; `partial` / `not_found` : vérification manuelle ; `unavailable` : HTTP 503 ; format invalide : HTTP 400. Ne pas déduire de la seule réponse une référence de clé, une pièce ou un équipement. Un résultat ambigu n’est pas injecté comme véhicule confirmé.
- Session, limite de requêtes et protections existantes. Cache mémoire borné (15 minutes), sans journaliser le VIN.

Tests : `node --import tsx --test tests/vinResolver.test.ts`. Avant mise en ligne sur Coolify, comparer le commit déployé, tester la route via une session de test et couvrir au moins un VIN réel autorisé sur chacun des marchés pilotes. Le test vPIC ne suffit pas à valider HP-Web sur le VPS.

### Affichage dans DiagAssist
Le panneau VIN des onglets Diagnostic et Live utilise cette route sans appeler Gemini. Après correspondance exacte, le gateway autorisé peut fournir `catalogUrl` : un lien HTTPS stable du catalogue français HP-Web, jamais un jeton ou une URL de session. Si le champ est absent, rejeté ou si le résultat est vPIC, le panneau ne propose que la recherche manuelle dans le catalogue. Il ne réplique pas les documents sous licence et ne transmet pas les identifiants HP-Web.
