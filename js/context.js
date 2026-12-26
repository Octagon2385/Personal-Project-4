// What every screen shares. The app fills this in when it starts.
export const app = {
  world: null,    // the drawn table
  bill: null,     // the bill being split
  photo: null,    // its receipt photo, as a canvas, when there is one
  chosen: null,   // whose glass is being filled: a person's id, or 'all'
  guest: false,   // true when the bill came from someone else's link
  go: null,       // go(step, options) moves to another screen
  save: () => {},
};
