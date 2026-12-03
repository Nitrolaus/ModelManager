<p align="center"><img src=".claude-plugin/icon.png" width="128" alt="ModelManager icon"></p>

<h1 align="center">ModelManager</h1>

<p align="center"><b>Think big, run small.</b> - <b>Groß denken, günstig ausführen.</b></p>

<p align="center">
A Claude Code plugin: a strong model does the thinking, the cheapest model that is good enough does the work - and you see what that saved.<br>
Ein Claude-Code-Plugin: Ein starkes Modell denkt, das günstigste Modell, das reicht, erledigt die Arbeit - und du siehst, was das gespart hat.
</p>

<p align="center"><a href="#english">English</a> | <a href="#deutsch">Deutsch</a></p>

> Community project, not affiliated with or endorsed by Anthropic. Status: **0.5.0, early.**
>
> Gemeinschaftsprojekt, nicht von Anthropic und nicht mit Anthropic verbunden. Stand: **0.5.0, früh.**

---

<a id="english"></a>

## English

### Why

In Claude Code every piece of work runs on the model of your session unless something says otherwise. Planning
a change, finding a bug or judging a security question needs a strong model. Searching files, renaming
across a project, running tests and reporting, or carrying out a plan that is already clear does not - a
small model does that just as well for a fraction of the cost, and a subagent that gets only a short brief
does not drag the whole conversation along.

ModelManager makes that split the default and makes it visible.

### How it works

1. **A routing rule in the system prompt.** Before acting, every task is put into a class:

   | Class | Kind of work | Goes to |
   |---|---|---|
   | K0 | Lookup: find, read, summarize | `k0-lookup` on Haiku |
   | K1 | Mechanical: fully specified edits, run a command and report | `k1-mechanical` on Haiku |
   | K2 | Execute a clear plan: implement to a spec, fix a located bug | `k2-execute` on Sonnet |
   | K3 | Plan, design, diagnose | stays in your session (mode A) or `planner` on Opus (mode B) |
   | K4 | Security, crypto, protocols, concurrency, final review | your session, second opinion from `k4-review` on Opus |

   A subagent starts at roughly 30,000 tokens before it does anything, so a lookup of one or two files, a single
   command or a small edit stays in your session. Hand-offs are short briefs: goal, files, steps, the check
   command, what not to touch. Results are checked with the check command, not taken from the report.
2. **Oversized calls are downgraded.** If a call asks for Fable or Opus for lookup or mechanical work, it is
   rewritten to the model its class needs, and you are told: `K0: fable -> haiku (...)`. It never switches up,
   and subagent types it does not know are left alone.
3. **You see it.** A row above the prompt says in plain words what the plugin does and what it brings, in
   English or German (`language`):

   ```
   ModelManager  Now    Haiku: Find the config files · Sonnet: Write the tests
                 Today  14 tasks handed to cheaper models · 31% of the work · ~40% cheaper than all on Opus
                 Long chat (210k) - every new message rereads it; /compact or a fresh session saves tokens
   ```

   - **Now** appears only while helpers run: each with its model and its task, as the call described it.
   - **Today** is always there: how many tasks went to Haiku or Sonnet, their share of the day's work (tokens
     weighted as billed, cache reads a tenth), and an estimate of how much cheaper the day was than running it
     all on the model you chose. While the prompt cache holds, it adds `next message cheap for N min`.
   - **A warning line** appears only when needed, with the reason and what to do. Green means benefit, yellow
     and red mean you should act.

### Warnings in the row

- **Long chat:** yellow from 200k tokens, red from 400k, with the hint to start a fresh session or `/compact`.
  After a pause every request reads the whole conversation again, so a large one gets expensive.
- **Quota guard:** reads your usage windows (5 hours, week) from each response at no extra cost and acts on the
  fullest one:

  | From | What happens |
  |---|---|
  | 70 % | The row warns and shows when the window resets. |
  | 85 % | Save mode: Fable subagent calls run on Opus, and the main conversation steps down one model - only at the start of a turn whose cache has gone cold anyway, so the switch costs nothing extra. |
  | 95 % | New subagents are refused with a reason. Your own conversation goes on. |
  | 98 % | Only if you turn `hardStop` on (off by default): prompts are held. Meant for paid extra usage. |

  `/modelmanager-stats unlock` lifts the pause and the hard stop for the session; `lock` restores them.

### Commands

- **`/modelmanager`** opens a settings window with every option and today's subagent count. Apply writes the
  values to the plugin's settings.
- **`/modelmanager-stats`** shows tokens per model, average run time, downgrades and the estimated saving
  (`today`, `all`, `price`, `unlock`, `lock`, `reset`).

### Modes

- **A - planner up front (default):** your session runs on a strong model and hands execution to cheap subagents.
- **B - cheap up front:** your session runs on a cheap model and calls `planner` for hard work.

### Settings

All in `/modelmanager` or in the plugin's settings (`/config`):

| Setting | Default | Meaning |
|---|---|---|
| `mode` | A | Mode A or B, see above. |
| `downgradeSubagents` | on | Rewrite oversized subagent calls. |
| `warnAt` | 70 | Quota: warn from this percentage. |
| `saveAt` | 85 | Quota: save mode from here. |
| `blockAgentsAt` | 95 | Quota: no new subagents from here. |
| `hardStop` | off | Quota: hold prompts from `hardStopAt`. |
| `hardStopAt` | 98 | Threshold for the hard stop. |
| `contextWarnK` | 200 | Context light yellow from this many thousand tokens. |
| `contextAlertK` | 400 | Context light red from here. |
| `cacheClock` | on | Show how long the next message stays cheap. |
| `language` | en | Language of everything the plugin shows: row, messages, statistics, settings window (`en` or `de`). |

### Measured

Same task, run three times each, once by a general-purpose subagent on Opus 5.5 (what happens without the
plugin) and once by the class subagent (2026-11-27):

| Task | Without (Opus 5.5) | With ModelManager | Tokens |
|---|---|---|---|
| K0: list 10 settings with where they are read | 107,515 | 30,482 on Haiku 5.5 | -72 % |
| K2: write and run a script to a spec | 102,956 | 31,591 on Sonnet 5.5 | -69 % |

All twelve results were correct, checked by hand; run times were about the same. Most of the token saving comes
from the narrow tool lists of the subagents, most of the cost saving from the smaller model.

Not measured yet: a whole working session - how much the main conversation actually hands off on its own. The
`Today` line in the row is there so you can see that for yourself.

### Savings are estimates

A saving compares a run with one that never happened. For each downgraded subagent the plugin prices its tokens
at the requested model and at the model that ran; the difference is the estimate. The percentage in the row
prices all of today's tokens twice, at the models that ran and at the model you chose for your session. Default
prices are
Anthropic's API list prices as of 2026-11-03 (USD per million tokens):

| Model | Input | Output | Cache read |
|---|---|---|---|
| Haiku 5.5 (prompts up to 100K) | 0.10 | 0.50 | 0.1x input (assumed) |
| Sonnet 5.5 | 2 | 10 | 0.10 |
| Opus 5.5 | 4 | 20 | 0.20 |
| Fable 5.2 | 8 | 40 | 0.20 |

Cache writes count at 1.25x input. On a subscription you do not pay per token; the prices are a common yardstick,
not your bill. Set your own with `/modelmanager-stats price sonnet <input> <output> [cache read]`.

### Install

In a Claude Code terminal session:

```
/plugin install modelmanager --marketplace Nitrolaus/ModelManager
```

In the desktop app: click + next to the prompt box, then Plugins, Add marketplace with `Nitrolaus/ModelManager`,
then Add plugin.

Tested in the Claude Code desktop app (2.1.331 and later). The plugin uses Claude Code's function hooks
(`agent.spawn`, `turn.step`, `ui.render`); older versions load the subagents but not the rest.

### Known limits

- The plugin cannot switch the model of your main conversation on its own, except one step down in save mode.
- It only sees your usage windows, not whether paid extra usage is enabled.
- Not yet checked in a live run: whether the `effort` levels of the subagents take effect, mode B, and the
  terminal install.

### Privacy

Nothing leaves your machine. The plugin keeps numbers only (tokens, model, duration, status), never prompt or
file contents.

### Credits and license

Concept and specification by Sarevoc; code by Claude (Anthropic) following Sarevoc's design. MIT, see
[LICENSE](LICENSE).

---

<a id="deutsch"></a>

## Deutsch

### Warum

In Claude Code läuft jede Arbeit auf dem Modell deiner Sitzung, solange nichts anderes gesagt wird. Eine
Änderung planen, einen Fehler finden oder eine Sicherheitsfrage beurteilen braucht ein starkes Modell. Dateien
durchsuchen, quer durch ein Projekt umbenennen, Tests laufen lassen und berichten oder einen klaren Plan
umsetzen braucht das nicht - das kann ein kleines Modell genauso gut, zu einem Bruchteil der Kosten, und ein
Unteragent mit knappem Auftrag schleppt nicht das ganze Gespräch mit.

ModelManager macht diese Teilung zum Normalfall und macht sie sichtbar.

### So funktioniert es

1. **Eine Routing-Regel im Systemtext.** Vor der Arbeit kommt jede Aufgabe in eine Klasse:

   | Klasse | Art der Arbeit | Geht an |
   |---|---|---|
   | K0 | Nachschlagen: finden, lesen, zusammenfassen | `k0-lookup` auf Haiku |
   | K1 | Mechanisch: genau vorgegebene Änderungen, Befehl ausführen und berichten | `k1-mechanical` auf Haiku |
   | K2 | Klaren Plan ausführen: nach Vorgabe umsetzen, gefundenen Fehler beheben | `k2-execute` auf Sonnet |
   | K3 | Planen, entwerfen, Ursachen suchen | bleibt in deiner Sitzung (Betriebsart A) oder `planner` auf Opus (Betriebsart B) |
   | K4 | Sicherheit, Kryptografie, Protokolle, Nebenläufigkeit, Schlussprüfung | deine Sitzung, Zweitmeinung von `k4-review` auf Opus |

   Ein Unteragent startet mit rund 30.000 Token, bevor er überhaupt etwas tut. Eine oder zwei Dateien
   nachsehen, ein einzelner Befehl oder eine kleine Änderung bleiben deshalb in deiner Sitzung. Übergeben wird
   ein knapper Auftrag: Ziel, Dateien, Schritte, Prüfbefehl, was nicht angefasst wird. Geprüft wird das
   Ergebnis mit dem Prüfbefehl, nicht mit dem Bericht.
2. **Zu große Aufrufe werden herabgestuft.** Verlangt ein Aufruf Fable oder Opus für Nachschlagen oder
   Mechanik, wird er auf das Modell seiner Klasse umgeschrieben, und du erfährst es: `K0: fable -> haiku (...)`.
   Hinaufgeschaltet wird nie, und fremde Unteragenten bleiben unangetastet.
3. **Du siehst es.** Eine Leiste über dem Eingabefeld sagt in Alltagswörtern, was das Plugin tut und was es
   bringt, auf Englisch oder Deutsch (Einstellung `language`, sie gilt für alles, was das Plugin zeigt):

   ```
   ModelManager  Jetzt  Haiku: Konfigurationsdateien finden · Sonnet: Tests schreiben
                 Heute  14 Aufgaben an günstigere Modelle · 31% der Arbeit · ~40% günstiger als alles auf Opus
                 Langes Gespräch (210k) - jede neue Nachricht liest es neu; /compact oder eine frische Sitzung spart Token
   ```

   - **Jetzt** erscheint nur, solange Helfer laufen: jeder mit Modell und Aufgabe, so wie der Aufruf sie
     beschreibt.
   - **Heute** steht immer da: wie viele Aufgaben an Haiku oder Sonnet gingen, ihr Anteil an der Arbeit des Tages
     (Token gewichtet wie abgerechnet, Cache-Lesen ein Zehntel) und eine Schätzung, um wie viel günstiger der Tag
     war, als hätte alles auf dem Modell deiner Wahl gelaufen. Solange der Cache hält, steht dahinter
     `nächste Nachricht günstig noch N min`.
   - **Eine Warnzeile** erscheint nur bei Bedarf, mit Grund und Rat. Grün heißt Nutzen, gelb und rot heißt
     handeln.

### Warnungen in der Leiste

- **Langes Gespräch:** gelb ab 200.000 Token, rot ab 400.000, mit dem Rat zu einer frischen Sitzung oder
  `/compact`. Nach einer Pause liest jede Anfrage das ganze Gespräch neu ein, ein großes wird dann teuer.
- **Kontingent-Wächter:** liest deine Nutzungsfenster (5 Stunden, Woche) aus jeder Antwort, ohne Mehrkosten,
  und richtet sich nach dem vollsten:

  | Ab | Was passiert |
  |---|---|
  | 70 % | Die Leiste warnt und zeigt, wann das Fenster zurückgesetzt wird. |
  | 85 % | Sparmodus: Fable-Aufrufe von Unteragenten laufen auf Opus, und das Hauptgespräch geht eine Stufe herunter - nur am Anfang einer Runde, deren Cache ohnehin kalt ist, damit der Wechsel nichts extra kostet. |
  | 95 % | Neue Unteragenten werden mit Begründung abgelehnt. Dein eigenes Gespräch läuft weiter. |
  | 98 % | Nur wenn du `hardStop` einschaltest (Standard: aus): Prompts werden angehalten. Gedacht für bezahltes Zusatzguthaben. |

  `/modelmanager-stats unlock` hebt Sperre und harten Stopp für die Sitzung auf, `lock` setzt sie wieder.

### Befehle

- **`/modelmanager`** öffnet ein Einstellungsfenster mit allen Optionen und der Zahl der Unteragenten von heute.
  "Apply" schreibt die Werte in die Einstellungen des Plugins.
- **`/modelmanager-stats`** zeigt Token je Modell, mittlere Laufzeit, Herabstufungen und die geschätzte
  Ersparnis (`today`, `all`, `price`, `unlock`, `lock`, `reset`).

### Betriebsarten

- **A - Planer vorn (Standard):** Deine Sitzung läuft auf einem starken Modell und gibt die Ausführung an
  günstige Unteragenten.
- **B - Günstig vorn:** Deine Sitzung läuft auf einem günstigen Modell und ruft für Schweres `planner`.

### Einstellungen

Alle in `/modelmanager` oder in den Einstellungen des Plugins (`/config`):

| Einstellung | Standard | Bedeutung |
|---|---|---|
| `mode` | A | Betriebsart A oder B, siehe oben. |
| `downgradeSubagents` | an | Zu große Aufrufe von Unteragenten umschreiben. |
| `warnAt` | 70 | Kontingent: ab diesem Prozentwert warnen. |
| `saveAt` | 85 | Kontingent: ab hier Sparmodus. |
| `blockAgentsAt` | 95 | Kontingent: ab hier keine neuen Unteragenten. |
| `hardStop` | aus | Kontingent: Prompts ab `hardStopAt` anhalten. |
| `hardStopAt` | 98 | Schwelle für den harten Stopp. |
| `contextWarnK` | 200 | Kontext-Ampel gelb ab so vielen tausend Token. |
| `contextAlertK` | 400 | Kontext-Ampel rot ab hier. |
| `cacheClock` | an | Anzeigen, wie lange die nächste Nachricht günstig bleibt. |
| `language` | en | Sprache von allem, was das Plugin zeigt: Leiste, Meldungen, Statistik, Einstellungsfenster (`en` oder `de`). |

### Gemessen

Dieselbe Aufgabe, je dreimal: einmal von einem allgemeinen Unteragenten auf Opus 5.5 (so läuft es ohne das
Plugin), einmal vom Klassen-Agenten (27.11.2026):

| Aufgabe | Ohne (Opus 5.5) | Mit ModelManager | Token |
|---|---|---|---|
| K0: 10 Einstellungen samt Lesestelle auflisten | 107.515 | 30.482 auf Haiku 5.5 | -72 % |
| K2: ein Skript nach Vorgabe schreiben und ausführen | 102.956 | 31.591 auf Sonnet 5.5 | -69 % |

Alle zwölf Ergebnisse waren richtig, von Hand geprüft; die Laufzeiten waren etwa gleich. Der größere Teil der
Token-Ersparnis kommt von den schmalen Werkzeuglisten der Unteragenten, der größere Teil der Kosten-Ersparnis
vom kleineren Modell.

Noch nicht gemessen: eine ganze Arbeitssitzung - wie viel das Hauptgespräch von selbst abgibt. Dafür steht
die Zeile `Heute` in der Leiste, damit du es selbst siehst.

### Ersparnis ist geschätzt

Eine Ersparnis vergleicht mit einem Lauf, den es nie gab. Für jeden herabgestuften Unteragenten rechnet das
Plugin seine Token zum Preis des angeforderten und des tatsächlich gelaufenen Modells; der Unterschied ist die
Schätzung. Der Prozentwert in der Leiste rechnet alle Token des Tages zweimal, zum Preis der Modelle, die
gelaufen sind, und zum Preis des Modells, das du für deine Sitzung gewählt hast. Voreingestellt sind Anthropics API-Listenpreise mit Stand 03.11.2026 (USD je Million Token):

| Modell | Eingabe | Ausgabe | Cache-Lesen |
|---|---|---|---|
| Haiku 5.5 (Prompts bis 100K) | 0,10 | 0,50 | 0,1-fach Eingabe (Annahme) |
| Sonnet 5.5 | 2 | 10 | 0,10 |
| Opus 5.5 | 4 | 20 | 0,20 |
| Fable 5.2 | 8 | 40 | 0,20 |

Cache-Schreiben zählt mit dem 1,25-Fachen des Eingabepreises. Im Abo zahlst du nicht je Token; die Preise sind
ein gemeinsamer Maßstab, nicht deine Rechnung. Eigene Preise setzt du mit
`/modelmanager-stats price sonnet <Eingabe> <Ausgabe> [Cache-Lesen]`.

### Installation

In einer Claude-Code-Sitzung im Terminal:

```
/plugin install modelmanager --marketplace Nitrolaus/ModelManager
```

In der Desktop-App: auf + neben dem Eingabefeld, dann Plugins, Add marketplace mit `Nitrolaus/ModelManager`,
dann Add plugin.

Getestet in der Desktop-App von Claude Code (2.1.331 und neuer). Das Plugin nutzt die Funktions-Hooks von
Claude Code (`agent.spawn`, `turn.step`, `ui.render`); ältere Fassungen laden die Unteragenten, aber nicht den Rest.

### Bekannte Grenzen

- Das Modell deines Hauptgesprächs kann das Plugin nicht von sich aus umstellen, außer eine Stufe herunter im
  Sparmodus.
- Es sieht nur deine Nutzungsfenster, nicht, ob bezahltes Zusatzguthaben eingeschaltet ist.
- Am echten Lauf noch nicht geprüft: ob die `effort`-Stufen der Unteragenten wirken, Betriebsart B und die
  Installation im Terminal.

### Datenschutz

Nichts verlässt deinen Rechner. Das Plugin behält nur Zahlen (Token, Modell, Dauer, Status), nie Inhalte von
Prompts oder Dateien.

### Mitwirkende und Lizenz

Konzept und Vorgaben von Sarevoc; Code von Claude (Anthropic) nach Sarevocs Entwurf. MIT, siehe
[LICENSE](LICENSE).
