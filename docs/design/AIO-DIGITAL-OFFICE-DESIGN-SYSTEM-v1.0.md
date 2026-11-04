# AIO Digital Office — Official Design System v1.0 (Prototype Baseline)

**Status:** Draft implementation artifact for CEO review  
**Scope:** Unified Portal & Modular Workspace Architecture v1.0 — Phase 1  
**Repository branch:** `feat/unified-portal-modular-workspace-v1`  
**Production status:** Not deployed. No live services or integrations.

## 1. Experience principles
- One AIO Digital Office portal; fourteen specialized module workspaces.
- Shared navigation and visual language; module-specific capabilities and information architecture.
- The portal is the access and experience layer; AIO Hub remains Module 01, not the entire office.
- Central Orchestrator is the orchestration authority. Jarvis is an assistive interface and does not approve critical actions.
- Avoid duplicated capabilities, isolated module applications, and false claims of operational status.

## 2. Visual tokens
- Canvas: deep navy `#071426`; sidebar `#09182b`; panels `#0d1d33` / `#10243d`.
- Primary text: `#edf5ff`; secondary text: `#9eb2cb`; borders: `#203955`.
- Accent cyan: `#39d8f2`; blue: `#4388ff`; green: `#35d49a`; purple: `#a58bff`; orange: `#ffb65b`; red: `#ff7187`.
- Typography: system sans-serif stack; strong hierarchy; compact labels; readable body copy.
- Shape: 10–22px radii; restrained borders; gradients used for emphasis, not to encode real status.

## 3. Global shell
- Desktop: persistent left navigation, sticky top bar, global search, user/role affordance, central content.
- Mobile: compact top bar and fixed bottom navigation; module cards collapse to two columns, then one on narrow screens.
- Navigation areas: Overview, Projects & Portfolio, 14 Modules, Agents & Orchestration, Decisions & Approvals, Knowledge, Shared Architecture.
- Global search filters the module catalog in the prototype.

## 4. Module workspace template
Each module workspace uses:
1. Module identity (number, canonical name, responsibility).
2. Workspace title and context.
3. Module-specific work areas.
4. Shared access patterns for documents, agents, notifications, permissions, and audit where applicable.
5. Explicit status and evidence indicators in future functional implementation.

The internal information architecture must be specialized; not every module receives identical tabs or duplicated features.

## 5. Accessibility and responsive baseline
- Semantic buttons and headings, visible text labels, keyboard-focusable controls.
- Responsive breakpoints at 1100px, 760px, and 390px.
- Contrast and touch targets require a dedicated accessibility audit before acceptance.

## 6. Prototype data policy
All counts describing approved architecture are grounded in the approved scope. Operational KPIs, uptime, usage, completion, agent status, and integration health are not simulated as factual data. The prototype explicitly labels itself as demonstrative and disconnected.
