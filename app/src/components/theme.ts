// Colours from a classroom: see DESIGN.md. Warm colours belong to the heat
// scale only (lib/heatIndex.ts), so everything you can tap is a cool blue.
export const colors = {
  bg: '#F3F7F8',        // whitewashed wall
  card: '#FFFFFF',
  ink: '#132A33',       // blackboard slate
  muted: '#4D636D',
  line: '#D3DEE2',
  lineStrong: '#7A8F99', // borders of things you type in or tap
  track: '#E1E9EC',     // the empty part of a thermometer
  primary: '#0B5C75',   // shade: the one "act" colour
  primaryInk: '#FFFFFF',
  danger: '#B42318',
  ok: '#126B3A',
  offline: '#56656D',
};

export const space = (n: number) => n * 4;
export const radius = 12;
