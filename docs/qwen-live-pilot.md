# Pilote Qwen Live et basculement automatique

Ce pilote n'est pas une mise en production ni un test payant. Il utilise le pont WebSocket
authentifié existant /api/live-ws ; l'audio reste en PCM mono 16 kHz en entrée et 24 kHz en sortie.
Le fournisseur Qwen n'est jamais contacté depuis le navigateur. Aucune clé ni URL de workspace
n'est exposée dans l'API de capacités.

## Configuration pour une recette administrateur

Dans Model Studio (Singapour), obtenir une clé API et l'identifiant du même workspace autorisé
pour qwen3.8-omni-flash-realtime. Variables **serveur** (secrets Coolify, pas dans VITE_* ni Git) :

- QWEN_LIVE_ENABLED=1
- QWEN_LIVE_API_KEY : clé de Model Studio
- QWEN_LIVE_WORKSPACE_ID : identifiant du workspace

Sans ces trois valeurs valides, ou en compte non administrateur, le pilote n'est pas disponible.
Le mode Gemini habituel reste le défaut. Choix dans Vocal Live : Gemini seul, Auto (Gemini puis
Qwen si échec), Qwen prioritaire (Qwen puis Gemini si échec). Autorisation explicite pour
l'envoi à Alibaba Cloud à chaque appel utilisant Qwen. Une seule voie audio ; le micro est
suspendu pendant la connexion/bascule, le serveur invalide l'ancienne voie avant l'autre.
Aucune réémission automatique d'audio ou d'image et pas de ping-pong entre fournisseurs.
Une coupure du réseau entre tablette et DiagAssist termine le pilote : l'utilisateur rappelle.
Les limites de durée et sessions simultanées déjà présentes s'appliquent.

Qwen pilote : voix et transcription françaises, JPEG de taille limitée pendant un échange vocal.
Aucun outil HP-Web, commande véhicule, enregistrement de diagnostic, transfert d'historique client,
chat texte libre ou annonce vocale automatique. Une nouvelle fiche véhicule exige un nouvel appel Qwen.
Le mécanicien répète la dernière question après bascule : les historiques propriétaires ne sont pas
transférés entre moteurs. Un JPEG est soumis au pont ; ne pas confondre cette confirmation avec
une réponse d'analyse. Les images non-JPEG ou vidéos ne sont pas acceptées par le pilote.
Un état « connecté » requiert une réponse de confirmation du fournisseur, pas simplement l'ouverture
du WebSocket du navigateur. En cas de refus du micro aucun faux mode actif n'est affiché.

## Recette réelle à exécuter après déploiement contrôlé et consentement

1. Utiliser une seule session administrateur et un véhicule fictif, micro Android autorisé.
2. Choisir Qwen prioritaire, cocher le consentement, démarrer. Vérifier l'indication Qwen connecté
   seulement après configuration, la réponse vocale française, les transcriptions et la possibilité
   d'interrompre l'IA. Envoyer une JPEG de démonstration pendant une question orale.
3. Vérifier le basculement Gemini → Qwen sur fermeture de Gemini (en environnement de test,
   provoquer la fermeture du fournisseur sans modifier une clé de production). Répéter pour
   Qwen → Gemini. Vérifier interruption des anciens fragments audio et message de basculement.
4. Raccrocher pendant la connexion ou la bascule ; vérifier libération du micro et fermeture.
   Tester refus du micro et compte standard. Vérifier absence de nouvelle facturation audio après arrêt.
5. Comparer 10 minutes de conversation simulant le bruit d'atelier (latence, qualité des DTC,
   écoute et coût relevé chez les deux fournisseurs). Les estimations de tarifs ne remplacent
   pas les mesures du compte réel.

Documentation officielle (1er janvier 2027) :
https://www.alibabacloud.com/help/en/model-studio/realtime
https://www.alibabacloud.com/help/en/model-studio/client-events
https://www.alibabacloud.com/help/en/model-studio/server-events
