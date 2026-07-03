# Plan: Dimension Catalog — Konsistente, vergleichbare Quality Dimensions

## Context

**Problem:** Das LLM generiert dynamische Dimensions pro Playbook frei — z.B. `voiceAlignment`, `brandVoiceConsistency`, `toneAdherence`. Alle drei meinen dasselbe, haben aber unterschiedliche Keys. Folgen:

1. **Analytics unbrauchbar:** Playbook A hat `voiceAlignment`, Playbook B hat `brandVoiceConsistency` → Cross-Playbook-Vergleich unmöglich
2. **Kalibrierung schwach:** Record-Match Scores erzeugen synthetische Dimension-Scores nur für bekannte Keys → unbekannte dynamische Dims fehlen
3. **Frontend broken:** `insights-results.component.ts` hat hardcodierte 4 statische Dims → dynamische Dims werden nie angezeigt

**Lösung:** Ein **Dimension Catalog** — eine kuratierte Liste empfohlener Dimensions pro Content-Type. Das LLM bekommt diese Liste im Prompt und MUSS bevorzugt daraus wählen statt neue zu erfinden.

---

## Design

### Kernidee: Recommended Dimensions per Content Type

```
Content Type: marketing
  Mandatory (Scaffold): emotionalResonance
  Recommended: voiceAlignment, brandConsistency, ctaEffectiveness

Content Type: legal
  Mandatory (Scaffold): legalPrecision
  Recommended: voiceAlignment, terminologyConsistency, clausePreservation
```

Das LLM bekommt im Prompt:
1. Die Mandatory-Dimension (bereits implementiert via Scaffold)
2. Die Recommended-Dimensions mit Beschreibung
3. Klare Instruktion: "PREFER diese Keys. Nur neue Keys wenn keiner passt."

### Was sich NICHT ändert
- 4 statische Dims bleiben fix
- Scaffold-Mechanismus bleibt (mandatoryRubricDimension)
- mergeProfile() Logik bleibt
- Max 2 LLM-generated Rubrics, Max 5 total Dimensions

---

## Schritt 1: Dimension Catalog definieren

**Datei:** `backend/src/services/quality-scaffolds.ts`

Neuer Export: `RECOMMENDED_DIMENSIONS` — eine Map von Content-Type zu empfohlenen Dimension-Keys mit Label + Beschreibung.

```typescript
export interface RecommendedDimension {
    key: string;
    label: string;
    description: string;
}

export const RECOMMENDED_DIMENSIONS: Record<string, RecommendedDimension[]> = {
    'legal': [
        { key: 'voiceAlignment', label: 'Voice Alignment', description: 'How well the translation matches the playbook brand voice, tone pillars, and communication style.' },
        { key: 'terminologyConsistency', label: 'Terminology Consistency', description: 'Consistent use of defined legal terms across the entire document.' },
    ],
    'marketing': [
        { key: 'voiceAlignment', label: 'Voice Alignment', description: 'How well the translation matches the playbook brand voice, tone pillars, and communication style.' },
        { key: 'brandConsistency', label: 'Brand Consistency', description: 'Adherence to brand guidelines, taglines, and brand-specific messaging patterns.' },
    ],
    'display-hmi': [
        { key: 'voiceAlignment', label: 'Voice Alignment', description: 'How well the translation matches the playbook brand voice, tone pillars, and communication style.' },
    ],
    'support': [
        { key: 'voiceAlignment', label: 'Voice Alignment', description: 'How well the translation matches the playbook brand voice, tone pillars, and communication style.' },
        { key: 'resolutionClarity', label: 'Resolution Clarity', description: 'How clearly the translation guides users to resolve their issue — step-by-step, unambiguous, action-oriented.' },
    ],
    'manual': [
        { key: 'voiceAlignment', label: 'Voice Alignment', description: 'How well the translation matches the playbook brand voice, tone pillars, and communication style.' },
        { key: 'terminologyConsistency', label: 'Terminology Consistency', description: 'Consistent use of technical terminology across sections and chapters.' },
    ],
    'app-ui': [
        { key: 'voiceAlignment', label: 'Voice Alignment', description: 'How well the translation matches the playbook brand voice, tone pillars, and communication style.' },
    ],
};
```

**`voiceAlignment`** ist in JEDEM Content-Type — die universellste dynamische Dim. Taucht schon in den SQF Calibration Examples auf.

---

## Schritt 2: Prompt-Anpassung — Recommended Dimensions injizieren

**Dateien:** `backend/src/services/quality-profile-generator.ts` + `backend/src/seed/prompt-seed.ts`

### 2a. Neue Template-Variable in `buildGenerationPrompt()`

```typescript
import { RECOMMENDED_DIMENSIONS } from './quality-scaffolds.js';

// In buildGenerationPrompt():
const recommended = RECOMMENDED_DIMENSIONS[contentType] ?? [];
const recommendedDimensionsBlock = recommended.length > 0
    ? recommended.map(d => `- ${d.key} ("${d.label}"): ${d.description}`).join('\n')
    : 'No specific recommendations — generate appropriate dimensions based on playbook content.';

// Zu vars hinzufügen:
const vars = {
    ...existingVars,
    recommendedDimensions: recommendedDimensionsBlock,
};
```

### 2b. System Prompt erweitern (Seed + Fallback)

Nach "ALREADY COVERED" Block einfügen:

```
RECOMMENDED DYNAMIC DIMENSIONS FOR THIS CONTENT TYPE:
{{recommendedDimensions}}

IMPORTANT: When generating dynamicDimensions and additionalRubrics, you MUST prefer
the recommended dimension keys above. Only create a NEW dimension key if none of the
recommended ones fit the playbook's unique characteristics. This ensures consistent
naming across playbooks for analytics comparability.
```

### 2c. User Prompt — Rules erweitern

Neue Rule hinzufügen:

```
- For dynamicDimensions: STRONGLY prefer keys from the recommended list above.
  Use the exact key and label. Only invent a new key if the recommended ones
  genuinely don't cover the playbook's unique quality aspect.
```

---

## Schritt 3: Frontend — Dynamische Dimensions anzeigen

**Datei:** `src/app/features/review/components/insights-results.component.ts`

### Problem

Aktuell hardcoded:
```typescript
const dimensionOrder = ['playbookAccuracy', 'grammar', 'contentFit', 'culturalFit'];
```
Dynamische Dims werden ignoriert.

### Fix

1. Statische Dims zuerst (bekannte Reihenfolge)
2. Dynamische Dims danach (alle Keys die nicht in den 4 statischen sind)
3. Labels: statische aus Map, dynamische per `camelCase → Title Case` Transformation

```typescript
const STATIC_DIMENSION_ORDER = ['playbookAccuracy', 'grammar', 'contentFit', 'culturalFit'];
const STATIC_LABELS: Record<string, string> = {
    playbookAccuracy: 'Playbook', grammar: 'Grammar',
    contentFit: 'Content Fit', culturalFit: 'Cultural Fit',
};

function getDimensionEntries(scores: Record<string, number>) {
    const entries: { key: string; label: string; score: number }[] = [];
    for (const key of STATIC_DIMENSION_ORDER) {
        if (key in scores) entries.push({ key, label: STATIC_LABELS[key], score: scores[key] });
    }
    const dynamicKeys = Object.keys(scores).filter(k => !STATIC_DIMENSION_ORDER.includes(k)).sort();
    for (const key of dynamicKeys) {
        entries.push({ key, label: camelCaseToTitle(key), score: scores[key] });
    }
    return entries;
}

function camelCaseToTitle(key: string): string {
    return key.replace(/([A-Z])/g, ' $1').replace(/^./, s => s.toUpperCase()).trim();
}
```

Template: Loop über `getDimensionEntries()` statt hardcoded 4 Dims.

---

## Schritt 4: Analytics Dashboard prüfen

**Datei:** `backend/src/services/analytics.service.ts` (+ Frontend Dashboard)

Die Daily Aggregation in `insights-score-recorder.ts` merged bereits ALLE Dimension-Keys dynamisch via `Object.keys()`. Kein Backend-Change nötig.

**Frontend-Dashboard prüfen:** Falls auch dort hardcodierte Dim-Labels sind → selben dynamischen Ansatz wie Schritt 3 anwenden.

---

## Betroffene Dateien

| Datei | Änderung |
|---|---|
| `backend/src/services/quality-scaffolds.ts` | `RECOMMENDED_DIMENSIONS` Catalog |
| `backend/src/services/quality-profile-generator.ts` | Recommended Dims in Prompt-Variable |
| `backend/src/seed/prompt-seed.ts` | Prompt-Templates erweitert |
| `src/app/features/review/components/insights-results.component.ts` | Dynamische Dim-Anzeige |
| Frontend Dashboard (falls hardcoded) | Dynamische Dim-Anzeige |

---

## Backward Compatibility

| Szenario | Verhalten |
|---|---|
| Bestehende Profiles | Unverändert — altes Profil wird nicht neu generiert |
| Neues Profil generieren | LLM bevorzugt Catalog-Keys → bessere Konsistenz |
| LLM ignoriert Empfehlung | Funktioniert wie bisher — neue Keys werden akzeptiert |
| Frontend mit alten Scores (nur 4 Dims) | Zeigt 4 Dims wie gehabt |
| Frontend mit neuen Scores (4+2 Dims) | Zeigt 4 Static + 2 Dynamic |

---

## Verification

1. `cd backend && npx tsc --noEmit` — keine Type-Fehler
2. `cd /Users/sdg7fe/websites/stassy-app && npx ng build` — Frontend baut
3. **Neues Profil generieren:** Playbook speichern → Quality Profile prüfen → LLM sollte `voiceAlignment` aus Catalog verwenden
4. **Insights prüfen:** Translation bewerten → alle Dims (static + dynamic) sichtbar im Review-Editor
5. **Cross-Playbook:** Zwei Marketing-Playbooks → beide sollten `voiceAlignment` haben → Analytics vergleichbar
