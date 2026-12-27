# KineAvos

Le dépôt contient `API/` (NestJS, PostgreSQL et Nginx pour le reverse proxy) et `Client/` (Expo React Native, compilé en APK pour Android).

## Déployer l’API sur le VPS

Les commandes ci-dessous supposent un VPS Ubuntu. Remplacer `ubuntu` par l’utilisateur SSH du VPS si nécessaire.

Depuis Git Bash sur le PC, envoyer uniquement l’API au serveur :

```sh
cd ~/Desktop/kineAvos
tar -czf kineavos-api.tar.gz --exclude='node_modules' --exclude='dist' --exclude='kineavos.sqlite*' API
scp kineavos-api.tar.gz ubuntu@143.22.55.2:/tmp/
ssh ubuntu@143.22.55.2
```

Sur le VPS, installer Docker Engine et le plugin Compose selon les [instructions officielles pour Ubuntu](https://docs.docker.com/engine/install/ubuntu/), puis installer le projet :

```sh
sudo mkdir -p /opt/kineavos
sudo tar -xzf /tmp/kineavos-api.tar.gz -C /opt/kineavos
cd /opt/kineavos/API
cp .env.example .env
openssl rand -hex 32
openssl rand -hex 32
nano .env
```

Dans `.env`, utiliser les deux valeurs générées pour `POSTGRES_PASSWORD` et `JWT_SECRET`. Enregistrer avec Ctrl+O, Entrée, puis quitter avec Ctrl+X.

Construire et démarrer NestJS, PostgreSQL et Nginx :

```sh
sudo docker compose up -d --build
sudo docker compose ps
sudo docker compose logs --tail=100 api database nginx
```

Ouvrir le port TCP 80 dans le pare-feu du VPS et le pare-feu réseau de l’hébergeur. Vérifier depuis le téléphone ou le PC : `http://143.22.55.2/api/health` doit répondre `{"status":"ok"}`. PostgreSQL est conservé dans le volume Docker et n’est pas accessible depuis Internet.

## Construire et installer l’APK

Le profil `preview` est déjà réglé pour créer un APK qui appelle `http://143.22.55.2/api`. Depuis Git Bash sur le PC :

```sh
cd ~/Desktop/kineAvos
npm install
npm install -g eas-cli
cd Client
eas login
eas build --platform android --profile preview
```

Connecte-toi à Expo si demandé. À la fin, ouvre le lien fourni par EAS sur le téléphone, télécharge l’APK et autorise l’installation depuis le navigateur si Android le demande. Le profil utilise `android.buildType: apk`, comme décrit dans le [guide Expo pour créer un APK installable](https://docs.expo.dev/build-reference/apk/).

## Développement local

À la racine du projet, installer les dépendances avec `npm install`. Pour lancer Expo Go : `npm run mobile`. Pour lancer NestJS : démarrer PostgreSQL avec Compose depuis `API/`, définir les variables DB et JWT de `.env` dans le shell, puis lancer `npm run api` depuis la racine.

## CI/CD GitHub vers le VPS

Le workflow `.github/workflows/api-vps-deploy.yml` se déclenche sur chaque push vers `mohamedamine` ou `mohamedali`. Il construit l’API, ouvre une PR vers `main` si aucune PR ouverte n’existe déjà pour la branche, puis synchronise `API/` vers `/home/amine/kineAvos` et exécute `docker compose up -d --build`. Le `.env` et le volume PostgreSQL du VPS sont conservés. Le déploiement se fait dès le push, avant la fusion de la PR.

Dans les variables GitHub du dépôt, définir `VPS_IP` et `VPS_USERNAME`. Dans les secrets GitHub, ajouter `VPS_SSH` (clé privée dont la clé publique est autorisée pour cet utilisateur) et `VPS_KNOWN_HOSTS` (clé d’hôte SSH vérifiée du VPS). Le VPS doit déjà avoir Docker Compose, `/home/<VPS_USERNAME>/kineAvos/.env`, et cet utilisateur doit pouvoir exécuter Docker sans saisie interactive. Autoriser les workflows à créer des pull requests dans les paramètres GitHub Actions du dépôt.

## Données et sécurité

- Le fichier SQLite de développement `API/kineavos.sqlite` est conservé localement, mais il n’est pas importé dans PostgreSQL. La base du VPS démarre vide.
- L’APK de test utilise HTTP sur l’IP du VPS. Pour des données patient réelles, ajouter un domaine et HTTPS, puis remplacer l’URL de `EXPO_PUBLIC_API_URL` dans `Client/eas.json` et reconstruire l’APK.
- `DB_SYNCHRONIZE=true` crée les tables au premier démarrage. Après l’ajout de migrations TypeORM, désactiver cette option en production.
- Les documents CNAM et ordonnances nécessitent un stockage privé, des contrôles d’accès et une politique de conservation avant usage réel.
