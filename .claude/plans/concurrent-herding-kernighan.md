# Vollständiger Implementierungsplan — Translation Interactive Features

## Context
Die Translation Section hat ein starkes Backend (41 Endpoints), aber das Frontend nutzt nur die Basis-Features (Translate + Insights-Polling). Die interaktiven Features — Alignment, Marker-Popups, AI Alternatives, Selection-UI — fehlen komplett. Dieser Plan deckt alles ab was fehlt, OHNE Records (bewusst ausgelassen).

---

## Phase 1: Marker Click-Popup (Insights sichtbar machen)

**Ziel:** Klick auf markierten Text im Output → Popup mit Explanation, Back-Translation, Suggestions

### Was existiert
- `TextMarker` Interface mit `start`, `end`, `type`, `severity`, `tooltip`, `sourceTag`
- `generateTextMarkers()` berechnet Marker aus Insights-Daten
- `renderedOutput` computed rendert Marker als `<span class="text-marker">` mit `title=""` Tooltip
- Insights-Daten enthalten `explanation.segments` mit `backTranslation`, `reasoning`, `confidence`, `meaningShift`
- Insights-Daten enthalten `suggestions.sentences` und `suggestions.words`

### Was gebaut werden muss

**1.1 MarkerPopup Component** (`src/app/features/translate/components/marker-popup/`)
- Standalone component, positioned absolute relative to clicked marker
- Glass-Floating Style (Layer 3: `rgba(255,255,255,0.88)`, `blur(32px)`)
- Click-outside directive zum Schließen
- Escape-Key Handler
- 3 Tabs/Sections:
  - **Explanation:** Source-Segment → Translation → Back-Translation + Reasoning + Confidence Badge
  - **Suggestion:** Original → Suggested Alternative + Reason (wenn vorhanden für dieses Segment)
  - **Issue:** Severity Badge + Message + Fix-Vorschlag (wenn vorhanden)
- Animation: dropdownReveal (200ms, scale+fade)

**1.2 Extended TextMarker Model**
- Erweitere `TextMarker` Interface um optionale Felder:
  - `backTranslation?: string`
  - `confidence?: 'high' | 'medium' | 'low'`
  - `meaningShift?: boolean`
  - `suggestedReplacement?: string`
  - `suggestionReason?: string`
- Erweitere `generateTextMarkers()` um diese Felder aus Insights zu extrahieren

**1.3 Click Handler auf Marker Spans**
- Ändere `renderedOutput` computed: Marker-Spans bekommen `data-marker-index` Attribut
- Add `(click)` Handler auf Output-Area der `data-marker-index` liest
- Öffne MarkerPopup an der Position des geklickten Markers

### Dateien
- NEU: `src/app/features/translate/components/marker-popup/marker-popup.component.ts`
- EDIT: `src/app/features/translate/insights.models.ts` (TextMarker erweitern)
- EDIT: `src/app/features/translate/translate.component.ts` (Click Handler, Popup State)
- EDIT: `src/app/features/translate/translate.component.html` (MarkerPopup rendern)
- EDIT: `src/app/features/translate/translate.component.scss` (Popup Styles)

---

## Phase 2: Word Alignment + Bidirektionale Markierung

**Ziel:** Source↔Target Highlighting — markiere links, sehe rechts was dem entspricht und umgekehrt

### Backend Endpoints (existieren bereits, 0 Backend-Arbeit)
- `POST /v1/workspaces/:wsId/translate/alignment` — LLM-basiert, returns `{source: [{text, pos, id}], target: [{text, pos, id}]}`
- `POST /v1/workspaces/:wsId/translate/alignment/initial` — Hybrid LLM+ColBERT mit Confidence-Scores
- `POST /v1/workspaces/:wsId/translate/alignment/realign` — Nach User-Edit, ColBERT-only (0 LLM-Cost bei kleinen Edits)
- Cache: 10min TTL, SHA-256 keyed

### Was gebaut werden muss

**2.1 Alignment Service** (`src/app/features/translate/alignment.service.ts`)
- NEU: Injectable Service mit Signals:
  - `alignmentData: signal<AlignmentResponse | null>(null)`
  - `alignmentLoading: signal<boolean>(false)`
  - `hoveredAlignmentId: signal<number | null>(null)` — welche Alignment-Gruppe gerade gehovered wird
- Methoden:
  - `fetchAlignment(sourceText, targetText, sourceLang, targetLang)` → ruft `/alignment/initial` auf
  - `realign(sourceText, newTargetText, sourceLang, targetLang)` → ruft `/alignment/realign` auf
  - `setHoveredId(id: number | null)` → für Highlighting
- Types:
  ```typescript
  interface AlignmentWord { text: string; pos: number; id: number; }
  interface AlignmentResponse {
    source: AlignmentWord[];
    target: AlignmentWord[];
    pairs?: { sourceIdx: number; targetIdx: number; confidence: number; }[];
  }
  ```

**2.2 Aligned Text Rendering**
- Statt plain Text in Source-Textarea → **Overlay-Layer** über der Textarea der Alignment-Spans zeigt
- Oder: Source-Text in einem `div` mit Alignment-Spans rendern (statt Textarea), Toggle zwischen Edit-Mode und Aligned-View
- Target-Output bekommt auch Alignment-Spans (schon HTML via `renderedOutput`)
- Hover auf einem Span → `alignmentService.setHoveredId(word.id)` → alle Spans mit gleicher ID highlighten (Source + Target)

**2.3 Alignment Integration in Translate Flow**
- Nach erfolgreicher Translation → automatisch `alignmentService.fetchAlignment()` aufrufen
- Alignment-Daten für Marker-Rendering nutzen
- Bei Hover auf Source-Wort: Highlight alle Target-Wörter mit gleicher Alignment-ID (und umgekehrt)

**2.4 CSS für Alignment Highlighting**
- `.aligned-word` — Base Span
- `.aligned-word.highlighted` — Aktiv gehovered (background: `rgba(184, 115, 51, 0.15)`, border-bottom copper)
- `.aligned-word.confidence-high/medium/low` — Opacity-Abstufung basierend auf ColBERT Confidence

### Dateien
- NEU: `src/app/features/translate/alignment.service.ts`
- NEU: `src/app/features/translate/alignment.models.ts`
- EDIT: `src/app/features/translate/translate.component.ts` (Alignment nach Translation triggern)
- EDIT: `src/app/features/translate/translate.component.html` (Aligned Spans rendern)
- EDIT: `src/app/features/translate/translate.component.scss` (Alignment Highlight Styles)

---

## Phase 3: AI Alternatives on Selection

**Ziel:** User markiert Text im Output → Popup "Want to change this?" → User schreibt Kontext → bekommt Alternativvorschläge

### Backend Endpoint (MUSS GEBAUT WERDEN)

**`POST /v1/workspaces/:wsId/translate/alternatives`**

Request:
```typescript
{
  sourceText: string;        // Gesamter Source-Text
  targetText: string;        // Gesamter Target-Text
  selectedText: string;      // Der markierte Ausschnitt im Target
  context?: string;          // User-Kontext: "Mach es formeller" etc.
  playbookKey: string;       // Aktives Playbook
  sourceLang: string;
  targetLang: string;
}
```

Response:
```typescript
{
  data: {
    alternatives: {
      text: string;          // Alternative Übersetzung des Segments
      reason: string;        // Warum diese Alternative
      confidence: number;    // 0-1
    }[];
  }
}
```

Implementation: Neuer Route-Handler in `translate.routes.ts`, nutzt `callLLMWithRetry()` mit Mistral, Playbook-Kontext wird geladen und injiziert.

### Frontend

**3.1 Selection Popup Service** (`src/app/features/translate/selection-popup.service.ts`)
- Listens auf `selectionchange` im Output-Area (nicht global)
- Signals: `selectedText`, `selectionRect`, `popupVisible`
- Zeigt Floating-Toolbar über der Selektion

**3.2 Selection Popup Component** (`src/app/features/translate/components/selection-popup/`)
- Step 1: Toolbar mit "Rephrase" Button erscheint über Selektion
- Step 2: Nach Klick → Input-Feld für User-Kontext ("Why do you want to change this?")
- Step 3: API-Call → Loading State → Alternatives Liste
- Step 4: User wählt Alternative → Text wird im Output ersetzt
- Glass-Floating Style, Click-outside to close

**3.3 Text Replacement Logic**
- Nach Auswahl einer Alternative: `translatedText` Signal updaten
- Realignment triggern (`alignmentService.realign()`)
- Insights re-assess optional

### Dateien
- NEU: `backend/src/routes/translate.routes.ts` (neuer Endpoint `/alternatives`)
- NEU: `src/app/features/translate/selection-popup.service.ts`
- NEU: `src/app/features/translate/components/selection-popup/selection-popup.component.ts`
- EDIT: `src/app/features/translate/translate.component.ts`
- EDIT: `src/app/features/translate/translate.component.html`
- EDIT: `src/app/features/translate/translate.component.scss`

---

## Phase 4: Direct Insights Check Integration

**Ziel:** `POST /llm/insights-check` für On-Demand Re-Check nach Edits nutzen

### Was existiert
- Endpoint `POST /v1/llm/insights-check` — synchroner Insights-Check
- Nimmt `checkTypes` Array (kann spezifische Checks anfordern)
- Kann Playbook-Kontext laden

### Was gebaut werden muss

**4.1 Re-Assess Button**
- Wenn User den Translation-Text editiert hat (Phase 3 Alternative angenommen) → "Re-assess" Button
- Ruft `/llm/insights-check` direkt auf (synchron, kein Polling nötig)
- Updated `insightsResult` Signal → Marker werden neu berechnet

**4.2 Integration in TranslateService**
- Neue Methode: `reassessInsights(sourceText, targetText, sourceLang, targetLang, playbookKey)`
- Nutzt den direkten Endpoint statt Polling

### Dateien
- EDIT: `src/app/features/translate/translate.service.ts` (reassessInsights Methode)
- EDIT: `src/app/features/translate/translate.component.html` (Re-assess Button)
- EDIT: `src/app/features/translate/translate.component.ts` (Handler)

---

## Implementierungsreihenfolge

```
Phase 1: Marker Click-Popup          ~3-4h   (rein Frontend, Daten existieren)
Phase 2: Word Alignment               ~4-5h   (Frontend + Service, Endpoints existieren)
Phase 3: AI Alternatives              ~4-5h   (1 neuer Backend-Endpoint + Frontend)
Phase 4: Direct Insights Re-Check     ~1-2h   (Frontend, Endpoint existiert)
```

**Gesamt: ~12-16h Implementation**

---

## Verification

Für jede Phase:
1. Preview Server starten (`angular-dev`)
2. Zu `/translate` navigieren
3. Text übersetzen
4. Phase 1: Auf markierten Text klicken → Popup mit Explanation/Suggestion prüfen
5. Phase 2: Über Source-Wort hovern → Target-Wort highlighted (und umgekehrt)
6. Phase 3: Text im Output markieren → Popup erscheint → Kontext eingeben → Alternativen prüfen
7. Phase 4: Alternative annehmen → "Re-assess" klicken → neue Insights prüfen
8. `tsc --noEmit` für 0 TS Errors
9. Console Errors prüfen
