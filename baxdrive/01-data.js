'use strict';
// ============================================================
// BAXDrive - who drives what, what lies about, what everybody shouts.
// Numbers and words only. The shapes of the cars are in 06-cars.js, the mutants themselves
// come from BAXHAND (baxhand/07-models.js).
// ============================================================
// speed m/s, accel m/s2, turn rad/s, grip (how fast the way follows the nose), mass (who shoves whom)
const DRIVERS = {
  gertie: { name: 'Big Gertie', car: '99', ride: 'The Dumpling', line: 'Slow to start. Impossible to stop.', color: '#ff6fae', speed: 41.6, accel: 15.5, turn: 1.5, grip: 7.2, mass: 1.7 },
  hank: { name: 'Handsome Hank', car: '7', ride: 'The Mirror', line: 'Bought it for the wing. Checks his hair in it.', color: '#ffc21a', speed: 41, accel: 18.5, turn: 1.56, grip: 7.6, mass: 1.1 },
  twins: { name: 'Lefty & Wright', car: '11', ride: 'The Argument', line: 'Two drivers, one wheel, no agreement.', color: '#ff8a2e', speed: 40.2, accel: 19, turn: 1.74, grip: 9.4, mass: 1.25 },
  spitney: { name: 'Spitney', car: '18', ride: 'The Puddle', line: 'Small, fast, and the seat is wet.', color: '#2f55ff', speed: 39.8, accel: 23, turn: 1.7, grip: 8.4, mass: 0.8 }
};
const FIELD = ['gertie', 'hank', 'twins', 'spitney'];

// what is in the crates. odds: how often on place 1, 2, 3, 4
const ITEMS = {
  shine: { name: 'Moonshine', text: 'Into the tank with it. Fast, but hardly straight.', odds: [1, 3, 4, 6] },
  slop: { name: 'Leftovers', text: 'Out of the back with it. Whoever follows, slides.', odds: [6, 3, 2, 1] },
  ball: { name: 'Baxball', text: 'A turbo ball that knows the road. Finds whoever is in front.', odds: [0, 3, 4, 3] },
  bomb: { name: 'Hot potato', text: 'Lands on the car ahead. Whoever has it is faster. Touch somebody and it is theirs.', odds: [0, 2, 3, 4] }
};

// how the other three drive: share of the top speed, metres they miss their line by, seconds they miss the
// button by, share of good decisions, how much they wait for or chase the player
const LEVELS = [
  { name: 'rusty', pace: 0.9, off: 1.5, late: 0.34, wits: 0.4, elastic: 0.05 },
  { name: 'mean', pace: 0.965, off: 0.9, late: 0.18, wits: 0.7, elastic: 0.04 },
  { name: 'nuclear', pace: 1.01, off: 0.45, late: 0.08, wits: 0.95, elastic: 0.03 }
];

// the button: hold it to slide and build pressure, let go to fire. Seconds
const FIRE = { some: 0.42, ready: 0.86, late: 1.2, burst: 1.6 };
// sliding: how much of the car's turn the slide itself takes, what the wheel adds or takes back, how fast the
// way follows the nose, and how long the wheel is held the other way until the slide changes sides
// the hot potato: seconds until it goes off, how much faster it makes whoever has it, how far apart two middles may be
// for it to go over (along the car and across: bumper to bumper counts), what the next one has left at least, and how
// long it does not go straight back
const TATER = { fuse: 7, push: 1.22, along: 5.2, across: 3.1, rest: 3.2, back: 1.6 };
const SLIDE = { base: 0.5, add: 0.75, back: 1.05, grip: 3.4, flip: 0.16 };

const SHOUTS = {
  pass: {
    gertie: ['MOVE IT, SHRIMP!', 'COMING THROUGH! ALL OF ME!', 'BEEP BEEP, BREAKFAST!', 'WIDE LOAD!'],
    hank: ['DO NOT SCRATCH THE PAINT!', 'LOOK, DO NOT TOUCH!', 'EAT MY HAIRSPRAY!', 'SMILE! NOW CRY!'],
    twins: ['LEFT! - RIGHT! - HA!', 'WE ARE AHEAD! - I AM AHEAD!', 'BYE! - AND BYE!', 'THAT WAS ME! - THAT WAS ME!'],
    spitney: ['TOO SLOW, JOE!', 'SPLISH SPLASH!', 'NYEH NYEH NYEH!', 'EAT MY DRIPS!']
  },
  hurt: {
    gertie: ['MY TUTU!', 'WHO THREW THAT?', 'I WAS SITTING ON THAT!', 'THAT IS COMING OFF YOUR DINNER!'],
    hank: ['NOT THE FACE!', 'MY GOOD SIDE!', 'I JUST WAXED IT!', 'THE HAIR! CHECK THE HAIR!'],
    twins: ['YOUR FAULT! - YOURS!', 'I SAID BRAKE! - I SAID CAKE!', 'WHO IS DRIVING? - NOBODY!', 'I AM GETTING OUT! - ME FIRST!'],
    spitney: ['BLURP!', 'I SWALLOWED A FLY!', 'WHEEEE! OW!', 'AW, PUDDLES!']
  },
  stands: ['LEFT! YOUR OTHER LEFT!', 'MY GRANDMA CORNERS FASTER. SHE IS A PUDDLE.', 'THE ROAD IS THE FLAT PART!', 'SMELLS LIKE VICTORY. NO, RUBBER.', 'I BET MY TOOTH ON YOU!', 'SOMEBODY CRASH ALREADY!', 'IS THAT SMOKE OR LUNCH?', 'HONK IF YOU HAVE A LICENCE!']
};
const PLACE = ['1st', '2nd', '3rd', '4th'];
