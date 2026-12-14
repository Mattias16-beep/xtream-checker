# Xtream Codes Checker — Cahier des charges

## 1. Contexte & objectif

Application web publique permettant de vérifier la validité d'un abonnement IPTV basé sur le protocole **Xtream Codes**. L'outil distingue trois états :

| État | Cause |
|---|---|
| Serveur mort | URL/host injoignable (timeout, DNS fail, connexion refusée) |
| Identifiants invalides | Serveur répond mais `user_info.auth == 0` |
| Abonnement valide | Serveur répond et `user_info.auth == 1` |

L'outil est un vérificateur technique neutre — il ne stocke ni ne redistribue de contenu.

---

## 2. Stack technique

| Couche | Choix |
|---|---|
| Framework | Next.js 16 (App Router) |
| Langage | TypeScript |
| Styling | Tailwind CSS |
| Composants UI | shadcn/ui |
| Proxy CORS | Vercel API Route (Route Handler) |
| Rate limiting | `proxy.ts` (ex-Middleware) — limite par IP |
| Persistance | `localStorage` côté client uniquement |
| Hébergement | Vercel |
| Versioning | GitHub |

---

## 3. Fonctionnalités

### 3.1 Saisie — deux modes

**Mode formulaire (3 champs)**
- URL du serveur (ex. `http://domain.com:8080`)
- Username
- Password

**Mode URL tout-en-un**
- Parsing d'un lien complet, formats supportés :
  - `http://host:port/get.php?username=X&password=Y&type=m3u`
  - `http://host:port/player_api.php?username=X&password=Y`
- Auto-remplissage des 3 champs après parsing

### 3.2 Logique de vérification

L'appel transite par un Route Handler (`/api/check`) pour contourner le CORS.

```
Backend → GET {server_url}/player_api.php?username={u}&password={p}   (paramètres encodés)
```

- URL du serveur normalisée (`domain.com:8080`, `/` final, chemin → `http://domain.com:8080`)
- Timeout : **10 secondes**
- Logique pure dans `lib/xtream.ts` (`classifyPlayerApiResponse`), couverte par `tests/`

Arbre de décision :
```
Réponse reçue ?
├── Non → unreachable (ERR_TIMEOUT / ERR_DNS / ERR_REFUSED / ERR_NETWORK)
└── Oui
    ├── JSON avec user_info
    │   ├── Number(auth) == 1 → valid (puis état du compte : active / expired / banned / disabled)
    │   └── sinon → invalid_credentials
    ├── HTTP 401 → invalid_credentials
    ├── HTTP 403 / autre ≥ 400 → bad_response (serveur en ligne, ex. IP datacenter bloquée)
    └── 200 non-Xtream (HTML, vide…) → bad_response avec extrait
```

Le mot de passe est retiré de `user_info` avant d'être renvoyé au navigateur.

### 3.3 Affichage des résultats

- Verdict avec code couleur ; un compte valide mais expiré / banni n'est **pas** affiché en vert
- Abonnement : expiration (+ jours restants), connexions utilisées / max, essai, formats, création, fuseau du serveur
- Serveur : IP, localisation, hébergeur, ASN, temps de réponse depuis le datacenter du checker (étiqueté comme tel)
- Catalogue à la demande (`/api/catalog`) : nombre de chaînes / films / séries et catégories, comptés en streaming
- Liens M3U et EPG (XMLTV)

### 3.4 Historique

- `localStorage`, clé `xc-history-v2`, 30 entrées max ; l'ancienne clé `xc-history` est migrée puis supprimée
- Aucun mot de passe dans l'historique
- Bouton « Check again » : relance directement si le mot de passe en cours correspond au même username

### 3.5 Identifiants

Choix assumé (projet privé) : username, password et serveur restent en `localStorage` (`xc-credentials`) pour éviter de les retaper. Champ password masqué avec bouton afficher/masquer.

### 3.6 Latence

#### Navigateur
- Requête de chauffe (DNS + TCP), puis 6 `HEAD no-cors` chronométrés → médiane, min, max, gigue, perte
- Seuils : 🟢 `< 100 ms` · 🟠 `100–300 ms` · 🔴 `> 300 ms`
- **Limite** : depuis une page HTTPS, le navigateur bloque les serveurs `http://` (mixed content). Détecté avant la mesure → message explicite + commande CLI. Fonctionne en local (`npm run dev`)
- En bulk : mesures après les checks, un serveur à la fois

#### CLI (`npm run latency`)
- Node ≥ 22.18, importe `lib/xtream.ts` directement
- DNS, connexions TCP ×N (≈ ping), gigue, perte, vérification du login, et avec `--stream` téléchargement d'une chaîne live (débit, temps au premier octet, coupures > 1 s)

#### DNS + géolocalisation (serveur)
- `dns.lookup` (les IP sont acceptées telles quelles), ip-api.com en lot avec cache 1 h, timeout 3 s

### 3.7 Rate limiting

- `proxy.ts` (ex-middleware) : **60 requêtes / minute / IP** sur `/api/*`
- Compteur en mémoire par instance : protège des rafales, pas plus
- Le bulk attend et réessaie sur 429

---

## 4. Interface utilisateur

- Langue : **anglais** ; dark mode
- Palette « panneau d'instrument » bleu ardoise, IBM Plex Sans + IBM Plex Mono (chiffres, IP, URL)
- Élément central : le compteur de latence (médiane en grand + une barre par mesure)
- Onglets : Check (un serveur / plusieurs / coller un lien), Latency, Links
- Responsive, focus clavier visible, `prefers-reduced-motion` respecté

---

## 5. Hors périmètre

- Lecteur vidéo intégré
- Authentification utilisateur / comptes
- i18n
- Analytics

---

## 6. Structure du projet

```
xtream-checker/
├── app/
│   ├── page.tsx                # Orchestration (check, bulk, historique)
│   ├── layout.tsx
│   └── api/
│       ├── check/route.ts      # Vérification + DNS + géoloc
│       ├── catalog/route.ts    # Comptage catalogue en streaming
│       └── probe/route.ts      # DNS + géoloc de 1 à 20 cibles
├── components/
│   ├── check-form.tsx          # Formulaire 3 modes
│   ├── result-view.tsx         # Verdict + abonnement + latence + serveur + catalogue + liens
│   ├── latency-meter.tsx       # Compteur de latence
│   ├── bulk-results.tsx
│   ├── history-list.tsx
│   ├── latency-tab.tsx
│   ├── links-tab.tsx
│   └── ui/                     # shadcn
├── lib/
│   ├── xtream.ts               # Logique pure (URL, parsing, classification, stats)
│   ├── latency-client.ts       # Mesure navigateur
│   ├── api-client.ts
│   ├── use-local-storage.ts
│   ├── format.ts
│   ├── types.ts
│   └── server/net.ts           # DNS, géoloc, fetch avec timeout
├── scripts/latency.mjs         # CLI
├── tests/xtream.test.ts
└── proxy.ts                    # Rate limiting
```
