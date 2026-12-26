# La Besace

Boîte à outils pour Dofus sous Windows : équipement et panoplies, optimiseur, quêtes, élevage, crafts, kamas.

**[Télécharger l'installateur](https://github.com/KH0G4FTW/La-Besace/releases/latest/download/LaBesace-Installateur.exe)**

L'app se met à jour toute seule. Elle n'est pas signée : Windows peut demander « Informations complémentaires » puis « Exécuter quand même ».

Elle ne touche pas au jeu : ni mémoire, ni réseau, ni fichiers, et elle n'envoie ni touche ni clic. Elle lit seulement l'image affichée à l'écran. Ankama n'a pas validé cet outil : chacun l'utilise à ses risques. Le mode d'emploi est dans [LISEZMOI.txt](LISEZMOI.txt).

## Publier une nouvelle version

1. Modifie le code.
2. Écris les changements en haut de `nouveautes.txt`, sous le nouveau numéro, suivis d'une ligne vide.
3. Mets le même numéro dans `version.txt` (par exemple `1.9.1`) et envoie le tout sur `main`.

GitHub fabrique alors l'app et l'installateur, puis les publie. Les Besaces déjà installées se mettent à jour au lancement suivant, ou proposent de redémarrer dans la demi-heure. Sans nouveau numéro dans `version.txt`, rien ne part.

Sur ton PC, avec Go 1.23, Node et NSIS : `build/publier.sh` remplit le dossier `sortie`.

## Mentions

Outil de fan, non affilié à Ankama. Dofus, ses noms et ses images appartiennent à Ankama. Données : dofusdude, DofusDB, retro-craft, dofuselevage.fr. Lecture de texte : Tesseract (Apache 2.0).
