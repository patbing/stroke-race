import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

import {
    CHECKPOINTS,
    COST_NOTE,
    MAX_POINTS,
    MAX_STROKES,
    MAX_WHY_WORDS,
    MIN_STROKES,
    ModelReplyError,
    cleanStrokes,
    checkpointsFor,
    decideWinner,
    firstCorrect,
    isCorrect,
    judgeGuess,
    parseGuess,
    parsePainting,
    pickRandom,
    raceCheckpoints,
} from "../js/engine.js";
import { SUBJECTS, customSubject, randomSubject } from "../js/subjects.js";
import { DEMO_ROUND } from "../js/demo.js";

test("constants match the task card", () => {
    assert.deepEqual([...CHECKPOINTS], [3, 6, 10, 15, 21, 28]);
    assert.equal(COST_NOTE, "Runs on your own balance; quest credit works.");
    assert.equal(MIN_STROKES, 10);
    assert.equal(MAX_STROKES, 40);
    assert.equal(MAX_POINTS, 24);
    assert.equal(MAX_WHY_WORDS, 6);
});

test("cleanStrokes keeps good strokes and clips values", () => {
    const raw = [{
        color: " #AA00FF ",
        width: 3,
        points: [[-20, 150], ["25.5", " 40 "], [50, 50]],
        why: "  a   very long note with far too many words  ",
    }];
    const strokes = cleanStrokes(raw);
    assert.equal(strokes.length, 1);
    assert.deepEqual(strokes[0], {
        color: "#aa00ff",
        width: 3,
        points: [[0, 100], [25.5, 40], [50, 50]],
        why: "a very long note with far too many words".split(" ").slice(0, 6).join(" "),
    });
});

test("cleanStrokes clips width to 1..12 and drops bad width", () => {
    const base = { color: "#112233", points: [[10, 10], [20, 20]], why: "line" };
    assert.equal(cleanStrokes([{ ...base, width: 0 }])[0].width, 1);
    assert.equal(cleanStrokes([{ ...base, width: -8 }])[0].width, 1);
    assert.equal(cleanStrokes([{ ...base, width: 99 }])[0].width, 12);
    assert.equal(cleanStrokes([{ ...base, width: "4" }])[0].width, 4);
    assert.equal(cleanStrokes([{ ...base, width: "wide" }]).length, 0);
    assert.equal(cleanStrokes([{ ...base }]).length, 0);
});

test("cleanStrokes drops odd colors, empty points, and bad point entries", () => {
    const color = "#112233";
    const cases = [
        { color: "red", width: 2, points: [[1, 1], [2, 2]] },
        { color: "#fff", width: 2, points: [[1, 1], [2, 2]] },
        { color: "#12345g", width: 2, points: [[1, 1], [2, 2]] },
        { color: "#112233", width: 2, points: [] },
        { color: "#112233", width: 2, points: [[10, 10]] },
        { color: "#112233", width: 2, points: "10,10 20,20" },
        { color: "#112233", width: 2, points: [["x", 10], [20, "y"]] },
        { color: "#112233", width: 2, points: [[true, 10], [20, 20]] },
        null,
        "stroke",
        [],
    ];
    assert.deepEqual(cleanStrokes(cases), []);
    assert.deepEqual(cleanStrokes("not a list"), []);
});

test("cleanStrokes skips empty points but keeps usable ones", () => {
    const strokes = cleanStrokes([{
        color: "#000000",
        width: 2,
        points: [[], [10, 10], [null, 5], [30, 30]],
        why: 123,
    }]);
    assert.equal(strokes.length, 1);
    assert.deepEqual(strokes[0].points, [[10, 10], [30, 30]]);
    assert.equal(strokes[0].why, "");
});

test("cleanStrokes caps points at 24 and strokes at 40", () => {
    const manyPoints = Array.from({ length: 30 }, (_, index) => [index, index]);
    const one = cleanStrokes([{ color: "#000000", width: 2, points: manyPoints }]);
    assert.equal(one[0].points.length, 24);

    const manyStrokes = Array.from({ length: 55 }, () => ({
        color: "#000000",
        width: 2,
        points: [[1, 1], [2, 2]],
    }));
    assert.equal(cleanStrokes(manyStrokes).length, 40);

    const mixed = manyStrokes.slice(0, 50);
    mixed.splice(0, 0, { color: "bad", width: 2, points: [[1, 1], [2, 2]] });
    assert.equal(cleanStrokes(mixed).length, 40);
});

test("parsePainting checks the reply shape", () => {
    for (const reply of [null, undefined, "x", [], {}, { strokes: "no" }, { strokes: {} }]) {
        assert.throws(() => parsePainting(reply), ModelReplyError);
    }
    assert.deepEqual(parsePainting({ strokes: [{ color: "nope" }] }), []);
    assert.equal(parsePainting({ strokes: [{ color: "#000000", width: 2, points: [[1, 1], [2, 2]] }] }).length, 1);
});

test("isCorrect handles case, spacing, punctuation, and articles", () => {
    assert.equal(isCorrect("cat", "cat"), true);
    assert.equal(isCorrect("  CAT! ", "cat"), true);
    assert.equal(isCorrect("the cat", "cat"), true);
    assert.equal(isCorrect("a cat", "cat"), true);
    assert.equal(isCorrect("an apple", "apple"), true);
    assert.equal(isCorrect("cat!", "cat"), true);
    assert.equal(isCorrect("cat", { word: "cat", allowed: [] }), true);
    assert.equal(isCorrect("the", "the"), false);
    assert.equal(isCorrect("", "cat"), false);
    assert.equal(isCorrect("   ", "cat"), false);
    assert.equal(isCorrect(42, "cat"), false);
});

test("isCorrect handles regular and tricky plurals", () => {
    assert.equal(isCorrect("cats", "cat"), true);
    assert.equal(isCorrect("cat", "cats"), true);
    assert.equal(isCorrect("the cats", "cat"), true);
    assert.equal(isCorrect("boxes", "box"), true);
    assert.equal(isCorrect("glasses", "glass"), true);
    assert.equal(isCorrect("glass", "glasses"), true);
    assert.equal(isCorrect("buses", "bus"), true);
    assert.equal(isCorrect("bus", "buses"), true);
    assert.equal(isCorrect("dishes", "dish"), true);
    assert.equal(isCorrect("berries", "berry"), true);
    assert.equal(isCorrect("ice creams", "ice cream"), true);
    assert.equal(isCorrect("cats", "dog"), false);
    assert.equal(isCorrect("cat dog", "cat"), false);
});

test("isCorrect uses allowed words only from the subject", () => {
    const cat = { word: "cat", allowed: ["kitten", "kitty", "feline"] };
    assert.equal(isCorrect("kitten", cat), true);
    assert.equal(isCorrect("Kittens!", cat), true);
    assert.equal(isCorrect("kitty", cat), true);
    assert.equal(isCorrect("feline", cat), true);
    assert.equal(isCorrect("dog", cat), false);
    assert.equal(isCorrect("kitten", { word: "cat", allowed: [] }), false);
    assert.equal(isCorrect("kitten", "cat"), false);
    assert.equal(isCorrect("red fox", { word: "fox", allowed: ["red fox"] }), true);
    assert.equal(isCorrect("red fox", { word: "fox", allowed: [] }), false);
});

test("isCorrect handles accents and non-Latin custom subjects", () => {
    assert.equal(isCorrect("CAFE", "café"), true);
    assert.equal(isCorrect("café", "cafe"), true);
    const korean = customSubject("고양이");
    assert.equal(isCorrect("고양이!", korean), true);
    assert.equal(isCorrect("강아지", korean), false);
});

test("isCorrect ignores articles and in/inside, on/on top of for typed scenes", () => {
    const catBox = { word: "cat in a box", allowed: ["cat inside a box", "cat in the box", "cat in box", "kitten in a box"] };
    const dogBoard = { word: "dog on a skateboard", allowed: ["dog on top of a skateboard", "dog on skateboard", "dog on a skate board"] };
    const goldfishBowl = { word: "goldfish in a bowl", allowed: ["goldfish bowl", "fish in a bowl", "fishbowl", "fish bowl"] };

    assert.equal(isCorrect("cat in a box", catBox), true);
    assert.equal(isCorrect("the cat in the box", catBox), true);
    assert.equal(isCorrect("cat inside a box", catBox), true);
    assert.equal(isCorrect("cat in box", catBox), true);
    assert.equal(isCorrect("cat inside box", catBox), true);
    assert.equal(isCorrect("dog on a skateboard", dogBoard), true);
    assert.equal(isCorrect("dog on top of a skateboard", dogBoard), true);
    assert.equal(isCorrect("dog on top of the skateboard", dogBoard), true);
    assert.equal(isCorrect("goldfish in a bowl", goldfishBowl), true);
    assert.equal(isCorrect("goldfish inside the bowl", goldfishBowl), true);

    // Scene phrasings in allowed count too, but a half answer does not.
    assert.equal(isCorrect("goldfish bowl", goldfishBowl), true);
    assert.equal(isCorrect("fish in a bowl", goldfishBowl), true);
    assert.equal(isCorrect("fishbowl", goldfishBowl), true);
    assert.equal(isCorrect("fish", goldfishBowl), false);
    assert.equal(isCorrect("goldfish", goldfishBowl), false);
    assert.equal(isCorrect("bowl", goldfishBowl), false);
    assert.equal(isCorrect("cat", catBox), false);
    assert.equal(isCorrect("box", catBox), false);
    assert.equal(isCorrect("dog", dogBoard), false);
    assert.equal(isCorrect("skateboard", dogBoard), false);

    // in and on stay different.
    assert.equal(isCorrect("dog in a skateboard", dogBoard), false);
    assert.equal(isCorrect("goldfish on a bowl", goldfishBowl), false);

    // Typed scene subjects keep the same wording rules.
    assert.equal(isCorrect("cat inside a box", customSubject("cat in a box")), true);
    assert.equal(isCorrect("cat", customSubject("cat in a box")), false);
    assert.equal(isCorrect("goldfish bowl", customSubject("goldfish in a bowl")), false);
    assert.equal(isCorrect("goldfish in a bowl", customSubject("goldfish in a bowl")), true);
});

test("parseGuess checks the reply and clips sure to 0..100", () => {
    assert.deepEqual(parseGuess({ guess: "  Cat   sat ", sure: 70 }), { guess: "Cat sat", sure: 70 });
    assert.deepEqual(parseGuess({ guess: "cat", sure: "65" }), { guess: "cat", sure: 65 });
    assert.deepEqual(parseGuess({ guess: "cat", sure: -5 }), { guess: "cat", sure: 0 });
    assert.deepEqual(parseGuess({ guess: "cat", sure: 250 }), { guess: "cat", sure: 100 });
    assert.deepEqual(parseGuess({ guess: "cat", sure: 0 }), { guess: "cat", sure: 0 });

    const bad = [
        null,
        undefined,
        [],
        "cat",
        {},
        { guess: "", sure: 50 },
        { guess: "   ", sure: 50 },
        { guess: 42, sure: 50 },
        { guess: "cat" },
        { guess: "cat", sure: "lots" },
        { guess: "cat", sure: NaN },
        { guess: "cat", sure: Infinity },
    ];
    for (const reply of bad) {
        assert.throws(() => parseGuess(reply), ModelReplyError);
    }
});

test("judgeGuess parses and judges in one step", () => {
    const subject = { word: "cat", allowed: ["kitten"] };
    assert.deepEqual(judgeGuess({ guess: "Kittens", sure: 80 }, subject), { guess: "Kittens", sure: 80, correct: true });
    assert.deepEqual(judgeGuess({ guess: "dog", sure: 20 }, subject), { guess: "dog", sure: 20, correct: false });
    assert.throws(() => judgeGuess({ guess: "cat" }, subject), ModelReplyError);
});

test("decideWinner covers only-one, earlier, surer, tie, and nobody", () => {
    assert.deepEqual(decideWinner(null, null), { winner: "nobody", reason: "none" });
    assert.deepEqual(decideWinner({ stroke: 12, sure: 85 }, null), { winner: "left", reason: "only-one" });
    assert.deepEqual(decideWinner(null, { stroke: 18, sure: 60 }), { winner: "right", reason: "only-one" });

    // Earlier checkpoint wins, even with a lower sure score.
    assert.deepEqual(decideWinner({ stroke: 6, sure: 40 }, { stroke: 12, sure: 95 }), { winner: "left", reason: "earlier" });
    assert.deepEqual(decideWinner({ stroke: 24, sure: 99 }, { stroke: 18, sure: 50 }), { winner: "right", reason: "earlier" });

    // Same checkpoint: higher sure wins.
    assert.deepEqual(decideWinner({ stroke: 12, sure: 85 }, { stroke: 12, sure: 70 }), { winner: "left", reason: "surer" });
    assert.deepEqual(decideWinner({ stroke: 12, sure: 60 }, { stroke: 12, sure: 80 }), { winner: "right", reason: "surer" });

    // Same checkpoint and same sure: draw.
    assert.deepEqual(decideWinner({ stroke: 12, sure: 75 }, { stroke: 12, sure: 75 }), { winner: "draw", reason: "tie" });
    assert.deepEqual(decideWinner({ stroke: 30, sure: 0 }, { stroke: 30, sure: 0 }), { winner: "draw", reason: "tie" });
});

test("firstCorrect returns the first correct guess or null", () => {
    const guesses = [
        { stroke: 6, guess: "dog", sure: 40, correct: false },
        { stroke: 12, guess: "cat", sure: 80, correct: true },
        { stroke: 18, guess: "cat", sure: 90, correct: true },
    ];
    assert.equal(firstCorrect(guesses).stroke, 12);
    assert.equal(firstCorrect([{ stroke: 6, guess: "dog", sure: 40, correct: false }]), null);
    assert.equal(firstCorrect(null), null);
});

test("checkpointsFor adds the last stroke and stays within the stroke count", () => {
    assert.deepEqual(checkpointsFor(40), [3, 6, 10, 15, 21, 28, 40]);
    assert.deepEqual(checkpointsFor(36), [3, 6, 10, 15, 21, 28, 36]);
    assert.deepEqual(checkpointsFor(30), [3, 6, 10, 15, 21, 28, 30]);
    assert.deepEqual(checkpointsFor(24), [3, 6, 10, 15, 21, 24]);
    assert.deepEqual(checkpointsFor(17), [3, 6, 10, 15, 17]);
    assert.deepEqual(checkpointsFor(12), [3, 6, 10, 12]);
    assert.deepEqual(checkpointsFor(8), [3, 6, 8]);
    assert.deepEqual(checkpointsFor(6), [3, 6]);
    assert.deepEqual(checkpointsFor(5), [3, 5]);
    assert.deepEqual(checkpointsFor(3), [3]);
    assert.deepEqual(checkpointsFor(2), [2]);
    assert.deepEqual(checkpointsFor(1), [1]);
    assert.deepEqual(checkpointsFor(0), []);
    assert.deepEqual(checkpointsFor(-4), []);
    assert.deepEqual(checkpointsFor(Number.NaN), []);
    assert.deepEqual(checkpointsFor("abc"), []);
});

test("checkpointsFor accepts a custom list and never repeats a stroke", () => {
    assert.deepEqual(checkpointsFor(15, [3, 9, 20]), [3, 9, 15]);
    assert.deepEqual(checkpointsFor(15, [6, 6, 12, 15]), [6, 12, 15]);
    assert.deepEqual(checkpointsFor(5, [6, 12]), [5]);
    assert.deepEqual(checkpointsFor(5, [2, 4]), [2, 4, 5]);
    assert.deepEqual(checkpointsFor(15, []), [15]);
});

test("raceCheckpoints follows the longer drawing", () => {
    assert.deepEqual(raceCheckpoints(15, 40), [3, 6, 10, 15, 21, 28, 40]);
    assert.deepEqual(raceCheckpoints(20, 14), [3, 6, 10, 15, 20]);
    assert.deepEqual(raceCheckpoints(8, 13), [3, 6, 10, 13]);
    assert.deepEqual(raceCheckpoints(0, 0), []);
    for (const count of [10, 11, 16, 23, 31, 39, 40]) {
        const marks = checkpointsFor(count);
        assert.ok(marks.length <= count);
        assert.equal(marks.at(-1), count);
        assert.equal(new Set(marks).size, marks.length);
    }
});

test("pickRandom stays in range for edge random values", () => {
    const items = ["a", "b", "c"];
    assert.equal(pickRandom(items, () => 0), "a");
    assert.equal(pickRandom(items, () => 0.5), "b");
    assert.equal(pickRandom(items, () => 1), "c");
    assert.equal(pickRandom(items, () => 9), "c");
    assert.equal(pickRandom(items, () => -3), "a");
    assert.equal(pickRandom([], () => 0.5), null);
    assert.equal(pickRandom(null, () => 0.5), null);
});

test("SUBJECTS has 60 hand-written entries with allowed words", () => {
    assert.equal(SUBJECTS.length, 60);
    const words = new Set();
    for (const subject of SUBJECTS) {
        assert.equal(typeof subject.word, "string");
        assert.ok(subject.word.trim().length > 0);
        const key = subject.word.toLowerCase();
        assert.equal(words.has(key), false, `duplicate subject: ${key}`);
        words.add(key);
        assert.ok(Array.isArray(subject.allowed));
        assert.ok(subject.allowed.length >= 1, `no allowed words for ${key}`);
        const allowedSeen = new Set();
        for (const allowed of subject.allowed) {
            assert.equal(typeof allowed, "string");
            const clean = allowed.trim().toLowerCase();
            assert.ok(clean.length > 0);
            assert.notEqual(clean, key);
            assert.equal(allowedSeen.has(clean), false, `duplicate allowed word in ${key}: ${clean}`);
            allowedSeen.add(clean);
        }
        assert.equal(isCorrect(subject.word, subject), true);
        assert.equal(isCorrect(subject.allowed[0], subject), true);
    }
});

test("SUBJECTS leaves out quick words and two-part scenes, and fills 15 harder single words", () => {
    const quick = [
        "sun", "moon", "star", "house", "tree", "fish", "car", "apple", "banana",
        "book", "key", "lock", "hat", "sock", "pizza", "umbrella", "snowman",
        "mountain", "crown", "ghost", "kite",
    ];
    const words = SUBJECTS.map((subject) => subject.word.toLowerCase());
    for (const word of quick) assert.equal(words.includes(word), false, `quick subject kept: ${word}`);

    const wanted = [
        "camel", "flamingo", "kangaroo", "hedgehog", "jellyfish", "seahorse", "snail",
        "peacock", "squirrel", "windmill", "teapot", "tractor", "helicopter", "submarine",
        "telescope", "cactus", "bagpipes",
    ];
    for (const word of wanted) assert.ok(words.includes(word), `missing subject: ${word}`);

    const harder = [
        "anchor", "saxophone", "ladder", "wheelbarrow", "chandelier", "scarecrow",
        "parachute", "lobster", "ostrich", "hourglass", "accordion", "canoe", "igloo",
        "pinwheel", "stethoscope",
    ];
    for (const word of harder) {
        const subject = SUBJECTS.find((item) => item.word === word);
        assert.ok(subject, `missing harder subject: ${word}`);
        assert.ok(subject.allowed.length >= 1, `no common other names for ${word}`);
        for (const allowed of subject.allowed) {
            assert.equal(isCorrect(allowed, subject), true, `${allowed} should count for ${word}`);
            assert.doesNotMatch(allowed, /\b(?:in|on|inside|with)\b/, `${word} has a scene-style alternative: ${allowed}`);
        }
    }

    const scenes = SUBJECTS.filter((subject) => /\b(?:in|on|inside)\b/.test(subject.word));
    assert.equal(scenes.length, 0, `scene subjects kept: ${scenes.map((scene) => scene.word).join(", ")}`);
    for (const oldScene of [
        "cat in a box", "goldfish in a bowl", "bird on a wire", "dog on a skateboard", "candle on a cupcake",
        "penguin on an iceberg", "lighthouse on a cliff", "shirt on a clothesline",
    ]) {
        assert.equal(words.includes(oldScene), false, `old scene kept: ${oldScene}`);
    }
});

test("customSubject keeps only the typed word and drops extra allowed words", () => {
    assert.deepEqual(customSubject("  Red   fox "), { word: "Red fox", allowed: [] });
    assert.equal(customSubject("   "), null);
    assert.equal(customSubject(""), null);
    assert.equal(customSubject(null), null);
    const custom = customSubject("red fox");
    assert.equal(isCorrect("red fox", custom), true);
    assert.equal(isCorrect("fox", custom), false);
    assert.equal(customSubject("x".repeat(80)).word.length, 40);
});

test("randomSubject always returns one of SUBJECTS", () => {
    for (const value of [0, 0.01, 0.5, 0.99, 1]) {
        const picked = randomSubject(() => value);
        assert.ok(SUBJECTS.includes(picked));
    }
    assert.equal(randomSubject(() => 0), SUBJECTS[0]);
    assert.equal(randomSubject(() => 0.999999), SUBJECTS[59]);
});

test("DEMO_ROUND is made of valid strokes and hand-written guesses", () => {
    for (const key of ["left", "right"]) {
        const side = DEMO_ROUND[key];
        const cleaned = parsePainting({ strokes: side.strokes });
        assert.equal(cleaned.length, side.strokes.length);
        assert.ok(cleaned.length >= MIN_STROKES);
        assert.ok(cleaned.length <= MAX_STROKES);
        for (const stroke of cleaned) {
            assert.ok(stroke.points.length >= 2 && stroke.points.length <= MAX_POINTS);
            assert.ok(stroke.width >= 1 && stroke.width <= 12);
            for (const [x, y] of stroke.points) {
                assert.ok(x >= 0 && x <= 100);
                assert.ok(y >= 0 && y <= 100);
            }
        }
        for (const guess of side.plannedGuesses) {
            assert.equal(isCorrect(guess.guess, DEMO_ROUND.subject), guess.correct, `${key} guess at ${guess.stroke}`);
            assert.ok(guess.sure >= 0 && guess.sure <= 100);
        }
    }
    const leftCorrect = firstCorrect(DEMO_ROUND.left.plannedGuesses);
    const rightCorrect = firstCorrect(DEMO_ROUND.right.plannedGuesses);
    assert.equal(leftCorrect.stroke, 10);
    assert.equal(rightCorrect.stroke, 15);
    for (const key of ["left", "right"]) {
        const side = DEMO_ROUND[key];
        assert.match(side.model, /Hand-drawn example/);
        const marks = checkpointsFor(side.strokes.length);
        for (const guess of side.plannedGuesses) assert.ok(marks.includes(guess.stroke), `${key} guess at ${guess.stroke} is not a checkpoint`);
    }
    assert.deepEqual(decideWinner(leftCorrect, rightCorrect), { winner: "left", reason: "earlier" });
});

test("app.js uses the new rule text, low guesser effort, and Photo finish text", () => {
    const source = readFileSync(new URL("../js/app.js", import.meta.url), "utf8");
    assert.ok(source.includes("after strokes 3, 6, 10, 15, 21, 28 and the last stroke"));
    assert.ok(source.includes('chatJson(GUESSER_MODEL, messages, { signal, reasoning_effort: "low" })'));
    assert.ok(source.includes("Photo finish"));
    assert.equal((source.match(/reasoning_effort/g) ?? []).length, 1);
    assert.ok(source.includes("Hand-drawn, not live model output."));
});

// ---------------------------------------------------------------------------
// Live-round harness: fake DOM + fake fetch to check prefetch behaviour
// ---------------------------------------------------------------------------

const canvasByDataUrl = new Map();
let canvasSeq = 0;
const rafCallbacks = new Map();
let rafSeq = 0;
let frameTime = 1000;
const requestLog = [];
let fetchHandler = () => ({ guess: "dog", sure: 20 });

function makeFakeContext(canvas) {
    const ops = [];
    return {
        ops,
        fillStyle: "#000000",
        strokeStyle: "#000000",
        lineWidth: 1,
        lineCap: "butt",
        lineJoin: "miter",
        font: "",
        textBaseline: "top",
        fillRect(x, y, w, h) {
            if (x === 0 && y === 0 && w === canvas.width && h === canvas.height) ops.length = 0;
            ops.push(["fillRect", this.fillStyle, x, y, w, h]);
        },
        save() { ops.push(["save"]); },
        restore() { ops.push(["restore"]); },
        beginPath() { ops.push(["beginPath"]); },
        moveTo(x, y) { ops.push(["moveTo", x, y]); },
        lineTo(x, y) { ops.push(["lineTo", x, y]); },
        arc(x, y, r, start, end) { ops.push(["arc", x, y, r, start, end]); },
        stroke() { ops.push(["stroke", this.strokeStyle, this.lineWidth]); },
        fill() { ops.push(["fill", this.fillStyle]); },
        fillText(text, x, y) { ops.push(["fillText", text, x, y]); },
        measureText(text) { return { width: String(text).length * 9 }; },
        clearRect(x, y, w, h) { ops.push(["clearRect", x, y, w, h]); },
    };
}

class FakeNode {
    constructor(tag) {
        this.tagName = String(tag ?? "").toUpperCase();
        this.children = [];
        this.parentNode = null;
        this.listeners = new Map();
        this.attributes = new Map();
        this.className = "";
        this._text = "";
        this.disabled = false;
        this.hidden = false;
        this.value = "";
        this.checked = false;
        this.selected = false;
        this.width = 0;
        this.height = 0;
    }
    get isConnected() { return true; }
    get textContent() { return this._text + this.children.map((child) => child.textContent).join(""); }
    set textContent(value) { this._text = String(value ?? ""); this.children = []; }
    addEventListener(type, fn) {
        if (!this.listeners.has(type)) this.listeners.set(type, []);
        this.listeners.get(type).push(fn);
    }
    removeEventListener(type, fn) {
        const list = this.listeners.get(type);
        if (list) this.listeners.set(type, list.filter((item) => item !== fn));
    }
    dispatch(type, extra = {}) {
        const event = { type, target: this, preventDefault() {}, stopPropagation() {}, ...extra };
        for (const fn of [...(this.listeners.get(type) ?? [])]) fn(event);
    }
    appendChild(child) { child.parentNode = this; this.children.push(child); return child; }
    remove() {
        if (this.parentNode) this.parentNode.children = this.parentNode.children.filter((child) => child !== this);
        this.parentNode = null;
    }
    replaceChildren(...items) { this.children = []; this._text = ""; for (const item of items) this.appendChild(item); }
    setAttribute(name, value) { this.attributes.set(name, String(value)); }
    getAttribute(name) { return this.attributes.get(name) ?? null; }
    removeAttribute(name) { this.attributes.delete(name); }
    focus() { this.focused = true; }
    click() { this.dispatch("click"); }
}

class FakeText extends FakeNode {
    constructor(text) { super("#text"); this._text = String(text); }
}

class FakeCanvas extends FakeNode {
    constructor() { super("canvas"); this.ctx = makeFakeContext(this); }
    getContext(kind) { return kind === "2d" ? this.ctx : null; }
    toDataURL() {
        const url = `data:image/png;fake,${++canvasSeq}`;
        canvasByDataUrl.set(url, this);
        return url;
    }
    toBlob(callback) { callback(null); }
}

const mainNode = new FakeNode("main");
const liveNode = new FakeNode("div");
const fakeDocument = {
    body: new FakeNode("body"),
    createElement(tag) { return String(tag).toLowerCase() === "canvas" ? new FakeCanvas() : new FakeNode(tag); },
    createTextNode(text) { return new FakeText(text); },
    getElementById(id) { return id === "live" ? liveNode : null; },
    querySelector(selector) {
        if (selector === "main") return mainNode;
        if (selector === "polli-connect") return { apiKey: "test-key" };
        return null;
    },
    addEventListener() {},
    removeEventListener() {},
};
const fakeWindow = {
    setInterval() { return 0; },
    clearInterval() {},
    setTimeout(fn) { fn(); return 0; },
    clearTimeout() {},
    addEventListener() {},
    removeEventListener() {},
    matchMedia() { return { matches: false }; },
    requestAnimationFrame(callback) { return globalThis.requestAnimationFrame(callback); },
    cancelAnimationFrame(id) { globalThis.cancelAnimationFrame(id); },
};
globalThis.Node = FakeNode;
globalThis.document = fakeDocument;
globalThis.window = fakeWindow;
globalThis.requestAnimationFrame = (callback) => {
    const id = ++rafSeq;
    rafCallbacks.set(id, callback);
    return id;
};
globalThis.cancelAnimationFrame = (id) => { rafCallbacks.delete(id); };

function asFetchResponse(value) {
    if (value && typeof value === "object" && typeof value.json === "function") return value;
    const content = typeof value === "string" ? value : JSON.stringify(value);
    return { ok: true, status: 200, json: async () => ({ choices: [{ message: { content } }] }) };
}

globalThis.fetch = (url, init = {}) => {
    const request = { url, method: init.method, body: JSON.parse(init.body), signal: init.signal, aborted: false };
    const index = requestLog.length;
    requestLog.push(request);
    return new Promise((resolve, reject) => {
        let settled = false;
        const finish = (fn, value) => {
            if (settled) return;
            settled = true;
            request.signal?.removeEventListener("abort", onAbort);
            fn(value);
        };
        const onAbort = () => {
            request.aborted = true;
            const error = new Error("The operation was aborted.");
            error.name = "AbortError";
            finish(reject, error);
        };
        if (request.signal?.aborted) {
            onAbort();
            return;
        }
        request.signal?.addEventListener("abort", onAbort, { once: true });
        Promise.resolve().then(() => fetchHandler(request, index)).then(
            (value) => { if (!request.signal?.aborted) finish(resolve, asFetchResponse(value)); },
            (error) => { if (!request.signal?.aborted) finish(reject, error); },
        );
    });
};

const appModule = await import("../js/app.js");
const appTest = appModule.__testing;

async function flush(turns = 6) {
    for (let i = 0; i < turns; i++) await new Promise((resolve) => setImmediate(resolve));
}

function stepFrame(delta = 100) {
    const entries = [...rafCallbacks.entries()];
    rafCallbacks.clear();
    if (!entries.length) return false;
    frameTime += delta;
    for (const [, callback] of entries) callback(frameTime);
    return true;
}

function resetHarness() {
    requestLog.length = 0;
    canvasByDataUrl.clear();
    rafCallbacks.clear();
    frameTime = 1000;
}

function imageUrlOf(request) {
    const content = request.body?.messages?.[1]?.content;
    if (!Array.isArray(content)) return "";
    return content.find((part) => part?.type === "image_url")?.image_url?.url ?? "";
}

function canvasFor(request) {
    return canvasByDataUrl.get(imageUrlOf(request));
}

function strokeColorOf(canvas) {
    for (const op of canvas?.ctx.ops ?? []) {
        if ((op[0] === "stroke" || op[0] === "fill") && op[1] !== "#ffffff") return op[1];
    }
    return "";
}

function drawnStrokes(canvas) {
    return (canvas?.ctx.ops ?? []).filter((op) => op[0] === "save").length;
}

function requestsAt(cp) {
    return requestLog.filter((request) => drawnStrokes(canvasFor(request)) === cp);
}

function makeTestStrokes(count, color = "#111111") {
    return Array.from({ length: count }, (_, index) => ({
        color,
        width: 2,
        points: [[10, 10 + (index % 20) * 3], [30, 20 + (index % 20) * 3]],
        why: `test stroke ${index + 1}`,
    }));
}

function startRound({
    subject = { word: "cat", allowed: ["kitten"] },
    leftCount = 16,
    rightCount = 16,
    hideSubject = false,
    demo = false,
    leftModel = "Left model",
    rightModel = "Right model",
    leftStrokes,
    rightStrokes,
    plannedLeft,
    plannedRight,
} = {}) {
    appTest.cancelCurrent();
    resetHarness();
    const state = appTest.state;
    state.abort = new AbortController();
    state.screen = "arena";
    state.busy = false;
    state.hideSubject = hideSubject;
    const round = appTest.makeRound({
        demo,
        subject,
        hideSubject,
        left: {
            model: leftModel,
            strokes: leftStrokes ?? makeTestStrokes(leftCount, "#111111"),
            plannedGuesses: plannedLeft,
        },
        right: {
            model: rightModel,
            strokes: rightStrokes ?? makeTestStrokes(rightCount, "#222222"),
            plannedGuesses: plannedRight,
        },
    });
    appTest.startArena(round, state.runToken);
    return { round, state, play: state.play, dom: state.dom, token: state.runToken };
}

async function runToCheckpoint(cp, { maxSteps = 800, delta = 100 } = {}) {
    const state = appTest.state;
    for (let step = 0; step < maxSteps; step++) {
        await flush(4);
        const play = state.play;
        if (!play) return false;
        if (play.handled.has(cp) && play.pos >= cp - 1e-6) return true;
        if (!rafCallbacks.size) {
            if (play.checking) return play.handled.has(cp);
            return false;
        }
        stepFrame(delta);
    }
    return false;
}

test("prefetch draws off-screen, hides answers, and shows fast replies at once", async (t) => {
    t.after(() => appTest.cancelCurrent());
    fetchHandler = () => ({ guess: "dog", sure: 20 });
    const { round, state, play, dom } = startRound();

    assert.equal(requestLog.length, 2, "one prefetch per side starts with the round");
    assert.deepEqual(requestLog.map((request) => drawnStrokes(canvasFor(request))), [3, 3]);
    assert.notEqual(canvasFor(requestLog[0]), dom.leftCanvas);
    assert.notEqual(canvasFor(requestLog[1]), dom.rightCanvas);
    assert.equal(drawnStrokes(dom.leftCanvas), 0);
    assert.equal(play.pos, 0);

    await flush(8);
    assert.equal(play.prefetch.sides.left.status, "done");
    assert.equal(round.left.guesses.length, 0, "prefetched answer must not be recorded early");
    assert.equal(round.right.guesses.length, 0);
    assert.doesNotMatch(dom.leftStatus.textContent, /dog|Not yet/);
    assert.doesNotMatch(dom.logLeft.textContent, /dog/);
    assert.doesNotMatch(dom.arenaStatus.textContent, /dog/);
    assert.equal(liveNode.textContent.includes("dog"), false);

    assert.equal(await runToCheckpoint(3), true);
    await flush(8);
    assert.deepEqual(round.left.guesses, [{ stroke: 3, guess: "dog", sure: 20, correct: false }]);
    assert.deepEqual(round.right.guesses, [{ stroke: 3, guess: "dog", sure: 20, correct: false }]);
    assert.equal(requestsAt(3).length, 2, "no second request at the checkpoint for a ready prefetch");
    assert.deepEqual(dom.leftCanvas.ctx.ops, canvasFor(requestLog[0]).ctx.ops, "same drawing code and result as off-screen");
    assert.deepEqual(dom.rightCanvas.ctx.ops, canvasFor(requestLog[1]).ctx.ops);
    assert.equal(play.pos, 3);
    assert.equal(requestLog.length, 4, "the next checkpoint is already prefetching while still at stroke 3");
    assert.deepEqual(requestLog.slice(2).map((request) => drawnStrokes(canvasFor(request))), [6, 6]);

    assert.equal(await runToCheckpoint(6), true);
    await flush(8);
    assert.equal(round.left.guesses.length, 2);
    assert.equal(round.left.guesses[1].stroke, 6);
    assert.equal(requestsAt(6).length, 2);
    assert.equal(requestsAt(3).length, 2);
    assert.equal(round.left.guesses[0].stroke, 3);
    assert.equal(state.screen, "arena");
});

test("slow 5 second replies are awaited without a duplicate request", async (t) => {
    t.mock.timers.enable({ apis: ["setTimeout"] });
    t.after(() => appTest.cancelCurrent());
    fetchHandler = () => new Promise((resolve) => {
        setTimeout(() => resolve({ guess: "dog", sure: 30 }), 5000);
    });
    const { round, play, dom } = startRound();
    await flush(8);
    assert.equal(requestLog.length, 2);

    assert.equal(await runToCheckpoint(3), true);
    await flush(8);
    assert.equal(play.checking, true);
    assert.equal(round.left.guesses.length, 0);
    assert.equal(round.right.guesses.length, 0);
    assert.equal(requestLog.length, 2, "waiting on the prefetch must not send a duplicate");
    assert.match(dom.arenaStatus.textContent, /The guesser is looking at stroke 3/);
    assert.match(dom.leftStatus.textContent, /Guessing at stroke 3/);

    t.mock.timers.tick(4999);
    await flush(8);
    assert.equal(play.checking, true, "still waiting at 4.999 seconds");
    assert.equal(round.left.guesses.length, 0);
    assert.equal(requestLog.length, 2);

    t.mock.timers.tick(1);
    await flush(10);
    assert.equal(play.checking, false);
    assert.deepEqual(round.left.guesses, [{ stroke: 3, guess: "dog", sure: 30, correct: false }]);
    assert.deepEqual(round.right.guesses, [{ stroke: 3, guess: "dog", sure: 30, correct: false }]);
    assert.equal(requestsAt(3).length, 2);
    assert.equal(requestLog.length, 4, "after the slow answer lands, the next checkpoint prefetches");
    assert.deepEqual(requestLog.slice(2).map((request) => drawnStrokes(canvasFor(request))), [6, 6]);
});

test("a failed prefetch stays quiet until the checkpoint, then uses the error and retry flow", async (t) => {
    t.after(() => appTest.cancelCurrent());
    fetchHandler = () => { throw new Error("Failed to fetch"); };
    const { round, play, dom } = startRound();
    await flush(8);
    assert.equal(requestLog.length, 2);
    assert.equal(play.prefetch.sides.left.status, "failed");
    assert.equal(play.error, null);
    assert.equal(dom.errorBox.hidden, true, "a prefetch failure does not show early");
    assert.equal(round.left.guesses.length, 0);
    assert.doesNotMatch(dom.arenaStatus.textContent, /stopped/i);

    assert.equal(await runToCheckpoint(3), true);
    await flush(8);
    assert.equal(dom.errorBox.hidden, false);
    assert.match(dom.errorText.textContent, /Could not reach Pollinations/);
    assert.equal(play.checking, true);
    assert.equal(requestLog.length, 2, "the failed prefetch is reported as-is at the checkpoint");
    assert.equal(requestsAt(3).length, 2);
    assert.equal(round.left.guesses.length, 0);

    fetchHandler = () => ({ guess: "dog", sure: 25 });
    dom.errorRetry.dispatch("click");
    await flush(12);
    assert.equal(dom.errorBox.hidden, true);
    assert.equal(play.error, null);
    assert.equal(play.checking, false);
    assert.deepEqual(round.left.guesses, [{ stroke: 3, guess: "dog", sure: 25, correct: false }]);
    assert.deepEqual(round.right.guesses, [{ stroke: 3, guess: "dog", sure: 25, correct: false }]);
    assert.equal(requestsAt(3).length, 4, "Try again asks both sides fresh at the checkpoint");
    assert.equal(canvasFor(requestLog[2]), dom.leftCanvas, "the retry sends the visible canvas");
    assert.equal(canvasFor(requestLog[3]), dom.rightCanvas);
    assert.equal(play.pos, 3);
    assert.equal(requestsAt(6).length, 2, "after a successful retry the next checkpoint prefetches");
});

test("leaving mid-round aborts pending prefetch requests and shows nothing later", async (t) => {
    t.after(() => appTest.cancelCurrent());
    const pending = [];
    fetchHandler = () => new Promise((resolve) => pending.push(resolve));
    const { state, play } = startRound();
    await flush(8);
    assert.equal(requestLog.length, 2);
    assert.ok(requestLog.every((request) => request.signal.aborted === false && request.aborted === false));

    stepFrame(100);
    stepFrame(100);
    await flush(4);
    assert.ok(play.pos > 0 && play.pos < 3);

    appTest.backToStart();
    await flush(8);
    assert.equal(state.screen, "start");
    assert.equal(state.round, null);
    assert.equal(state.play, null);
    assert.ok(requestLog.every((request) => request.signal.aborted === true && request.aborted === true));

    for (const resolve of pending) resolve({ guess: "cat", sure: 99 });
    await flush(10);
    assert.equal(requestLog.length, 2, "no new requests after leaving");
    assert.equal(state.screen, "start");
    assert.equal(liveNode.textContent.includes("cat"), false);
});

test("leaving while waiting at a checkpoint aborts the wait without an error screen", async (t) => {
    t.after(() => appTest.cancelCurrent());
    const pending = [];
    fetchHandler = () => new Promise((resolve) => pending.push(resolve));
    const { round, state, play } = startRound();
    await flush(8);
    assert.equal(requestLog.length, 2);
    assert.equal(await runToCheckpoint(3), true);
    await flush(8);
    assert.equal(play.checking, true);
    assert.match(state.dom.arenaStatus.textContent, /The guesser is looking at stroke 3/);

    appTest.backToStart();
    await flush(8);
    assert.equal(state.screen, "start");
    assert.equal(state.play, null);
    assert.equal(state.round, null);
    assert.equal(round.left.guesses.length, 0);
    assert.equal(round.right.guesses.length, 0);
    assert.ok(requestLog.every((request) => request.signal.aborted === true && request.aborted === true));

    for (const resolve of pending) resolve({ guess: "cat", sure: 99 });
    await flush(10);
    assert.equal(requestLog.length, 2);
    assert.equal(state.screen, "start");
    assert.equal(round.left.guesses.length, 0);
    assert.equal(liveNode.textContent.includes("cat"), false);
});

test("after one side guesses right, its side is not asked again and no prefetch keeps running", async (t) => {
    t.after(() => appTest.cancelCurrent());
    let releaseRight = null;
    fetchHandler = (request) => {
        if (strokeColorOf(canvasFor(request)) === "#111111") return { guess: "cat", sure: 85 };
        return new Promise((resolve) => { releaseRight = () => resolve({ guess: "dog", sure: 30 }); });
    };
    const { round, play, dom } = startRound();
    await flush(8);
    assert.equal(requestLog.length, 2);

    assert.equal(await runToCheckpoint(3), true);
    await flush(8);
    assert.equal(play.checking, true);
    assert.equal(round.left.correct.stroke, 3, "the ready correct answer is recorded while the other side is still pending");
    assert.equal(round.right.correct, null);
    assert.equal(requestLog.length, 2);
    assert.equal(requestLog[1].signal.aborted, false, "the other side at the same checkpoint is still allowed to tie or win");

    releaseRight();
    await flush(12);
    assert.equal(play.checking, false);
    assert.equal(round.right.guesses.length, 1);
    assert.equal(round.right.guesses[0].correct, false);
    assert.equal(requestLog.length, 2, "no prefetch starts after the round is decided");

    for (let i = 0; i < 4; i++) stepFrame(100);
    await flush(6);
    assert.ok(play.pos > 3 && play.pos < 6);
    assert.equal(requestLog.length, 2, "no background guess runs after the round is decided");

    fetchHandler = () => ({ guess: "dog", sure: 30 });
    assert.equal(await runToCheckpoint(6), true);
    await flush(12);
    assert.equal(requestLog.length, 3, "only the side without a right guess is asked, at the checkpoint itself");
    assert.equal(strokeColorOf(canvasFor(requestLog[2])), "#222222");
    assert.equal(canvasFor(requestLog[2]), dom.rightCanvas);
    assert.equal(round.right.guesses.length, 2);
    assert.equal(round.right.guesses[1].stroke, 6);
    assert.equal(round.left.guesses.length, 1, "the side that already guessed right is not asked again");
    assert.equal(requestLog.filter((request) => strokeColorOf(canvasFor(request)) === "#111111").length, 1);
    assert.equal(play.checking, false);
});

test("slider jumps skip checkpoints cleanly and discard the stale prefetch", async (t) => {
    t.after(() => appTest.cancelCurrent());
    const pending = [];
    fetchHandler = () => new Promise((resolve) => pending.push(resolve));
    const { round, state, play, dom } = startRound({ subject: { word: "cat", allowed: [] } });
    await flush(8);
    assert.equal(requestLog.length, 2);
    assert.equal(play.prefetch.cp, 3);

    dom.slider.value = "7";
    dom.slider.dispatch("input");
    await flush(8);
    assert.equal(play.pos, 7);
    assert.equal(play.playing, false);
    assert.equal(play.prefetch.cp, null);
    assert.ok(requestLog.every((request) => request.signal.aborted === true && request.aborted === true));
    assert.equal(round.left.guesses.length, 0);
    assert.equal(dom.clock.textContent, "Stroke 7 / 16");

    fetchHandler = () => ({ guess: "dog", sure: 40 });
    dom.playBtn.dispatch("click");
    await flush(10);
    assert.equal(play.playing, true);
    assert.equal(play.prefetch.cp, 10, "the next unchecked checkpoint gets prefetched");
    assert.equal(requestsAt(10).length, 2);
    assert.deepEqual(requestLog.slice(2).map((request) => drawnStrokes(canvasFor(request))), [10, 10]);
    assert.equal(requestLog.length, 4);

    assert.equal(await runToCheckpoint(10), true);
    await flush(10);
    assert.equal(play.checking, false);
    assert.deepEqual(round.left.guesses, [{ stroke: 10, guess: "dog", sure: 40, correct: false }]);
    assert.deepEqual(round.right.guesses, [{ stroke: 10, guess: "dog", sure: 40, correct: false }]);
    assert.equal(requestsAt(10).length, 2);
    assert.equal(requestLog.length, 6, "normal prefetch resumes from the new position");
    assert.equal(state.screen, "arena");
});

test("slider to the last stroke aborts the prefetch, then asks about the finished drawings once", async (t) => {
    t.after(() => appTest.cancelCurrent());
    const pending = [];
    fetchHandler = () => new Promise((resolve) => pending.push(resolve));
    const { round, state, play, dom } = startRound({ subject: { word: "cat", allowed: [] } });
    await flush(8);
    assert.equal(requestLog.length, 2);

    dom.slider.value = "16";
    dom.slider.dispatch("input");
    await flush(6);
    assert.equal(play.pos, 16);
    assert.ok(requestLog.every((request) => request.signal.aborted === true && request.aborted === true));
    assert.equal(requestLog.length, 2, "dragging alone sends nothing");
    assert.equal(dom.playBtn.textContent, "Ask the guesser");

    fetchHandler = (request) => (strokeColorOf(canvasFor(request)) === "#111111"
        ? { guess: "cat", sure: 70 }
        : { guess: "dog", sure: 40 });
    dom.playBtn.dispatch("click");
    await flush(10);
    assert.equal(requestLog.length, 4, "one request per finished drawing");
    assert.equal(requestsAt(16).length, 2);
    assert.equal(state.screen, "result");
    assert.equal(state.play, null);
    assert.deepEqual(round.left.guesses, [{ stroke: 16, guess: "cat", sure: 70, correct: true }]);
    assert.deepEqual(round.right.guesses, [{ stroke: 16, guess: "dog", sure: 40, correct: false }]);
    for (const resolve of pending) resolve({ guess: "cat", sure: 99 });
    await flush(8);
    assert.equal(requestLog.length, 4);
});

test("slider to the last stroke of a decided round shows the result without a request", async (t) => {
    t.after(() => appTest.cancelCurrent());
    fetchHandler = (request) => ({ guess: strokeColorOf(canvasFor(request)) === "#111111" ? "cat" : "dog", sure: 60 });
    const { round, state, play, dom } = startRound({ subject: { word: "cat", allowed: [] } });
    assert.equal(await runToCheckpoint(3), true);
    await flush(10);
    assert.equal(round.left.correct.stroke, 3);
    const sent = requestLog.length;
    dom.slider.value = "16";
    dom.slider.dispatch("input");
    assert.equal(play.pos, 16);
    assert.equal(dom.playBtn.textContent, "See result");
    dom.playBtn.dispatch("click");
    await flush(10);
    assert.equal(state.screen, "result");
    assert.equal(requestLog.length, sent);
});

test("the example keeps its written guesses when the slider jumps past them", async (t) => {
    t.after(() => appTest.cancelCurrent());
    fetchHandler = () => { throw new Error("demo should not use the network"); };
    const { round, state, dom } = startRound({
        demo: true,
        subject: DEMO_ROUND.subject,
        leftStrokes: cleanStrokes(DEMO_ROUND.left.strokes),
        rightStrokes: cleanStrokes(DEMO_ROUND.right.strokes),
        plannedLeft: DEMO_ROUND.left.plannedGuesses,
        plannedRight: DEMO_ROUND.right.plannedGuesses,
    });
    dom.slider.value = String(round.maxStrokes);
    dom.slider.dispatch("input");
    dom.playBtn.dispatch("click");
    await flush(10);
    assert.equal(state.screen, "result");
    assert.equal(requestLog.length, 0);
    assert.equal(round.left.correct.stroke, 10);
    assert.equal(round.right.correct.stroke, 15);
    assert.equal(round.left.guesses.length, 3);
    assert.equal(round.right.guesses.length, 4);
});

test("when one painter fails, a retry keeps the finished drawing and asks only the other", async (t) => {
    t.after(() => appTest.cancelCurrent());
    appTest.cancelCurrent();
    resetHarness();
    const { state } = appTest;
    const find = (node, id) => (node.getAttribute("id") === id ? node : node.children.reduce((hit, child) => hit ?? find(child, id), null));
    const painting = { strokes: makeTestStrokes(16) };
    let rightWorks = false;
    fetchHandler = (request) => {
        if (request.body.model === "paint/left") return painting;
        if (request.body.model !== "paint/right") return new Promise(() => {});
        return rightWorks ? painting : { ok: false, status: 429, json: async () => ({}) };
    };
    appTest.beginLiveRound({ subject: { word: "cat", allowed: [] }, hideSubject: false, leftModel: "paint/left", rightModel: "paint/right" });
    await flush(10);
    assert.equal(state.screen, "error");
    assert.deepEqual(requestLog.map((request) => request.body.model), ["paint/left", "paint/right"]);
    assert.match(mainNode.textContent, /left painter's drawing is kept/);

    find(mainNode, "error-retry-main").dispatch("click");
    await flush(10);
    assert.equal(state.screen, "error", "a second failure still keeps the drawing");
    rightWorks = true;
    find(mainNode, "error-retry-main").dispatch("click");
    await flush(10);
    assert.equal(state.screen, "arena");
    assert.equal(state.round.left.strokes.length, 16);
    assert.equal(state.round.right.strokes.length, 16);
    const painters = requestLog.map((request) => request.body.model).filter((model) => model.startsWith("paint/"));
    assert.deepEqual(painters, ["paint/left", "paint/right", "paint/right", "paint/right"]);
});

test("demo round plays through the new checkpoints with no network requests", async (t) => {
    t.after(() => appTest.cancelCurrent());
    fetchHandler = () => { throw new Error("demo should not use the network"); };
    const { round, state } = startRound({
        demo: true,
        subject: DEMO_ROUND.subject,
        leftModel: DEMO_ROUND.left.model,
        rightModel: DEMO_ROUND.right.model,
        leftStrokes: cleanStrokes(DEMO_ROUND.left.strokes),
        rightStrokes: cleanStrokes(DEMO_ROUND.right.strokes),
        plannedLeft: DEMO_ROUND.left.plannedGuesses,
        plannedRight: DEMO_ROUND.right.plannedGuesses,
    });
    for (let i = 0; i < 500 && state.screen === "arena"; i++) {
        await flush(4);
        if (rafCallbacks.size) stepFrame(100);
        else await flush(6);
    }
    assert.equal(state.screen, "result");
    assert.equal(requestLog.length, 0);
    assert.equal(round.left.correct.stroke, 10);
    assert.equal(round.right.correct.stroke, 15);
    assert.equal(round.left.guesses.length, 3);
    assert.equal(round.right.guesses.length, 4);
});
