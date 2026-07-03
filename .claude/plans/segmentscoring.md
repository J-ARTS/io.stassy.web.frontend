# Zukunfts-Feature: Segment Scoring

## Problem

Translations können 10+ Seiten lang sein. Das SQF-System hat drei Stellen wo das problematisch ist:

| Stelle | Aktuelles Limit | Bei 10 Seiten (~30.000 Zeichen) |
|--------|----------------|----------------------------------|
| **Score-Speicherung** | `source_text_full`: max 5.000 Zeichen | 83% vom Text gehen verloren |
| **Referenz-Injection** | `REF_TEXT_CAP`: 1.000 Zeichen pro Ref | LLM sieht nur ~3% als Kalibrier-Beispiel |
| **Score-Granularität** | 1 Score pro Translation | "Score 72" sagt nichts darüber aus WO die Probleme liegen |

**Konkretes Problem:** Seite 1-3 sind perfekt (Score 95). Seite 7-8 haben Cultural Fit Probleme (Score 40). Der Gesamt-Score ist 72 — weder aussagekräftig als Referenz noch hilfreich für den User.

## Vision

```
10-Seiten-Translation
    ↓
Segment Splitting (Sätze oder Absätze)
    ↓
┌─────────────────────────────────────────────────┐
│ Segment 1: "Der Patient muss..."    Score: 95   │
│ Segment 2: "Alle Blutverdünner..."  Score: 88   │
│ Segment 3: "Monitor reactions..."   Score: 42   │ ← Problem hier
│ ...                                              │
│ Segment 47: "Post-op care..."       Score: 91   │
└─────────────────────────────────────────────────┘
    ↓
Reference Pool: Segment 1 (Score 95) + Segment 3 (Score 42)
    → LLM sieht: "SO sieht gut aus" + "SO sieht schlecht aus"
    → Beide sind kurze, relevante Textbeispiele
    → Kein 10-Seiten-Text-Dump
```

---

## Architektur: Drei Säulen

### Säule 1: Segment Splitting

**Wann:** Vor dem SQF Assessment, beim Eingang der Translation.

**Wie:** Text wird in Segmente aufgeteilt. Granularität:
- **Satz-Level** (default): Split an `.` `!` `?` mit Sonderregeln für Abkürzungen, Zahlen, Aufzählungen
- **Absatz-Level** (für lange Texte): Split an `\n\n`
- **Hybrid**: Absätze > 500 Zeichen werden weiter in Sätze gesplittet

**Datenmodell:**
```sql
CREATE TABLE translation_segments (
    id TEXT PRIMARY KEY,
    translation_id TEXT NOT NULL,
    workspace_id TEXT NOT NULL,
    segment_index INTEGER NOT NULL,        -- Position im Originaltext (0-basiert)
    source_text TEXT NOT NULL,             -- Quelltext-Segment
    target_text TEXT NOT NULL,             -- Übersetzter Text-Segment
    char_offset_start INTEGER NOT NULL,    -- Start-Position im Volltext
    char_offset_end INTEGER NOT NULL,      -- End-Position im Volltext
    granularity TEXT NOT NULL DEFAULT 'SENTENCE',  -- SENTENCE | PARAGRAPH
    FOREIGN KEY (translation_id) REFERENCES translations(id) ON DELETE CASCADE,
    UNIQUE(translation_id, segment_index)
);
```

**Splitter-Service:** `backend/src/services/segment-splitter.ts`
```typescript
interface Segment {
    index: number;
    sourceText: string;
    targetText: string;
    charOffsetStart: number;
    charOffsetEnd: number;
    granularity: 'SENTENCE' | 'PARAGRAPH';
}

function splitTranslation(sourceText: string, targetText: string): Segment[] {
    // 1. Source in Sätze splitten (sentence boundary detection)
    // 2. Target in Sätze splitten
    // 3. Alignment: Source-Segment N ↔ Target-Segment N (positional)
    //    - Wenn Anzahl Sätze nicht matcht: fallback auf Absatz-Level
    //    - Wenn auch Absätze nicht matchen: ganzen Text als 1 Segment
    // 4. Jedes Segment mit offset + index annotieren
}
```

**Alignment-Problem:** Source hat 12 Sätze, Target hat 14 (Übersetzer hat aufgeteilt). Lösungsansätze:
- **Einfach (V1):** Positional 1:1. Wenn Count != Count → Absatz-Fallback
- **Besser (V2):** LLM-basiertes Alignment (teuer, aber genau)
- **Pragmatisch (V1.5):** Sliding-Window mit Zeichenanteil-Proportionalität

---

### Säule 2: Segment Scoring

**Wann:** Während des SQF Assessments (Layer 2 + 3).

**Zwei Ansätze:**

#### Ansatz A: Segment-weise LLM-Calls (genau, teuer)
```
Für jedes Segment:
    → Eigener LLM-Call mit Kontext der Nachbar-Segmente
    → Score + Errors + Suggestions pro Segment
    → ~N API-Calls für N Segmente
```
- **Pro:** Genaue Scores pro Segment
- **Contra:** 47 Segmente = 47 LLM-Calls → teuer, langsam

#### Ansatz B: Ein LLM-Call, Segment-Annotations im Output (effizient, pragmatisch)
```
Ein LLM-Call mit dem ganzen Text:
    → LLM bewertet normal (Errors, Rubrics)
    → ZUSÄTZLICH: Jeder Error hat `segmentIndex` (welches Segment betroffen)
    → Score-Aggregation: pro Segment aus den zugeordneten Errors ableiten
```
- **Pro:** Ein Call, bestehende Pipeline bleibt
- **Contra:** Segment-Scores sind abgeleitet, nicht direkt bewertet

**Empfehlung:** Ansatz B für V1. Der Prompt bekommt eine zusätzliche Instruktion:

```
For each error, include the "segmentIndex" field indicating which segment
(0-based) the error occurs in. Segments are delimited by sentence boundaries.
Segment boundaries for this text:
Segment 0: "Der Patient muss..."
Segment 1: "Alle Blutverdünner..."
...
```

**Datenmodell — Segment Scores:**
```sql
CREATE TABLE segment_scores (
    id TEXT PRIMARY KEY,
    score_id TEXT NOT NULL,                -- FK → insights_score_history.id
    translation_id TEXT NOT NULL,
    segment_index INTEGER NOT NULL,
    source_text TEXT NOT NULL,
    target_text TEXT NOT NULL,
    overall_score INTEGER NOT NULL,         -- Aggregiert aus Errors in diesem Segment
    dimension_scores_json TEXT NOT NULL,
    error_count INTEGER NOT NULL DEFAULT 0,
    error_types_json TEXT NOT NULL DEFAULT '[]',
    FOREIGN KEY (score_id) REFERENCES insights_score_history(id) ON DELETE CASCADE,
    FOREIGN KEY (translation_id) REFERENCES translations(id) ON DELETE CASCADE,
    UNIQUE(score_id, segment_index)
);
```

**Score-Aggregation pro Segment:**
```typescript
function aggregateSegmentScores(
    segments: Segment[],
    errors: DetectedError[],         // Jeder Error hat segmentIndex
    rubricScores: Record<string, number>,
    overallScore: number,
): SegmentScore[] {
    return segments.map((seg, i) => {
        const segErrors = errors.filter(e => e.segmentIndex === i);
        // MQM-Penalty: minor=1, major=5, critical=25
        const penalty = segErrors.reduce((sum, e) => sum + MQM_WEIGHTS[e.severity], 0);
        // Segment-Score = overallScore angepasst nach Fehlerdichte
        const errorDensity = penalty / Math.max(1, seg.sourceText.split(/\s+/).length);
        const segScore = Math.max(0, Math.round(overallScore - errorDensity * 10));
        return { segmentIndex: i, overallScore: segScore, errors: segErrors, ... };
    });
}
```

---

### Säule 3: Segment Retrieval (Reference Pool)

**Wann:** Beim nächsten SQF Assessment, wenn Referenzen aus dem Pool geholt werden.

**Aktuell:** `getHighScoredReferences()` holt ganze Texte (5000 Zeichen), zeigt 1000 Zeichen.

**Neu:** Referenzen sind **Segmente**, nicht ganze Texte.

```sql
-- Neue Referenz-Query: holt die besten SEGMENTE, nicht ganze Texte
SELECT ss.source_text, ss.target_text, ss.overall_score,
       ss.dimension_scores_json, ish.is_record_match
FROM segment_scores ss
JOIN insights_score_history ish ON ss.score_id = ish.id
WHERE ish.playbook_key = ? AND ish.source_lang = ? AND ish.target_lang = ?
  AND ss.overall_score >= 50
  AND COALESCE(ish.disputed, 0) = 0
ORDER BY ish.is_record_match DESC, ss.overall_score DESC
LIMIT ?
```

**Vorteile:**
- Jede Referenz ist 1-3 Sätze lang → passt perfekt ins `REF_TEXT_CAP` (1000 Zeichen)
- LLM sieht relevante, vollständige Beispiele statt abgeschnittener 10-Seiten-Texte
- Low-Quality Referenzen zeigen das exakte problematische Segment, nicht den ganzen Text
- Mischung aus verschiedenen Translations möglich (Segment A aus Text 1, Segment B aus Text 2)

**`buildReferenceSnippetsBlock()` angepasst:**
```typescript
// Statt: ref.sourceText.substring(0, REF_TEXT_CAP)
// Jetzt: ref.sourceText (ist bereits ein Segment, typisch 50-300 Zeichen)
return `✅ HIGH-QUALITY Ref ${i + 1} (Score ${ref.overallScore}${tag}):
  Source: "${ref.sourceText}"
  Target: "${ref.targetText}"
  [${dimStr}]`;
```

---

## Integration mit bestehendem System

### Was sich ändert

| Bestehendes Feature | Änderung |
|---------------------|----------|
| `recordScore()` | Zusätzlich: `recordSegmentScores()` nach dem Insert |
| `getHighScoredReferences()` | Neue Query auf `segment_scores` statt `insights_score_history` |
| `buildReferenceSnippetsBlock()` | Kein `substring()` mehr nötig (Segmente sind kurz) |
| `insights-sqf-engine.ts` Prompt | Segment-Boundaries im User-Prompt mitgeben |
| `parseSqfResponse()` | `segmentIndex` aus Error-Output extrahieren |
| Review-Editor UI | Segment-Level Score-Anzeige (farbige Markierungen im Text) |

### Was NICHT sich ändert

- Gesamt-Score bleibt (Aggregation über alle Segmente)
- Layer 1 (Deterministic) bleibt text-level (Regex-Checks)
- Approval-Flow bleibt unverändert
- Auto-Dispute (P8.1) arbeitet weiterhin auf `insights_score_history`

---

## Migration vom aktuellen System

**Phase 1 (Backward-compatible):**
- `segment_scores` + `translation_segments` Tabellen hinzufügen
- Segment Splitting bei neuen Assessments aktivieren
- Alte Referenz-Query als Fallback wenn keine Segment-Scores existieren

**Phase 2 (Cutover):**
- Referenz-Query auf `segment_scores` umstellen
- `source_text_full` / `target_text_full` nicht mehr für Referenzen nutzen (nur noch für Analytics Drill-Down)

---

## Abhängigkeiten

```
Segment Splitting ──→ Segment Scoring ──→ Segment Retrieval
                                     ──→ UI: Segment-Level Highlighting
learnAsRecord (P8.3) ──→ User markiert Segment → wird als Record gespeichert
                          (nutzt dieselbe segment_scores Infrastruktur)
```

---

## Aufwand-Schätzung

| Säule | Aufwand | Risiko |
|-------|---------|--------|
| Segment Splitting | Mittel | Alignment Source↔Target ist tricky |
| Segment Scoring (Ansatz B) | Klein | Prompt-Änderung + Aggregation |
| Segment Retrieval | Klein | Query-Umstellung |
| UI: Segment Highlighting | Mittel | Inline-Markierung im Editor |
| Migration | Klein | Backward-compatible, kein Breaking Change |
