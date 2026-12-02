## Introduction

Cet article résume tout ce que j'ai fait personnellement sur le TSAL, quand je travaillais dans une équipe de Formula Student (EPSA, Centrale Lyon). Ce TSAL était adapté au règlement de la FSG 2023. Je ne garantis pas que ce **modèle de TSAL sera conforme au règlement**, et tout doit être bien compris par votre équipe pour passer le scrutineering.
Ce guide parle surtout des composants clés du TSAL et de leur fonctionnement.

*Mise à jour (décembre 2026) : l'article décrit maintenant exactement la V2.0 envoyée en production le 12/10/2024. Trois choses ont changé depuis la première version de cet article, elles sont listées plus bas dans « Ce qui a changé dans la V2.0 ». Toutes les images de schéma ci-dessous sont générées à partir du fichier KiCad lui-même, cliquez dessus pour les ouvrir en grand. Les fichiers ne sont plus dans un `.rar`, ils sont sur GitHub : [Eymeric65/tsal](https://github.com/Eymeric65/tsal).*

## Vue d'ensemble de la carte

On va maintenant détailler chaque composant du TSAL. Le TSAL se compose d'une lumière verte et d'une lumière rouge. Chaque lumière obéit à un ensemble de conditions et de principes de conception qui disent comment elle doit s'allumer. Notre carte et l'article qui suit utilisent la convention de logique positive : le 0 logique correspond à 0 V.

### Règles principales de la lumière verte

La lumière verte doit être allumée quand tous les relais de puissance de la voiture sont ouverts :

-   Précharge
-   AIR pôle négatif
-   AIR pôle positif
-   et moins de 50 V détectés sur les AIR dans le TSAC, côté véhicule.

<figure>
  <img src="../docs/article/TSAC-enclosure.webp" alt="Les relais dans le TSAC : précharge, AIR+ et AIR-" loading="lazy" />
  <figcaption>Boîtier du Tractive System Accumulator Container</figcaption>
</figure>

Le schéma ci-dessus montre la répartition classique des relais dans le TSAC.

### Règles principales de la lumière rouge

La lumière rouge doit clignoter dès que la tension aux bornes du condensateur du DC-link dépasse 60 V DC (autre valeur pour l'AC).

### Verrouillage (latching) de la lumière verte

Cet ensemble de règles est le plus délicat, je vais donc bien justifier ce point.

Le TSAL garantit la sécurité du véhicule. Dans ce sens, il doit couvrir n'importe quelle panne, parce qu'on peut s'électrocuter si le TSAL fait croire à quelqu'un que le véhicule est sûr ! Pour ça, deux règles qui ont l'air complexes ont été écrites, la EV4.10.13 et la EV4.10.14. Je vais expliquer comment les mettre en place et pourquoi elles existent.

Sans le mécanisme de verrouillage, à titre d'exemple, on va casser chaque composant un par un et voir si le TSAL nous permet de remarquer un problème.

-   Le signal de détection de tension de la lumière rouge est toujours sous 60 V : le TSAL s'éteint quand le vert s'éteint. On peut détecter la panne.
-   Le signal de détection de tension de la lumière rouge est toujours au-dessus de 60 V : le TSAL clignote orange et vert au démarrage. On peut détecter la panne.
-   Un signal d'AIR est toujours ouvert : **on ne peut pas détecter cette panne !**
-   Un signal d'AIR est toujours fermé : le vert du TSAL est éteint au démarrage. On peut détecter la panne.
-   Le signal de détection de tension du vert est toujours sous 60 V : **on ne peut pas détecter cette panne !**
-   Le signal de détection de tension du vert est toujours au-dessus de 60 V : le vert du TSAL est éteint au démarrage. On peut détecter la panne.

D'après la liste ci-dessus, au démarrage on ne peut déjà pas détecter deux des six pannes. On veut être sûr que le TSAL n'affiche pas vert s'il reste de la tension en dehors du TSAC. Ce cas peut devenir dangereux s'il s'enchaîne avec un autre problème. Il faut donc détecter cet état. La seule façon de savoir si l'AIR est ouvert ou si le câble n'est pas branché, c'est de comparer l'état de l'AIR avec l'état qu'on veut lui donner (fermé ou non).

Pour ça, il faut que l'état voulu (intentionnel) des AIR arrive jusqu'au TSAL. Comme les états intentionnels sont conformes SCS, on peut détecter s'ils sont en court-circuit à la masse, à l'alimentation, ou en circuit ouvert. Grâce à ça, on élimine tous les problèmes de connectique sur ces signaux. (Il faut avoir cette fonction sur le VCU.)

#### Table de vérité des défauts de relais par rapport à l'état intentionnel

La table suivante traduit la règle de verrouillage en une vraie table de vérité, qui permet de détecter si une sortie de relais est en défaut ou non (par rapport à l'état intentionnel). Les relais sont normalement ouverts, donc envoyer 12 V les ferme.

| Relais | Int | Sortie SCS | Int\_Logic | Rel\_Logic | Commentaire |
| --- | --- | --- | --- | --- | --- |
| Fermé | 12V | 0 | 1 | 0 | Pas de problème |
| **Ouvert** | **12V** | **1** | **1** | **1** | **Défaut** |
| Fermé | 0V | 0 | 0 | 0 | l'état intentionnel du contact utilisé (auxiliaire) est ouvert |
| Ouvert | 0V | 0 | 0 | 1 | Pas de problème |

*Table de vérité SCS de détection des défauts de relais*

#### Table de vérité des défauts de détection de tension par rapport à l'état intentionnel

C'est la même chose pour détecter si la détection de tension est en défaut. Si l'état intentionnel des relais qui doit mener à une détection de tension diffère de ce que lit vraiment notre détection de tension, ça veut dire qu'il y a un défaut dans notre détection.

L'état intentionnel des relais menant à une détection de tension passe au 1 logique quand :

-   L'AIR 1 intentionnel est fermé (entrée 12 V)
-   L'AIR 2 intentionnel est fermé (entrée 12 V)

La table suivante traduit la règle de verrouillage en une vraie table de vérité, qui permet de détecter si notre système de détection de tension est en défaut ou non. Notre mécanisme de détection de tension envoie un 1 logique quand aucune tension n'est détectée (VoltageAir\_Logic).

| VoltageAIR | IntDetect | VoltageAir\_Logic | SCS | Commentaire |
| --- | --- | --- | --- | --- |
| 50 V | 1 | 0 | 0 | Pas de problème |
| 50 V | 0 | 0 | 0 | Pas de tension intentionnelle |
| **0 V** | **1** | **1** | **1** | **Défaut** |
| 0 V | 0 | 1 | 0 | Pas de problème |

*Table de vérité SCS de détection des défauts de tension*

Si vous préférez jouer avec ces deux tables plutôt que de les lire, elles sont cliquables en bas de la page.

## Détail de la carte

On va maintenant passer sur chaque sous-système et expliquer son comportement. Petit avertissement avant de plonger dedans : les notes que vous verrez dans le schéma (certaines avec des points d'interrogation) sont les miennes, de l'époque où je le dessinais. Je les ai laissées, elles montrent ce dont je n'étais pas sûr.

### Alimentation

<!-- figure:power -->
<figure class="tsal-fig" id="fig-power">
  <a href="/lab/tsal/docs/article/blocks/power-full.webp"><img src="../docs/article/blocks/power.webp" alt="Alimentation : 12 V en entrée, 5 V pour la logique" loading="lazy" /></a>
  <figcaption>Alimentation : 12 V en entrée, 5 V pour la logique · <a href="/lab/tsal/docs/article/blocks/power-full.webp">Ouvrir en grand ▶</a> · <a href="/lab/tsal/lab/sim/?lang=fr#block=power">Ouvrir dans le labo ▶</a></figcaption>
</figure>

La carte est alimentée par le 12 V du système basse tension. Un petit convertisseur DC/DC (TSR 2-2450) donne le 5 V pour toute la logique.

### Entrée de signal non SCS

<!-- figure:relay-inputs -->
<figure class="tsal-fig" id="fig-relay-inputs">
  <a href="/lab/tsal/docs/article/blocks/relay-inputs-full.webp"><img src="../docs/article/blocks/relay-inputs.webp" alt="Entrées des relais (non SCS) et leurs LED" loading="lazy" /></a>
  <figcaption>Entrées des relais (non SCS) et leurs LED · <a href="/lab/tsal/docs/article/blocks/relay-inputs-full.webp">Ouvrir en grand ▶</a> · <a href="/lab/tsal/lab/sim/?lang=fr#block=relay-inputs">Ouvrir dans le labo ▶</a></figcaption>
</figure>

Ce système détecte l'état de chaque contact de relais secondaire. On envoie 5 V sur une des bornes du contact à travers une résistance, et s'il est tiré vers le bas, ça veut dire que le relais est fermé. 5 V veut dire relais ouvert et 0 V relais fermé. Une LED est câblée de façon à s'allumer quand le relais est fermé.

### Entrée de signal SCS

<!-- figure:intentional-input -->
<figure class="tsal-fig" id="fig-intentional-input">
  <a href="/lab/tsal/docs/article/blocks/intentional-input-full.webp"><img src="../docs/article/blocks/intentional-input.webp" alt="Entrées intentionnelles du VCU, connecteur du DC-link et pull-downs" loading="lazy" /></a>
  <figcaption>Entrées intentionnelles du VCU, connecteur du DC-link et pull-downs · <a href="/lab/tsal/docs/article/blocks/intentional-input-full.webp">Ouvrir en grand ▶</a> · <a href="/lab/tsal/lab/sim/?lang=fr#block=intentional-input">Ouvrir dans le labo ▶</a></figcaption>
</figure>

<!-- figure:input-buffer -->
<figure class="tsal-fig" id="fig-input-buffer">
  <a href="/lab/tsal/docs/article/blocks/input-buffer-full.webp"><img src="../docs/article/blocks/input-buffer.webp" alt="Buffers d'entrée" loading="lazy" /></a>
  <figcaption>Buffers d'entrée · <a href="/lab/tsal/docs/article/blocks/input-buffer-full.webp">Ouvrir en grand ▶</a> · <a href="/lab/tsal/lab/sim/?lang=fr#block=input-buffer">Ouvrir dans le labo ▶</a></figcaption>
</figure>

Le règlement dit que toutes les autres entrées de la carte doivent être conformes à la règle SCS. L'explication de cette partie sera assez rapide, parce que cette [mise en place d'un signal SCS](/fr/chauquest/fs-scs-how-to-detect-open-circuit-in-analog-signal/) a déjà été détaillée dans un autre article.

-   Pull-down pour détecter un circuit ouvert.
-   Ajouter un buffer sur le signal pour revenir à un signal basse impédance.
-   Détecter si le signal se trouve entre 0,75 V et 4,25 V.

<!-- figure:scs-compliance -->
<figure class="tsal-fig" id="fig-scs-compliance">
  <a href="/lab/tsal/docs/article/blocks/scs-compliance-full.webp"><img src="../docs/article/blocks/scs-compliance.webp" alt="Fenêtre SCS (0,75 V à 4,25 V) et détection du DC-link, avec R39, R41 et R42 de la V2.0" loading="lazy" /></a>
  <figcaption>Fenêtre SCS (0,75 V à 4,25 V) et détection du DC-link, avec R39, R41 et R42 de la V2.0 · <a href="/lab/tsal/docs/article/blocks/scs-compliance-full.webp">Ouvrir en grand ▶</a> · <a href="/lab/tsal/lab/sim/?lang=fr#block=scs-compliance">Ouvrir dans le labo ▶</a></figcaption>
</figure>

C'est aussi dans ce bloc qu'on lit le signal du DC-link pour la lumière rouge, et c'est là que la V2.0 a le plus changé (voir *Ce qui a changé dans la V2.0* plus bas).

### Mécanisme de la lumière rouge

<!-- figure:red-light -->
<figure class="tsal-fig" id="fig-red-light">
  <a href="/lab/tsal/docs/article/blocks/red-light-full.webp"><img src="../docs/article/blocks/red-light.webp" alt="Lumière rouge : clignotement par NE555 et driver NMOS" loading="lazy" /></a>
  <figcaption>Lumière rouge : clignotement par NE555 et driver NMOS · <a href="/lab/tsal/docs/article/blocks/red-light-full.webp">Ouvrir en grand ▶</a> · <a href="/lab/tsal/lab/sim/?lang=fr#block=red-light">Ouvrir dans le labo ▶</a></figcaption>
</figure>

Le mécanisme d'allumage de la lumière rouge doit être totalement séparé de celui de la lumière verte. Ce montage repose sur un NE555 pour la temporisation. On commande un NMOS qui alimente directement la lumière rouge.

### Mécanisme de la lumière verte

Le règlement dit que la lumière verte doit avoir un mécanisme de verrouillage. Ce mécanisme rend la lumière verte plus complexe à concevoir. Dans la partie suivante, je vais détailler chaque morceau de la lumière verte.

#### Condition d'allumage et condition de défaut de la lumière verte

<!-- figure:logic -->
<figure class="tsal-fig" id="fig-logic">
  <a href="/lab/tsal/docs/article/blocks/logic-full.webp"><img src="../docs/article/blocks/logic.webp" alt="Logique de condition d'allumage et de détection de défaut" loading="lazy" /></a>
  <figcaption>Logique de condition d'allumage et de détection de défaut · <a href="/lab/tsal/docs/article/blocks/logic-full.webp">Ouvrir en grand ▶</a> · <a href="/lab/tsal/lab/sim/?lang=fr#block=logic">Ouvrir dans le labo ▶</a></figcaption>
</figure>

La condition de la lumière verte est simplement un AND entre les 4 entrées. Une LED est câblée de façon à s'allumer quand la condition est remplie.

La détection de défaut est dans le même bloc, je vais expliquer chaque partie :

-   Une partie détecte si le signal d'un relais est différent de son état intentionnel (cf. table de vérité SCS de détection des défauts de relais).
-   Une autre partie détecte si la détection de tension des AIR est en défaut (cf. table de vérité SCS de détection des défauts de tension).
-   Ensuite on fait un NOR global entre les 4 systèmes (3 relais et la détection de tension). Ça doit être un NOR parce qu'un 1 logique veut dire pas d'erreur (cf. mécanisme de verrouillage sur front descendant).
-   Quand aucun défaut SCS n'est détecté, la conformité SCS est à l'état haut, donc on fait un AND après l'inversion du signal.

Une LED est câblée de façon à s'allumer quand une erreur est détectée (sortie du NOR à 0 V ou conformité SCS à 0).

#### Mécanisme d'initialisation du verrouillage

<!-- figure:latch-init -->
<figure class="tsal-fig" id="fig-latch-init">
  <a href="/lab/tsal/docs/article/blocks/latch-init-full.webp"><img src="../docs/article/blocks/latch-init.webp" alt="Mécanisme d'initialisation de la bascule D" loading="lazy" /></a>
  <figcaption>Mécanisme d'initialisation de la bascule D · <a href="/lab/tsal/docs/article/blocks/latch-init-full.webp">Ouvrir en grand ▶</a> · <a href="/lab/tsal/lab/sim/?lang=fr#block=latch-init">Ouvrir dans le labo ▶</a></figcaption>
</figure>

<!-- figure:latch -->
<figure class="tsal-fig" id="fig-latch">
  <a href="/lab/tsal/docs/article/blocks/latch-full.webp"><img src="../docs/article/blocks/latch.webp" alt="Décharge à l'initialisation (Q3, Q4)" loading="lazy" /></a>
  <figcaption>Décharge à l'initialisation (Q3, Q4) · <a href="/lab/tsal/docs/article/blocks/latch-full.webp">Ouvrir en grand ▶</a> · <a href="/lab/tsal/lab/sim/?lang=fr#block=latch">Ouvrir dans le labo ▶</a></figcaption>
</figure>

Le verrouillage et le mécanisme d'initialisation de la bascule D sont conçus de façon à ce que le verrouillage ne puisse être réinitialisé que par une coupure et remise sous tension du LV. Le système repose sur une bascule D standard de qualité automobile (SN74HCS72-Q1).

Le chronogramme suivant montre comment fonctionnent PRE, CLR, INT (sortie) et Int del (déclencheur d'INT) :

<figure>
  <img src="../docs/article/Latch_init_mechanism.webp" alt="Chronogramme de PRE, CLR, INT et Int del à la mise sous tension puis sur un défaut" loading="lazy" />
  <figcaption>PRE, CLR, INT et Int del à la mise sous tension, puis sur un défaut</figcaption>
</figure>

#### Délai du défaut intentionnel

Le règlement de la Formula Student dit qu'on peut avoir un délai entre le défaut et sa détection (pour éviter de réagir à une erreur de lecture). On a aussi mis en place une sécurité à l'initialisation qui force le système à se verrouiller s'il est en défaut au démarrage. PRE est à l'état bas pendant toute la phase d'initialisation, ce qui force C21 à se charger même si Int\_Log est déjà en état de défaut (LOW) au démarrage.

<!-- figure:delay -->
<figure class="tsal-fig" id="fig-delay">
  <a href="/lab/tsal/docs/article/blocks/delay-full.webp"><img src="../docs/article/blocks/delay.webp" alt="Délai du défaut (environ 300 ms, réglé avec le trimmer)" loading="lazy" /></a>
  <figcaption>Délai du défaut (environ 300 ms, réglé avec le trimmer) · <a href="/lab/tsal/docs/article/blocks/delay-full.webp">Ouvrir en grand ▶</a> · <a href="/lab/tsal/lab/sim/?lang=fr#block=delay">Ouvrir dans le labo ▶</a></figcaption>
</figure>

Ce système retarde « Int log » d'une valeur qu'on peut choisir avec la résistance variable (autour de 300 ms). Une LED est câblée de façon à s'allumer quand INT est à l'état bas (système déclenché).

#### Driver de la LED verte

<!-- figure:green-driver -->
<figure class="tsal-fig" id="fig-green-driver">
  <a href="/lab/tsal/docs/article/blocks/green-driver-full.webp"><img src="../docs/article/blocks/green-driver.webp" alt="Driver de la lumière verte (push-pull)" loading="lazy" /></a>
  <figcaption>Driver de la lumière verte (push-pull) · <a href="/lab/tsal/docs/article/blocks/green-driver-full.webp">Ouvrir en grand ▶</a> · <a href="/lab/tsal/lab/sim/?lang=fr#block=green-driver">Ouvrir dans le labo ▶</a></figcaption>
</figure>

On fait une comparaison entre le résultat du verrouillage et la condition d'allumage pour piloter un MOSFET.

### Récapitulatif des LED témoins

<!-- figure:leds -->
<figure class="tsal-fig" id="fig-leds">
  <a href="/lab/tsal/docs/article/blocks/leds-full.webp"><img src="../docs/article/blocks/leds.webp" alt="LED de diagnostic et bascule D (DL1)" loading="lazy" /></a>
  <figcaption>LED de diagnostic et bascule D (DL1) · <a href="/lab/tsal/docs/article/blocks/leds-full.webp">Ouvrir en grand ▶</a> · <a href="/lab/tsal/lab/sim/?lang=fr#block=leds">Ouvrir dans le labo ▶</a></figcaption>
</figure>

Je récapitule chaque LED témoin avec sa condition d'allumage :

-   **LED INT** : s'allume quand le système est verrouillé à cause d'une erreur
-   **LED Light\_cond** : s'allume quand les relais sont dans une configuration qui indique un fonctionnement sûr (sans verrouillage, le TSAL est allumé en vert)
-   **LED Int\_log** : s'allume quand une erreur SCS ou de configuration des relais est détectée (juste avant le verrouillage)
-   **LED Relais** : s'allume quand le relais est fermé
-   **LED Relais intentionnels** : s'allume quand le relais devrait être fermé
-   **LED VoltageAIR** : s'allume quand la tension est sous 60 V
-   **LED DC-Link** : s'allume quand la tension est au-dessus de 60 V (équivalent du rouge du TSAL qui clignote)

## Ce qui a changé dans la V2.0

La première version de cet article décrivait la V2.0 telle que je l'avais dessinée au départ. Trois choses ont changé avant la dernière production, et je préfère les montrer plutôt que de faire comme si la première était juste :

1.  **Il manquait un pull-up sur la détection du DC-link.** Les deux comparateurs qui vérifient le signal du DC-link ont des sorties à collecteur ouvert, et j'avais oublié la résistance de pull-up. R39 (10k) est maintenant là. Sans elle, la sortie reste flottante quand les comparateurs la relâchent.
2.  **Seuil de la lumière rouge.** Le signal du DC-link est maintenant comparé à **2,5 V** au lieu de 0,75 V avant d'autoriser le clignotement (R41 et R42, un pont diviseur 12k / 12k sur le 5 V).
3.  **Brochage de l'ampli op.** Pendant un nettoyage de bibliothèque, l'ampli op simple (U2, SC-70-5) s'est retrouvé avec ses broches d'alimentation et de sortie inversées sur le PCB. Un jeu de Gerbers a été généré avec cette erreur en juin 2024. **Si vous avez une ancienne copie de ces fichiers, vérifiez la broche 2 (GND), la broche 4 (sortie) et la broche 5 (+5 V) de U2 avant de commander quoi que ce soit.**

## Simuler la carte

La carte a maintenant son propre labo : **[ouvrir le labo TSAL](/lab/tsal/lab/sim/?lang=fr)**. Vous pouvez ouvrir ou fermer chaque relais, envoyer les états intentionnels comme le ferait le VCU, couper ou court-circuiter n'importe quel fil, et regarder les lumières verte et rouge réagir. Chaque figure de schéma au-dessus a aussi un lien qui ouvre le labo sur son bloc.

Le labo est fait de deux parties :

-   La logique (les portes, les fenêtres SCS, la bascule D, le comportement global du TSAL) est écrite en JavaScript et tourne en temps réel. Elle suit le schéma porte par porte, et les deux tables de vérité au-dessus font partie de ses tests.
-   Les parties analogiques (le délai de défaut, l'init du latch au démarrage, la décharge par Q3 et Q4 à la coupure, et le 555 de la lumière rouge) tournent dans ngspice, directement dans votre navigateur. Les modèles sont ceux de ma [kicad-sim-lib](https://github.com/Eymeric65/kicad-sim-lib), écrits à partir des datasheets.

Évidemment, simuler la carte longtemps après sa production m'a montré quelques trucs. Je les laisse ici, comme les erreurs de la V2.0 au-dessus :

1.  **Un défaut déjà présent au démarrage n'est pas verrouillé** (avec le trimmer autour de 300 ms). L'init force C21 à se charger tant que PRE est bas, mais PRE remonte après 0,45 s, quand C21 n'est qu'à environ 2 V. Si Int\_log est déjà bas à ce moment, C21 n'atteint jamais la tension du trimmer, Int\_del ne monte jamais, et la bascule D ne voit jamais le front descendant dont elle a besoin. Ça ne marche que si le trimmer est réglé sous environ 2 V (un délai au-dessus d'environ 0,77 s). Même histoire pour un défaut qui apparaît avant que C21 dépasse une première fois la tension du trimmer, environ 1 s après le démarrage.
2.  **La lumière rouge n'a presque pas de marge sur la broche RESET du 555.** R39 (10k) et R15 (2k) mettent la broche RESET à 0,83 V à chaque décharge du 555. La datasheet du LM555 donne un seuil de reset de 0,5 V typique, mais jusqu'à 1 V : avec un composant pas de chance, la lumière rouge ne clignote jamais.
3.  **La fenêtre SCS va de 0,64 V à 4,36 V, pas de 0,75 V à 4,25 V.** C'est ce que donnent les ponts 12k / 82k. Rien de dangereux, mais les valeurs écrites au-dessus sont celles que je visais, pas celles de la carte.

Ce sont des résultats de simulation, je ne les ai pas mesurés sur une vraie carte. Si vous la fabriquez, vérifiez ces trois points sur la vraie !

## Détail du routage de la carte

Le routage est assez classique. La carte fait 58 x 58 mm, 2 couches, avec des composants sur les deux faces (seulement des condensateurs et des résistances sur l'autre face).

<!-- figure:pcb -->
<figure class="tsal-fig" id="fig-pcb">
  <a href="/lab/tsal/docs/article/blocks/pcb.webp"><img src="../docs/article/blocks/pcb.webp" alt="Les deux couches de cuivre : dessus en rouge, dessous en bleu (surtout le plan de masse)" loading="lazy" /></a>
  <figcaption>Les deux couches de cuivre : dessus en rouge, dessous en bleu (surtout le plan de masse) · <a href="/lab/tsal/docs/article/blocks/pcb.webp">Ouvrir en grand ▶</a></figcaption>
</figure>

<figure>
  <img src="../docs/TSAL-topdown.jpg" alt="Vue de dessus de la carte TSAL V2.0" loading="lazy" />
  <figcaption>Vue de dessus de la carte V2.0</figcaption>
</figure>

## Récupérer les fichiers

Tout est sur GitHub : **[Eymeric65/tsal](https://github.com/Eymeric65/tsal)**. Vous y trouverez :

-   le projet KiCad (schéma sur une seule feuille A3, PCB), avec les symboles et empreintes intégrés pour qu'il s'ouvre sans mes bibliothèques ;
-   les fichiers Gerber et de perçage générés le 12/10/2024, ceux envoyés en production ;
-   une image du schéma complet, pour le lire sans KiCad.

Il n'y a plus de nomenclature. Celle que je donnais avant avait été exportée avant l'ajout des trois résistances ci-dessus, donc j'ai préféré l'enlever plutôt que d'en donner une fausse. Exportez-la à nouveau depuis KiCad, ça prend un clic.

## Avertissement

Ces fichiers sont exactement ceux envoyés au fabricant, mais je n'ai pas de rapport de test de cette version précise. Ils sont fournis « tels quels », j'ai peut-être fait des erreurs dans la conception (la partie V2.0 au-dessus le prouve ^^).

Si vous voulez produire exactement cette carte, merci de garder mon logo dessus. Il n'a rien à voir avec mon ancienne équipe de FS, il veut juste dire que c'est moi qui l'ai faite ^^.

Merci à l'équipe EPSA !
