# ⛳ Golf entre potes

Mini-golf en 3D à jouer **en ligne avec ses potes** (téléphone ou ordinateur) ou **en solo** sur 18 niveaux.

👉 **Jouer : https://d4kent.github.io/golf-entre-potes/**

## Comment c'est construit

| Fichier | Rôle |
|---|---|
| `index.html` | La page : tous les écrans (accueil, niveaux, collection, salon, jeu) |
| `style.css` | L'habillage : couleurs, boutons, animations des menus |
| `holes.js` | Les 18 trous (murs, eau, sable, glace, portails…) décrits en coordonnées |
| `game.js` | Le cœur du jeu : physique de la balle, règles, multijoueur en ligne (MQTT) |
| `rendu3d.js` | Tout ce qui est dessiné en 3D avec Three.js : terrain, décor, caméra, effets |
| `progression.js` | XP, niveaux, pièces, collection de balles et traînées, succès |
| `three.min.js` | Bibliothèque Three.js (moteur 3D) |
| `mqtt.min.js` | Bibliothèque MQTT (messages en temps réel entre joueurs) |

La version navigateur et l'appli Android partagent exactement le même code : on peut jouer ensemble entre les deux.
