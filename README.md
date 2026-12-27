# KineAvos

Le dépôt contient `API/` (NestJS, PostgreSQL et Nginx pour le reverse proxy) et `Client/` (Expo React Native, compilé en APK pour Android).
## Construire et installer l’APK

Le profil `preview` crée un APK installable. Configure d’abord l’URL publique de l’API dans l’environnement Expo `preview`, en remplaçant `<VPS_IP>` par la valeur actuelle de la variable GitHub `VPS_IP` :

```sh
cd ~/Desktop/kineAvos/Client
npx eas-cli login
npx eas-cli env:set --name EXPO_PUBLIC_API_URL --value "http://<VPS_IP>/api" --environment preview --visibility plaintext
npx eas-cli env:list --environment preview
npx eas-cli build --platform android --profile preview
```

À la fin, ouvre le lien EAS sur le téléphone, télécharge l’APK et autorise l’installation depuis le navigateur si Android le demande. Le profil utilise `android.buildType: apk`, comme décrit dans le [guide Expo pour créer un APK installable](https://docs.expo.dev/build-reference/apk/). L’URL de l’API est intégrée à l’APK au moment du build ; reconstruis-le si l’IP change.

## Développement local

À la racine du projet, installer les dépendances avec `npm install`. Pour lancer Expo Go : `npm run mobile`. Pour lancer NestJS : démarrer PostgreSQL avec Compose depuis `API/`, définir les variables DB et JWT de `.env` dans le shell, puis lancer `npm run api` depuis la racine.

## CI/CD GitHub vers le VPS

Le workflow `.github/workflows/api-vps-deploy.yml` se déclenche sur chaque push vers `mohamedamine` ou `mohamedali`. Il construit l’API, ouvre une PR vers `main` si aucune PR ouverte n’existe déjà pour la branche, puis synchronise `API/` vers `/home/amine/kineAvos` et exécute `docker compose up -d --build`. Le `.env` et le volume PostgreSQL du VPS sont conservés. Le déploiement se fait dès le push, avant la fusion de la PR.

Dans les variables GitHub du dépôt, définir `VPS_IP` et `VPS_USERNAME`. Dans les secrets GitHub, ajouter `VPS_SSH` (clé privée dont la clé publique est autorisée pour cet utilisateur) et `VPS_KNOWN_HOSTS` (clé d’hôte SSH vérifiée du VPS). Le VPS doit déjà avoir Docker Compose, `/home/<VPS_USERNAME>/kineAvos/.env`, et cet utilisateur doit pouvoir exécuter Docker sans saisie interactive. Autoriser les workflows à créer des pull requests dans les paramètres GitHub Actions du dépôt.

## Données et sécurité

- Le fichier SQLite de développement `API/kineavos.sqlite` est conservé localement, mais il n’est pas importé dans PostgreSQL. La base du VPS démarre vide.
- L’APK de test utilise HTTP sur l’IP du VPS. Pour des données patient réelles, ajouter un domaine et HTTPS, puis mettre à jour `EXPO_PUBLIC_API_URL` dans l’environnement Expo `preview` et reconstruire l’APK.
- `DB_SYNCHRONIZE=true` crée les tables au premier démarrage. Après l’ajout de migrations TypeORM, désactiver cette option en production.
- Les documents CNAM et ordonnances nécessitent un stockage privé, des contrôles d’accès et une politique de conservation avant usage réel.
