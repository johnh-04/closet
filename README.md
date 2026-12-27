# Il mio armadio

Armadio virtuale personale: trova i capi nelle foto, li mostra tutti nello stesso formato, compila le etichette cercandole online e compone outfit.

HTML · CSS · JavaScript · Node · MySQL

```
public/index.html    interfaccia e logica dell'app
public/garments.js   disegna i capi puliti
public/cloud.js      collega l'app al server
server.js            accesso, dati, foto, richieste a Claude
db.js                MySQL (tabelle create da sole al primo avvio)
ai.js                Claude, tramite Agent SDK
prodotto.js          foto ufficiale dalla pagina del prodotto
Dockerfile           per Railway
```

## Variabili su Railway

```
MYSQLHOST / MYSQLPORT / MYSQLDATABASE / MYSQLUSER / MYSQLPASSWORD   → dal servizio MySQL
SITE_PASSWORD             password per entrare (lunga)
CLAUDE_CODE_OAUTH_TOKEN   creato con: claude setup-token
AI_MODEL                  facoltativa, predefinito: sonnet
```

Password e token stanno solo su Railway, mai nella repo (che è pubblica).
Il token è personale: l'app è pensata per un solo utente, il titolare dell'abbonamento Claude. Per aprirla ad altri serve una chiave API (`ANTHROPIC_API_KEY`).

## In locale

```
npm install
mysql -u root -p -e "CREATE DATABASE armadio"
SITE_PASSWORD=prova MYSQLUSER=root MYSQLPASSWORD=... node server.js
```
