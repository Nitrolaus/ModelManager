# ModelManager

**Groß denken, klein ausführen.** Ein Claude-Code-Plugin, das ein starkes Modell denken lässt und die
Ausführung an das günstigste Modell gibt, das reicht - und zeigt, was das gespart hat.

> Gemeinschaftsprojekt, nicht von Anthropic und nicht mit Anthropic verbunden.
>
> Stand: **0.3.0, früh.** Erste echte Läufe gemacht; Ersparniszahlen sind Schätzungen.

[English version](README.md)

## Was es tut

- **Routing-Regel im Systemtext.** Jede Aufgabe wird vor der Arbeit eingestuft: K0 Nachschlagen,
  K1 Mechanisch, K2 Ausführen nach Plan, K3 Planen und Entwerfen, K4 Sicherheit und anderes Heikles.
- **Fünf Unteragenten mit festem Modell:** `k0-lookup` (haiku), `k1-mechanical` (haiku), `k2-execute`
  (sonnet), `k4-review` (opus, Zweitmeinung), `planner` (opus, Betriebsart B).
- **Stuft zu große Aufrufe herunter.** Verlangt ein Aufruf Fable oder Opus für Nachschlagen oder Mechanik,
  wird er auf das Modell seiner Klasse umgeschrieben, und du erfährst es: `K0: fable -> haiku (...)`.
  Hinaufgeschaltet wird nie.
- **Eine Leiste über dem Eingabefeld:** wie viele Agenten gerade laufen und mit welchem Modell, dazu die
  heutigen Herabstufungen und die Abgabequote: `delegated` ist der Anteil der heutigen Token, der in
  Unteragenten lief, `cheap` der Anteil auf Haiku oder Sonnet (Cache-Lesen zählt ein Zehntel, wie abgerechnet).
- **Kontext-Ampel:** die Größe des Gesprächs in derselben Leiste, gelb ab 200.000 Token, rot ab 400.000 mit
  dem Rat zu einer frischen Sitzung oder `/compact` (`contextWarnK`, `contextAlertK`). Nach einer Pause liest
  jede Anfrage das ganze Gespräch neu ein, ein großes wird dann teuer.
- **Cache-Uhr:** `cache 3 min`, solange der Cache des Hauptgesprächs noch hält, `cache cold`, wenn er
  abgelaufen ist. Solange er hält, ist der nächste Prompt günstig (`cacheClock` schaltet sie ab).
- **`/modelmanager`:** Einstellungsfenster mit allen Optionen und der Zahl der Unteragenten von heute; "Apply" schreibt sie in die Einstellungen des Plugins.
- **`/modelmanager-stats`:** Token je Modell, mittlere Laufzeit, Herabstufungen und geschätzte Ersparnis.

## Betriebsarten

- **A - Planer vorn:** Die Sitzung läuft auf einem starken Modell und gibt die Ausführung an günstige
  Unteragenten.
- **B - Günstig vorn:** Die Sitzung läuft auf einem günstigen Modell und ruft für Schweres `planner`.

Umschalten in `/modelmanager` oder in den Einstellungen des Plugins (`/config`).

## Kontingent-Wächter

Das Plugin liest deine Nutzungsfenster (5 Stunden, Woche) aus jeder Antwort, ohne Mehrkosten, und richtet
sich nach dem vollsten. Alle Schwellen sind einstellbar:

| Ab | Was passiert |
|---|---|
| 70 % (`warnAt`) | Die Leiste über dem Eingabefeld warnt und zeigt, wann das Fenster zurückgesetzt wird. |
| 85 % (`saveAt`) | Sparmodus: Fable-Aufrufe von Unteragenten laufen auf Opus, und das Hauptgespräch geht eine Stufe herunter (Fable auf Opus, Opus auf Sonnet) - nur am Anfang einer Runde, deren Cache ohnehin kalt ist, damit der Wechsel nichts extra kostet. |
| 95 % (`blockAgentsAt`) | Neue Unteragenten werden mit Begründung abgelehnt. Dein eigenes Gespräch läuft weiter. |
| 98 % (`hardStopAt`) | Nur mit eingeschaltetem `hardStop` (Standard: aus): Prompts werden angehalten. Gedacht für bezahltes Zusatzguthaben. |

`/modelmanager-stats unlock` hebt Sperre und harten Stopp für die Sitzung auf, `lock` setzt sie wieder. Ob
auf deinem Konto bezahltes Zusatzguthaben eingeschaltet ist, kann das Plugin nicht sehen, nur die Fenster.

## Ersparnis ist geschätzt

Eine Ersparnis vergleicht mit einem Lauf, den es nie gab. Für jeden herabgestuften Unteragenten rechnet das
Plugin seine Token zum Preis des angeforderten und zum Preis des tatsächlich gelaufenen Modells; der
Unterschied ist die Schätzung.

Voreingestellt sind Anthropics API-Listenpreise mit Stand 03.11.2026 (USD je Million Token):

| Modell | Eingabe | Ausgabe | Cache-Lesen |
|---|---|---|---|
| Haiku 5.5 (Prompts bis 100K) | 0,10 | 0,50 | 0,1-fach Eingabe (Annahme) |
| Sonnet 5.5 | 2 | 10 | 0,10 |
| Opus 5.5 | 4 | 20 | 0,20 |
| Fable 5.2 | 8 | 40 | 0,20 |

Cache-Schreiben zählt mit dem 1,25-Fachen des Eingabepreises. Im Abo zahlst du nicht je Token; die Preise sind
ein gemeinsamer Maßstab, nicht deine Rechnung. Eigene Preise setzt du so:

```
/modelmanager-stats price sonnet <Eingabe> <Ausgabe> [Cache-Lesen]
```

Was der knappe Übergabeauftrag spart (kleiner Kontext statt des ganzen Gesprächs), wird gar nicht mitgezählt.

## Installation

In einer Claude-Code-Sitzung im Terminal:

```
/plugin install modelmanager --marketplace Nitrolaus/ModelManager
```

In der Desktop-App: auf + neben dem Eingabefeld, dann Plugins, Add marketplace mit
`Nitrolaus/ModelManager`, dann Add plugin.

## Datenschutz

Nichts verlässt deinen Rechner. Das Plugin behält nur Zahlen (Token, Modell, Dauer, Status), nie Inhalte von
Prompts oder Dateien.

## Coding

Konzept und Vorgaben von Sarevoc; Code von Claude (Anthropic) nach Sarevocs Entwurf.

## Lizenz

MIT, siehe [LICENSE](LICENSE).
