# Collectie overzetten uit Obsidian

Ontwerp, 5 december 2026. Project 1 van 3 om Comic Shelf in gebruik te nemen
(daarna: op de server zetten, dan bruikbaar maken in de winkel).

## Waarom

Yannick houdt zijn stripcollectie vandaag bij in een Obsidian-vault
(`~/Second Brain/Strips`). Dat was een eerste poging en is minder
gebruiksvriendelijk dan een app. Comic Shelf wordt de enige plek waar de
collectie staat. De app wordt thuis gebruikt en in een stripwinkel.

De app is vandaag leeg (0 albums in `~/ComicShelf/data/comic-shelf.db`) en
kent een deel van wat in de vault staat niet: auteurs, tekenaars, genres en
"Collectie 500". Zonder die velden gaat er bij het overzetten informatie
verloren.

## Doelen

1. Alle 352 strips uit de vault komen één keer in de app, zonder verlies
   van wat in de vault is ingevuld.
2. De app kan auteurs, tekenaars, genres en een uitgeverscollectie met
   nummer opslaan, tonen en bewerken.
3. Zoeken op de plank vindt ook albums op naam van auteur of tekenaar.
4. Het overzetten is veilig: eerst een proefdraai die toont wat er gebeurt,
   en opnieuw draaien maakt geen dubbels.

## Geen doelen

- Synchronisatie met Obsidian. Na het overzetten wordt de vault niet meer
  gebruikt.
- Een veld `score`. Het staat in de vault, maar is bij alle 352 strips leeg.
- Prioriteit op de wishlist. De Wishlist-pagina in de vault filtert op
  `prioriteit`, maar geen enkele strip heeft dat veld.
- Reeksgegevens zoals status (lopend/afgesloten), startjaar en aantal albums.
  Die staan maar bij 6 tot 14 van de 56 reeksen. Ze worden interessant voor
  het reeksoverzicht in project 3, niet nu.
- Filteren op genre of persoon. Dat hoort bij de filtertaak (taal,
  uitvoering) en de mobiele weergave.
- Auteurs, tekenaars en genres in de spreadsheetimport. Kan later, samen
  met de export.

## Anti-doelen

- Stil data verliezen. Elke strip die niet kan worden overgezet, of elk veld
  dat wordt overgeslagen, staat in het verslag van de proefdraai.
- Verzonnen data. Een strip zonder titel krijgt geen bedachte titel.

## Wat er in de vault staat

Elke strip is een Markdown-bestand met YAML-frontmatter:

```yaml
type: strip
reeks: "[[Asterix]]"
nummer: 15
titel: "De Intrigant"
collectie: "[[Collectie 500]]"   # optioneel, 42 strips
collectienummer: 18              # optioneel, 39 strips
auteurs:
  - "[[René Goscinny]]"
tekenaars:
  - "[[Albert Uderzo]]"
genres:
  - "[[Genres/Humor]]"           # soms zonder "Genres/": "[[Avontuur]]"
taal: Nederlands
uitgever: "[[Hachette]]"
bezit: true
gelezen: false
wishlist: false
score:
```

Gemeten over de 352 bestanden:

| | |
|---|---|
| Reeksen | 54 (De Blauwbloezen 67, Thorgal 43, Asterix 41, ...) |
| In bezit | 243 |
| Niet in bezit, wel op wishlist | 49 |
| Niet in bezit, niet op wishlist | 60, allemaal uit volledig ingevoerde reeksen (Drakenridders, Thorgal, Jonge jaren van Thorgal, Kriss van Valnor, Wolvin) |
| Gelezen | 78 |
| Nummer | altijd een geheel getal |
| Titel leeg | 41 |
| Titel "Album N" (een plaatshouder) | 91, vooral De Blauwbloezen |
| Auteurs ingevuld | 323 |
| Tekenaars ingevuld | 272 |
| Genres | 11: Avontuur, Fantasy, Humor, Historisch, Dark Fantasy, Actie, Superhelden, Thriller, Sciencefiction, Horror, Romantiek |
| Personen | ongeveer 54 |
| Uitgevers | 17 |
| Taal | altijd Nederlands |
| Body | enkel een kop en soms een lege sectie "## Notities"; geen enkele notitie heeft inhoud |

De map `~/Downloads/Collectie500_Batch_Strips` (39 bestanden) zit volledig
in de vault en hoeft niet apart te worden ingelezen.

## Aanpakken

**A. Een eigen overzetscript dat de vault rechtstreeks leest (gekozen).**
`npm run import:obsidian -- <pad>`. Eerst een proefdraai met verslag, dan
met `--write` echt wegschrijven. Auteurs, tekenaars en genres krijgen eigen
tabellen.

**B. De vault omzetten naar een spreadsheet en de bestaande import
gebruiken.** Je krijgt het controlescherm dat er al is, maar meerdere
auteurs of genres moeten als komma-tekst in één cel, die de import dan weer
moet ontleden. Een omweg voor iets wat één keer gebeurt.

**C. Enkel overzetten wat de app vandaag kent.** Het snelst, maar auteurs,
tekenaars, genres en collectie gaan verloren. Strijdig met doel 1.

Gekozen door Yannick: A. Een script is de kortste weg voor een eenmalige
overzetting van een goed gestructureerde vault, en de nieuwe velden krijgen
meteen een echte plek in het model.

## Beslissingen

### Datamodel

Nieuwe tabellen:

- `people` (id, name, slug uniek): auteurs en tekenaars. Eén persoon kan
  beide zijn.
- `album_people` (album_id, person_id, role `writer` | `artist`, position),
  uniek op (album_id, person_id, role). Hangt aan het album, niet aan de
  editie: wie een verhaal schreef verandert niet met de druk.
- `genres` (id, name, slug uniek).
- `album_genres` (album_id, genre_id), uniek op het paar.

Nieuwe kolommen op `editions`: `collection` (tekst) en `collection_number`
(geheel getal). Een uitgeverscollectie zoals "Collectie 500" is een
eigenschap van een druk, niet van het verhaal.

Wijziging op `albums`: `title` wordt optioneel. *Mijn beslissing*: veel
albums worden aangeduid met reeks en nummer, en de vault heeft 132 strips
zonder echte titel. Waar een titel ontbreekt toont de app "Reeks nummer"
(bv. "De Blauwbloezen 32"). De slug wordt dan opgebouwd uit reeks en nummer,
wat meteen de bug met de lege slug (869f3hxp9) oplost voor dit geval. Een
album zonder titel én zonder nummer blijft ongeldig.

Personen en genres zonder albums worden verwijderd wanneer hun laatste album
verdwijnt, net zoals reeksen vandaag (`deleteSeriesIfEmpty`).

### Overzetten

| Vault | App |
|---|---|
| `reeks` | reeks, gevonden of aangemaakt via de slug (zoals nu) |
| `nummer` | `albums.number` |
| `titel` | `albums.title`; leeg of "Album N" waarbij N gelijk is aan het nummer wordt `null` |
| `auteurs` | `album_people` met rol `writer`, in volgorde |
| `tekenaars` | `album_people` met rol `artist`, in volgorde |
| `genres` | `album_genres`; "Genres/" vooraan valt weg |
| `uitgever` | `editions.publisher` |
| `collectie`, `collectienummer` | `editions.collection`, `editions.collection_number` |
| `taal: Nederlands` | `language = nl` (ook Frans en Engels via de woordenlijst van de import) |
| `bezit: true` | een exemplaar, soort fysiek |
| `bezit: false` | geen exemplaar, dus "gezocht", ongeacht `wishlist` |
| `gelezen: true/false` | `read` / `unread` |
| `score`, body | genegeerd, staat in het verslag als overgeslagen veld wanneer het niet leeg is |

`[[...]]` rond een waarde valt weg, net als een eventueel `|alias`-deel
(`[[Genres/Humor|Humor]]` wordt "Humor").

*Yannick's keuze*: de 60 strips die niet in bezit zijn en niet op de
wishlist staan, komen binnen als gezocht, net zoals zijn Dashboard ze nu
toont. Het onderscheid tussen "wil ik" en "bestaat, hoeft niet" wordt niet
bewaard.

### Gedrag van het script

- `npm run import:obsidian -- "<pad naar de Strips-map>"` doet een
  proefdraai: niets wordt weggeschreven. Het verslag toont het aantal strips,
  reeksen, personen en genres dat zou worden aangemaakt, de strips die al in
  de app staan, en per bestand elke fout of elk overgeslagen veld.
- Met `--write` gebeurt hetzelfde, maar alles in één transactie. Lukt één
  strip niet, dan wordt niets weggeschreven.
- Dubbels: een strip die al in de app staat, wordt overgeslagen. *Mijn
  beslissing*: het script vergelijkt op reeks en nummer (in de vault delen
  geen twee strips dezelfde reeks en hetzelfde nummer), en enkel op reeks en
  titel wanneer er geen nummer is. Niet op de `dupKey` van de
  spreadsheetimport, want die bevat de titel: een titel die later wordt
  ingevuld zou dan een dubbel opleveren.
- Opnieuw draaien is bedoeld voor de proefdraaien vóór het wegschrijven: de
  vault verbeteren, opnieuw proberen, tot het verslag klopt. Na `--write`
  is de app de bron en wordt de vault niet meer bijgewerkt. Een tweede
  `--write` maakt niets bij, maar werkt ook niets bij; correcties gebeuren
  vanaf dan in de app.
- Het script leest `DATABASE_PATH` uit `.env`, zoals `db:seed` en
  `db:backup`.
- Bestanden zonder frontmatter of met `type` verschillend van `strip`
  worden overgeslagen en gemeld.
- De validatie loopt via dezelfde regels als het formulier
  (`newAlbumSchema`), zodat een overgezet album er hetzelfde uitziet als een
  ingetypt album.

### In de app

- **Detailpagina**: auteurs, tekenaars, genres en collectie (met nummer)
  worden getoond. Namen zijn voorlopig gewone tekst; een pagina per persoon
  of genre is voor later.
- **Formulier**: drie tekstvelden voor auteurs, tekenaars en genres, met
  komma's gescheiden, plus collectie en collectienummer. *Mijn beslissing*:
  komma-tekst is het eenvoudigste dat werkt voor iemand die de app alleen
  gebruikt; een veld met suggesties kan erbij komen samen met de taak over
  het aanvullen van de reeksnaam (869ffe17p).
- **Plank**: zoeken vindt ook albums op naam van auteur of tekenaar, zonder
  hoofdletters en accenten, net als de bestaande zoekvelden. Waar een titel
  ontbreekt toont de kaart "nummer N".
- **Spreadsheetimport**: blijft werken zoals nu; "Titel" is daar niet langer
  verplicht als er een nummer is.

### Bugs die mee gaan

Omdat ze bij het invoeren meteen opvallen:

- 869f3hxpt Engelse foutmelding bij Jaar en Nummer
- 869f3hxp9 lege slug (voor het algemene geval: terugvallen op het id)
- 869f3hxqw jaargrens bevriest bij het opstarten

## Voor de bouwer

- Hoe de migratie het nullable maken van `albums.title` doet in SQLite
  (drizzle-kit genereert een tabelkopie; controleer dat de data meekomt).
- De YAML-parser: een kleine afhankelijkheid zoals `yaml`, of eigen
  ontleding van deze vaste vorm. Het moet de lijsten en de `[[...]]`-waarden
  correct lezen.
- Hoe het verslag eruitziet, zolang het leesbaar is in een terminal.
- Hoe de werkzaamheden in pull requests worden opgesplitst, volgens de
  werkafspraak in `AGENTS.md` (taak-ID in branch, commits en PR; vier
  CI-checks groen; README bijgewerkt omdat het domeinmodel verandert).

## Klaar wanneer

- De proefdraai op de echte vault toont 352 strips, 0 fouten, en voor
  elk overgeslagen veld een reden.
- Na `--write` toont de plank 352 albums: 243 in bezit, 109 gezocht, 78
  gelezen.
- Een album als Asterix 15 toont op de detailpagina Goscinny als auteur,
  Uderzo als tekenaar, Humor en Avontuur als genres, en Hachette als
  uitgever.
- Zoeken op "uderzo" vindt de Asterix-albums.
- Een tweede `--write` maakt niets bij.
- Een back-up met `npm run db:backup` vóór het wegschrijven is beschreven in
  de README-sectie over het overzetten.
