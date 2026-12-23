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

    // Two-part scenes
    { word: "cat in a box", allowed: ["cat inside a box", "cat in the box", "cat in box", "kitten in a box", "cat in a cardboard box"] },
    { word: "goldfish in a bowl", allowed: ["goldfish bowl", "fish in a bowl", "fishbowl", "fish bowl", "goldfish inside a bowl"] },
    { word: "bird on a wire", allowed: ["bird on wire", "bird on top of a wire", "bird on a power line", "bird on a telephone wire", "birds on a wire"] },
    { word: "dog on a skateboard", allowed: ["dog on top of a skateboard", "dog on skateboard", "puppy on a skateboard", "dog riding a skateboard", "dog on a skate board"] },
    { word: "candle on a cupcake", allowed: ["candle on top of a cupcake", "candle on a cake", "cupcake with a candle", "candle on cupcake"] },
    { word: "frog on a lily pad", allowed: ["frog on a lilypad", "frog on top of a lily pad", "toad on a lily pad", "frog sitting on a lily pad"] },
    { word: "cat on a windowsill", allowed: ["cat on a window sill", "cat on top of a windowsill", "kitten on a windowsill", "cat sitting on a windowsill"] },
    { word: "dog in a bathtub", allowed: ["dog inside a bathtub", "dog in a bath", "dog in the bathtub", "puppy in a bathtub", "dog taking a bath"] },
    { word: "bird in a nest", allowed: ["bird in nest", "bird inside a nest", "bird nest", "chick in a nest", "bird sitting in a nest"] },
    { word: "duck on a pond", allowed: ["duck on pond", "duck in a pond", "duck on top of a pond", "duck swimming in a pond"] },
    { word: "bee on a flower", allowed: ["bee on a blossom", "bee on top of a flower", "bumblebee on a flower", "bee on flower"] },
    { word: "cat on a roof", allowed: ["cat on roof", "cat on the rooftop", "cat on top of a roof", "kitten on a roof", "cat sitting on a roof"] },
    { word: "shirt on a clothesline", allowed: ["shirt on a clothes line", "shirt on top of a clothesline", "shirt on the clothesline", "laundry on a clothesline"] },
    { word: "lighthouse on a cliff", allowed: ["lighthouse on a cliff top", "lighthouse on top of a cliff", "lighthouse on the coast", "lighthouse by the sea"] },
    { word: "penguin on an iceberg", allowed: ["penguin on iceberg", "penguin on top of an iceberg", "penguin on ice", "penguin standing on an iceberg"] },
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
