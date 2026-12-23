// Hand-written subjects for Stroke Race. Each one lists the guesses that count.
import { pickRandom } from "./engine.js";

export const SUBJECTS = Object.freeze([
    { word: "cat", allowed: ["kitten", "kitty", "feline"] },
    { word: "dog", allowed: ["puppy", "pup", "hound"] },
    { word: "house", allowed: ["home", "cottage", "cabin"] },
    { word: "tree", allowed: ["oak", "pine", "palm"] },
    { word: "sun", allowed: ["sunshine", "sunrise"] },
    { word: "moon", allowed: ["crescent", "moonlight"] },
    { word: "star", allowed: ["shooting star", "twinkling star"] },
    { word: "fish", allowed: ["goldfish", "koi", "salmon"] },
    { word: "bird", allowed: ["sparrow", "robin", "songbird"] },
    { word: "boat", allowed: ["ship", "sailboat", "rowboat"] },
    { word: "car", allowed: ["automobile", "sedan", "hatchback"] },
    { word: "train", allowed: ["locomotive", "railcar"] },
    { word: "plane", allowed: ["airplane", "aeroplane", "jet"] },
    { word: "bicycle", allowed: ["bike", "cycle"] },
    { word: "umbrella", allowed: ["brolly", "parasol"] },
    { word: "snowman", allowed: ["snow man", "snowperson"] },
    { word: "mountain", allowed: ["hill", "peak", "summit"] },
    { word: "flower", allowed: ["rose", "daisy", "tulip"] },
    { word: "apple", allowed: ["red apple", "green apple"] },
    { word: "banana", allowed: ["plantain", "banana bunch"] },
    { word: "pizza", allowed: ["slice", "pizza pie"] },
    { word: "hamburger", allowed: ["burger", "cheeseburger"] },
    { word: "ice cream", allowed: ["gelato", "sundae"] },
    { word: "cake", allowed: ["birthday cake", "layer cake"] },
    { word: "key", allowed: ["door key", "house key"] },
    { word: "lock", allowed: ["padlock", "door lock"] },
    { word: "clock", allowed: ["wall clock", "alarm clock", "watch"] },
    { word: "phone", allowed: ["smartphone", "mobile", "cellphone"] },
    { word: "laptop", allowed: ["computer", "notebook computer"] },
    { word: "book", allowed: ["novel", "textbook"] },
    { word: "pencil", allowed: ["colored pencil", "mechanical pencil"] },
    { word: "scissors", allowed: ["shears", "clippers"] },
    { word: "glasses", allowed: ["eyeglasses", "spectacles", "sunglasses"] },
    { word: "hat", allowed: ["cap", "beanie", "fedora"] },
    { word: "shoe", allowed: ["boot", "sneaker", "trainer"] },
    { word: "sock", allowed: ["stocking", "tube sock"] },
    { word: "robot", allowed: ["android", "droid"] },
    { word: "castle", allowed: ["fortress", "palace"] },
    { word: "rocket", allowed: ["spaceship", "space rocket"] },
    { word: "astronaut", allowed: ["spaceman", "cosmonaut"] },
    { word: "ghost", allowed: ["phantom", "spirit", "spook"] },
    { word: "dragon", allowed: ["wyvern", "drake"] },
    { word: "butterfly", allowed: ["monarch", "moth"] },
    { word: "bee", allowed: ["bumblebee", "honeybee"] },
    { word: "spider", allowed: ["tarantula", "arachnid"] },
    { word: "elephant", allowed: ["pachyderm", "tusker"] },
    { word: "fox", allowed: ["vixen", "red fox"] },
    { word: "rabbit", allowed: ["bunny", "hare"] },
    { word: "owl", allowed: ["night owl", "hoot owl"] },
    { word: "penguin", allowed: ["emperor penguin", "little penguin"] },
    { word: "turtle", allowed: ["tortoise", "terrapin"] },
    { word: "snake", allowed: ["serpent", "python"] },
    { word: "frog", allowed: ["toad", "bullfrog"] },
    { word: "whale", allowed: ["blue whale", "humpback whale"] },
    { word: "dolphin", allowed: ["porpoise", "bottlenose"] },
    { word: "octopus", allowed: ["inkfish", "devilfish"] },
    { word: "crown", allowed: ["tiara", "diadem"] },
    { word: "treasure chest", allowed: ["chest", "treasure box"] },
    { word: "lighthouse", allowed: ["beacon", "light tower"] },
    { word: "kite", allowed: ["paper kite", "box kite"] },
]);

/** Pick a random subject. */
export function randomSubject(rand = Math.random) {
    return pickRandom(SUBJECTS, rand) ?? SUBJECTS[0];
}

/** A typed subject counts only as itself. Returns null for a blank input. */
export function customSubject(text) {
    const word = String(text ?? "").replace(/\s+/g, " ").trim().slice(0, 40).trim();
    return word ? { word, allowed: [] } : null;
}
