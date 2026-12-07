# Other UI issues

## 7 December 2026 · Draft receipt button spacing

**Fixed in the M11 worktree.** In the owner's screenshot of the draft Receipt screen, **Cancel draft** sits directly below **Post receipt** with no visible vertical gap. Cancellation now has a separate row with 16 pixels of space above it. Browser checks measured separation at 1280 and 320 pixels and exercised Keep draft. See the [receipt walkthrough](../screenshots/README.md#07-save-the-receipt-draft).

## 7 December 2026 · Replenishment usability review

**Implemented in the M11 worktree.** The original observations and suggestions follow. Reviewed the owner's desktop screenshots and current Planning and SKU picker implementation. These observations do not change the approved calculations or permissions.

- **Disabled policies.** “Required — each” reads like a missing quantity. Show “Planning disabled” or omit the requirement and unit when no calculation applies. Keep a calculated zero visible for enabled policies.
- **Selected SKU.** Identical codes and names appear twice, as in “CHAIR · CHAIR”. Show the value once when both match. Keep both when distinct. Make the active selection obvious when the search input clears and retain an accessible way to clear it.
- **Expandable Planning rows.** The collapsed cards give little indication that selecting the heading reveals supply, demand and worksheet actions. Consider a visible disclosure indicator that changes when expanded. Preserve keyboard operation.
- **Overview counts.** One SKU across two warehouses can show a count of two. Make the counting unit visible beside the totals so a buyer can distinguish warehouse counts from quantities to purchase.

The updated UI omits the requirement for disabled policies, highlights the applied selection, collapses matching names, shows rotating disclosure arrows and labels overview counts by SKU and warehouse pair. Browser checks covered keyboard expansion, disabled and zero quantities, matching names, permissions and narrow layouts. See the [updated walkthrough](../screenshots/README.md#m11-replenishment). See the [M11 verification record](m11-replenishment-and-procurement-planning.md#verification-and-release-record) for review status.

The earlier milestone wording and missing outstanding delivery display have already been addressed.
