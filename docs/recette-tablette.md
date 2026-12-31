# Contrôle tablette – pilote administrateur

Ce pilote est commun aux deux consoles. Il utilise l'application officielle
RustDesk comme contrôleur à distance (la tablette doit exécuter son client
et donner son accord au partage et aux entrées). Ce n'est pas un agent autonome
ni une intégration du protocole RustDesk dans le DOM.

## Parcours de recette réelle (un appareil propre, aucun client)
1. Sur PC, installer/configurer le client RustDesk officiel si nécessaire.
2. Sur sa propre tablette Android, installer le client officiel et l'associer à
   la même infrastructure RustDesk. Autoriser explicitement l'écran et le
   contrôle à chaque session. Ne pas activer un accès permanent.
3. Tablette de diagnostic déconnectée du véhicule et sans données client,
   ouvrir sa session admin. Indiquer l'identifiant RustDesk ; saisir tout mot
   de passe uniquement dans le client RustDesk. Accepter côté tablette.
4. Tester un clic et un défilement inoffensifs dans Paramètres. Le contrôle
   manuel s'effectue dans RustDesk, pas dans le flux vidéo de la console.
5. Dans la console, sélectionner uniquement la fenêtre RustDesk pour l'aperçu
   local (Chrome/Edge PC, pas le bureau entier ; aucun flux transmis au serveur).
6. Mode IA : prendre une image, vérifier qu'elle ne contient pas de données
   privées et confirmer la transmission à Qwen (Alibaba Cloud). Une seule demande explicite ;
   pas de capture continue ni d'accès à la machine par le modèle.
   La suggestion est textuelle. Valider ou rejeter, puis exécuter manuellement
   uniquement si approprié. Aucune automatisation de clic ni d'action véhicule.
7. Arrêter l’aperçu ET fermer la connexion dans RustDesk. Vérifier fin du flux,
   destruction de la capture côté console, aucun accès distant restant.
   
## Validation locale
Les builds et les tests de validation ont été exécutés. Le parcours Chromium
utilise un flux de tableau fictif et une IA simulée, pas une vraie tablette.
L'administrateur doit toujours vérifier la recette réelle avant mise en service.
Les implémentations ne montrent aucun écran de client et ne créent aucune
session permanente. Ne pas publier avant validation de la compatibilité
Android et de la latence à Abidjan.

Sources : [RustDesk Android](https://rustdesk.com/docs/fr/client/android/),
[partage d’écran Android](https://developer.android.com/media/grow/media-projection),
[déclaration Google Play](https://support.google.com/googleplay/android-developer/answer/10964491?hl=fr).

## Étape suivante
Client compagnon Android avec MediaProjection après consentement, WebRTC
chiffré pour l’affichage direct, validation propriétaire de chaque session
et contrôle humain des entrées. Étudier la politique Google Play et les
limitations OEM ; ne pas injecter d’actions autonomes via AccessibilityService.
Une intégration native de contrôle dans les applications n'est pas encore livrée.

## Qwen API (mode texte, sans voix)
- `TABLET_QWEN_API_KEY` : secret côté serveur uniquement, clé dédiée Model Studio. Ne pas envoyer dans un chat ni l'ajouter au JavaScript navigateur.
- `TABLET_QWEN_BASE_URL` : hôte officiel Model Studio correspondant à sa clé ; par défaut Singapour, `https://dashscope-intl.aliyuncs.com/compatible-mode/v1`. Pour Francfort, utiliser l'hôte de l'espace de travail `https://llm-xxx.eu-central-1.maas.aliyuncs.com/compatible-mode/v1`.
- Modèle `qwen3.5-flash` ; une capture JPEG autorisée, une requête sans audio, sortie courte (256 tokens max) ; aucune relance ni basculement payant automatique. La clé doit être configurée et le quota validé avant recette réelle.
- Le pilote ne modifie pas Gemini Live ou l'assistant général. Ne pas confondre avec une IA locale : les captures approuvées sont envoyées à Alibaba Cloud, soumises à ses conditions et à sa facturation.
- [Documentation du modèle](https://www.alibabacloud.com/help/en/model-studio/qwen3-5-flash) · [Endpoints](https://www.alibabacloud.com/help/en/model-studio/base-url).
