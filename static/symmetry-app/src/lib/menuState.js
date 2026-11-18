// Pure state helper for the compact-width navigation menu (R-GP-24.3 to 24.5).
// Keeping it free of React makes it easy to test.

// Events that can change the menu.
export const MENU_EVENTS = Object.freeze({
  toggle: 'toggle',
  escape: 'escape',
  select: 'select',
  routeChange: 'route-change',
});

// Returns the next open/closed value. Any non-boolean `open` counts as closed.
// `toggle` flips the value; escape, select and route-change close the menu;
// an unknown event leaves the value unchanged.
export function nextMenuState(open, event) {
  const current = open === true;
  switch (event) {
    case MENU_EVENTS.toggle:
      return !current;
    case MENU_EVENTS.escape:
    case MENU_EVENTS.select:
    case MENU_EVENTS.routeChange:
      return false;
    default:
      return current;
  }
}
