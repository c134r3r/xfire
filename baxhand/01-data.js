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
  idle: [
    'MY GRANDMA SERVES FASTER. AND SHE IS A PUDDLE.', 'TODAY, PLEASE!', 'GOT A LIGHT?', 'I PAID TWO TURNIPS FOR THIS.', 'DOWN IN FRONT!',
    'IS THAT A RACKET OR A CRY FOR HELP?', 'WHO SAT ON MY SANDWICH?', 'HIT IT! IT IS THE ROUND ONE!', 'I HAVE SEEN CACTUSES MOVE MORE.', 'COUGH. COUGH. GOOD STUFF.',
    'WAKE ME WHEN IT BOUNCES.', 'MY BEARD GREW. SO DID HERS.', 'IS IT A STATUE CONTEST NOW?', 'SERVE IT OR EAT IT!', 'THE VULTURE IS GETTING BORED.',
    'I LEFT THE STOVE ON. LAST YEAR.', 'ANYBODY SELLING RAT ON A STICK?', 'SIT DOWN, HORN HEAD!', 'MY SEAT IS A CACTUS.', 'WHO INVITED THE SMELL?',
    'BOUNCE IT ONCE MORE. I DARE YOU.', 'THE SUN IS OLDER BUT NOT BY MUCH.', 'I COULD BE DIGGING RIGHT NOW.', 'CHOP CHOP! I HAVE ONE LUNG LEFT.', 'IS THERE A SECOND ACT?'],
  long: [
    'JUST MARRY ALREADY!', 'SOMEBODY MISS! MY BLADDER!', 'I AGED A YEAR.', 'IS THIS STILL THE SAME BALL?', 'MY NECK IS FALLING OFF. AGAIN.',
    'THIS RALLY HAS GRANDCHILDREN.', 'ONE OF YOU BLINK!', 'I FORGOT WHO IS WINNING.', 'CALL IT A DRAW AND GO EAT!', 'MY CIGAR IS A STUB NOW.'],
  net: [
    'THE WIRE WINS AGAIN!', 'OVER! OVER THE WIRE!', 'NICE KNITTING!', 'ANOTHER ONE FOR THE FENCE.', 'THE FENCE IS UNDEFEATED.',
    'HIGHER, YOU TURNIP!', 'NOW IT HAS A TETANUS.', 'THE WIRE SAYS THANK YOU.', 'SO CLOSE! NO. NOT REALLY.', 'FETCH IT YOURSELF!'],
  out: [
    'THAT ONE IS IN ANOTHER COUNTRY.', 'THE COURT IS THE FLAT PART!', 'SEND A POSTCARD!', 'MY CAR! ...OH WAIT, NO CAR.', 'AIMING IS FREE, YOU KNOW.',
    'THE LINE IS THE WHITE THING!', 'WRONG DESERT!', 'IT IS LOOKING FOR A BETTER GAME.', 'HIT THE COURT! IT IS HUGE!', 'THERE GOES MY ROOF.'],
  miss: [
    'SWING AND A BREEZE!', 'IT WENT THAT WAY!', 'WAVE GOODBYE!', 'WAS THAT ON PURPOSE?', 'THANKS FOR THE FAN!',
    'THE BALL SAYS HELLO.', 'CLOSE YOUR MOUTH AND OPEN YOUR EYES!', 'TRY THE NEXT ONE. OR NOT.', 'YOU MISSED A SPOT. THE BALL.', 'EVEN MY WOODEN LEG GETS THOSE.'],
  ace: [
    'WHAT BALL?', 'DID NOT EVEN BLINK. NO EYELIDS.', 'REFUND!', 'WAS THERE A SERVE? I SNEEZED.', 'STILL STANDING THERE? ADORABLE.',
    'IT WENT PAST LIKE PAYDAY.', 'DID ANYBODY SEE THAT?', 'WAKE UP! IT IS OVER!', 'FASTER THAN MY EX.', 'YOU CAN MOVE NOW.'],
  boom: [
    'AGAIN! AGAIN!', 'MEDIUM RARE, PLEASE!', 'THAT IS WHY WE COME!', 'SMELLS LIKE LUNCH.', 'ONE MORE, WITH GRAVY!',
    'MY EYEBROWS! MY ONLY ONE!', 'BEST DAY OF MY HALF LIFE.', 'SWEEP THAT UP LATER.', 'NOW THAT IS TENNIS!', 'I FELT THAT IN MY FILLINGS.'],
  slip: [
    'TEN POINTS FOR THE LANDING!', 'GRACEFUL!', 'FLOOR: 1. YOU: 0.', 'I FELT THAT IN MY THIRD KNEE.', 'WET FLOOR! OH. TOO LATE.',
    'THE GROUND MISSED YOU!', 'DO IT AGAIN, I WAS LOOKING AWAY.', 'NICE BOTTOM WORK!', 'WALKING IS HARD, HUH?', 'SOMEBODY LICKED THAT SPOT.'],
  win: [
    'I NEVER DOUBTED YOU! MUCH!', 'FREE BEANS FOR EVERYONE!', 'SPEECH! NO, WAIT. NO SPEECH.', 'I BET THE OTHER ONE. NOBODY SAW.', 'CARRY THEM HOME! NOT ME. SOMEBODY.',
    'NOW TAKE A BATH, CHAMP!', 'MY TURNIPS! I AM RICH!', 'ENCORE! OR LUNCH!', 'BOO! ...SORRY. HABIT.', 'BEST ONE SINCE THE LAST ONE!'],
  cold: [
    'MY SOUP!', 'WHO LEFT THE DESERT OPEN?', 'I CANNOT FEEL MY TAIL. I HAVE A TAIL?', 'MY CIGARETTE WENT OUT!', 'MY NOSE FELL OFF. THE GOOD ONE.',
    'I WAS SWEATING A SECOND AGO!', 'SHUT THE FRIDGE!', 'MY BEER IS FINALLY COLD!', 'I AM STUCK TO THE BENCH.', 'WHOSE IDEA WAS WINTER?'],
  dump: [
    'HEY, THAT WAS MY LUNCH!', 'SMELLS BETTER THAN BEFORE.', 'ANYONE EATING THAT?', 'FINALLY, SALAD.', 'THAT IS A GOOD LOOK ON YOU.',
    'DIBS ON THE FISH!', 'RECYCLING!', 'TAKE OUT THE TRASH! OH. DONE.', 'I THREW THAT OUT ON PURPOSE.', 'WAFT IT OVER HERE!'],
  ice: [
    'TEN POINTS FOR THE PIROUETTE!', 'BAMBI!', 'IN THIS HEAT?', 'I WANT SKATES!', 'DANCE, MEATBALL, DANCE!',
    'SOMEBODY SALT THAT!', 'WHEEEE! NOT YOU. ME.', 'PUT IT IN MY DRINK!', 'LEGS GO THE OTHER WAY!', 'THAT FLOOR HATES YOU.'],
  hit: [
    'OW! MY GOOD EYE!', 'I AM KEEPING IT!', 'MY CIGARETTE!', 'RIGHT IN THE SNACKS!', 'I CAUGHT IT! WITH MY FACE!',
    'AIM AT THE OTHER UGLY ONE!', 'MY TOOTH! MY LAST TOOTH!', 'THAT IS A NEW DENT.', 'I AM SUING. SOMEBODY. SOMEHOW.', 'DO IT AGAIN. LEFT CHEEK.'],
  perfect: [
    'OOOOH!', 'SHOW-OFF!', 'MARRY ME!', 'DID YOU SEE THAT? I DID!', 'CLEAN AS A LICKED PLATE!',
    'WHERE DID THAT COME FROM?', 'DO THAT AGAIN, I DARE YOU!', 'SOMEBODY HAS BEEN PRACTISING.', 'MY GOOSEBUMPS HAVE GOOSEBUMPS.', 'THAT ONE HAD SAUCE ON IT!'],
  matchpoint: [
    'THIS IS IT!', 'ONE MORE AND WE CAN EAT!', 'NO PRESSURE. LOTS OF PRESSURE.', 'I CANNOT LOOK. I HAVE THREE EYES.', 'MY HOUSE IS ON THIS ONE!',
    'HOLD ON TO YOUR TEETH!', 'MATCH BALL! SHUT UP, EVERYBODY!', 'CHOKE! CHOKE! CHOKE!', 'FINISH IT! MY BUS LEAVES!', 'DO NOT DROP IT NOW, SUGAR!']
};
// what a player calls out over a point: won, lost
const TAUNTS = {
  gertie: [
    ['MOVE, SHRIMP!', 'WHO WANTS SECONDS?', 'TIMBER!', 'FLAT AS A PANCAKE. MMM, PANCAKE.', 'MAMA BRINGS THE HAMMER!', 'STOP MEANS STOP, SWEETIE.'],
    ['I WAS HUNGRY.', 'THE SUN! IN MY CURLERS!', 'MY TUTU RODE UP.', 'I BLINKED. ONCE A DAY I BLINK.', 'WHO GREASED THE SAND?', 'I AM NOT SLOW. I AM THOROUGH.']],
  hank: [
    ['STILL GORGEOUS.', 'NOT THE HAIR!', 'DID YOU SEE ME?', 'THREE ARMS, ZERO MISTAKES.', 'PLEASE, NO PHOTOS. FINE, ONE.', 'I WOULD DATE THAT SHOT.'],
    ['MY MIRROR SAW IT. OUT!', 'I LOOKED GOOD, THOUGH.', 'THE LIGHT WAS UNFLATTERING.', 'I WAS POSING. ASK FIRST.', 'MY THIRD ARM SLEPT IN.', 'UGLY BALL. NOT MY TYPE.']],
  twins: [
    ['MINE! - NO, MINE!', 'WE DID IT! - I DID IT!', 'GOOD ONE, ME! - AND ME!', 'PANCAKES! - WAFFLES!', 'TOLD YOU! - I TOLD YOU!', 'HIGH FIVE! - WITH WHAT?'],
    ['YOUR FAULT! - YOURS!', 'I SAID LEFT! - I AM LEFT!', 'YOU LOOKED! - YOU BREATHED!', 'SWAP PANS! - NEVER!', 'I WAS ASLEEP. - I NOTICED.', 'MOVE YOUR HEAD! - WHICH?']],
  spitney: [
    ['OOPS, SPLAT!', 'PTOOEY!', 'TOO SLOW, JOE!', 'SWATTED!', 'I LICKED THAT ONE FOR LUCK.', 'NYEH NYEH NYEH!'],
    ['BLURP.', 'I SWALLOWED A FLY.', 'MY FLIPPERS STUCK.', 'NO FAIR, I WAS DRIPPING.', 'AW, PUDDLES.', 'I WAS THINKING ABOUT SOUP.']]
};
const SCORE_WORDS = ['0', '15', '30', '40'];
