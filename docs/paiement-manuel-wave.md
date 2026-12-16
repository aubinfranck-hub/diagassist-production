# Paiement de secours par Wave (panne Jèko)

Depuis le 7 décembre 2026, Jèko ne peut plus encaisser en ligne. Ce mode permet de continuer à vendre
les **abonnements** (Forfait Jour, Pass Semaine, Lite, Premium) et les **packs de diagnostics**.

## Côté client
1. Il choisit son offre comme d'habitude.
2. Il paie le montant affiché par le bouton « Payer avec Wave » (lien marchand Wave, montant prérempli).
3. Il indique le numéro Wave qui a payé (et la référence de transaction s'il l'a), puis envoie.
4. Il voit « paiement en cours de vérification » jusqu'à la validation.

## Côté admin (Administration > Paiements Wave à valider)
- Bouton **Mode Wave** : l'activer quand Jèko est en panne, le désactiver quand Jèko remarche.
  Aucun redéploiement nécessaire.
- Pour chaque demande : vérifier sur Wave Business que le montant est arrivé depuis le numéro indiqué,
  puis **Valider** (le forfait ou les diagnostics sont activés tout de suite) ou **Refuser** (motif visible par le client).
- Une demande ne peut être validée qu'une fois. Le montant vient toujours du serveur.

## Réglages facultatifs (variables d'environnement)
- `WAVE_PAY_LINK` : lien marchand Wave, sans montant. Par défaut, celui déjà utilisé sur la page Abonnements.
- `PAIEMENT_MANUEL=1` : mode activé au premier démarrage (ensuite, c'est le bouton admin qui décide).

## Hors de ce mode
Boutique, dépannage, mise en avant, abonnement au logiciel de gestion, pubs locales et diagnostic à domicile
restent sur Jèko. L'admin peut déjà offrir des jours de gestion ou de mise en avant et activer une pub à la main.
