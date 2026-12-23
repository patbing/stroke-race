// Hand-written subjects for Stroke Race. Each one lists the guesses that count.
import { pickRandom } from "./engine.js";

export const SUBJECTS = Object.freeze([
    // Confusable single shapes
    { word: "camel", allowed: ["dromedary", "bactrian camel", "camel with hump"] },
    { word: "flamingo", allowed: ["pink flamingo", "greater flamingo", "flamingo bird"] },
    { word: "kangaroo", allowed: ["wallaroo", "kangaroo with joey", "mother kangaroo"] },
    { word: "hedgehog", allowed: ["porcupine", "spiny hedgehog", "hedgehog with spines"] },
    { word: "jellyfish", allowed: ["jelly fish", "sea jelly", "medusa"] },
    { word: "seahorse", allowed: ["sea horse", "seahorse with tail", "tiny seahorse"] },
    { word: "snail", allowed: ["garden snail", "slug", "snail with shell"] },
    { word: "peacock", allowed: ["peafowl", "blue peacock", "peacock bird"] },
    { word: "squirrel", allowed: ["red squirrel", "tree squirrel", "squirrel with tail"] },
    { word: "windmill", allowed: ["wind mill", "windmill with sails", "old windmill"] },
    { word: "teapot", allowed: ["tea pot", "kettle", "teapot with spout"] },
    { word: "tractor", allowed: ["farm tractor", "green tractor", "tractor with plough"] },
    { word: "helicopter", allowed: ["chopper", "helo", "helicopter with rotor"] },
    { word: "submarine", allowed: ["sub", "yellow submarine", "submarine with periscope"] },
    { word: "telescope", allowed: ["spyglass", "large telescope", "telescope on tripod"] },
    { word: "cactus", allowed: ["cacti", "potted cactus", "cactus with spines"] },
    { word: "bagpipes", allowed: ["bag pipes", "bagpipe", "bagpiper"] },

    // Other shapes with room to draw
    { word: "cat", allowed: ["kitten", "kitty", "feline"] },
    { word: "dog", allowed: ["puppy", "pup", "hound"] },
    { word: "train", allowed: ["locomotive", "railcar"] },
    { word: "bicycle", allowed: ["bike", "cycle"] },
    { word: "clock", allowed: ["wall clock", "alarm clock", "watch"] },
    { word: "phone", allowed: ["smartphone", "mobile", "cellphone"] },
    { word: "laptop", allowed: ["computer", "notebook computer"] },
    { word: "pencil", allowed: ["colored pencil", "mechanical pencil"] },
    { word: "scissors", allowed: ["shears", "clippers"] },
    { word: "glasses", allowed: ["eyeglasses", "spectacles", "sunglasses"] },
    { word: "shoe", allowed: ["boot", "sneaker", "trainer"] },
    { word: "robot", allowed: ["android", "droid"] },
    { word: "castle", allowed: ["fortress", "palace"] },
    { word: "rocket", allowed: ["spaceship", "space rocket"] },
    { word: "astronaut", allowed: ["spaceman", "cosmonaut"] },
    { word: "dragon", allowed: ["wyvern", "drake"] },
    { word: "butterfly", allowed: ["monarch", "moth"] },
    { word: "spider", allowed: ["tarantula", "arachnid"] },
    { word: "elephant", allowed: ["pachyderm", "tusker"] },
    { word: "fox", allowed: ["vixen", "red fox"] },
    { word: "rabbit", allowed: ["bunny", "hare"] },
    { word: "owl", allowed: ["night owl", "hoot owl"] },
    { word: "penguin", allowed: ["emperor penguin", "little penguin"] },
    { word: "turtle", allowed: ["tortoise", "terrapin"] },
    { word: "snake", allowed: ["serpent", "python"] },
    { word: "octopus", allowed: ["inkfish", "devilfish"] },
    { word: "treasure chest", allowed: ["chest", "treasure box", "chest of treasure", "treasure trunk"] },
    { word: "lighthouse", allowed: ["beacon", "light tower"] },

    // Confusable single-word objects and animals
    { word: "anchor", allowed: ["ship anchor", "boat anchor", "anchors"] },
    { word: "saxophone", allowed: ["sax", "alto saxophone", "tenor saxophone"] },
    { word: "ladder", allowed: ["stepladder", "step ladder", "extension ladder"] },
    { word: "wheelbarrow", allowed: ["wheel barrow", "barrow", "garden cart"] },
    { word: "chandelier", allowed: ["candelabra", "ceiling light", "light fixture"] },
    { word: "scarecrow", allowed: ["bird scarer", "crop scarecrow", "straw dummy"] },
    { word: "parachute", allowed: ["chute", "canopy", "parachute canopy"] },
    { word: "lobster", allowed: ["crayfish", "crawfish", "clawed lobster"] },
    { word: "ostrich", allowed: ["ostrich bird", "flightless bird"] },
    { word: "hourglass", allowed: ["sand timer", "sandglass", "sand glass"] },
    { word: "accordion", allowed: ["squeezebox", "squeeze box", "piano accordion"] },
    { word: "canoe", allowed: ["dugout", "canoe boat", "paddle canoe"] },
    { word: "igloo", allowed: ["snow house", "snow hut", "ice house"] },
    { word: "pinwheel", allowed: ["paper windmill", "toy windmill", "whirligig"] },
    { word: "stethoscope", allowed: ["medical stethoscope", "doctor stethoscope", "stethoscope chest piece"] },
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
