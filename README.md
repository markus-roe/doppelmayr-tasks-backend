# doppelmayr-tasks-backend

API für die Schicht-App der Stulleckbahn. Sie speichert die Frühschicht pro Tag und wertet Sprachnotizen aus: Audio wird transkribiert, ein Modell zieht daraus eine Aufgabe oder erledigte Schritte.

Das Gegenstück ist die Expo-App `dopplelmayr-tasks-app`. Ohne API-Keys antwortet diese API mit festen Demo-Sätzen, damit die App auch ohne Modelle durchspielbar bleibt.

## Start

```bash
npm install
cp .env.example .env
npx prisma migrate dev
npm run dev
```

Der Server hört auf `http://localhost:3000`. `GET /health` meldet, ob SQLite erreichbar ist und welcher Anbieter für Transkription und Extraktion konfiguriert ist.

Demo-Schicht für gestern und heute laden:

```bash
npx tsx scripts/seed-demo.ts
```

Das Skript löscht vorhandene Schichten und schreibt die Stulleckbahn-Frühschicht neu (Tal, Mitte, Berg, Probefahrt, offene Feder an Sessel 12).

## Umgebung

Vorlage ist `.env.example`.

| Variable | Bedeutung |
| --- | --- |
| `PORT` | Port, Standard 3000 |
| `DATABASE_URL` | SQLite, lokal `file:./dev.db` |
| `DEEPGRAM_API_KEY` | Transkription, wird zuerst genommen |
| `DEEPGRAM_MODEL` | Standard `nova-3`, Sprache fest Deutsch |
| `GEMINI_API_KEY` | Extraktion, wird zuerst genommen |
| `GEMINI_MODEL` | Standard `gemini-2.5-flash` |
| `OPENAI_API_KEY` | Ersatz für Transkription (Whisper) und Extraktion (`gpt-4o-mini`) |

Schema-Änderungen nur mit `npx prisma migrate dev --name <name>`.

## Wie der Agent arbeitet

Der Agent ist kein laufender Dialog. Ein Aufruf, ein Ergebnis. Die App schickt eine Aufnahme plus den Kontext, in dem der Techniker gerade steht. Das Backend macht daraus zwei Schritte und gibt JSON zurück. Gespeichert wird die Schicht erst, wenn der Techniker den Vorschlag in der App bestätigt.

```
Audio + Kontext
    → Transkription (Deepgram, sonst Whisper)
    → Extraktion (Gemini, sonst gpt-4o-mini, festes Schema)
    → JSON an die App
```

### Kontext

`POST /api/voice/process` erwartet `multipart/form-data` mit dem Feld `audio` (max. 15 MB, m4a, mp4, mpeg, wav, webm, caf). Dazu optional:

| Feld | Werte |
| --- | --- |
| `kind` | `todo`, `incident` oder `step` |
| `anlage` | Ort, den die App schon kennt |
| `taskTitle` | Titel der offenen Aufgabe |
| `stepTitle` | Schritt, zu dem die Notiz gehört |
| `openChecks` | JSON-Array der noch offenen Schritttexte |

Die drei Arten:

- **`todo`** — neue Aufgabe für heute. `checks` sind die Arbeitsschritte, `doneChecks` bleibt leer.
- **`incident`** — Störung. `checks` sind Sichern und Beheben, `hoch` ist in der Regel wahr, `doneChecks` bleibt leer.
- **`step`** — Notiz zu einer Aufgabe, die schon auf der Liste steht. Keine neue Aufgabe. `doneChecks` enthält nur Schritte aus `openChecks`, die im Satz als erledigt vorkommen, und zwar im Originalwortlaut der Liste. `checks` nur für zusätzliche Arbeit, die dort noch nicht steht.

Beispiel für `step`: Transkript „Riemen ist geprüft“, offener Schritt „Riemenspannung prüfen“ ergibt `doneChecks: ["Riemenspannung prüfen"]`. Nicht genannte Schritte bleiben offen.

### Extraktion

`src/extract.ts` ruft `generateObject` aus dem Vercel AI SDK mit einem Zod-Schema auf. Das Modell muss genau diese Felder liefern:

| Feld | Inhalt |
| --- | --- |
| `anlage` | Ort, etwa Talstation, Mittelstation, Bergstation, Stulleckbahn |
| `title` | Kurzer deutscher Titel ohne Punkt |
| `massnahme` | Eine Zeile: was zu tun ist oder was festgehalten wurde |
| `checks` | Neue Schritte, höchstens sechs |
| `doneChecks` | Erledigte offene Schritte, höchstens sechs, Originaltext |
| `hoch` | wahr bei Störung, Nothalt oder Sicherheit |

Der Prompt sagt dem Modell die Art, die bekannte Anlage, den Aufgabentitel und die offenen Schritte. Fehlt etwas, soll es „nicht genannt“ schreiben. Der Titel wird immer gesetzt.

Reihenfolge der Anbieter: Gemini, wenn `GEMINI_API_KEY` oder `GOOGLE_GENERATIVE_AI_API_KEY` gesetzt ist, sonst OpenAI. Transkription unabhängig davon: Deepgram, sonst Whisper. Fehlt einer der beiden Bausteine, kommt keine Modellantwort, sondern die Demo.

### Demo ohne Keys

Ohne Transkriptions- und Extraktions-Key antwortet `/api/voice/process` mit HTTP 200 und `demo: true`. Die Aufnahme wird ignoriert. Der Text hängt an `kind`:

- `todo` — Skistöcke unter dem Lift an der Talstation wegräumen
- `incident` — Riemen an der Talstation gerissen
- `step` — Morgenkontrolle Tal, drei Schritte als erledigt markiert

`warnung` nennt, welcher Key fehlt.

### Was die App daraus macht

Dieses Backend legt aus der Antwort keine Aufgabe an. Die App zeigt den Vorschlag und schreibt ihn erst nach Bestätigung in die Schicht. Bei `todo` und `incident` werden Titel, Anlage, Priorität und `checks` zur neuen Aufgabe. Bei `step` gleicht die App `doneChecks` mit den offenen Schritten ab und hängt neue `checks` an, wenn sie noch nicht auf der Liste stehen.

## Schicht-API

Eine Schicht ist ein Tag plus Bezeichnung, eindeutig über `date` und `label` (Standard `Frühschicht`). SQLite über Prisma: `Shift`, `Task`, `Step`, `TimelineEvent`, `Media`.

| Methode | Pfad | Wirkung |
| --- | --- | --- |
| `GET` | `/health` | Datenbank und konfigurierte Anbieter |
| `GET` | `/api/shifts` | Kurzliste der Tage |
| `GET` | `/api/shift?date=YYYY-MM-DD&label=Frühschicht` | Eine Schicht. Liegt der Tag nicht vor, wird die letzte Schicht davor als Vorlage gelesen |
| `PUT` | `/api/shift?date=…&label=…` | Ersetzt Aufgaben, Timeline und Übergabe. Body braucht `tasks` und `timeline` als Arrays |
| `POST` | `/api/voice/process` | Sprache auswerten, siehe oben |

`PUT` speichert den Stand, den die App hält. Medien bleiben als URI und optionales Transkript in der Datenbank, die Dateien selbst liegen auf dem Gerät.
