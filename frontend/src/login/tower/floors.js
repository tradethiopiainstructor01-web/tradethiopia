// The departments people can visit in the tower. `level` is the floor in the 3D model, counted
// from the first office floor; `no` is the number on the lift. Public places are low and the
// quiet ones high, as in the architects' plan; the floor of each office is our own choice.
const FLOOR = 3.2; const BASE = 9;
const list = [
  ['lounge', 'Sky Lounge', 28, 'Meetings with guests and partners, above the city.'],
  ['management', 'Management', 26, 'Sets the goals and the direction of the whole company.'],
  ['finance', 'Finance', 24, 'Looks after payments, budgets and reports.'],
  ['hr', 'HR', 22, 'Finds, welcomes and supports the people who work here.'],
  ['it', 'IT', 20, 'Builds and protects the systems everyone uses, and helps when something breaks.'],
  ['sales', 'Sales', 18, 'Meets customers and turns their needs into agreements.'],
  ['customer-success', 'Customer Success', 16, 'Follows up with every customer and welcomes visitors at reception.'],
  ['marketing', 'Marketing', 14, 'Plans campaigns and events that bring people to us.'],
  ['social-media', 'Social Media', 13, 'Tells our story online every day.'],
  ['ecommerce', 'Ecommerce', 11, 'Helps businesses sell their products online.'],
  ['tradex-tv', 'Tradex TV', 9, 'Films and broadcasts programmes about trade and business.'],
  ['enisra', 'Enisra', 7, 'Matches people with jobs, and businesses with new customers.'],
  ['tessbin', 'Tessbin', 5, 'Our training college: courses that prepare people for work and trade.'],
  ['coffee', 'Coffee Centre', 3, 'Ethiopian coffee to taste, learn about and trade.'],
  ['expo', 'Expo Hall', 2, 'Ethiopian products on show for buyers from all over the world.'],
];
export const FLOORS = list.map(([id, name, level, text]) => {
  const y = BASE + level * FLOOR;
  return { id, name, level, no: level + 2, text, room: true, inside: true, from: [21.6, y + 1.8, 2.5], at: [12.2, y + 0.92, -6.6] };
});
/** The department on, or right beside, a floor of the model. */
export const floorAt = (height) => {
  const level = (height - BASE) / FLOOR - 0.5; let best = null;
  FLOORS.forEach((f) => { const d = Math.abs(f.level - level); if (d < 1.01 && (!best || d < Math.abs(best.level - level))) best = f; });
  return best;
};
