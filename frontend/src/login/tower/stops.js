// The places people can visit. `from` is where the camera stands, `at` is what it looks at (metres).
export const STOPS = [
  { id: 'arrive', name: 'Arrive', text: 'Trade Ethiopia Tower, the planned head office: 30 floors, 103 metres tall.', from: [-14, 7, 94], at: [-3, 18, 0] },
  { id: 'lobby', name: 'Lobby', text: 'Walk in. Drag to look around the reception.', from: [16, 3.3, 11.4], at: [16, 3.9, -8], inside: true },
  { id: 'screen', name: 'Big screen', text: 'The corner screen above the shops and the expo hall.', from: [-58, 13, 66], at: [-26, 15, 10] },
  { id: 'garden', name: 'Roof garden', text: 'Solar panels, a pool and palms on the podium roof.', from: [-62, 50, 46], at: [-20, 25, 0] },
  { id: 'helipad', name: 'Helipad', text: 'The top of the tower, with Addis Ababa all around.', from: [-24, 128, 40], at: [17, 104, 0] },
  { id: 'world', name: 'World', text: 'Trade routes leave Addis Ababa for the rest of the world.', from: [60, 34, 215], at: [40, 165, -150] },
];
export const LOGIN_VIEW = { from: [-84, 15, 172], at: [2, 54, 0] };
