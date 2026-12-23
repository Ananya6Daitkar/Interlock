# Two Futures: frontend design direction

## Research-informed principles
- Apple's accessibility and motion guidance emphasizes reducing cognitive load, meaningful state transitions and reduced-motion preferences: https://developer.apple.com/design/human-interface-guidelines/accessibility
- NASA Human Integration Design Handbook discusses operator situation awareness and the importance of human interfaces even in automated systems: https://www.nasa.gov/wp-content/uploads/2023/03/human-integration-design-handbook-revision-1.pdf
- Three.js rendering-on-demand and responsive-design guidance highlight the power and GPU costs of continuous, high-resolution rendering: https://threejs.org/manual/pages/rendering-on-demand.html and https://threejs.org/manual/pages/responsive.html

Original design; not a recreation of an existing interface. Five concepts assessed qualitatively for originality, narrative, clarity, memorability, interaction, feasibility, performance, accessibility and fit to real product:
| Direction | Strength | Risk | Decision |
|---|---|---|---|
| Autonomous City | Memorable spatial storytelling, clear physical resource metaphor | Heavy 3D, fake geography unrelated to model, mobile complexity | Borrow spatial resource nodes only |
| Mission Control | Great live status and inspection; strong technical fit | Dense dashboard can confuse new judges | Use as operator interaction layer |
| Two Parallel Universes | Most immediate comparison; identical starting state and exact outcomes | Need guarantee actual paired execution and distinguish replay from livestream | Primary direction |
| Domino Effect | Shows causal failure; visually memorable | Cascades beyond modeled effects would misrepresent capability | Highlight only actual violated invariants |
| Agent Nervous System | Clear communication/coordination metaphor | Excess animation and network diagrams obscure resource limits | Borrow purposeful signal paths |

Two Futures uses the same scenario on two isolated server runs, shows actual gateway events and state changes, lets judges inspect agents and add a competing agent; failure and safety are semantically encoded, not aesthetic decoration. Guided walkthrough and Conflict Lab remain accessible. No GPU-heavy continuous render loop. Small HTML/CSS/ES modules, responsive layout, keyboard controls, reduced-motion behavior.

## Internal rubric (100 points, assess against evidence — no automatic perfect score)
- Concept and immediate comprehension (20)
- Accurate paired execution and visual storytelling (20)
- Actionable interaction and evidence (20)
- Visual cohesion/typography/layout (15)
- Responsive and accessible design (15)
- Performance, loading/error states and functional reliability (10)

Actual scoring requires completed cross-device and human usability testing. Do not report a fabricated score.
