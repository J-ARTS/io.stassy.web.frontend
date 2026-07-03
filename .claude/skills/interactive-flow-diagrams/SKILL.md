# SKILL: Interactive Flow Diagram Generator

## Wann triggern
User sagt: "Flussdiagramm", "Flow Diagramm", "Prozess visualisieren", "interaktives Diagramm", "Whiteboard Diagramm", "Pipeline visualisieren", "zeig mir den Flow", "process flow", "flow diagram"

## Was es macht
Erstellt eine selbstständige HTML-Datei mit interaktiven SVG-Prozessflussdiagrammen. Sidebar-Navigation, farbcodierte Nodes, Pfeile mit Labels, Entscheidungsrauten, async-gestrichelte Linien. Kein externer Dependency außer Google Fonts.

## Architektur

```
HTML-Datei mit:
├── CSS (inline, DM Sans, STASSY Design Tokens)
├── SVG Rendering Engine (drawNode, drawEdge, drawDiamond)
├── Flow Definitions (JavaScript Objekte mit nodes + edges)
├── Sidebar Navigation (gruppiert nach Kategorie)
└── Detail Panel (Problem → Lösung → Value unter dem Diagramm)
```

## Flow Definition Format

```javascript
const flows = {
  'flow-id': {
    name: 'Human-Readable Name',
    category: 'Kategorie',
    description: {
      problem: 'Was ist das Problem?',
      solution: 'Wie löst der Flow das?',
      value: 'Was hat der User davon?'
    },
    nodes: [
      { id: 'unique-id', type: 'user|frontend|api|service|db|llm|qdrant|decision', label: 'Mehrzeilig\nmöglich', x: 50, y: 200 },
    ],
    edges: [
      { from: 'node-a', to: 'node-b', label: 'optional', dashed: false },
    ]
  }
};
```

## Node-Typen und Farben

| Type | Farbe | Form | Verwendung |
|------|-------|------|-----------|
| `user` | #B87333 (Copper) | Abgerundetes Rechteck | User Action, sichtbares Ergebnis |
| `frontend` | #3B82F6 (Blue) | Rechteck | Angular Component, UI Logik |
| `api` | #8B5CF6 (Purple) | Rechteck | REST Endpoint (POST /records) |
| `service` | #22C55E (Green) | Rechteck | Backend Service Methode |
| `db` | #6B7280 (Gray) | Rechteck/Zylinder | PostgreSQL Query |
| `llm` | #F59E0B (Amber) | Rechteck mit Glow | LLM API Call (Gemini, etc.) |
| `qdrant` | #14B8A6 (Teal) | Rechteck | Vektor-DB Operation |
| `decision` | #EF4444 (Red Outline) | Raute/Diamond | Ja/Nein Entscheidung |

## Edge-Typen

| Eigenschaft | Darstellung | Verwendung |
|-------------|------------|-----------|
| `dashed: false` (default) | Durchgezogene Linie mit Pfeil | Synchroner Datenfluss |
| `dashed: true` | Gestrichelte animierte Linie | Async/Fire-and-Forget |
| `label: 'Text'` | Text auf der Linie | Bedingung oder Beschreibung |

## SVG Rendering Kern-Funktionen

```javascript
// Node zeichnen (Rechteck, abgerundet, oder Raute)
function drawNode(svg, node, colors) {
  const g = document.createElementNS(SVG_NS, 'g');

  if (node.type === 'decision') {
    // Raute: 4 Punkte, rotiertes Quadrat
    const diamond = document.createElementNS(SVG_NS, 'polygon');
    const cx = node.x, cy = node.y, r = 40;
    diamond.setAttribute('points',
      `${cx},${cy-r} ${cx+r},${cy} ${cx},${cy+r} ${cx-r},${cy}`);
  } else {
    // Rechteck mit abgerundeten Ecken
    const rect = document.createElementNS(SVG_NS, 'rect');
    rect.setAttribute('rx', node.type === 'user' ? '20' : '8');
    // Breite: max(120, textBreite + 32)
  }

  // Mehrzeiliger Text (\n → mehrere <tspan>)
  const text = document.createElementNS(SVG_NS, 'text');
  node.label.split('\n').forEach((line, i) => {
    const tspan = document.createElementNS(SVG_NS, 'tspan');
    tspan.textContent = line;
    tspan.setAttribute('dy', i === 0 ? '0' : '1.2em');
  });

  return g;
}

// Pfeil zeichnen (gerade Linie mit Arrowhead)
function drawEdge(svg, fromNode, toNode, edge) {
  const line = document.createElementNS(SVG_NS, 'line');
  line.setAttribute('marker-end', 'url(#arrowhead)');
  if (edge.dashed) {
    line.setAttribute('stroke-dasharray', '6,4');
    line.classList.add('animated-dash');
  }

  // Label auf der Mitte der Linie
  if (edge.label) {
    const midX = (fromNode.x + toNode.x) / 2;
    const midY = (fromNode.y + toNode.y) / 2;
    // Weißer Hintergrund-Rect + Text
  }
}
```

## CSS Animation für async Pfeile

```css
@keyframes dash { to { stroke-dashoffset: -20; } }
.animated-dash { animation: dash 1s linear infinite; }
```

## Arrowhead SVG Marker

```html
<defs>
  <marker id="arrowhead" markerWidth="10" markerHeight="7"
          refX="10" refY="3.5" orient="auto">
    <polygon points="0 0, 10 3.5, 0 7" fill="#6B5E54" />
  </marker>
  <filter id="glow">
    <feGaussianBlur stdDeviation="3" result="glow"/>
    <feMerge><feMergeNode in="glow"/><feMergeNode in="SourceGraphic"/></feMerge>
  </filter>
</defs>
```

## Layout-Regeln

1. **Horizontaler Flow**: Hauptpfad geht von links nach rechts (x steigt)
2. **Entscheidungen**: Diamond-Node mit zwei Ausgängen (rechts = Hauptpfad, oben/unten = Alternative)
3. **Async Operationen**: Abzweigung nach oben/unten mit gestricheltem Pfeil
4. **Spacing**: Mindestens 200px horizontal, 120px vertikal zwischen Nodes
5. **SVG Größe**: Automatisch berechnet aus max(x) + padding, max(y) + padding

## Sidebar-Struktur

```html
<nav class="sidebar">
  <h2>Flow Titel</h2>
  <div class="category-header">Kategorie Name (N)</div>
  <a class="flow-link" onclick="show('flow-id')">
    <span class="flow-dot" style="background: #B87333"></span>
    Flow Name
  </a>
  <!-- Active state: background copper, text white -->
</nav>
```

## Detail Panel unter Diagramm

```html
<div class="flow-info">
  <div class="info-box problem">
    <strong>PROBLEM</strong>
    <p>Text...</p>
  </div>
  <div class="info-box solution">
    <strong>LÖSUNG</strong>
    <p>Text...</p>
  </div>
  <div class="info-box value">
    <strong>USER VALUE</strong>
    <p>Text...</p>
  </div>
</div>
```

## Farben der Info-Boxen

| Box | Background | Border-Left | Label-Color |
|-----|-----------|-------------|-------------|
| Problem | #FEF2F2 | #EF4444 (3px) | #DC2626 |
| Lösung | #F0FDF4 | #22C55E (3px) | #16A34A |
| Value | #FFF8F0 | #B87333 (3px) | #B87333 |

## Vollständiges Beispiel: Create Record Flow

```javascript
'create-record': {
  name: 'Create Record',
  category: 'Foundation',
  description: {
    problem: 'Übersetzungsentscheidungen leben in Tabellen, E-Mails und Köpfen. Kein zentrales System.',
    solution: 'POST /records → Dedup-Check → Insert DB → Async Embedding (Jina) → Qdrant Upsert → Audit Trail.',
    value: 'EINE Quelle der Wahrheit. Jede Änderung nachvollziehbar. Sofort semantisch suchbar.'
  },
  nodes: [
    { id: 'user',     type: 'user',     label: 'User klickt\n"New Record"', x: 50,   y: 200 },
    { id: 'form',     type: 'frontend', label: 'Detail Panel\nvalidiert',    x: 250,  y: 200 },
    { id: 'api',      type: 'api',      label: 'POST\n/records',            x: 450,  y: 200 },
    { id: 'dedup',    type: 'decision', label: 'Duplikat?',                 x: 650,  y: 200 },
    { id: 'warn',     type: 'service',  label: 'Conflict\nWarning',         x: 650,  y: 80  },
    { id: 'insert',   type: 'db',       label: 'INSERT INTO\nrecords',      x: 850,  y: 200 },
    { id: 'embed',    type: 'llm',      label: 'Jina Embed\n(async)',       x: 850,  y: 80  },
    { id: 'qdrant',   type: 'qdrant',   label: 'Qdrant\nUpsert',           x: 1050, y: 80  },
    { id: 'audit',    type: 'db',       label: 'Audit\nEvent',             x: 1050, y: 200 },
    { id: 'done',     type: 'user',     label: 'User sieht\nneuen Record', x: 1250, y: 200 },
  ],
  edges: [
    { from: 'user',   to: 'form' },
    { from: 'form',   to: 'api' },
    { from: 'api',    to: 'dedup' },
    { from: 'dedup',  to: 'warn',   label: 'Ja' },
    { from: 'dedup',  to: 'insert', label: 'Nein' },
    { from: 'insert', to: 'embed',  dashed: true, label: 'async' },
    { from: 'embed',  to: 'qdrant', dashed: true },
    { from: 'insert', to: 'audit' },
    { from: 'audit',  to: 'done' },
  ]
}
```

## Checkliste beim Erstellen

- [ ] Jeder Node hat eindeutige `id`
- [ ] Jeder Edge referenziert existierende Node-IDs
- [ ] Decision-Nodes haben mindestens 2 ausgehende Edges mit Labels
- [ ] Async-Operationen sind `dashed: true`
- [ ] x/y Koordinaten haben mind. 200px horizontal, 120px vertikal Abstand
- [ ] Sidebar-Kategorien matchen die Flow-Categories
- [ ] Problem/Lösung/Value sind aus USER-Perspektive geschrieben (kein Code-Jargon)
- [ ] SVG viewBox wird automatisch aus max(x,y) berechnet
- [ ] Erster Flow wird beim Laden automatisch angezeigt
- [ ] Close/Collapse funktioniert wenn man anderen Flow wählt
