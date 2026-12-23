'use strict';
// ============================================================
// BAXHAND - who plays, what can happen to the ball, what the crowd has to say.
// Numbers and words only. The looks are in 06-models.js, the effects of a special in
// Game.special (03-match.js).
// ============================================================
// speed m/s, power 0..1 (share of the top ball speed), reach m, high m (highest ball), charge seconds
// to full power, control 0..1 (how wide and how safely it aims)
const MUTANTS = {
  gertie: { name: 'Big Gertie', racket: 'Stop sign', line: 'Hits like a truck. Turns like one, too.', color: '#ff6fae',
    speed: 5.2, power: 1, reach: 1.8, high: 2.7, charge: 1, control: 0.62,
    specials: ['flop', 'dump'] },
  hank: { name: 'Handsome Hank', racket: 'Banjo', line: 'Three arms, one mirror, no modesty.', color: '#8fd14f',
    speed: 6, power: 0.86, reach: 2.25, high: 2.9, charge: 0.9, control: 0.78,
    specials: ['arms', 'freeze'] },
  twins: { name: 'Lefty & Wright', racket: 'Frying pans', line: 'Two heads. Not one opinion in common.', color: '#ff9a3d',
    speed: 5.9, power: 0.86, reach: 1.75, high: 2.6, charge: 0.8, control: 0.95,
    specials: ['twice', 'any'] },
  spitney: { name: 'Spitney', racket: 'Fly swatter', line: 'Fast, small and always a little damp.', color: '#2fd0c0',
    speed: 6.4, power: 0.7, reach: 1.7, high: 2.5, charge: 0.76, control: 0.84,
    specials: ['loogie', 'ice'] }
};
// what fury is good for. Everybody has two, one of their own and a dirty trick, and they take turns
const SPECIALS = {
  flop: { name: 'Belly flop', text: 'She hits, she jumps, the desert shakes: whoever is over there falls over.' },
  arms: { name: 'Long arms', text: 'For eight seconds his arms reach half across the court, and every perfect hit is a turbo ball.' },
  twice: { name: 'Two of a kind', text: 'Both want to hit it, so both do: one ball becomes two.' },
  loogie: { name: 'Loogie', text: 'A puddle lands right where the other one is about to run.' },
  freeze: { name: 'Cold shoulder', text: 'The other one freezes solid, and so does the crowd. Hammer the button to thaw.' },
  dump: { name: 'Leftovers', text: 'A bin of kitchen waste comes down on the other one, who is slow and sticky until it is shaken off.' },
  ice: { name: 'Spit and polish', text: 'The other half turns to ice: slow to get going, slower to stop.' },
  any: { name: 'No, my turn!', text: 'They cannot agree, so nobody knows: ice, frost or garbage.' }
};
const TRICKS = ['freeze', 'dump', 'ice'];
const ORDER = ['gertie', 'hank', 'twins', 'spitney'];

// what a crate over the wire can turn the ball into. weight: how often
const KINDS = {
  normal: { name: '' },
  turbo: { name: 'Turbo', weight: 3 },          // faster; without a charged racket it throws you back
  bomb: { name: 'Bomb', weight: 2, fuse: 4.6 }, // blows up on whoever's side it is when the fuse is through
  double: { name: 'Double', weight: 3 },        // a second ball, and every ball counts
  drunk: { name: 'Moonshine', weight: 2 }       // cannot fly straight
};

// what the opponents in the cup can do: seconds to react, metres and seconds of error, share of good decisions
const LEVELS = [
  { name: 'rusty', react: 0.34, off: 0.55, late: 0.5, wits: 0.35, legs: 0.76, hold: 0.55 },
  { name: 'mean', react: 0.24, off: 0.37, late: 0.38, wits: 0.6, legs: 0.84, hold: 0.74 },
  { name: 'nuclear', react: 0.16, off: 0.21, late: 0.23, wits: 0.82, legs: 0.91, hold: 0.92 }
];

// the crowd. Short enough for a bubble, rude but never cruel, nothing about real people
const HECKLES = {
  idle: ['MY GRANDMA SERVES FASTER. AND SHE IS A PUDDLE.', 'TODAY, PLEASE!', 'GOT A LIGHT?', 'I PAID TWO TURNIPS FOR THIS.', 'DOWN IN FRONT!', 'IS THAT A RACKET OR A CRY FOR HELP?', 'WHO SAT ON MY SANDWICH?', 'HIT IT! IT IS THE ROUND ONE!', 'I HAVE SEEN CACTUSES MOVE MORE.', 'COUGH. COUGH. GOOD STUFF.'],
  long: ['JUST MARRY ALREADY!', 'SOMEBODY MISS! MY BLADDER!', 'I AGED A YEAR.', 'IS THIS STILL THE SAME BALL?'],
  net: ['THE WIRE WINS AGAIN!', 'OVER! OVER THE WIRE!', 'NICE KNITTING!', 'ANOTHER ONE FOR THE FENCE.'],
  out: ['THAT ONE IS IN ANOTHER COUNTRY.', 'THE COURT IS THE FLAT PART!', 'SEND A POSTCARD!', 'MY CAR! ...OH WAIT, NO CAR.'],
  miss: ['SWING AND A BREEZE!', 'IT WENT THAT WAY!', 'WAVE GOODBYE!', 'WAS THAT ON PURPOSE?'],
  ace: ['WHAT BALL?', 'DID NOT EVEN BLINK. NO EYELIDS.', 'REFUND!'],
  boom: ['AGAIN! AGAIN!', 'MEDIUM RARE, PLEASE!', 'THAT IS WHY WE COME!', 'SMELLS LIKE LUNCH.'],
  slip: ['TEN POINTS FOR THE LANDING!', 'GRACEFUL!', 'FLOOR: 1. YOU: 0.', 'I FELT THAT IN MY THIRD KNEE.'],
  win: ['I NEVER DOUBTED YOU! MUCH!', 'FREE BEANS FOR EVERYONE!', 'SPEECH! NO, WAIT. NO SPEECH.'],
  cold: ['MY SOUP!', 'WHO LEFT THE DESERT OPEN?', 'I CANNOT FEEL MY TAIL. I HAVE A TAIL?', 'MY CIGARETTE WENT OUT!'],
  dump: ['HEY, THAT WAS MY LUNCH!', 'SMELLS BETTER THAN BEFORE.', 'ANYONE EATING THAT?', 'FINALLY, SALAD.'],
  ice: ['TEN POINTS FOR THE PIROUETTE!', 'BAMBI!', 'IN THIS HEAT?', 'I WANT SKATES!'],
  hit: ['OW! MY GOOD EYE!', 'I AM KEEPING IT!', 'MY CIGARETTE!']
};
// what a player calls out over a point: won, lost
const TAUNTS = {
  gertie: [['MOVE, SHRIMP!', 'WHO WANTS SECONDS?', 'TIMBER!'], ['I WAS HUNGRY.', 'THE SUN! IN MY CURLERS!']],
  hank: [['STILL GORGEOUS.', 'NOT THE HAIR!', 'DID YOU SEE ME?'], ['MY MIRROR SAW IT. OUT!', 'I LOOKED GOOD, THOUGH.']],
  twins: [['MINE! - NO, MINE!', 'WE DID IT! - I DID IT!'], ['YOUR FAULT! - YOURS!', 'I SAID LEFT! - I AM LEFT!']],
  spitney: [['OOPS, SPLAT!', 'PTOOEY!', 'TOO SLOW, JOE!'], ['BLURP.', 'I SWALLOWED A FLY.']]
};
const SCORE_WORDS = ['0', '15', '30', '40'];
