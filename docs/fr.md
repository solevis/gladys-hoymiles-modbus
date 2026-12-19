# Hoymiles (Modbus)

Cette intégration lit vos micro-onduleurs Hoymiles en local, depuis un
**DTU-Pro** ou un **DTU-Pro-S** raccordé en Ethernet, via Modbus TCP. Aucun
compte ni cloud Hoymiles n'est nécessaire.

## Ce que vous obtenez

Un appareil par micro-onduleur géré par le DTU, avec :

- la puissance produite (somme de ses entrées PV), en W ;
- la production du jour et la production totale, en kWh ;
- la tension du réseau et la température du micro-onduleur ;
- pour un micro-onduleur à plusieurs entrées (HMS-xxxW-2T, -4T…) : la
  puissance, la tension et le courant de chaque panneau (PV1, PV2…).

## Avant de commencer

1. Branchez le DTU à votre réseau avec un câble Ethernet. Le serveur
   Modbus TCP du DTU répond sur ce port Ethernet, sur le port 502.
2. Donnez au DTU une adresse IP fixe sur votre box (réservation DHCP).

## Configuration

1. Ouvrez l'onglet **Configuration** de l'intégration.
2. Renseignez l'**adresse IP du DTU**. Le port (502) et l'identifiant Modbus
   (1) conviennent dans la plupart des cas.
3. Enregistrez, puis cliquez sur **Tester la connexion** : le message indique
   le numéro de série du DTU, le nombre de micro-onduleurs et la puissance
   actuelle.
4. Ajoutez les appareils depuis l'onglet **Découverte**.

L'**intervalle de rafraîchissement** est d'une minute par défaut. Le DTU ne
reçoit pas les données des micro-onduleurs en continu : le lire plus souvent
apporte rarement quelque chose.

## La nuit

Quand le DTU n'a plus de lien avec un micro-onduleur (la nuit, ou s'il est
hors de portée), il continue d'envoyer les dernières valeurs reçues, figées.
L'intégration ne les publie pas : la puissance passe à 0 et les autres
valeurs gardent leur dernier état, jusqu'au retour du lien le matin.

## Dépannage

- **« Le DTU ne répond pas »** : vérifiez l'adresse IP et que le DTU est bien
  raccordé en Ethernet. Le DTU n'accepte que peu de connexions Modbus à la
  fois : un autre logiciel qui l'interroge peut le bloquer.
- **« The DTU has not mapped its micro-inverters yet »** : le DTU vient de
  redémarrer. Attendez quelques minutes, puis testez à nouveau.
