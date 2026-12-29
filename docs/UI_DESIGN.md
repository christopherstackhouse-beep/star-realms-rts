# UI and controls
Cinematic battlefield with familiar Star Realms faction colors and compact cards. Permanent five-slot Trade Row plus Explorer and Command Relay; original artwork via private local asset override, placeholder fallback. Hover/tap expands cost, stats, ability and deployment details. Top HUD Trade, Authority, capacity (active and contracted when relevant), match timer; minimap bottom left; contextual fleet commands; collapsible repair/ready reserve queue; reconstruction notifications and placement preview. Objective icons show ownership, benefit and capture progress. Clear errors for insufficient Trade/capacity or invalid placement.

Camera: pan, zoom, rotate and tilt; gameplay remains planar. Strategic icons at distance, models at command and cinematic zoom. Cinematic HUD toggle with obvious exit. Desktop box selection, right-click orders, shift waypoints, numbered groups. Named persistent fleets retain rally point, stance, formation and orders; recovered ships automatically reintegrate. Mobile landscape-first touch selection, pinch zoom, gesture-safe camera controls and collapsible panels; no desktop-only hover requirement. Do not let browser back gestures or scroll steal game controls. AI mode pause, 0.5x, 1x, 2x; multiplayer fixed 1x.

Audio: music, effects and command advisor volume independently adjustable. Advisor critical homeworld attack and capacity loss immediately, tactical alerts throttled, trade attacks grouped, routine recovery visual by default. Audio unlock on user gesture; captions for essential notifications. No protected voice/audio assets without permission.

## Milestone 01 floating HUD

The battlefield fills the viewport above the Trade Row. The Trade Row is the sole dedicated strip, with five shared marketplace placeholders followed by Explorer and Command Relay. Keep the slots available for future compact cards and private artwork overrides. Purchases remain inactive in Milestone 01.

Float Trade, Authority, active and contracted capacity, and match time along the top. Float the navigable minimap at the lower left, directly above the Trade Row. Passive labels and readouts allow pointer input through to the battlefield.

Use a vertical icon toolbar at the upper left for fleet commands and named fleets, formations, camera, and settings. The second position opens Recovery. Reserve positions for construction and strategic objectives. Desktop icons are 17 pixels in 30-pixel targets with 4-pixel gaps. Use descriptive tooltips and accessible names, and enlarge the targets on touch screens.

Start with every panel collapsed. Each panel opens directly to the right of its toolbar icon. Toggle it from the same icon or dismiss it with its close button. Opening a different tool replaces the active panel. Panel changes preserve the canvas size, camera aspect ratio, and view. The toolbar and panel can scroll in short viewports and end above the minimap. Touch selection and movement modes close the fleet panel so the next tap can reach the battlefield.

Cinematic mode hides the toolbar, panels, resources, minimap, and Trade Row. Keep the explicit exit button and Escape shortcut.

Applying a formation issues an order immediately, including when selected ships are stationary or the pattern is already highlighted. Stationary ships move into the chosen pattern immediately. During travel the pattern sets arrival slots around the current destination. New destinations replace existing movement and reformation orders. The battlefield handles wheel input and browser-reported trackpad pinch as camera input while the pointer is over it. Ordinary scrolling within HUD panels continues to scroll those panels.

## Milestone 03 combat HUD

The floating fleet panel includes tactical orders, stance, targeting priority, selected hull and combat status, and the disabled ship count. Location and target tools close the panel while the player chooses a point or ship on the battlefield. Escape clears the tool. Display health bars for selected friendly ships and currently visible damaged ships. Use faction-colored beams and transient impact, disablement and Last Stand effects from the simulation projection. The existing Authority readout updates during a siege, and the local match result offers a restart.

Trade Row inspection shows prototype range, firing cadence, sensor range and Last Stand where available. Keep deferred effects identified separately. The local combat sandbox keeps its scenario picker, playback controls, read-only enemy inspection and optional combat event log in floating overlays. It opens paused. Reveal Battlefield changes local observation while sensor and command rules remain active.

In Trade Route Raid and Trade Route Blockade, **Deploy raiders** unlocks after the first delivery and changes to **Withdraw raiders** while the raid is active. The fleet inspector distinguishes rerouting, return to safety, emergency evasion, trapped ships and safe suspension. The floating log records those transitions, failed routes and trade resumption, along with raider target acquisition and pursuit.

In the local sandbox, Range diagnostics starts off. It tracks the inspected ship, first selected ship or first friendly ship. Solid cyan marks maximum range and dashed amber marks preferred distance. The dotted line and label identify a visible target, distance and standard damage factor. Reveal Battlefield affects inspection only. Normal play and authoritative projections omit these diagnostics.

## M04.1 · Recovery and rally controls

The circular repair icon shows the number of repairs and reserve ships. Tap it or the active capacity value for capacity details, warnings and the live roster. Ordinary purchase countdowns remain in the deployment queue. The list orders each section by deadline and then contract ID. Time rounds up to the next second. Select a row to center on a recorded loss, or return home for a new purchase. No invisible ship is created. Escape or the close control dismisses the panel without resizing the battlefield.

Select the homeworld on the map or use **Select homeworld** in Fleet commands. Choose **Set Rally Point** and click or tap open ground. The fleet controls appear at the top of Fleet commands for a single identifiable fleet. Placement temporarily hides sandbox controls, offers a visible cancel button and accepts Escape. The mint flag follows the selected object and disappears in cinematic mode. On narrow screens close the left panel to resume using the lab. The lab remains separate from Recovery.

## M04.1.1 · Fleet command context

Open Fleet commands after picking a ship, dragging over a group, recalling a control group or selecting a named fleet through management. The top section shows one fleet-wide selector when membership is unambiguous. Partial selections retain their original command scope. Changing a flag never selects the rest of the fleet. Only an explicit named fleet selection commands that roster as a fleet. The Named fleets dropdown remains available for mixed and empty selections. Both paths read the same owner projection.

Rally at Fleet Point prompts for a missing first flag. Cancel by touch or Escape to retain the old mode. Clearing a flag later shows a temporary home fallback message beside the replacement action. The three staging trials use labeled mint and gold flags to distinguish home from forward placement. Normal matches keep the selected-object flag only.

### Reinforcement Orders

Both selection paths show the fleet’s standing order. Display this description with the selector on desktop and touch and associate it through aria-describedby.

> Determines where ships go after completing repairs. Ships already deployed retain their current orders.

The optional sandbox diagnostics show each automatic ship’s assignment separately from its current destination, travel or staging state and fallback reason. Established and manually ordered members appear separately. The normal HUD needs no extra panel.

### Wreckage inspection

Hover for a repair summary, then click or tap a damaged hull for live details. Active ships take priority in overlapping hit areas. Drag selection and command targeting ignore hulls. Escape or the close button dismisses the card. View in Recovery links back to the highlighted row. Selecting a loss in Recovery centers the camera at its current visual position and preserves zoom. Initial purchases still lead home. Removal closes inspection without moving the camera.

Progress bars appear on hover, during inspection or while Recovery is open. CAP means a capacity wait and PAD a berth wait. No enemy bar is drawn. Strategic view uses broken diamonds with dense cells sharing a symbol. Settings can hide these symbols outside focused inspection and Recovery. Command and cinematic zoom show fractured hulls. Hide HUD removes informational overlays while retaining the physical hulls. The tactical fallback uses the same artwork and interaction.

Reduced graphics defaults on for coarse pointers or reduced-motion devices and forces low detail. Low omits motion and plating, medium adds motion and plating, high adds keel and damage details. Reduce wreckage motion independently freezes cosmetic rotation and drift. Settings persist in local storage when available.

### M04.2.1 · Effects review

The pinned pause control and elapsed clock remain visible while scrolling the sandbox controls. Speed includes 0.25× and 0.5×. Paused single and five-tick steps, named loss buttons and Reset scenario support repeated comparisons. Expand Effects diagnostics for paint FPS, camera, effective quality, current counts against caps and simplified cues. A simplified sequence can also count toward the sequence cap. These diagnostics use the existing floating panel.

Strategic distance uses compact cues. Command view scales down fragment and spark density, close and cinematic views allow full detail. Hide HUD removes game controls for capture. Escape restores them. Wreckage detail controls effects too. Reduced graphics selects Low, tactical fallback caps High at Medium. Reduce wreckage motion replaces traveling effects with gentle local fades and suppresses animated arcs. No camera shake. Debris and retrieval echoes have no pointer or touch targets.

### M04.2.2a · Shipyard

Inspect, Compare and Stress share an orbitable viewport. The faction register and inspection drawer collapse independently on desktop. Narrow screens start with both closed. Reset View restores framing. Reset Components restores visibility and selection. Reset model also clears preview damage, firing and pause. Present and Escape toggle clean capture. Unapproved designs are unavailable. Preview controls issue no game commands. See [the interaction checklist](SHIP_ASSET_PIPELINE.md#playtest-routes).
